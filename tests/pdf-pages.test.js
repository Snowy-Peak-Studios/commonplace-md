import { test } from "node:test";
import assert from "node:assert/strict";
import { innerRatio, pageHeight, pdfScale, copyWidth, isCut, isAtPageTop, isOrphanHeading, highestOnLine, paintsBox, splitLine, fittedWidth, sliceSide } from "../src/pdf-pages.js";
import { outsideCopy, isScreenSize, hasLongWord } from "../src/pdf-export.js";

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

test("a line moved below a cut is measured by its highest text, not by a smaller chip it starts with", () => {
  // A line of 14 px text starting with a 12 px code chip: the chip sits 3 px lower than the text beside it.
  const chip = { top: 1003, bottom: 1019, width: 80, height: 16 }, text = { top: 1000, bottom: 1019, width: 300, height: 19 };
  const above = { top: 979, bottom: 998, width: 400, height: 19 }, below = { top: 1021, bottom: 1040, width: 400, height: 19 };
  assert.equal(highestOnLine(chip, [chip, text, above, below]), 1000, "the text beside the chip, not the lines above or below");
  assert.equal(highestOnLine(text, [text, chip]), 1000);
  assert.equal(highestOnLine(chip, [{ top: 900, bottom: 1100, width: 0, height: 0 }]), 1003, "an empty box is not on the line");
  assert.equal(highestOnLine(chip, [{ top: 960, bottom: 1019, width: 40, height: 59 }]), 960, "a tall inline picture on the line counts");
});

test("an inline box with a background or a border is painted as a box; plain text is not", () => {
  const plain = { backgroundColor: "rgba(0, 0, 0, 0)", backgroundImage: "none", borderTopWidth: "0px", borderRightWidth: "0px", borderBottomWidth: "0px", borderLeftWidth: "0px",
    borderTopStyle: "none", borderRightStyle: "none", borderBottomStyle: "none", borderLeftStyle: "none" };
  assert.equal(paintsBox(plain), false);
  assert.equal(paintsBox({ ...plain, backgroundColor: "transparent" }), false);
  assert.equal(paintsBox({ ...plain, backgroundColor: "rgb(245, 245, 245)" }), true, "a code chip");
  assert.equal(paintsBox({ ...plain, borderBottomWidth: "1px", borderBottomStyle: "solid" }), true, "a tag with a border");
  assert.equal(paintsBox({ ...plain, borderBottomWidth: "1px" }), false, "a border with no style shows nothing");
});

test("a wrapped chip is split where its second line starts, with the space between kept outside both pieces", () => {
  assert.deepEqual(splitLine("tests/check-25.test.js", 12), { head: "tests/check-", space: "", rest: "25.test.js" });
  assert.deepEqual(splitLine("a long highlight here", 7), { head: "a long", space: " ", rest: "highlight here" });
  assert.equal(splitLine("on the next line", 0), null, "nothing on the first line: kept whole");
  assert.equal(splitLine("  next", 2), null, "only space on the first line");
  assert.equal(splitLine("short", 5), null);
  const text = "src/a-very-long-file-name.js", parts = splitLine(text, 10);
  assert.equal(parts.head + parts.space + parts.rest, text, "no text is lost or added");
});

test("a picture or diagram taller than a page is drawn narrower, so it fits one page with its frame", () => {
  const page = 1000;
  assert.equal(fittedWidth({ width: 300, height: 600 }, { width: 673, height: 640 }, page), null, "it fits: unchanged");
  const width = fittedWidth({ width: 400, height: 1600 }, { width: 673, height: 1640 }, page);
  assert.ok(width > 0 && width < 400);
  assert.ok(1600 * width / 400 + 40 <= page - 2 * 2, "the frame with the smaller picture fits a page");
  assert.equal(fittedWidth({ width: 400, height: 0 }, { width: 673, height: 2000 }, page), null, "nothing drawn: left alone");
});

test("split pieces are sliced like a wrapped box: nothing where the line breaks, so each piece is as wide as its part was", () => {
  const right = sliceSide("right"), left = sliceSide("left");
  assert.deepEqual(Object.keys(right).sort(), ["border-bottom-right-radius", "border-right-width", "border-top-right-radius", "margin-right", "padding-right"]);
  assert.deepEqual(Object.keys(left).sort(), ["border-bottom-left-radius", "border-left-width", "border-top-left-radius", "margin-left", "padding-left"]);
  assert.ok(Object.values({ ...right, ...left }).every(v => v === "0"), "a whole clone's padding would not fit where the line broke, and the piece would wrap again");
});

test("rules for the screen's size are kept off the PDF copy, at the same specificity", () => {
  const guard = ":where(:not(.pdf-copy, .pdf-copy *))";
  assert.equal(outsideCopy(".preview h1"), ".preview h1" + guard);
  assert.equal(outsideCopy("body.side-open #side, .bar .label"), `body.side-open #side${guard}, .bar .label${guard}`);
  // A pseudo-element stays last; commas and colons inside brackets are not split on.
  assert.equal(outsideCopy(".note-resize::after"), `.note-resize${guard}::after`);
  assert.equal(outsideCopy("a:hover:before"), `a:hover${guard}:before`);
  assert.equal(outsideCopy(':is(td, th) .x:not(.a, .b)[title="a, b"]'), `:is(td, th) .x:not(.a, .b)[title="a, b"]${guard}`);
  assert.equal(outsideCopy(outsideCopy(".preview h1")), ".preview h1" + guard, "kept off once only");
  for (const media of ["(max-width: 860px)", "(min-width: 1180px)", "(width <= 600px)", "(max-height: 480px)", "(orientation: portrait)"]) assert.ok(isScreenSize(media), media);
  for (const media of ["print", "(prefers-color-scheme: dark)", "(pointer: coarse)", "(hover: none)", "(prefers-reduced-motion: reduce)"]) assert.ok(!isScreenSize(media), media);
});

test("only a long word in a table cell may break anywhere", () => {
  for (const text of ["Short", "Example key", "a sentence of ordinary words, with commas and full stops."]) assert.ok(!hasLongWord(text), text);
  for (const text of ["see https://example.com/a/long/path/to/a/page", "0123456789abcdef0123456789abcdef", "src/part-1/a-longer-file-name.js"]) assert.ok(hasLongWord(text), text);
});
