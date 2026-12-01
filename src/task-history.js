// A note's committed field changes. Reads go straight to GitHub, never into its editable device copy.
import { yamlLoad } from "../vendor/vendor.js";
import { splitFrontMatter, toLf } from "./vault.js";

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
