// Conservative three-way line merging. Ambiguous regions always keep both versions for a person.
const lines = text => text.replace(/\r\n?/g, "\n").match(/[^\n]*\n|[^\n]+$/g) || [];
const same = (a, b) => a.length === b.length && a.every((line, i) => line === b[i]);
const MAX_CELLS = 4000000;

function edits(base, next) {
  let first = 0, end = base.length, last = next.length;
  while (first < end && first < last && base[first] === next[first]) first++;
  while (end > first && last > first && base[end - 1] === next[last - 1]) { end--; last--; }
  if (end === first && last === first) return { changes: [], limited: false };
  const n = end - first, m = last - first;
  // Bound memory and work on large or entirely rewritten notes. Review the region instead of guessing.
  if ((n + 1) * (m + 1) > MAX_CELLS) return { changes: [{ from: first, to: end, lines: next.slice(first, last) }], limited: true };
  const width = m + 1, dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
    dp[i * width + j] = base[first + i] === next[first + j]
      ? 1 + dp[(i + 1) * width + j + 1] : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
  }
  const changes = [];
  let i = 0, j = 0, change = null;
  const finish = () => {
    if (change && change.to - change.from === change.lines.length && change.lines.length > 1) {
      change.lines.forEach((line, at) => changes.push({ from: change.from + at, to: change.from + at + 1, lines: [line] }));
    } else if (change) changes.push(change);
    change = null;
  };
  while (i < n || j < m) {
    if (i < n && j < m && base[first + i] === next[first + j]) { finish(); i++; j++; continue; }
    change ??= { from: first + i, to: first + i, lines: [] };
    if (i < n && (j === m || dp[(i + 1) * width + j] >= dp[i * width + j + 1])) change.to = first + ++i;
    else change.lines.push(next[first + j++]);
  }
  finish();
  return { changes, limited: false };
}

/** A missing base is never treated as an empty original. Parts are plain text or unresolved pairs. */
export function mergeLines(baseText, mineText, theirsText) {
  const mine = lines(mineText), theirs = lines(theirsText);
  if (same(mine, theirs)) return { parts: [{ text: mine.join("") }], conflicts: 0, limited: false };
  if (baseText == null) return { parts: [{ mine: mine.join(""), theirs: theirs.join("") }], conflicts: 1, limited: false };
  const base = lines(baseText), a = edits(base, mine), b = edits(base, theirs);
  const changes = [...a.changes.map(c => ({ ...c, side: "mine" })), ...b.changes.map(c => ({ ...c, side: "theirs" }))]
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const parts = [];
  let cursor = 0, conflicts = 0;
  const text = value => { if (value) parts.push({ text: value }); };
  const apply = (group, side, from, to) => {
    let at = from;
    const result = [];
    for (const c of group.filter(c => c.side === side)) {
      result.push(base.slice(at, c.from).join(""), c.lines.join("")); at = c.to;
    }
    result.push(base.slice(at, to).join(""));
    return result.join("");
  };
  for (let i = 0; i < changes.length;) {
    const start = changes[i].from, group = [changes[i++]];
    let end = group[0].to;
    while (i < changes.length && (changes[i].from < end || changes[i].from === start)) {
      group.push(changes[i]); end = Math.max(end, changes[i++].to);
    }
    text(base.slice(cursor, start).join(""));
    const mineChanged = group.some(c => c.side === "mine"), theirsChanged = group.some(c => c.side === "theirs");
    const left = apply(group, "mine", start, end), right = apply(group, "theirs", start, end);
    if (!mineChanged) text(right);
    else if (!theirsChanged || left === right) text(left);
    else { parts.push({ mine: left, theirs: right }); conflicts++; }
    cursor = end;
  }
  text(base.slice(cursor).join(""));
  return { parts, conflicts, limited: a.limited || b.limited };
}
