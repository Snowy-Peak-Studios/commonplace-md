import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { BLOCKS, BLOCK_FOR_FENCE, BLOCK_CLASSES, BLOCK_STYLESHEETS } from "../src/blocks/index.js";
import { INSERTS } from "../src/inserts.js";
import { createMarkdown, renderNote } from "../src/markdown.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const env = { resolve: () => null, href: (p) => `#${p}`, fromPath: "Note.md", depth: 0 };

test("every block module in src/blocks/ is in the registry, once, on a line of its own", () => {
  const index = read("src/blocks/index.js");
  const modules = readdirSync(new URL("../src/blocks/", import.meta.url)).filter((f) => f.endsWith(".js") && f !== "index.js");
  for (const file of modules) {
    const imported = index.match(new RegExp(`^import (\\w+) from "\\./${file.replace(".", "\\.")}";$`, "m"));
    assert.ok(imported, `${file} is imported in src/blocks/index.js`);
    assert.match(index, new RegExp(`^  ${imported[1]},$`, "m"), `${file} is listed in BLOCKS on a line of its own`);
  }
  assert.equal(BLOCKS.length, modules.length);
});

test("each block says its fences, its class, its Insert entries and how it fills", () => {
  const fences = BLOCKS.flatMap((b) => b.fences);
  assert.equal(new Set(fences).size, fences.length, "no fence belongs to two blocks");
  for (const block of BLOCKS) {
    assert.ok(block.fences.length && block.className, block.fences.join(","));
    assert.equal(typeof block.fill, "function", `${block.fences[0]} fills its boxes`);
    for (const entry of block.inserts ?? []) assert.ok(INSERTS.includes(entry), `${entry.id} is in the Insert menu`);
    for (const fence of block.fences) assert.equal(BLOCK_FOR_FENCE.get(fence), block);
  }
  assert.ok(BLOCK_CLASSES.length >= BLOCKS.length);
});

test("every block's fence becomes its placeholder, with its code", () => {
  const md = createMarkdown();
  for (const block of BLOCKS) {
    for (const fence of block.fences) {
      const { html } = renderNote(md, "```" + fence + "\nsome: option\n```\n", env);
      assert.ok(html.includes(`class="${block.className}"`), `${fence} renders its placeholder: ${html.slice(0, 80)}`);
    }
  }
});

test("the app's other files don't name the blocks: adding a block leaves them alone", () => {
  const app = read("src/app.js"), markdown = read("src/markdown.js"), inserts = read("src/inserts.js");
  for (const block of BLOCKS) {
    assert.ok(!app.includes(`.${block.className}"`) && !app.includes(`.${block.className},`), `src/app.js doesn't look for .${block.className}`);
    assert.ok(!markdown.includes(`class="${block.className}`), `src/markdown.js doesn't write .${block.className}`);
    for (const fence of block.fences) {
      assert.ok(!markdown.includes(`lang === "${fence}"`), `src/markdown.js doesn't test for ${fence}`);
      assert.ok(!inserts.includes(`id: "${fence}"`), `src/inserts.js doesn't list ${fence} itself`);
    }
  }
});

test("a block's own stylesheet sits beside it, is named by that block alone and is cached by sw.js", () => {
  const sheets = readdirSync(new URL("../src/blocks/", import.meta.url)).filter((f) => f.endsWith(".css")).sort();
  const named = BLOCKS.filter((b) => b.css).map((b) => b.css);
  assert.deepEqual([...named].sort(), sheets, "every stylesheet in src/blocks/ is one block's css, and every css named is there");
  assert.equal(new Set(named).size, named.length, "no stylesheet belongs to two blocks");
  assert.deepEqual(BLOCK_STYLESHEETS, named.map((f) => `src/blocks/${f}`));
  const sw = read("sw.js"), app = read("src/app.js"), html = read("index.html");
  assert.ok(app.includes(`link[href="src/print.css"]`), "src/app.js links them after the shared ones, before src/print.css");
  for (const f of named) {
    assert.ok(sw.includes(`  "src/blocks/${f}",\n`), `sw.js caches src/blocks/${f}`);
    assert.ok(!app.includes(f) && !html.includes(`src/blocks/${f}`), `src/app.js and index.html don't name ${f}`);
  }
});

test("the shared stylesheets fold blocks without naming them, so a new block leaves them alone", () => {
  const shared = readdirSync(new URL("../src/styles/", import.meta.url)).map((f) => read(`src/styles/${f}`)).join("\n");
  const folding = shared.split("\n").filter((line) => line.includes(".folded"));
  assert.ok(folding.length, "the fold rules are there");
  for (const c of BLOCK_CLASSES) {
    for (const line of folding) assert.ok(!new RegExp(`\\.${c}(?![\\w-])`).test(line), `the fold rule doesn't name .${c}: ${line}`);
  }
});

test("index.html links each shared stylesheet in src/styles/ once, phone.css last, before src/print.css", () => {
  const html = read("index.html"), sw = read("sw.js");
  const files = readdirSync(new URL("../src/styles/", import.meta.url)).filter((f) => f.endsWith(".css")).sort();
  const linked = [...html.matchAll(/<link rel="stylesheet" href="src\/styles\/([\w-]+\.css)">/g)].map((m) => m[1]);
  assert.deepEqual([...linked].sort(), files, "every file in src/styles/ is linked, once");
  assert.equal(linked.at(-1), "phone.css", "the phone overrides come after every area");
  assert.ok(html.lastIndexOf("src/styles/") < html.indexOf('href="src/print.css"'), "src/print.css comes after them");
  assert.ok(!html.includes("src/styles.css"));
  for (const f of files) assert.ok(sw.includes(`  "src/styles/${f}",\n`), `sw.js caches src/styles/${f}`);
});

test("a block whose placeholder fails shows a short message and its code, and the rest of the note renders", () => {
  const block = BLOCK_FOR_FENCE.get("occupied"), { placeholder } = block, { error } = console;
  const logged = [];
  block.placeholder = () => { throw new Error("broken"); };
  console.error = (e) => logged.push(e.message);
  try {
    const { html } = renderNote(createMarkdown(), "Before\n\n```occupied\nshow: conflicts\n```\n\nAfter\n", env);
    assert.match(html, /Before[\s\S]*This occupied block couldn't be shown\.[\s\S]*<code[^>]*>show: conflicts\n<\/code>[\s\S]*After/);
    assert.deepEqual(logged, ["broken"]);
  } finally {
    if (placeholder) block.placeholder = placeholder; else delete block.placeholder;
    console.error = error;
  }
});

test("each block draws its elements one by one with ctx.eachBlock, so one that fails doesn't stop the others", () => {
  for (const file of readdirSync(new URL("../src/blocks/", import.meta.url)).filter((f) => f.endsWith(".js") && f !== "index.js")) {
    assert.match(read(`src/blocks/${file}`), /\.eachBlock\(/, `${file} uses eachBlock`);
  }
});

test("a block's line shown while it loads is marked, so a PDF export waits for it", () => {
  const files = [...readdirSync(new URL("../src/blocks/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => `blocks/${f}`), "app.js"];
  let seen = 0;
  for (const file of files) {
    for (const [line] of readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8").matchAll(/^.*h\("(?:p|li|span)", \{[^}]*class: "[\w-]*muted"[^}]*\}, "(?:Looking|Loading|Reading)[^"]*…"\).*$/gm)) {
      seen++;
      assert.match(line, /"data-waits": true/, `${file}: ${line.trim()}`);
    }
  }
  assert.ok(seen >= 13, `found ${seen}`);
});
