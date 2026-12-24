import { test } from "node:test";
import assert from "node:assert/strict";
import { linkMover, relativePath } from "../src/move.js";
import { LinkIndex, pictureTarget } from "../src/vault.js";

/** The mover for `from` going to `to` in a vault with these files, and a check that no link leads elsewhere after it. */
function moving(files, from, to, folder = "") {
  const before = new LinkIndex(files), after = new LinkIndex(files.map((p) => (p === from ? to : p)));
  return linkMover({ from, to, before, after, folder });
}
const FILES = ["Home.md", "Notes/Plan.md", "Notes/Other.md", "Notes/pic one.png", "Archive/Old.md", "Archive/2026/Deep.md", "Pictures/Map (1).png"];

test("a note with no link to the moved one, or only by its name, keeps its text exactly", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/Plan.md");
  for (const text of ["", "# Hi\r\n\r\n[[Plan]] ![[Plan]] [[plan#Goals|the plan]]\r\n", "---\nparent: \"[[Plan]]\"\n---\n[web](https://example.com/Notes/Plan.md) [mail](mailto:a@example.com) [here](#plan)\n"])
    assert.deepEqual(move(text, "Home.md"), { text, links: 0 });
});

test("links by path follow the note: wikilinks, embeds, Markdown links, HTML, reference links and properties", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/2026/Plan.md");
  for (const [text, want] of [
    ["[[Notes/Plan]]", "[[Archive/2026/Plan]]"], ["![[notes/plan.md#Goals]]", "![[Archive/2026/Plan#Goals]]"],
    ["[[/Notes/Plan|the plan]]", "[[Archive/2026/Plan|the plan]]"], ["| [[Notes/Plan\\|plan]] |", "| [[Archive/2026/Plan\\|plan]] |"],
    ["[a](Notes/Plan.md)", "[a](Archive/2026/Plan.md)"], ["[a](/Notes/Plan.md#goals \"Title\")", "[a](/Archive/2026/Plan.md#goals \"Title\")"],
    ["[a](<Notes/Plan.md>)", "[a](<Archive/2026/Plan.md>)"], ["[plan]: Notes/Plan.md", "[plan]: Archive/2026/Plan.md"],
    ["<a href=\"Notes/Plan.md\">x</a>", "<a href=\"Archive/2026/Plan.md\">x</a>"],
    ["---\npart_of: '[[Notes/Plan]]'\n---\ntext", "---\npart_of: '[[Archive/2026/Plan]]'\n---\ntext"],
    ["one\r\n[a](Notes/Plan.md)\r\n", "one\r\n[a](Archive/2026/Plan.md)\r\n"],
    ["```comments\nSee [[Notes/Plan]]\n```", "```comments\nSee [[Archive/2026/Plan]]\n```"],
    ["```new-tasks\n- Do [[Notes/Plan]]\n```", "```new-tasks\n- Do [[Archive/2026/Plan]]\n```"],
  ]) assert.deepEqual(move(text, "Home.md"), { text: want, links: 1 }, text);
  // Code is left as it is, also on a line with a real link.
  assert.equal(move("`[[Notes/Plan]]` [[Notes/Plan]] ``a ` [[Notes/Plan]]``", "Home.md").text, "`[[Notes/Plan]]` [[Archive/2026/Plan]] ``a ` [[Notes/Plan]]``");
  const code = "```js\n[[Notes/Plan]]\n```\n";
  assert.equal(move(code, "Home.md").text, code);
});

test("the moved note's own relative links still lead to the same files", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/2026/Plan.md");
  const own = (text) => move(text, "Notes/Plan.md").text;
  assert.equal(own("[o](Other.md) ![p](pic%20one.png)"), "[o](../../Notes/Other.md) ![p](../../Notes/pic%20one.png)");
  assert.equal(own("![p](<pic one.png>)"), "![p](<../../Notes/pic one.png>)");
  assert.equal(own("[d](../Archive/2026/Deep.md?x#a) [old](../Archive/Old.md)"), "[d](Deep.md?x#a) [old](../Old.md)");
  assert.equal(own("![m](../Pictures/Map%20(1).png)"), "![m](../../Pictures/Map%20%281%29.png)");
  assert.equal(own("[![p](pic%20one.png)](Other.md)"), "[![p](../../Notes/pic%20one.png)](../../Notes/Other.md)");
  assert.equal(own("[gone](Not%20there.md) [dir](../Pictures/)"), "[gone](../../Notes/Not%20there.md) [dir](../../Pictures/)");
  const stays = "[me](Plan.md) [top](/Home.md) [here](#goals) [[Other]] ![[pic one.png]]";
  assert.equal(own(stays), stays);
  assert.equal(moving(FILES, "Notes/Plan.md", "Plan.md")("[o](Other.md) [h](../Home.md)", "Notes/Plan.md").text, "[o](Notes/Other.md) [h](Home.md)");
});

test("with two pages of one name, each link still leads to the page it did", () => {
  const files = ["Home.md", "A/Plan.md", "A/Near.md", "B/Plan.md", "B/Near.md", "C/X.md"];
  // B's Plan goes to C. A bare link in B meant that one; in C it now would too, where it meant A's.
  const move = moving(files, "B/Plan.md", "C/Plan.md");
  assert.equal(move("[[Plan]] ![[Plan]] [[Plan#G]]", "B/Near.md").text, "[[C/Plan|Plan]] ![[C/Plan]] [[C/Plan#G]]");
  assert.equal(move("| [[Plan]] |", "B/Near.md").text, "| [[C/Plan\\|Plan]] |");
  assert.equal(move("---\nparent: \"[[Plan]]\"\n---\n", "B/Near.md").text, "---\nparent: \"[[C/Plan]]\"\n---\n");
  assert.equal(move("[[Plan]]", "C/X.md").text, "[[A/Plan|Plan]]");
  assert.equal(move("[[Plan]]", "A/Near.md").text, "[[Plan]]");
  assert.equal(move("[[Near]]", "B/Plan.md").text, "[[B/Near|Near]]", "the note's own link too");
});

test("a folder name a link can't hold stops the move only when a wikilink needs it, and so does a quote in a property", () => {
  const odd = moving(FILES, "Notes/Plan.md", "C# notes/Plan.md");
  assert.equal(odd("[[Plan]] [a](Notes/Plan.md)", "Home.md").text, "[[Plan]] [a](C%23%20notes/Plan.md)");
  assert.throws(() => odd("[[Notes/Plan]]", "Home.md"), /can't hold the path C# notes\/Plan\.md/);
  const quote = moving(FILES, "Notes/Plan.md", "Ann's/Plan.md");
  assert.equal(quote("---\na: b\n---\n[[Notes/Plan]]", "Home.md").text, "---\na: b\n---\n[[Ann's/Plan]]");
  for (const line of ["a: '[[Notes/Plan]]'", "a: '\"see\" [[Notes/Plan]]'", "a: don't [[Notes/Plan]]"]) assert.throws(() => quote(`---\n${line}\n---\n`, "Home.md"), /has a quote/);
  assert.throws(() => moving(FILES, "Notes/Plan.md", "Y\nowner: me/Plan.md")("[[Notes/Plan]]", "Home.md"), /invisible/);
  assert.equal(relativePath("A/B.md", "a: b.md"), "../a: b.md");
  assert.equal(relativePath("B.md", "a: b.md"), "./a: b.md");
});

test("what an inbox has seen follows the note", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/Plan.md");
  const key = (p) => JSON.stringify([p, "Ann", ""]);
  const text = `---\ngithub: ann\nseen_mentions: ["Notes/Plan.md#0123abcd", "Home.md#0123abcd"]\nseen_assignments: ['${key("Notes/Plan.md")}']\n---\n# Inbox\n`;
  const next = move(text, "Home.md").text;
  assert.match(next, /Archive\/Plan\.md#0123abcd/);
  assert.match(next, /Home\.md#0123abcd/);
  assert.doesNotMatch(next, /Notes\/Plan/);
  assert.match(next, /# Inbox\n$/);
});

test("a picture in the moved note still shows, wherever the app found it", () => {
  const files = ["Notes/Plan.md", "Notes/pic.png", "Notes/song.mp3", "Attachments/x.png", "Far/one.png", "Archive/Old.md"];
  const from = "Notes/Plan.md", to = "Archive/2026/Plan.md", move = moving(files, from, to);
  const before = new LinkIndex(files), after = new LinkIndex(files.map((p) => (p === from ? to : p)));
  for (const src of ["pic.png", "song.mp3", "Attachments/x.png", "../Attachments/x.png", "one.png", "/Far/one.png"]) {
    const [, now] = /^!\[\]\((.*)\)$/.exec(move(`![](${src})`, from).text), page = pictureTarget(before, src, from);
    assert.ok(page, src);
    assert.equal(pictureTarget(after, now, to), page, `${src} became ${now}`);
  }
  assert.equal(move("![](gone.png) ![](Attachments/x.png)", from).text, "![](gone.png) ![](Attachments/x.png)", "one that isn't there, or is found from the top, stays");
});

test("text that only looks like a link stays, and so does code of every kind", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/2026/Plan.md");
  const own = "[^1]: See the source\n[TODO]: fix this\n[TODO]: later\n[x]: Other.md and more\n";
  assert.equal(move(own, "Notes/Plan.md").text, own);
  assert.equal(move("> [r]: Other.md 'The other'", "Notes/Plan.md").text, "> [r]: ../../Notes/Other.md 'The other'");
  const code = "> ```\n> [[Notes/Plan]]\n> ```\n> ";
  assert.equal(move(`${code}[[Notes/Plan]]`, "Home.md").text, `${code}[[Archive/2026/Plan]]`);
  const list = "> - ```\n>   [[Notes/Plan]]\n>   ```\n> ```one``` x\n> ";
  assert.equal(move(`${list}[[Notes/Plan]]`, "Home.md").text, `${list}[[Archive/2026/Plan]]`);
  const empty = "<a href=\"\">x</a> <img src=\"\"> [a](?q=1) [b](#x)";
  assert.equal(move(empty, "Notes/Plan.md").text, empty);
  assert.equal(move("\\`[[Notes/Plan]]\\`", "Home.md").text, "\\`[[Archive/2026/Plan]]\\`");
  const start = performance.now();
  move("[[".repeat(5000) + Array.from({ length: 300 }, (_, i) => "`".repeat(i + 1)).join(" "), "Home.md");
  assert.ok(performance.now() - start < 2000, "a hostile line doesn't hold the page up");
});

test("in a table without its outer bars, or in a callout, an added name keeps its cell whole; a private page's folder isn't told", () => {
  const files = ["A/Plan.md", "B/Plan.md", "B/Near.md", "C/X.md"], move = moving(files, "B/Plan.md", "C/Plan.md");
  assert.equal(move("> | a | [[Plan]] |", "B/Near.md").text, "> | a | [[C/Plan\\|Plan]] |");
  assert.equal(move("a | [[Plan]]", "B/Near.md").text, "a | [[C/Plan\\|Plan]]");
  const secret = moving(["Work/_local_only/Plan.md", "B/Plan.md", "C/X.md", "Work/Near.md"], "B/Plan.md", "Work/Plan.md");
  assert.doesNotMatch(secret("[[Plan]]", "Work/Near.md").text, /_local_only/);
});

test("in a vault that is a folder of its repo, links out of the folder follow", () => {
  const move = moving(FILES, "Notes/Plan.md", "Archive/2026/Plan.md", "docs/vault/");
  assert.equal(move("[code](../../../src/x.js) [o](Other.md)", "Notes/Plan.md").text, "[code](../../../../src/x.js) [o](../../Notes/Other.md)");
  assert.equal(move("![](../../../img/x.png)", "Notes/Plan.md").text, "![](../../../../img/x.png)");
});
