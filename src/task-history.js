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
  const match = /^task[ \t]*:([^\r\n]+)$/i.exec(text.trim());
  return match?.[1].trim().replace(/^["']|["']$/g, "").trim() ?? "";
}

/** A reference to another task does not replace this task's own commit and work boxes. */
export function hasOwnTaskHistory(text) {
  return historySources(text).some(block => block.name === "task-history" && !taskHistoryReference(block.content));
}

/** Stored work notes and commit links, including the older separate blocks. No network reads. */
export const storedTaskHistory = (text, props = null) => mergeTaskHistory(savedEntries(text, props));

/** The same, each entry in the order it's written in the note. */
function savedEntries(text, props) {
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
  return rows;
}

const DATED = String.raw`(\d{4}-\d{2}-\d{2})(?:[T \t](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:[ \t]*(Z|UTC|[+-]\d{2}:\d{2}))?)?`;
/** How a handoff starts: `**Handoff**`, after its date if it has one, which may be inside the bold text too. */
const HANDOFF = new RegExp(String.raw`^(?:${DATED}[\s:\u00b7,\u2013\u2014-]*)?\*\*(?:${DATED}[\s:\u00b7,\u2013\u2014-]*)?Handoff[.:]?\*\*:?[ \t]*`, "i");
const ENTRY_DATE = new RegExp(`^(?:\\*\\*)?${DATED}`), ABOUT_DATE = new RegExp(String.raw`^[,:.\s]*\(${DATED}`);
const HANDOFF_PART = /^[-*][ \t]+(?:\*\*)?(Done|Next|Open|Checks)\b([^:\n]*):(?:\*\*)?[ \t]*(.*)$/i;
/** A date as { day, at }: `at` is its moment, or null for a day alone. No date: null. */
const moment = (m) => (m ? { day: m[1], at: m[2] ? Date.parse(`${m[1]}T${m[2]}${/^[+-]/.test(m[3] ?? "") ? m[3] : "Z"}`) : null } : null);
/** Whether `a` is before `b`: by the moment when both have one, else by the day. Unknown dates are never before. */
const isBefore = (a, b) => !!a && !!b && (a.at != null && b.at != null ? a.at < b.at : a.day < b.day);
/**
 * The newest handoff saved in a note's history (either format): { about, parts: [{ name, who, markdown }], markdown,
 * later } or null. `about` is its heading line without the word, with its date; `parts` are its Done, Next, Open and
 * Checks lines (none when it was written another way: then `markdown` holds all of it); `later` says that work notes
 * were written after it. The one written last is the newest, unless the dates say another is.
 */
export function lastHandoff(text) {
  if (!/handoff[.:]?\*\*/i.test(text ?? "")) return null; // most notes: nothing to take apart
  let found = null, at = -1;
  const entries = savedEntries(text, {}).map(({ kind, markdown }) => {
    const head = HANDOFF.exec(markdown), rest = head ? markdown.slice(head[0].length) : "";
    return { work: kind === "work", head, rest, date: moment(ENTRY_DATE.exec(markdown)) ?? (head ? moment(ABOUT_DATE.exec(rest)) : null) };
  });
  entries.forEach((entry, i) => { if (entry.head && (!found || !isBefore(entry.date, found.date))) { found = entry; at = i; } });
  if (!found) return null;
  const [first, ...rest] = found.rest.split("\n");
  // Its own lines, without the indent they share under the entry.
  const indent = Math.min(...rest.filter((l) => l.trim()).map((l) => /^[ \t]*/.exec(l)[0].length));
  const lines = rest.map((l) => l.slice(Number.isFinite(indent) ? indent : 0));
  const parts = [];
  for (const line of lines) {
    const m = HANDOFF_PART.exec(line);
    if (m) parts.push({ name: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(), who: m[2].replace(/\*\*/g, "").trim(), markdown: m[3] });
    else if (parts.length) parts.at(-1).markdown += `\n${line}`;
  }
  for (const part of parts) part.markdown = part.markdown.replace(/^(?: {1,2}|\t)/gm, "").trim();
  const about = [found.date && !first.includes(found.date.day) ? found.date.day : "", first.replace(/^[,:.\s]+/, "").trim()].filter(Boolean).join(" \u00b7 ");
  const later = entries.some((x, i) => x.work && !x.head && (i > at ? !isBefore(x.date, found.date) : isBefore(found.date, x.date)));
  return { about, parts, markdown: lines.join("\n").trim(), later };
}

/**
 * The newest entry in a note's history: { day, at, step }, its date (`at` null for a day alone, both null for none) and
 * its first line. A history may be written newest first or oldest first: its first and last dates tell which. An entry
 * without a date has the date of the one written before it; a commit without one counts only when nothing else does.
 */
export function lastEntry(text) {
  const entries = savedEntries(text, {}).map(({ kind, markdown }) => {
    const head = HANDOFF.exec(markdown);
    return { kind, markdown, date: moment(ENTRY_DATE.exec(markdown)) ?? (head ? moment(ABOUT_DATE.exec(markdown.slice(head[0].length))) : null) };
  }).filter((x, i, all) => x.date || x.kind === "work" || all.every((y) => !y.date && y.kind !== "work"));
  const dated = entries.filter((x) => x.date);
  if (isBefore(dated.at(-1)?.date, dated[0]?.date)) entries.reverse();
  let found = null, before = null;
  for (const { markdown, date: own } of entries) {
    const date = own ?? before;
    before = date;
    if (!found || !isBefore(date, found.date)) found = { date, markdown };
  }
  if (!found) return null;
  const line = found.markdown.slice(0, 2000).split("\n")[0].replace(ENTRY_DATE, "").replace(/^[\s:\u00b7,\u2013\u2014-]+/, "")
    .replace(/^\[[0-9a-f]{7,40}\]\([^)\s]*\)[\s:]*/i, "").replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<!--.*?(?:-->|$)|<\/?[a-z][^>]*>/gi, "").replace(/\*\*|`/g, "").trim();
  return { day: found.date?.day ?? null, at: found.date?.at ?? null, step: line.length > 140 ? line.slice(0, 139).trimEnd() + "\u2026" : line };
}

/** After how many hours without an update a task its agent has in progress is marked to be checked. */
export const QUIET_HOURS = 3;
/**
 * The last update of an agent's task, from its history's newest entry (`lastEntry`) and the note's last commit (a Date or
 * null): { at, day, quiet, step }. Only a day is known without a time: then it's quiet once that whole day and the
 * hours are over. Without any date nothing is said about time, and it's never marked.
 */
export function agentSign(entry, committed, now = Date.now()) {
  const times = [entry?.at, committed?.getTime()].filter(Number.isFinite);
  const at = times.length ? Math.max(...times) : null, day = entry?.day && entry.at == null ? entry.day : null;
  const last = at ?? (day ? new Date(`${day}T23:59:59`).getTime() : NaN);
  return { at, day, step: entry?.step ?? "", quiet: now - last > QUIET_HOURS * 3600000 }; // never for no date (NaN)
}

/** How long ago, in short: "just now", "12 min ago", "5 h ago", "3 days ago". */
export function agoText(at, now = Date.now()) {
  const min = Math.floor((now - at) / 60000);
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  return min < 48 * 60 ? `${Math.floor(min / 60)} h ago` : `${Math.floor(min / 1440)} days ago`;
}

/** A handoff's words, as the page shows them, for a new session: which task, what to do next, what is open and what was checked. */
export function handoffText({ about, parts, text }, { name, path }) {
  const lines = ["Next", "Open", "Checks"].flatMap((key) => parts.filter((p) => p.name === key && p.text.trim()))
    .map((p) => `${p.name}${p.who ? ` ${p.who}` : ""}: ${p.text.trim()}`);
  return [`Continue the task "${name}" (${path}). Read it from the top first.`, `Its last handoff${about ? `: ${about}` : ""}`,
    "", ...(lines.length ? lines : [text])].join("\n").trim() + "\n";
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
