import { test } from "node:test";
import assert from "node:assert/strict";
import { FONT_CHOICES, DEFAULT_STACK, cleanFontName, upgradeFonts, upgradeViewFont, fontStack, fontLabel, fontInstalled } from "../src/fonts.js";

test("missing or malformed font settings are the defaults for both views", () => {
  const defaults = { version: 1, read: { choice: "default", custom: "" }, edit: { choice: "default", custom: "" } };
  for (const v of [null, undefined, "serif", 3, [], {}, { read: "serif" }, { read: { choice: "comic" } }]) {
    assert.deepEqual(upgradeFonts(v), defaults);
  }
});

test("the reading and editing fonts are kept apart", () => {
  const f = upgradeFonts({ read: { choice: "serif" }, edit: { choice: "mono" } });
  assert.equal(f.read.choice, "serif");
  assert.equal(f.edit.choice, "mono");
  assert.notEqual(fontStack(f.read), fontStack(f.edit));
});

test("every listed font ends in a generic family, so something always shows", () => {
  for (const c of FONT_CHOICES.filter((c) => c.id !== "custom")) {
    assert.match(c.stack, /(serif|sans-serif|monospace)$/, c.id);
  }
  assert.equal(fontStack({ choice: "default" }), DEFAULT_STACK);
});

test("a custom font comes first, with the app's default behind it", () => {
  assert.equal(fontStack({ choice: "custom", custom: "Iosevka Aile" }), `"Iosevka Aile", ${DEFAULT_STACK}`);
  assert.equal(fontLabel({ choice: "custom", custom: "Iosevka Aile" }), "Iosevka Aile");
  assert.equal(fontStack({ choice: "custom", custom: "Serif" }), `serif, ${DEFAULT_STACK}`, "a generic family stays bare");
});

test("a custom choice with no name is the default", () => {
  assert.deepEqual(upgradeViewFont({ choice: "custom", custom: "  " }), { choice: "default", custom: "" });
  assert.equal(fontStack({ choice: "custom", custom: "" }), DEFAULT_STACK);
});

test("a typed font name can't break out of the CSS", () => {
  assert.equal(cleanFontName('Evil"; } body { display: none'), "Evil body display: none");
  assert.equal(cleanFontName("a\\b;c{d}e<f>g(h)"), "a b c d e f g h");
  assert.equal(cleanFontName("Fira,  Code\n"), "Fira Code");
  assert.equal(cleanFontName("x".repeat(200)).length, 80);
  assert.equal(cleanFontName(42), "");
  assert.doesNotMatch(fontStack({ choice: "custom", custom: 'A"B;C' }), /;|"B/);
});

test("a font is found when it draws differently from the generic families", () => {
  /** A canvas context that draws in the first family of ctx.font it has, as a browser does. */
  const GENERIC = { monospace: 600, serif: 450, "sans-serif": 470 };
  const ctx = (installed) => ({
    font: "",
    measureText() {
      const families = this.font.replace(/^\d+px /, "").split(",").map((f) => f.replace(/"/g, "").trim());
      const used = families.find((f) => installed.includes(f) || f in GENERIC);
      return { width: installed.includes(used) ? 500 : GENERIC[used] };
    },
  });
  assert.equal(fontInstalled("Iosevka", ctx(["Iosevka"])), true);
  assert.equal(fontInstalled("Nope Sans", ctx([])), false);
  assert.equal(fontInstalled("serif", ctx([])), true, "a generic family is always there");
  assert.equal(fontInstalled("", ctx([])), false);
  assert.equal(fontInstalled("Anything", null), true, "no canvas: don't claim it's missing");
});

test("the line length is a whole number of characters in range, 0 for no limit, else the usual 68", async () => {
  const { LINE_LENGTH, readLineLength } = await import("../src/fonts.js");
  assert.equal(LINE_LENGTH.usual, 68);
  for (const v of [null, undefined, "", "wide", 44, 121, 67.5, NaN, -1, [], {}, true]) assert.equal(readLineLength(v), 68, String(v));
  for (const v of [45, 60, 68, 90, 120]) assert.equal(readLineLength(v), v);
  assert.equal(readLineLength("80"), 80, "a number kept as text still counts");
  assert.equal(readLineLength(0), 0, "no limit");
  assert.equal(readLineLength("0"), 0);
});

test("the custom note width is kept between a narrow column and more than a screen, in whole pixels", async () => {
  const { NOTE_WIDTH, readNoteWidth } = await import("../src/fonts.js");
  assert.equal(NOTE_WIDTH.min, 480);
  assert.ok(NOTE_WIDTH.max >= 1920, "wide enough for a large screen");
  assert.ok(NOTE_WIDTH.usual > NOTE_WIDTH.min && NOTE_WIDTH.usual < NOTE_WIDTH.max);
  for (const v of [null, undefined, "", " ", "wide", NaN, Infinity, -Infinity, [], {}, true]) assert.equal(readNoteWidth(v), NOTE_WIDTH.usual, String(v));
  for (const v of [480, 600, 760, 1234, 2400]) assert.equal(readNoteWidth(v), v);
  assert.equal(readNoteWidth("900"), 900, "a number kept as text still counts");
  assert.equal(readNoteWidth(100), 480, "too narrow stops at the narrowest");
  assert.equal(readNoteWidth(-5), 480);
  assert.equal(readNoteWidth(99999), 2400, "too wide stops at the widest");
  assert.equal(readNoteWidth(700.6), 701, "whole pixels");
});
