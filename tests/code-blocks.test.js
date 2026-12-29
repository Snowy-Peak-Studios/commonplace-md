import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState, syntaxTree, highlightTree } from "../vendor/vendor.js";
import { CODE_KINDS } from "../src/code-colours.js";
import { BLOCKS } from "../src/blocks/index.js";
import { NOTE_SECTIONS } from "../src/vault.js";
import { codeBlocks, codeParts, fenceCodeLanguage, highlight, noteCode, noteLanguage, BLOCK_TIME, EDIT_TIME, MAX_COLOURED, MAX_LINE, MAX_PARTS } from "../src/editor.js";

const kinds = (text, info) => codeParts(text, fenceCodeLanguage(info)).map((p) => [text.slice(p.from, p.to), p.cls.replace("code-", "")]);
const stateOf = (doc) => EditorState.create({ doc, extensions: [noteLanguage()] });

test("a fence's language is found by its short and its full name, in any case, with anything after it", () => {
  for (const [a, b] of [["js", "javascript"], ["ts", "typescript"], ["py", "Python"], ["sh", "bash title=x"], ["cs", "C#"], ["cpp", "c++"], ["ps1", "powershell"], ["js", "js{1,3}"], ["dockerfile", "docker"]]) {
    assert.ok(fenceCodeLanguage(a), a);
    assert.equal(fenceCodeLanguage(a), fenceCodeLanguage(b), `${a} and ${b}`);
  }
  for (const none of ["", " ", null, undefined, "text", "plain", "no-such-language", "constructor", "__proto__", "{.js}"]) assert.equal(fenceCodeLanguage(none), null, String(none));
});

test("none of the app's own blocks is taken for code", () => {
  for (const name of [...BLOCKS.flatMap((b) => b.fences), ...Object.keys(NOTE_SECTIONS), "mermaid"]) assert.equal(fenceCodeLanguage(name), null, name);
});

test("code is coloured by its language: words, texts, numbers and comments", () => {
  const js = kinds("const a = 'x'; // note\nrun(12);\n", "js");
  for (const part of [["const", "keyword"], ["'x'", "string"], ["// note", "comment"], ["run", "function"], ["12", "number"]]) assert.ok(js.some((p) => p[0] === part[0] && p[1] === part[1]), `${part}: ${JSON.stringify(js)}`);
  assert.ok(kinds("def f():\n  return 1 # one\n", "python").some(([t, k]) => t === "# one" && k === "comment"));
  assert.ok(kinds('echo "hi" # say\n', "bash").some(([t, k]) => t === '"hi"' && k === "string"), "an older mode too");
  assert.ok(kinds('{"a": 1}', "json").some(([t, k]) => t === '"a"' && k === "property"));
});

test("the coloured parts come in order, never overlap and have a known kind", () => {
  const text = "<p class=\"a\">x</p>\n<script>let a = `b${1}`;</script>\n<style>a { color: red }</style>\n";
  for (const info of ["html", "js", "css", "xml", "yaml", "toml", "sql", "diff", "go", "rust", "ruby", "java", "kotlin", "c", "lua", "powershell", "docker", "ini"]) {
    let at = 0;
    for (const { from, to, cls } of codeParts(text, fenceCodeLanguage(info))) {
      assert.ok(from >= at && to > from && to <= text.length, `${info} ${from}-${to}`);
      at = to;
      for (const c of cls.split(" ")) assert.ok(CODE_KINDS.includes(c.replace("code-", "")), `${info}: ${cls}`);
    }
  }
});

test("outside code, a part of a note with more than one colour takes the same one as ever", (t) => {
  t.mock.method(Date, "now", () => 0); // the reader stops early when its time is up, on a busy computer: here no time goes by
  const doc = "- item `code` [link](http://x \"t\")\n1. one\n\n[a `mono` b](http://u)\n\n> quote [inner](http://q)\n\n- a\n  > listed\n\n![[Embed]]\n";
  // The last rule in the style sheet wins, as in the browser.
  const rules = [...highlight.module.rules.join("\n").matchAll(/\.([^\s{]+)\s*\{([^}]*)\}/g)].map((m) => [m[1], /color: var\((--[a-z-]+)/.exec(m[2])?.[1]]);
  const seen = Array(doc.length).fill(null);
  highlightTree(syntaxTree(stateOf(doc)), highlight, (from, to, classes) => {
    const last = rules.filter(([name, colour]) => colour && classes.split(" ").includes(name)).at(-1)?.[1];
    for (let i = from; i < to; i++) seen[i] = last ?? null;
  });
  const at = (text, skip = 0) => seen[doc.indexOf(text) + skip];
  const link = "--syn-link", meta = "--syn-meta", mono = "--syn-mono", string = "--syn-string";
  for (const [what, got, wanted] of [["a list's dash", at("- item"), link], ["a list's number", at("1. one"), link], ["a backtick in a list", at("`code`"), link],
    ["a link's bracket", at("[a `mono`"), meta], ["a link's end", at("](http://u"), meta], ["a link's words", at("a `mono`"), link], ["code in a link", at("mono"), mono],
    ["a link's title", at('"t"'), string], ["a quote", at("quote"), meta], ["a link in a quote", at("inner"), meta], ["a quote in a list", at("listed"), link], ["an embed's bracket", at("![[Embed"), meta]]) assert.equal(got, wanted, what);
});

test("no language, or a huge block, stays plain", () => {
  assert.deepEqual(codeParts("const a = 1;", null), []);
  assert.deepEqual(codeParts("1;".repeat(MAX_COLOURED / 2 + 1), fenceCodeLanguage("js")), []);
});

const HOSTILE = [["js", "${"], ["js", "`${"], ["js", "/*"], ["html", "a<"], ["html", "<a "], ["jsx", "<"], ["yaml", "? "], ["python", "/*"], ["xml", "<a>"],
  ["c", "a"], ["cpp", "a"], ["ps1", "@"]];

test("code made to take the reader very long is given up in time, and stays plain", () => {
  for (const [info, piece] of HOSTILE) {
    const start = performance.now();
    codeParts(piece.repeat(MAX_COLOURED / piece.length), fenceCodeLanguage(info));
    const took = performance.now() - start;
    assert.ok(took < BLOCK_TIME * 5, `${info} ${piece}: ${Math.round(took)} ms`);
  }
});

test("the older modes leave code with a very long line plain; other languages read it", () => {
  const long = `x = "${"a".repeat(MAX_LINE)}"\n`;
  assert.deepEqual(codeParts(long, fenceCodeLanguage("toml")), []);
  assert.ok(codeParts(long.slice(0, 40) + '"\n', fenceCodeLanguage("toml")).length);
  assert.ok(codeParts(`{"a": "${"a".repeat(MAX_LINE)}"}`, fenceCodeLanguage("json")).length, "JSON on one line");
});

test("code with very many coloured parts stays plain", () => {
  assert.deepEqual(codeParts("a\n".repeat(MAX_PARTS + 1), fenceCodeLanguage("toml")), []);
  assert.ok(codeParts("a\n".repeat(1000), fenceCodeLanguage("toml")).length);
});

test("the note editor opens with hostile code in a block, and reads it as plain text in time", () => {
  for (const [info, piece] of [...HOSTILE, ["kotlin", "/*"]]) {
    const text = piece.repeat(MAX_COLOURED / piece.length), doc = `# T\n\n${"```"}${info}\n${text}\n${"```"}\n`;
    let start = performance.now();
    stateOf(doc);
    assert.ok(performance.now() - start < 1000, `${info} ${piece}: the note opens in ${Math.round(performance.now() - start)} ms`);
    start = performance.now();
    const parse = noteCode(info).parser.startParse(text);
    let tree = null, longest = 0;
    while (!tree) { const t = performance.now(); tree = parse.advance(); longest = Math.max(longest, performance.now() - t); }
    assert.equal(tree.length, text.length, `${info} ${piece} is read to its end`);
    assert.ok(performance.now() - start < EDIT_TIME * 4, `${info} ${piece}: read in ${Math.round(performance.now() - start)} ms`);
    assert.ok(longest < EDIT_TIME, `${info} ${piece}: the longest step takes ${Math.round(longest)} ms`);
  }
});

test("raw HTML made to take the reader very long is read as plain text in time too, and the note after it as ever", () => {
  for (const piece of ["a<", "<a ", "<a>", "<!-", "<script>`${"]) {
    const text = `<div>\n${piece.repeat(MAX_COLOURED / piece.length)}\n</div>`, doc = `# T\n\n${text}\n\nEnd **bold**.\n`;
    let start = performance.now();
    stateOf(doc);
    assert.ok(performance.now() - start < 1000, `${piece}: the note opens in ${Math.round(performance.now() - start)} ms`);
    start = performance.now();
    const parse = noteLanguage()[0].language.parser.startParse(doc);
    let tree = null, longest = 0;
    while (!tree) { const t = performance.now(); tree = parse.advance(); longest = Math.max(longest, performance.now() - t); }
    assert.equal(tree.length, doc.length);
    assert.equal(tree.resolveInner(doc.indexOf("bold") + 1).name, "StrongEmphasis", `${piece}: the text after it is read`);
    assert.ok(performance.now() - start < EDIT_TIME * 4, `${piece}: read in ${Math.round(performance.now() - start)} ms`);
    assert.ok(longest < EDIT_TIME, `${piece}: the longest step takes ${Math.round(longest)} ms`);
  }
});

test("normal HTML in a note keeps its colours, as a block, inside a line and with a script", () => {
  const doc = '# T\n\n<div class="x">\n<b>Some</b>\n</div>\n\nA <kbd title="y">key</kbd>.\n\n<script>\nconst a = 1;\n</script>\n';
  const tree = noteLanguage()[0].language.parser.parse(doc), name = (text) => tree.resolveInner(doc.indexOf(text), 1).name;
  assert.deepEqual(["div", "class", '"x"', "b>Some", "kbd", "title", "const"].map(name), ["TagName", "AttributeName", "AttributeValue", "TagName", "TagName", "AttributeName", "const"]);
});

test("the note editor finds the blocks with a known language, their fences included", () => {
  const doc = "---\nid: 1\n---\n# T\n\n```js\nconst a = 1;\n```\n\n```\nplain\n```\n\n```subtasks\n```\n\n- in a list\n\n  ~~~py\n  x = 1\n  ~~~\n";
  assert.deepEqual(codeBlocks(stateOf(doc)).map((b) => doc.slice(b.from, b.to)), ["```js\nconst a = 1;\n```", "~~~py\n  x = 1\n  ~~~"]);
});

test("the note editor colours a block's code, and text outside it as before", () => {
  const doc = "A const here\n\n```js\nconst a = 1;\n```\n\n```nope\nconst b = 1;\n```\n", state = stateOf(doc), seen = [];
  highlightTree(syntaxTree(state), { style: (tags) => highlight.style(tags) }, (from, to) => seen.push([from, doc.slice(from, to)]));
  assert.ok(seen.some(([from, text]) => text === "const" && from === doc.indexOf("const a")));
  assert.ok(!seen.some(([from, text]) => text === "const" && from !== doc.indexOf("const a")));
});
