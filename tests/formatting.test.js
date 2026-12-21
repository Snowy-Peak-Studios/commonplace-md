import { test } from "node:test";
import assert from "node:assert/strict";
import { formattingChange, FORMAT_ACTIONS } from "../src/formatting.js";

function apply(text, from, to, action, options) {
  const c = formattingChange(text, from, to, action, options);
  assert.ok(c, action);
  const out = text.slice(0, c.from) + c.insert + text.slice(c.to);
  return { text: out, selected: out.slice(c.anchor, c.head), at: c.anchor, c };
}

test("inline formatting preserves selected words and surrounding whitespace", () => {
  assert.deepEqual(FORMAT_ACTIONS.map((a) => a.id), ["bold", "italic", "bullets", "numbers", "checklist", "quote", "code", "link"]);
  const a = apply("Say hello here", 4, 9, "bold");
  assert.equal(a.text, "Say **hello** here"); assert.equal(a.selected, "hello");
  assert.equal(apply(" hello ", 0, 7, "italic").text, " *hello* ");
  assert.equal(apply("Hi \ud83d\udc4b!", 3, 5, "bold").text, "Hi **\ud83d\udc4b**!");
});

test("bold and italic toggle with either inner text or its markers selected", () => {
  assert.equal(apply("**word**", 2, 6, "bold").text, "word");
  assert.equal(apply("**word**", 0, 8, "bold").text, "word");
  assert.equal(apply("*word*", 1, 5, "italic").text, "word");
  assert.equal(apply("**word**", 2, 6, "italic").text, "***word***");
});

test("a caret gets an editable placeholder without replacing neighboring words", () => {
  const c = apply("Before  after", 7, 7, "bold");
  assert.equal(c.text, "Before **bold text** after"); assert.equal(c.selected, "bold text");
  assert.equal(apply("", 0, 0, "h2").text, "## Heading");
  assert.equal(apply("\nNext", 0, 0, "bullets").text, "- List item\nNext");
});

test("headings replace an existing heading prefix instead of stacking it", () => {
  assert.equal(apply("## Title\nBody", 4, 4, "h1").text, "# Title\nBody");
  assert.equal(apply("### Title", 4, 9, "paragraph").text, "Title");
  const c = apply("A title", 3, 3, "h2");
  assert.equal(c.at, 6); assert.equal(c.selected, "");
});

test("line formatting respects an exclusive end at the next line", () => {
  assert.equal(apply("One\nTwo\nThree", 0, 4, "bullets").text, "- One\nTwo\nThree");
  assert.equal(apply("One\nTwo\nThree", 0, 7, "numbers").text, "1. One\n2. Two\nThree");
});

test("lists switch type, preserve indentation and blank lines, then toggle off", () => {
  assert.equal(apply("  - One\n  - Two", 0, 15, "numbers").text, "  1. One\n  2. Two");
  const a = apply("One\n\nTwo", 0, 8, "checklist");
  assert.equal(a.text, "- [ ] One\n\n- [ ] Two");
  assert.equal(apply(a.text, 0, a.text.length, "checklist").text, "One\n\nTwo");
  assert.equal(apply("- [x] One\n- [ ] Two", 0, 19, "bullets").text, "- One\n- Two");
});

test("quotes add or remove one quote level", () => {
  assert.equal(apply("One\nTwo", 0, 7, "quote").text, "> One\n> Two");
  assert.equal(apply("> One\n> Two", 0, 11, "quote").text, "One\nTwo");
});

test("links keep the label and select the URL, or keep a selected URL", () => {
  const a = apply("Read the guide", 5, 14, "link");
  assert.equal(a.text, "Read [the guide](https://example.com)"); assert.equal(a.selected, "https://example.com");
  const b = apply("https://example.org", 0, 19, "link");
  assert.equal(b.text, "[link text](https://example.org)"); assert.equal(b.selected, "link text");
});

test("code handles inner backticks, multiline text and selected markers", () => {
  assert.equal(apply("a`b", 0, 3, "code").text, "``a`b``");
  assert.equal(apply("`word`", 0, 6, "code").text, "word");
  const a = apply("one\ntwo", 0, 7, "code");
  assert.equal(a.text, "```\none\ntwo\n```"); assert.equal(a.selected, "one\ntwo");
  assert.equal(apply("```\ntext", 0, 8, "code").text, "````\n```\ntext\n````");
});

test("properties and generated navigation remain protected", () => {
  const t = "---\ntitle: Note\n---\n\nBody\n";
  assert.equal(formattingChange(t, 5, 9, "bold"), null);
  assert.ok(formattingChange(t, t.indexOf("Body"), t.indexOf("Body") + 4, "bold"));
  const nav = "%% nav: start %%\n> Generated\n%% /nav %%\n\nBody";
  assert.equal(formattingChange(nav, 17, 26, "quote", { vault: true }), null);
  assert.ok(formattingChange(nav, nav.indexOf("Body"), nav.length, "bold", { vault: true }));
  assert.equal(formattingChange("Text", 0, 4, "unknown"), null);
});

test("italic preserves bold with words, bold delimiters or all delimiters selected", () => {
  for (const bold of ["**", "__"]) {
    const plain = bold + "word" + bold;
    for (const edge of [0, 2]) {
      const a = apply(plain, edge, plain.length - edge, "italic");
      assert.equal(a.text, "*" + plain + "*");
      assert.equal(a.selected, "word");
      const b = apply(a.text, a.c.anchor, a.c.head, "italic");
      assert.equal(b.text, plain);
      assert.equal(b.selected, "word");
    }
    for (const italic of ["*", "_"]) {
      for (const outer of [true, false]) {
        const open = outer ? italic + bold : bold + italic;
        const close = outer ? bold + italic : italic + bold;
        const combined = open + "word" + close;
        for (const edge of [0, outer ? 1 : 2, 3]) {
          const a = apply(combined, edge, combined.length - edge, "italic");
          assert.equal(a.text, plain, combined + ":" + edge);
          assert.equal(a.selected, "word");
        }
      }
    }
  }
  assert.equal(apply("**two words**", 2, 5, "italic").text, "***two* words**");
});

test("ambiguous bold selections preserve their content", () => {
  for (const text of ["***one*** and ***two***", "**one** and **two**", "**one**\n\n**two**", "__one__ and __two__", "*__one__* and *__two__*", "**one *nested* word**", "**one \x60code\x60 word**", "a__word__b", "**one\n\ntwo**"]) {
    assert.equal(formattingChange(text, 0, text.length, "italic"), null, text);
  }
  assert.equal(formattingChange("a__word__b", 1, 9, "italic"), null);
});
