import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const root = new URL("../", import.meta.url);
const sw = readFileSync(new URL("sw.js", root), "utf8");
const html = readFileSync(new URL("index.html", root), "utf8");
const pages = readFileSync(new URL(".github/workflows/pages.yml", root), "utf8");

const block = sw.match(/^const SHELL = \[\n([\s\S]*?)\n\];$/m);
const lines = block ? block[1].split("\n") : [];
const shell = lines.map((l) => JSON.parse(l.trim().replace(/,$/, "")));

test("SHELL has one file per line, sorted after ./", () => {
  assert.ok(block, "sw.js has a SHELL list, one entry per line");
  for (const l of lines) assert.match(l, /^  "[^"]+",$/, `one file per line: ${l}`);
  assert.equal(shell[0], "./");
  const rest = shell.slice(1);
  assert.deepEqual(rest, [...rest].sort(), "sorted, so new files land on lines of their own");
  assert.equal(new Set(shell).size, shell.length, "no file twice");
});

test("every file SHELL names exists", () => {
  for (const f of shell.slice(1)) assert.ok(existsSync(new URL(f, root)), `${f} is in SHELL but not in the repo`);
});

test("every app file in src/ and every local file index.html names is cached", () => {
  const src = readdirSync(new URL("src/", root), { recursive: true }).map((f) => `src/${f.replaceAll("\\", "/")}`)
    .filter((f) => /\.(js|css)$/.test(f));
  const page = [...html.matchAll(/(?:href|src)="([^"#:]+)"/g)].map((m) => m[1]);
  for (const f of [...src, ...page]) assert.ok(shell.includes(f), `${f} is missing from SHELL in sw.js`);
});

test("VERSION is the placeholder the Pages workflow stamps", () => {
  const found = sw.match(/^const VERSION = "([^"]*)";$/gm) || [];
  assert.equal(found.length, 1, "exactly one VERSION line, in the form the workflow's sed matches");
  assert.equal(found[0], 'const VERSION = "commonplace-local";', "don't raise VERSION by hand: the deploy sets it");
  assert.ok(pages.includes('s/^const VERSION = \\"[^\\"]*\\";$/const VERSION = \\"$v\\";/'), "the workflow still stamps it");
});

test("the service worker never takes app files from the browser's HTTP cache", () => {
  // An old file from the HTTP cache beside a new one (old vendor.js, new editor.js) stops the app after a deploy.
  assert.match(sw, /c\.addAll\(SHELL\.map\(\(f\) => new Request\(f, \{ cache: "reload" \}\)\)\)/, "install fills the cache from the server");
  assert.match(sw, /fetch\(new Request\(e\.request, \{ cache: "no-cache" \}\)\)/, "each fetch asks the server");
  assert.doesNotMatch(sw, /fetch\(e\.request\)/, "no fetch that may answer from the HTTP cache");
});

test("every file a stylesheet loads (fonts) is cached", () => {
  // A font left out of SHELL would show only with a connection; the app's name would fall back offline.
  const dir = new URL("src/styles/", root);
  for (const f of readdirSync(dir)) {
    const css = readFileSync(new URL(f, dir), "utf8");
    for (const [, url] of css.matchAll(/url\("([^"]+)"\)/g)) {
      const path = new URL(url, new URL(f, dir)).href.slice(root.href.length);
      assert.ok(existsSync(new URL(path, root)), `${f} loads ${url}, which isn't in the repo`);
      assert.ok(shell.includes(path), `${path} (loaded by ${f}) is missing from SHELL in sw.js`);
    }
  }
});
