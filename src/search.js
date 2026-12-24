// What a search shows of a page: the part of the line around the found words, and where the words are in it.

/** Each place of the words in a text, in any case, as `[start, end]`: in order, none overlapping. `words` are in lower case. */
function* places(text, words) {
  const parts = words.filter(Boolean).sort((a, b) => b.length - a.length)
    .map((w) => w.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&").replaceAll("i\u0307", "(?:i\u0307|\u0130)")); // the lower case of İ is two letters
  if (!parts.length) return;
  for (const m of text.matchAll(new RegExp(parts.join("|"), "giu"))) yield [m.index, m.index + m[0].length];
}
export const findWords = (text, words) => [...places(text, words)];

const has = (text, words) => { const lower = text.toLowerCase(); return words.filter((w) => lower.includes(w)).length; };

/**
 * The part of a page to show for a search: from the line with the most of the words (the first of them), about
 * `length` characters from a little before the first word, so the words are in view where only a line or two fits.
 * `words` are in lower case. Null when no line has any.
 */
export function excerpt(text, words, { before = 24, length = 200 } = {}) {
  let line = null, most = 0;
  for (const l of text.split(/\r?\n/)) {
    const n = has(l, words);
    if (n > most) { line = l; most = n; }
    if (most === words.length) break;
  }
  if (line === null) return null;
  line = line.trim().replace(/\s+/g, " ");
  // Words far apart: start at the place that has the most of them close together.
  const longest = Math.max(...words.map((w) => w.length));
  let at = 0, near = 0;
  for (const [start] of places(line, words)) {
    const n = has(line.slice(start, start + Math.max(70, longest)), words);
    if (n > near) { at = start; near = n; }
    if (near === words.length) break;
  }
  let start = Math.max(0, at - before);
  if (start) {
    const space = line.indexOf(" ", start - 1); // from the start of a word
    start = space >= 0 && space < at ? space + 1 : /[\udc00-\udfff]/.test(line[start]) ? start + 1 : start;
  }
  let end = Math.min(line.length, start + Math.max(length, before + longest));
  if (end < line.length) {
    const space = line.lastIndexOf(" ", end);
    if (space > start + length / 2) end = space;
    else if (/[\udc00-\udfff]/.test(line[end])) end--;
  }
  return (start ? "…" : "") + line.slice(start, end) + (end < line.length ? "…" : "");
}
