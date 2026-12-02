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
  for (const f of named) {
    assert.ok(sw.includes(`  "src/blocks/${f}",\n`), `sw.js caches src/blocks/${f}`);
    assert.ok(!app.includes(f) && !html.includes(f), `src/app.js and index.html don't name ${f}`);
  }
});

test("src/styles.css folds blocks without naming them, so a new block leaves it alone", () => {
  const folding = read("src/styles.css").split("\n").filter((line) => line.includes(".folded"));
  for (const c of BLOCK_CLASSES) {
    for (const line of folding) assert.ok(!new RegExp(`\\.${c}(?![\\w-])`).test(line), `the fold rule doesn't name .${c}: ${line}`);
  }
});
