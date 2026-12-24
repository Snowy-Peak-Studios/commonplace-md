/**
 * Keeping Edit and Read on the same part of a note (Settings › Look › Edit and Read side by side).
 *
 * A note's source lines are the common ground: the reading view's blocks carry the line they start on
 * (`data-src-line`), and the editor knows where each of its lines is. Between two known points a place is found by
 * a straight line, so a spot halfway down a long paragraph is halfway down its lines.
 *
 * - Switching Read and Edit keeps the same part of the note at the top, on every screen.
 * - Side by side (a wide window in Edit), "scroll" (the usual) slides the reading pane so the part beside the top
 *   editor line stays level with it; "lines" pads the reading pane, and the editor where the reading pane is taller,
 *   so each block starts level with its source line.
 * - Headings line up by their own line; a wrapped line lines up by its first screen row.
 */

export const ALIGN_MODES = Object.freeze([
  ["scroll", "Scroll together"],
  ["lines", "Match lines"],
]);

/** The stored choice, or the usual one. */
export const alignMode = (value) => (value === "lines" ? "lines" : "scroll");

/**
 * Known points as `{ line, y }`, in order of both: one per line (the first), and never one above the point before it.
 * Points out of step (a block drawn above an earlier one) are left out, so a place always has one answer.
 */
export function anchorPoints(list) {
  const out = [];
  for (const p of [...list].sort((a, b) => a.line - b.line || a.y - b.y)) {
    const last = out.at(-1);
    if (!Number.isFinite(p.line) || !Number.isFinite(p.y)) continue;
    if (last && (p.line <= last.line || p.y < last.y)) continue;
    out.push({ line: p.line, y: p.y });
  }
  return out;
}

/**
 * The `to` value at `x` of `from`, along points from anchorPoints (straight between two points, the end point's
 * value past either end). Null with no points.
 */
export function between(points, x, from, to) {
  if (!points.length) return null;
  if (x <= points[0][from]) return points[0][to];
  const last = points.at(-1);
  if (x >= last[from]) return last[to];
  let lo = 0;
  let hi = points.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (points[mid][from] <= x) lo = mid; else hi = mid;
  }
  const a = points[lo];
  const b = points[hi];
  const span = b[from] - a[from];
  return span ? a[to] + ((x - a[from]) / span) * (b[to] - a[to]) : a[to];
}

/** The line at a height on the screen, and the height of a line. */
export const lineAt = (points, y) => between(points, y, "y", "line");
export const yOfLine = (points, line) => between(points, line, "line", "y");

/**
 * The reading view's known points, measured on the screen, less `shift` (how far the pane is slid now). Blocks out of
 * sight (in a closed fold) are skipped. `lines` (the note's line count) adds the end of the view as the last point.
 */
export function readingPoints(root, { shift = 0, lines = 0 } = {}) {
  const list = [];
  for (const el of root.querySelectorAll("[data-src-line]")) {
    if (!el.getClientRects().length) continue;
    list.push({ line: Number(el.dataset.srcLine), y: el.getBoundingClientRect().top - shift });
  }
  const points = anchorPoints(list);
  if (lines && points.length) {
    const end = root.getBoundingClientRect().bottom - shift;
    if (lines > points.at(-1).line && end > points.at(-1).y) points.push({ line: lines, y: end });
  }
  return points;
}

/**
 * How far to slide the reading pane so that `line`, at `editorY` in the editor, is level with it in the reading view.
 * The app gives points whose `line` is a height in the editor, so `line` is that height too. Near the top of the page
 * the slide fades out, so both panes start together.
 */
export function slideFor(points, line, editorY, scrollTop, fade = 300) {
  const y = yOfLine(points, line);
  if (y == null || editorY == null) return 0;
  const near = Math.max(0, Math.min(1, scrollTop / fade));
  return Math.round((editorY - y) * near);
}

/**
 * Where to scroll the page so that something in the reading view is near the top once the pane has slid along: `y` is
 * its height with no slide, and `points`, `y` and `top` (of the page's view) are heights on the screen at scroll `at`.
 * `max` is the furthest scroll. At most `room` below the top, in the editor too (a folded section above it is short
 * here and long there), and not above the top when there's a scroll like that.
 */
export function scrollFor(points, y, { top, at, max, room = 16 }) {
  const below = (scroll) => {
    const moved = scroll - at;
    return y - moved + slideFor(points, top + moved, top + moved, scroll) - top;
  };
  const line = lineAt(points, y) ?? y;
  const early = (scroll) => below(scroll) > room || line - (scroll - at) - top > room;
  if (!early(0)) return 0;
  let lo = 0, hi = Math.max(0, Math.floor(max));
  if (early(hi)) return hi;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (early(mid)) lo = mid; else hi = mid;
  }
  // One pixel in the editor can be many in the reading view, beside a tall picture: then a little low, not out of sight.
  return below(hi) >= -2 ? hi : lo;
}

/**
 * Lines each block of the reading view up with its source line in the editor. `lineTop(line)` is that line's height
 * on the screen now, with `editorPads` (a Map of line to pixels) the space already above editor lines. Only blocks
 * directly in the note's body or a section are moved: a block above its line gets a larger top margin; where the
 * reading view is taller, the editor line gets space above it instead. Returns that space, for the editor to show.
 * The reading view's padding from an earlier call goes first.
 */
export function padToLines(root, lineTop, editorPads = new Map()) {
  clearPads(root);
  const before = [...editorPads];
  const padsAbove = (line) => before.reduce((sum, [l, height]) => sum + (l <= line ? height : 0), 0);
  const pads = new Map();
  let added = 0;
  const blocks = [...root.querySelectorAll("[data-src-line]")].filter((el) =>
    el.parentElement?.matches(".note-body, .note-section") && el.getClientRects().length);
  for (const el of blocks) {
    const line = Number(el.dataset.srcLine);
    const now = lineTop(line);
    if (now == null) continue;
    // Where the line will be once the editor has the space worked out so far (and none from before).
    const target = now - padsAbove(line) + added;
    const gap = target - el.getBoundingClientRect().top;
    if (gap <= -1) {
      const height = Math.round(-gap);
      pads.set(line, (pads.get(line) ?? 0) + height);
      added += height;
      continue;
    }
    if (gap < 1) continue;
    const margin = parseFloat(getComputedStyle(el).marginTop) || 0;
    el.classList.add("align-padded");
    el.style.marginTop = `${margin + gap}px`;
    // Margins next to each other fold into the larger one, so the first try can fall short: it's measured and made up.
    const short = target - el.getBoundingClientRect().top;
    if (short >= 0.5) el.style.marginTop = `${margin + gap + short}px`;
  }
  return pads;
}

/** Puts back what padToLines and the slide changed: in the note, or in a copy of it (for printing). */
export function clearPads(root) {
  for (const el of root.querySelectorAll(".align-padded")) {
    el.style.removeProperty("margin-top");
    el.classList.remove("align-padded");
  }
}
