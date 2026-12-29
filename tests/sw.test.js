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

test("every picture the app's code names is cached", () => {
  // The fetch handler keeps what it once served, so a missing one shows only on a first visit that goes offline.
  const named = readdirSync(new URL("src/", root), { recursive: true }).filter((f) => f.endsWith(".js"))
    .flatMap((f) => [...readFileSync(new URL(`src/${f.replaceAll("\\", "/")}`, root), "utf8").matchAll(/["'`](icons\/[\w./-]+\.\w+)["'`]/g)].map((m) => m[1]));
  assert.ok(named.includes("icons/cabin.png"));
  for (const f of named) assert.ok(shell.includes(f), `${f} is missing from SHELL in sw.js`);
});

test("every ready-made banner is cached, with its list", () => {
  const files = readdirSync(new URL("icons/banners/", root));
  assert.ok(files.includes("banners.json"));
  for (const f of files) assert.ok(shell.includes(`icons/banners/${f}`), `icons/banners/${f} is missing from SHELL in sw.js`);
});

test("VERSION is the placeholder the Pages workflow stamps", () => {
  const found = sw.match(/^const VERSION = "([^"]*)";$/gm) || [];
  assert.equal(found.length, 1, "exactly one VERSION line, in the form the workflow's sed matches");
  assert.equal(found[0], 'const VERSION = "commonplace-local";', "don't raise VERSION by hand: the deploy sets it");
  assert.ok(pages.includes('s/^const VERSION = \\"[^\\"]*\\";$/const VERSION = \\"$v\\";/'), "the workflow still stamps it");
});

test("the Pages workflow builds the code graph apart from the site and deploy jobs", () => {
  const beforeJobs = pages.split(/^jobs:$/m)[0];
  const topPerms = /^permissions:\n((?:  .+\n)+)/m.exec(beforeJobs)?.[1] ?? "";
  assert.match(topPerms, /^  contents: read$/m, "top-level permissions are read-only");
  assert.doesNotMatch(topPerms, /pages:|id-token:/, "no deploy permissions at the top level");

  const jobBodies = new Map();
  const jobsSrc = pages.split(/^jobs:$/m)[1];
  const matches = [...jobsSrc.matchAll(/^  ([a-z-]+):\n/gm)];
  for (let i = 0; i < matches.length; i++) {
    jobBodies.set(matches[i][1], jobsSrc.slice(matches[i].index, matches[i + 1]?.index ?? jobsSrc.length));
  }
  assert.deepEqual([...jobBodies.keys()], ["graph", "build", "deploy"]);

  const graph = jobBodies.get("graph"), build = jobBodies.get("build"), deploy = jobBodies.get("deploy");
  assert.match(graph, /pip install --quiet graphifyy==/, "the graph job installs graphify");
  assert.match(graph, /uses: actions\/upload-artifact@v4/, "the graph job passes its output as an artifact");
  assert.match(graph, /name: code-graph/, "the graph job's artifact is pinned to one name");
  assert.match(graph, /if-no-files-found: error/, "a graphless run fails the graph job");
  assert.match(graph, /retention-days: 1/, "the graph artifact is short-lived");
  assert.match(graph, /permissions:\n      contents: read\n/, "the graph job is read-only");
  assert.doesNotMatch(graph, /^      [a-z-]+: write/m, "the graph job holds no write grant of any kind");

  assert.doesNotMatch(build, /graphifyy|pip\d*\s+install|setup-python|^\s*graphify\s+/m, "the site job never installs or runs the outside graph package");
  assert.match(build, /needs: graph\n\s+if: \$\{\{ !cancelled\(\) &&/, "the site still builds when the graph job fails");
  assert.match(build, /uses: actions\/download-artifact@v4\n\s+if: \$\{\{ needs\.graph\.result == 'success' \}\}/, "the graph artifact is only fetched on success");
  assert.match(build, /name: code-graph/, "the site job fetches the graph job's artifact by name");
  assert.match(build, /cp -L "\$from\/graph\.html" "\$from\/graph\.json" "\$from\/GRAPH_REPORT\.md" "\$to\/"/, "only the three published graph files enter the site");
  assert.match(build, /if \[ "\$d" = dev \]; then to="site\/dev\/graphify-out"; else to="site\/graphify-out"; fi/, "the dev preview and the main site each get their graph");
  assert.match(build, /permissions:\n      contents: read\n/, "the site job is read-only");
  assert.doesNotMatch(build, /^      [a-z-]+: write/m, "the site job holds no write grant of any kind");

  assert.match(deploy, /needs: build/, "deploy runs after the site is uploaded");
  assert.match(deploy, /permissions:\n      pages: write\n      id-token: write\n/, "only deploy holds the Pages and OIDC permissions");
  assert.equal(pages.match(/id-token: write/g)?.length, 1, "id-token: write appears only on deploy");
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
