import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { APP_COLOURS, appScheme, appColoursKey, appColoursFor, keepAppColours, applyAppColours, pageIsDark } from "../src/app-colours.js";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const values = (block) => Object.fromEntries([...block.matchAll(/^\s*(--[\w-]+|color-scheme):\s*([^;]+);/gm)].map((m) => [m[1], m[2]]));
const tokens = read("src/styles/tokens.css"), css = read("src/styles/schemes.css");
const night = tokens.indexOf("@media (prefers-color-scheme: dark)");
const ownDark = values(tokens.slice(night));
const schemes = APP_COLOURS.slice(1);
const block = (id) => values(css.match(new RegExp(`:root\\[data-app-colours="${id}"\\] \\{([^}]*)\\}`))?.[1] ?? "");

// A colour as [r, g, b, a]; one put over another; WCAG 2 contrast.
const colour = (c) => (c[0] === "#" ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(1) : c.match(/[\d.]+/g).map(Number));
const over = (top, under) => { const t = colour(top), u = Array.isArray(under) ? under : colour(under); return [0, 1, 2].map((i) => t[i] * t[3] + u[i] * (1 - t[3])).concat(1); };
const channel = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test("the app's own colours come first; a few dark and a few light schemes, each in schemes.css once", () => {
  assert.deepEqual(APP_COLOURS[0], { id: "app", label: "The app's own" });
  assert.ok(schemes.filter((s) => s.dark).length >= 3 && schemes.filter((s) => s.dark === false).length >= 3);
  assert.deepEqual([...css.matchAll(/data-app-colours="([\w-]+)"/g)].map((m) => m[1]), schemes.map((s) => s.id));
  assert.equal(new Set(schemes.map((s) => s.label)).size, schemes.length);
});

test("every scheme gives every colour that light and dark differ in, and nothing else", () => {
  for (const s of schemes) {
    const b = block(s.id);
    assert.deepEqual(Object.keys(b).sort(), Object.keys(ownDark).sort(), s.id);
    assert.equal(b["color-scheme"], s.dark ? "dark" : "light");
    assert.equal(luminance(colour(b["--bg"])) < 0.2, s.dark, `${s.id}: "dark" says how the page looks`);
    assert.equal(s.bar, b[s.dark ? "--bg-side" : "--bg"], `${s.id}: a phone's top bar`);
  }
});

test("text is at least 4.5:1 on the backgrounds it stands on, in every scheme", () => {
  for (const s of schemes) {
    const b = block(s.id), low = [];
    const reads = (fg, back, what) => { const r = contrast(colour(b[fg]), Array.isArray(back) ? back : colour(back)); if (r < 4.5) low.push(`${fg} on ${what}: ${r.toFixed(2)}`); };
    const pages = ["--bg", "--bg-side", "--bg-soft", "--bg-raise"];
    for (const p of pages) {
      for (const fg of ["--text", "--text-2", "--muted", "--accent", "--accent-hover", "--link", "--danger", "--warn", "--ok", "--star", "--code"]) reads(fg, b[p], p);
      for (const fg of ["--text", "--text-2", "--accent", "--danger"]) reads(fg, over(b["--bg-hover"], b[p]), `${p} under the pointer`);
      for (const fg of ["--text", "--text-2", "--accent", "--link", "--danger"]) reads(fg, over(b["--accent-soft"], b[p]), `--accent-soft on ${p}`);
      reads("--danger", over(b["--danger-soft"], b[p]), `--danger-soft on ${p}`);
      reads("--text", over(b["--selection"], b[p]), `a selection on ${p}`);
    }
    for (const p of ["--bg", "--bg-side"]) { reads("--muted", over(b["--bg-hover"], b[p]), `${p} under the pointer`); reads("--muted", over(b["--accent-soft"], b[p]), `--accent-soft on ${p}`); }
    for (const fg of ["--text", "--text-2", "--muted", "--warn"]) reads(fg, b["--warn-soft"], "--warn-soft");
    for (const kind of ["keyword", "string", "number", "comment", "property", "type", "function"]) for (const p of ["--bg", "--code-bg"]) reads(`--syn-${kind}`, b[p], p);
    reads("--accent-text", b["--accent-fill"], "--accent-fill"); reads("--accent-text", b["--accent-fill-hover"], "--accent-fill-hover");
    reads("--text", b["--bg-chosen"], "--bg-chosen"); reads("--toast-text", b["--toast-bg"], "--toast-bg");
    assert.deepEqual(low, [], s.label);
    assert.ok(contrast(colour(b["--text-2"]), colour(b["--bg"])) > contrast(colour(b["--muted"]), colour(b["--bg"])) * 1.15, `${s.label}: quiet text stays quieter`);
  }
});

test("schemes are for the screen only, and paper sets the callouts' light values", () => {
  assert.equal(css.replace(/\/\*[\s\S]*?\*\//g, "").trim().indexOf("@media screen {"), 0);
  assert.equal(read("src/print.css").split("--callout-text-filter: none;").length, 3, "for the printer and for a PDF");
});

const box = () => { const map = new Map(); return { get: (k) => map.get(k), set: (k, v) => (map.set(k, v), true), map }; };
test("each person keeps their own scheme; anything unknown is the app's own", () => {
  const s = box();
  assert.equal(appColoursFor("", s), "app");
  assert.ok(keepAppColours("Ann-Example", "nord", s) && keepAppColours("", "paper", s));
  assert.equal(appColoursFor("ann-example", s), "nord"); assert.equal(appColoursFor(null, s), "paper"); assert.equal(appColoursFor("ben-example", s), "app");
  assert.deepEqual([...s.map.keys()], ["appColours:ann-example", "appColours"]);
  for (const odd of [undefined, null, 7, {}, "no-such", "__proto__"]) assert.equal(appScheme(odd).id, "app");
  assert.equal(appColoursKey("  "), "appColours");
});

const page = () => {
  const metas = ["#ffffff", "#13162a"].map((c) => ({ c, dataset: {}, getAttribute() { return this.c; }, setAttribute(_, v) { this.c = v; } }));
  return { documentElement: { dataset: {} }, querySelectorAll: () => metas, metas };
};
test("a scheme goes on the page with the phone's bar, and off again; dark follows it, else the device", () => {
  const doc = page(), device = (dark) => () => ({ matches: dark });
  assert.equal(pageIsDark(doc, device(true)), true); assert.equal(pageIsDark(doc, device(false)), false);
  assert.equal(applyAppColours("nord", doc), true); assert.equal(applyAppColours("nord", doc), false);
  assert.equal(doc.documentElement.dataset.appColours, "nord"); assert.deepEqual(doc.metas.map((m) => m.c), ["#292e39", "#292e39"]);
  assert.equal(pageIsDark(doc, device(false)), true);
  applyAppColours("paper", doc); assert.equal(pageIsDark(doc, device(true)), false);
  applyAppColours("app", doc);
  assert.equal("appColours" in doc.documentElement.dataset, false); assert.deepEqual(doc.metas.map((m) => m.c), ["#ffffff", "#13162a"]);
});

test("the early script puts on what the app would, before the page is drawn", () => {
  const html = read("index.html"), code = read("src/early-colours.js");
  assert.ok(html.indexOf('<script src="src/early-colours.js"></script>') > 0 && html.indexOf("early-colours.js") < html.indexOf("<body>"));
  const run = (kept) => {
    const document = { documentElement: { dataset: {} } };
    new Function("localStorage", "document", code)({ getItem: (k) => (k in kept ? kept[k] : null) }, document);
    return document.documentElement.dataset.appColours;
  };
  const key = (login) => `commonplace:${appColoursKey(login)}`, user = { "commonplace:user": '{"login":"Ann-Example"}' };
  assert.equal(run({ [key("")]: '"nord"' }), "nord"); assert.equal(run({ ...user, [key("")]: '"nord"' }), undefined);
  assert.equal(run({ ...user, [key("Ann-Example")]: '"paper"' }), "paper");
  for (const odd of ['"app"', "{", "7", "null"]) assert.equal(run({ [key("")]: odd }), undefined, odd);
});
