import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CODE_COLOURS, CODE_TOKENS, CODE_KINDS, CODE_COLOUR_PROPS, DEFAULT_CODE_COLOURS, codeColoursId, codeScheme, codeColourProps, applyCodeColours,
} from "../src/code-colours.js";
import { highlight } from "../src/editor.js";

// WCAG 2 contrast: relative luminance of sRGB colours, (lighter + 0.05) / (darker + 0.05).
const channel = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
const HEX = /^#[0-9a-f]{6}$/;

test("the WCAG formula gives the known answers", () => {
  assert.equal(contrast("#000000", "#ffffff"), 21);
  assert.equal(contrast("#ffffff", "#ffffff"), 1);
  assert.ok(Math.abs(contrast("#767676", "#ffffff") - 4.54) < 0.01);
});

test("the app's own comes first and is the default; at least four known schemes, Monokai among them", () => {
  assert.equal(CODE_COLOURS[0].id, DEFAULT_CODE_COLOURS);
  assert.equal(CODE_COLOURS[0].colours, undefined, "the app's own takes its colours from tokens.css");
  const schemes = CODE_COLOURS.slice(1);
  assert.ok(schemes.length >= 4);
  assert.ok(schemes.some((s) => s.id === "monokai" && s.label === "Monokai"));
  assert.equal(new Set(CODE_COLOURS.map((s) => s.id)).size, CODE_COLOURS.length, "no id twice");
  assert.equal(new Set(CODE_COLOURS.map((s) => s.label)).size, CODE_COLOURS.length, "no name twice");
  assert.ok(schemes.some((s) => s.dark) && schemes.some((s) => !s.dark), "dark and light schemes both");
});

test("every scheme has a background, a text colour and every kind of code", () => {
  for (const s of CODE_COLOURS.slice(1)) {
    assert.match(s.bg, HEX, `${s.id} background`);
    assert.match(s.text, HEX, `${s.id} text`);
    assert.deepEqual(Object.keys(s.colours).sort(), [...CODE_KINDS].sort(), `${s.id} has every kind`);
    for (const k of CODE_KINDS) assert.match(s.colours[k], HEX, `${s.id} ${k}`);
    assert.equal(s.dark, luminance(s.bg) < 0.2, `${s.id}: "dark" says how its background looks`);
  }
});

test("every colour of every scheme reads on its own background (at least 4.5:1)", () => {
  for (const s of CODE_COLOURS.slice(1)) {
    for (const [what, colour] of [["text", s.text], ...CODE_KINDS.map((k) => [k, s.colours[k]])]) {
      const ratio = contrast(colour, s.bg);
      assert.ok(ratio >= 4.5, `${s.label} ${what} ${colour} on ${s.bg} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("the app's own code colours read on the page and in a code box, light and dark (tokens.css)", () => {
  const css = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  const dark = css.indexOf("prefers-color-scheme: dark");
  const value = (part, name) => part.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))?.[1];
  for (const part of [css.slice(0, dark), css.slice(dark)]) {
    for (const bg of ["--bg", "--code-bg"]) {
      for (const k of ["text", ...CODE_TOKENS.map((t) => `syn-${t}`)]) {
        const fg = value(part, `--${k}`), back = value(part, bg);
        assert.ok(fg && back, `tokens.css has --${k} and ${bg}`);
        assert.ok(contrast(fg, back) >= 4.5, `--${k} ${fg} on ${bg} ${back}: ${contrast(fg, back).toFixed(2)}:1`);
      }
    }
  }
});

test("in a code file with a scheme on, every colour the editor can give code comes from the scheme and reads on its box", () => {
  const css = readFileSync(new URL("../src/styles/editor.css", import.meta.url), "utf8");
  const used = highlight.specs.map((spec) => spec.color?.match(/^var\((--[a-z-]+)/)?.[1]).filter(Boolean);
  assert.ok(used.length >= 10, "the editor's colours are found");
  const rule = css.match(/html\.code-scheme :is\(\.doc\.code-file \.cm-editor, \.cm-code-line\) \{([^}]*)\}/)?.[1];
  assert.ok(rule, "editor.css has the code-scheme rule for a code file and a note's code block");
  for (const name of new Set(used)) {
    const to = rule.match(new RegExp(`${name}:\\s*var\\((--code-[a-z-]+)\\)`))?.[1];
    assert.ok(to, `${name} (used in src/editor.js) is given a scheme colour in a code file`);
    const kind = to.replace(/^--code-/, "");
    assert.ok(kind === "box-text" || CODE_KINDS.includes(kind), `${name} maps to ${to}, a colour every scheme has`);
    for (const s of CODE_COLOURS.slice(1)) {
      const colour = kind === "box-text" ? s.text : s.colours[kind];
      assert.ok(contrast(colour, s.bg) >= 4.5, `${s.label}: ${name} ${colour} on ${s.bg}`);
    }
  }
  for (const part of ["caret-color: var(--code-box-text)", "border-left-color: var(--code-box-text)", "outline-color: var(--code-link)"]) {
    assert.ok(css.includes(part), `a code file's ${part.split(":")[0]} follows the scheme`);
  }
});

test("a saved choice that isn't known is the app's own", () => {
  for (const v of [undefined, null, "", "Monokai", "solarized", 3, {}, "__proto__", "constructor"]) {
    assert.equal(codeColoursId(v), "app", String(v));
  }
  assert.equal(codeColoursId("monokai"), "monokai");
  assert.equal(codeScheme("nope").id, "app");
});

test("a scheme's custom properties: background, text and one per kind of code; none for the app's own", () => {
  assert.deepEqual(codeColourProps("app"), {});
  assert.deepEqual(codeColourProps("unknown"), {});
  const p = codeColourProps("monokai");
  assert.deepEqual(Object.keys(p).sort(), [...CODE_COLOUR_PROPS].sort());
  assert.equal(p["--code-box-bg"], "#272822");
  assert.equal(p["--code-box-text"], "#f8f8f2");
  assert.equal(p["--code-string"], "#e6db74");
});

/** Enough of an element for applyCodeColours: its style, classes and data. */
function fakeRoot() {
  const props = new Map(), classes = new Set();
  return {
    props, classes, dataset: {},
    style: { setProperty: (k, v) => props.set(k, v), removeProperty: (k) => props.delete(k) },
    classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
  };
}

test("putting a scheme on the page sets its colours, and the app's own takes them all off again", () => {
  const root = fakeRoot();
  root.props.set("--read-font", "serif"); // another setting's property stays
  assert.equal(applyCodeColours(root, "dracula"), "dracula");
  assert.equal(root.props.get("--code-box-bg"), "#282a36");
  assert.equal(root.props.get("--code-keyword"), "#ff79c6");
  assert.ok(root.classes.has("code-scheme"));
  assert.equal(root.dataset.codeColours, "dracula");

  applyCodeColours(root, "github-light");
  assert.equal(root.props.get("--code-box-bg"), "#ffffff");
  assert.equal(root.props.get("--code-keyword"), "#cf222e");

  assert.equal(applyCodeColours(root, "no such scheme"), "app");
  assert.deepEqual([...root.props.keys()], ["--read-font"]);
  assert.equal(root.classes.size, 0);
  assert.equal(root.dataset.codeColours, "app");
});

test("the reading view has a colour for every kind of code, the page's own three among them read in a code box", () => {
  const css = readFileSync(new URL("../src/styles/preview.css", import.meta.url), "utf8");
  const tokens = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
  const dark = tokens.indexOf("prefers-color-scheme: dark");
  const value = (part, name) => part.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))?.[1];
  for (const kind of CODE_KINDS) {
    const own = css.match(new RegExp(`:is\\(\\.preview pre, \\.code-sample\\) \\.code-${kind} \\{ color: var\\(--code-${kind}, var\\((--[a-z-]+)\\)\\)`))?.[1];
    assert.ok(own, `${kind} has a colour in preview.css`);
    for (const part of [tokens.slice(0, dark), tokens.slice(dark)]) {
      const ratio = contrast(value(part, own), value(part, "--code-bg"));
      assert.ok(ratio >= 4.5, `${own} on --code-bg: ${ratio.toFixed(2)}:1`);
    }
    assert.ok(css.slice(css.indexOf("#print-note {")).includes(`--code-${kind}: initial`), `paper leaves out a scheme's ${kind}`);
  }
});
