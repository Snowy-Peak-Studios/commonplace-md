import { test } from "node:test";
import assert from "node:assert/strict";
import { innerRatio, pageHeight, pdfScale, copyWidth, isCut, isAtPageTop, isOrphanHeading } from "../src/pdf-pages.js";

const A4 = innerRatio(16), WIDTH = 178 * 96 / 25.4;   // 178 mm of paper inside 16 mm margins, in CSS px

test("page height matches where the renderer cuts its canvas", () => {
  assert.equal(A4, 265 / 178);
  // html2canvas: canvas width floor(ceil(673) * 2) = 1346; html2pdf: a page every floor(1346 * 265 / 178) = 2003 rows.
  assert.equal(pageHeight(WIDTH, 2, A4), 2003 / 2);
  for (const scale of [1, 1.17, 1.5, 1.93, 2]) {
    const page = pageHeight(WIDTH, scale, A4), rows = page * scale;
    assert.ok(Math.abs(rows - Math.round(rows)) < 1e-6, "a page is a whole number of canvas rows");
    assert.ok(page <= Math.ceil(WIDTH) * A4 && page > Math.ceil(WIDTH) * A4 - (1 + A4) / scale, "within the canvas rounding of the paper's own height");
  }
});

test("the copy is laid out at the whole-px width the renderer draws it at", () => {
  assert.equal(copyWidth(16), 673);
  assert.equal(copyWidth(16), Math.ceil(WIDTH));
  assert.ok(Number.isInteger(copyWidth(10)) && copyWidth(10) >= 190 * 96 / 25.4);
  // pageHeight rounds the width up the same way, so a page is the same at either width.
  assert.equal(pageHeight(copyWidth(16), 1.5, A4), pageHeight(WIDTH, 1.5, A4));
});

test("the drawing scale is at most 2 and keeps the canvas within ten million pixels", () => {
  assert.equal(pdfScale(673, 2000), 2);
  for (const height of [4000, 9000, 14000]) {
    const scale = pdfScale(673, height);
    assert.ok(scale <= 2 && 673 * height * scale * scale <= 10000000 + 1e-3);
  }
});

test("a box is cut only when the page cut runs through it, not along its edge", () => {
  assert.equal(isCut({ top: 990, bottom: 1010 }, 1001), true);
  assert.equal(isCut({ top: 980, bottom: 1001 }, 1001), false);
  assert.equal(isCut({ top: 980, bottom: 1001.4 }, 1001), false, "a touch within half a pixel is not a cut");
  assert.equal(isCut({ top: 1001, bottom: 1020 }, 1001), false);
  assert.equal(isCut({ top: 1003, bottom: 1020 }, 1001), false);
});

test("a box at the top of its page is not moved again, so a row taller than a page adds no blank page", () => {
  const page = 1000, cut = 2000;
  assert.equal(isAtPageTop(1002, cut, page), true, "just below the last cut, after the room left above a moved box");
  assert.equal(isAtPageTop(1000, cut, page), true);
  assert.equal(isAtPageTop(1004, cut, page), false, "below the top: there is something above it on the page");
  assert.equal(isAtPageTop(1500, cut, page), false);
});

test("a heading is alone at a page's end when what follows it starts on the next page", () => {
  const page = 1000, cut = 2000;
  assert.equal(isOrphanHeading({ top: 1950, bottom: 1980 }, 2003, cut, page), true);
  assert.equal(isOrphanHeading({ top: 1950, bottom: 1980 }, 1985, cut, page), false, "its text follows on the same page");
  assert.equal(isOrphanHeading({ top: 1950, bottom: 1980 }, Infinity, cut, page), false, "nothing follows: the note ends");
  assert.equal(isOrphanHeading({ top: 1002, bottom: 1030 }, 2003, cut, page), false, "already at the top of its page: moving it would not help");
});
