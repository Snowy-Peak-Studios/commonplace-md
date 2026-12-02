import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLines } from "../src/merge.js";
const combined = (base, mine, theirs) => {
  const result = mergeLines(base, mine, theirs);
  assert.equal(result.conflicts, 0);
  return result.parts.map(p => p.text).join("");
};
test("independent changes and adjacent replacements keep both versions", () => {
  assert.equal(combined("a\nb\nc\n", "A\nb\nc\n", "a\nb\nC\n"), "A\nb\nC\n");
  assert.equal(combined("a\nb\n", "A\nb\n", "a\nB\n"), "A\nB\n");
  assert.equal(combined("a\nb\nc\n", "a\nc\n", "a\nb\nc\nnew\n"), "a\nc\nnew\n");
  assert.equal(combined("a\nb\n", "new\na\nb\n", "a\nb\nend\n"), "new\na\nb\nend\n");
});
test("identical edits coalesce; empty notes and a missing final newline survive", () => {
  assert.equal(combined("a\n", "b\n", "b\n"), "b\n");
  assert.equal(combined("", "new", ""), "new");
  assert.equal(combined("a\nb\n", "b\n", "a\nb"), "b");
});
test("overlap preserves both edits while independent sections stay merged", () => {
  const r = mergeLines("a\nb\nc\nd\n", "A\nb\nM\nd\n", "a\nb\nT\nD\n");
  assert.equal(r.conflicts, 1);
  assert.deepEqual(r.parts, [{ text: "A\n" }, { text: "b\n" }, { mine: "M\n", theirs: "T\n" }, { text: "D\n" }]);
  assert.equal(mergeLines("a\n", "", "A\n").conflicts, 1);
  assert.equal(mergeLines("", "mine\n", "theirs\n").conflicts, 1);
});
test("insertions at the same point require a choice; distinct boundary insertions survive", () => {
  assert.equal(mergeLines("a\nb\n", "a\nx\nb\n", "a\ny\nb\n").conflicts, 1);
  assert.equal(combined("a\nb\n", "A\nb\n", "a\nnew\nb\n"), "A\nnew\nb\n");
});
test("CRLF, Unicode and repeated lines do not invent or drop unchanged text", () => {
  assert.equal(combined("?\r\n?\r\n", "?\r\n?\r\n", "?\r\n?\r\n"), "?\n?\n");
  assert.equal(combined("x\nx\nx\n", "new\nx\nx\nx\n", "x\nx\nx\nend\n"), "new\nx\nx\nx\nend\n");
});
test("unknown originals keep both whole versions for review", () => {
  assert.deepEqual(mergeLines(null, "mine", "theirs").parts, [{ mine: "mine", theirs: "theirs" }]);
  assert.equal(combined(null, "same", "same"), "same");
});
test("large rewritten regions use bounded conservative review", () => {
  const base = "base\n".repeat(2200), mine = "mine\n".repeat(2200), theirs = "theirs\n".repeat(2200);
  const r = mergeLines(base, mine, theirs);
  assert.equal(r.limited, true); assert.equal(r.conflicts, 1);
  assert.equal(r.parts[0].mine, mine); assert.equal(r.parts[0].theirs, theirs);
  assert.equal(combined(base, mine, base), mine);
});
test("one unchanged side always preserves the other across small generated edits", () => {
  for (let n = 0; n < 8; n++) for (let i = 0; i <= n; i++) for (let remove = 0; remove <= n - i; remove++) {
    const base = Array.from({ length: n }, (_, j) => `${j % 3}\n`);
    const changed = [...base.slice(0, i), "new\n", ...base.slice(i + remove)].join("");
    assert.equal(combined(base.join(""), changed, base.join("")), changed);
    assert.equal(combined(base.join(""), base.join(""), changed), changed);
  }
});
