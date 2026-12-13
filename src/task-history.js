// A note's committed field changes. Reads go straight to GitHub, never into its editable device copy.
import { yamlLoad } from "../vendor/vendor.js";
import { fenceLanguage, splitFrontMatter, toLf, taskCommitLinks } from "./vault.js";
import { noteProps } from "./bases.js";

/** Stable values make YAML key order and equivalent date spelling irrelevant to a field change. */
function stable(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])]));
  return value;
}
export function historyValue(value) {
  if (value === undefined) return "(not set)";
  return typeof value === "string" ? value || '(empty)' : JSON.stringify(stable(value));
}
function noteParts(text) {
  const source = toLf(text ?? ""), fm = splitFrontMatter(source);
  const props = fm ? yamlLoad(fm.raw) ?? {} : {};
  if (!props || typeof props !== "object" || Array.isArray(props)) throw Error("A historical note has invalid properties.");
  return { props, body: source.slice(fm?.length ?? 0) };
}
/** Semantic top-level properties, including custom ones; all body edits become one row. */
export function taskHistoryChanges(before, after) {
  const old = noteParts(before), next = noteParts(after), changes = [];
  for (const field of [...new Set([...Object.keys(old.props), ...Object.keys(next.props)])].sort()) {
    const a = old.props[field], b = next.props[field];
    if (JSON.stringify(stable(a)) !== JSON.stringify(stable(b))) changes.push({ field, before: a, after: b });
  }
  if (old.body !== next.body) changes.push({ field: null });
  return changes;
}

export const HISTORY_PAGE_SIZE = 10;
/** One pinned page; compare each commit with its actual first parent, not the next path-filtered result. */
export async function loadTaskHistory(github, repo, path, { ref = repo.branch, page = 1, current = () => true } = {}) {
  const commits = await github.fileCommits(repo, path, { ref, page, perPage: HISTORY_PAGE_SIZE });
  const snapshots = new Map(), rows = [];
  const check = () => { if (!current()) throw Error("History view changed."); };
  async function snapshot(sha) {
    if (!sha) return null;
    check();
    if (!snapshots.has(sha)) snapshots.set(sha, github.readTextAt(repo, path, sha).then(d => d.text).catch(e => {
      if (e.status === 404) return null; // the note did not exist at this revision
      throw e;
    }));
    return snapshots.get(sha);
  }
  for (const c of commits) {
    check();
    const before = await snapshot(c.parents?.[0]?.sha), after = await snapshot(c.sha);
    check();
    if (before == null && after == null) throw Error("The historical note could not be read.");
    for (const change of taskHistoryChanges(before, after)) rows.push({ ...change, sha: c.sha,
      url: `https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commit/${encodeURIComponent(c.sha)}`,
      date: c.commit?.committer?.date || c.commit?.author?.date || "",
      who: c.commit?.author?.name || c.author?.login || "Unknown author" });
  }
  return { rows, more: commits.length === HISTORY_PAGE_SIZE };
}


/** Real source fences only: a history example nested in a code fence is never task data. */
function historySources(text) {
  const source = toLf(text ?? "");
  const bodyStart = splitFrontMatter(source)?.length ?? 0;
  const blocks = [];
  let fence = "", name = "", body = [];
  for (const line of source.slice(bodyStart).split("\n")) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (!fence) {
      if (mark && (mark[1][0] === "~" || !mark[2].includes("`"))) {
        fence = mark[1]; name = fenceLanguage(mark[2]); body = [];
      }
    } else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) {
      if (["task-history", "work-history", "commits"].includes(name)) blocks.push({ name, content: body.join("\n") });
      fence = "";
    } else body.push(line);
  }
  return blocks;
}

/** A history block references another task only when its whole contents specify that task. */
export function taskHistoryReference(text) {
  const match = /^task[ \t]*:[ \t]*([^\r\n]+)$/i.exec(text.trim());
  return match?.[1].trim().replace(/^["']|["']$/g, "").trim() ?? "";
}

/** A reference to another task does not replace this task's own commit and work boxes. */
export function hasOwnTaskHistory(text) {
  return historySources(text).some(block => block.name === "task-history" && !taskHistoryReference(block.content));
}

/** Stored work notes and commit links, including the older separate blocks. No network reads. */
export function storedTaskHistory(text, props = null) {
  const source = toLf(text ?? ""), values = props ?? noteProps(source), rows = [];
  const add = (markdown, fallback = "work") => {
    markdown = markdown.trim();
    if (!markdown) return;
    const marker = /^[-*][ \t]+/.exec(markdown);
    if (marker) {
      // Remove the outer list item while keeping its continuation as Markdown.
      const indent = marker[0].includes("\t") ? 4 : marker[0].length;
      markdown = markdown.slice(marker[0].length).replace(new RegExp(`^(?: {1,${indent}}|\\t)`, "gm"), "");
    }
    const match = /^(\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?)(?=[:\s,\u00b7]|$)/.exec(markdown);
    const date = match && Number.isFinite(Date.parse(match[1])) ? match[1] : "";
    const linkText = (match ? markdown.slice(match[0].length).replace(/^[\s:\u00b7,]+/, "") : markdown).split("\n")[0];
    const link = taskCommitLinks([linkText])[0];
    rows.push({ kind: link ? "commit" : fallback, date, markdown, ...(link ? { url: link.url, sha: link.short } : {}) });
  };
  for (const { name, content: block } of historySources(source)) {
      if (name === "task-history" && taskHistoryReference(block)) continue;
      // A dated line or top-level bullet starts an entry; indented Markdown stays with its entry.
      let entry = [], fence = "";
      for (const line of block.split("\n")) {
        if (!fence && /^(?:[-*][ \t]+|\d{4}-\d{2}-\d{2}(?=[T:\s,\u00b7]))/.test(line) && entry.some(x => x.trim())) {
          add(entry.join("\n")); entry = [];
        }
        const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (mark && !fence) fence = mark[1];
        else if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = "";
        entry.push(line);
      }
      add(entry.join("\n"), name === "commits" ? "commit" : "work");
  }
  for (const c of taskCommitLinks(values?.commits)) add(`[${c.short}](${c.url}) ${c.title}`, "commit");
  return mergeTaskHistory(rows);
}

/** One newest-first timeline. Unknown dates remain visible last, in their saved order. */
export function mergeTaskHistory(stored, changes = []) {
  const seen = new Set(), rows = [];
  for (const row of [...stored, ...changes]) {
    const key = row.kind === "commit" && row.url ? `commit:${row.url.toLowerCase()}`
      : row.kind ? `${row.kind}:${row.markdown}` : JSON.stringify(["change", row.sha, row.field]);
    if (seen.has(key)) continue;
    seen.add(key); rows.push(row);
  }
  return rows.map((row, i) => ({ row, i, time: Date.parse(row.date) }))
    .sort((a, b) => (Number.isFinite(b.time) ? b.time : -Infinity) - (Number.isFinite(a.time) ? a.time : -Infinity) || a.i - b.i)
    .map(x => x.row);
}
