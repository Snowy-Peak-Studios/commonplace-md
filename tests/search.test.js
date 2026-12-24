import test from "node:test";
import assert from "node:assert/strict";
import { excerpt, findWords } from "../src/search.js";

const cut = (text, words) => findWords(text, words).map(([a, b]) => text.slice(a, b));

test("findWords finds every word in any case, the longer one first, and takes signs as they are", () => {
  assert.deepEqual(cut("Cabin, CABIN and cabins", ["cabin"]), ["Cabin", "CABIN", "cabin"]);
  assert.deepEqual(cut("a note and notes", ["note", "notes"]), ["note", "notes"]);
  assert.deepEqual(cut("Żółw i ŻÓŁW", ["żółw"]), ["Żółw", "ŻÓŁW"]);
  assert.deepEqual(cut("cost (a+b)? [x] a.b axb", ["(a+b)?", "a.b", "[x]"]), ["(a+b)?", "[x]", "a.b"]);
  assert.deepEqual(cut("anything", []), []);
  assert.deepEqual(cut("anything", [""]), []);
});

test("excerpt shows a short line whole, without the marks of a cut", () => {
  assert.equal(excerpt("# Home\r\n\r\n  A   short note about the cabin.  \r\n", ["cabin"]), "A short note about the cabin.");
  assert.equal(excerpt("Nothing here", ["cabin"]), null);
  assert.equal(excerpt("", ["cabin"]), null);
});

test("excerpt starts a little before a word that is far into the line, at the start of a word", () => {
  const line = "word ".repeat(100) + "the hidden cabin stands here " + "word ".repeat(100);
  const got = excerpt(line, ["cabin"]);
  assert.match(got, /^…(word )+the hidden cabin stands here word/);
  assert.ok(got.indexOf("cabin") <= 26, got);
  assert.ok(got.endsWith("word…") && got.length <= 202, got);
});

test("excerpt takes the line with the most of the words, and the place where they are close together", () => {
  assert.equal(excerpt("a cabin\na lake\na cabin by the lake\ncabin lake", ["cabin", "lake"]), "a cabin by the lake");
  const far = "cabin " + "x ".repeat(150) + "a cabin by the lake " + "y ".repeat(150);
  assert.match(excerpt(far, ["cabin", "lake"]), /^…[x ]*a cabin by the lake y/);
});

test("a very long word, such as a link, is shown whole", () => {
  for (const n of [70, 71, 100, 400]) {
    const link = "https://example.com/" + "a".repeat(n - 20);
    assert.ok(excerpt("word ".repeat(60) + link + " more words", [link]).includes(link), String(n));
  }
});

test("a letter whose lower case is two letters is found and marked", () => {
  assert.deepEqual(cut("To İstanbul, istanbul", ["İstanbul".toLowerCase()]), ["İstanbul"]);
  assert.match(excerpt("word ".repeat(60) + "İstanbul", ["İstanbul".toLowerCase()]), /^….*İstanbul$/);
});

test("excerpt cuts a line without spaces, and never in the middle of an emoji", () => {
  for (const n of [99, 100, 101]) {
    const got = excerpt("x".repeat(n) + "😀".repeat(20) + "cabin" + "😀".repeat(200), ["cabin"]);
    assert.ok(got.isWellFormed(), String(n));
    assert.ok(got.includes("cabin") && got.length <= 202);
  }
});
