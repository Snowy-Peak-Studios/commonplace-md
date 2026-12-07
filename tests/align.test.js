import { test } from "node:test";
import assert from "node:assert/strict";
import { alignMode, anchorPoints, between, lineAt, yOfLine, slideFor, ALIGN_MODES } from "../src/align.js";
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
