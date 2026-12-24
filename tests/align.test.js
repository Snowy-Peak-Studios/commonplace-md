import { test } from "node:test";
import assert from "node:assert/strict";
import { alignMode, anchorPoints, between, lineAt, yOfLine, scrollFor, slideFor, ALIGN_MODES } from "../src/align.js";
import { createMarkdown, renderNote } from "../src/markdown.js";

test("the choice is scrolling unless matching lines was picked", () => {
  assert.equal(alignMode(undefined), "scroll");
  assert.equal(alignMode("anything"), "scroll");
  assert.equal(alignMode("lines"), "lines");
  assert.deepEqual(ALIGN_MODES.map(([v]) => v), ["scroll", "lines"]);
});

test("known points keep one per line and never go back up", () => {
  const points = anchorPoints([
    { line: 4, y: 300 }, { line: 0, y: 100 }, { line: 4, y: 320 }, { line: 2, y: 90 }, { line: 6, y: 500 }, { line: NaN, y: 1 },
  ]);
  assert.deepEqual(points, [{ line: 0, y: 100 }, { line: 4, y: 300 }, { line: 6, y: 500 }]);
});

test("a place between two points is found by a straight line, and the ends hold past them", () => {
  const points = [{ line: 0, y: 100 }, { line: 10, y: 300 }, { line: 12, y: 400 }];
  assert.equal(yOfLine(points, 5), 200);
  assert.equal(yOfLine(points, 11), 350);
  assert.equal(lineAt(points, 250), 7.5);
  assert.equal(yOfLine(points, -3), 100);
  assert.equal(lineAt(points, 900), 12);
  assert.equal(between([], 1, "line", "y"), null);
});

test("the reading view slides by the gap to the editor's line, fading out at the top of the page", () => {
  const points = [{ line: 0, y: 100 }, { line: 10, y: 300 }];
  assert.equal(slideFor(points, 5, 260, 600), 60);
  assert.equal(slideFor(points, 5, 260, 150), 30);
  assert.equal(slideFor(points, 5, 260, 0), 0);
  assert.equal(slideFor([], 5, 260, 600), 0);
});

test("a scroll to a place in the sliding reading view counts the slide in", () => {
  // The editor's lines are 20 high; the reading view has a 2500 high embed at line 5 and ends at line 100.
  const doc = [{ line: 0, y: 0 }, { line: 100, y: 100 }, { line: 120, y: 2600 }, { line: 600, y: 3500 }, { line: 2000, y: 6000 }];
  const lands = (y, at, max = 9000, room = 16) => { // as the app has it: everything measured on the screen, 50 below its top
    const top = 50, screen = (p) => ({ line: p.line + top - at, y: p.y + top - at });
    const to = scrollFor(doc.map(screen), y + top - at, { top, at, max, room });
    return { to, below: y - to + slideFor(doc.map((p) => ({ line: p.line - to, y: p.y - to })), 0, 0, to) };
  };
  for (const at of [0, 40, 700, 1900]) for (const y of [2600, 3000, 3500, 4200, 5990]) {
    const { to, below } = lands(y, at);
    assert.ok(below >= -2 && below <= 16, `${y} from ${at}: ${below} below the top at ${to}`);
  }
  assert.equal(lands(10, 500).to, 0, "the start of the page");
  assert.equal(lands(5990, 0, 800).to, 800, "no further than the page goes");
  // Inside the tall embed one pixel of scroll is 125 there: not above the top.
  const inside = lands(1500, 0).below;
  assert.ok(inside >= -2 && inside <= 160, String(inside));
  // A folded section, 1700 high in the editor and 70 here: the editor comes along to the heading below it.
  const folded = [{ line: 0, y: 0 }, { line: 400, y: 400 }, { line: 2100, y: 470 }, { line: 4000, y: 2400 }];
  const to = scrollFor(folded, 470, { top: 0, at: 0, max: 5000 });
  assert.ok(2100 - to >= 0 && 2100 - to <= 16, `the editor's heading is ${2100 - to} below the top`);
  assert.equal(scrollFor([], 500, { top: 0, at: 0, max: 900, room: 0 }), 500, "with nothing to line up, a plain scroll");
});

test("with sourceLines, blocks carry the note line they start on, front matter and sections counted", () => {
  const md = createMarkdown();
  const text = "---\na: 1\n---\n# Title\n\nSome text\nwrapped\n\n> [!note] Hi\n> body\n\n```js\nx\n```\n\n```description\nInside\n```\n";
  const { html } = renderNote(md, text, { sourceLines: true });
  assert.match(html, /<h1 data-src-line="3"/);
  assert.match(html, /<p data-src-line="5">Some text/);
  assert.match(html, /class="callout" data-callout="note" data-src-line="8"/);
  assert.match(html, /<pre data-src-line="11">/);
  assert.match(html, /data-section="description" data-heading="Description" data-src-line="15"/);
  assert.match(html, /<p data-src-line="16">Inside/);
  assert.doesNotMatch(renderNote(md, text, {}).html, /data-src-line/);
});
