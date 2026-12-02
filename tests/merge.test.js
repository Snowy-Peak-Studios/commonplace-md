import { test } from "node:test";
import assert from "node:assert/strict";
import { mergeLines, mergeNotes } from "../src/merge.js";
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
  assert.equal(combined("\u03b1\r\n\u03b2\r\n", "\u0391\r\n\u03b2\r\n", "\u03b1\r\n\u0392\r\n"), "\u0391\n\u0392\n");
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

const note = (raw, body = "# Note\n") => `---\n${raw}\n---\n${body}`;
const mergedNote = (base, mine, theirs) => {
  const r = mergeNotes(base, mine, theirs); assert.equal(r.conflicts, 0); assert.equal(r.limited, false);
  return r.parts.map(p => p.text).join("");
};
test("different front-matter fields and independent body edits merge without rewriting comments", () => {
  const base = note("# Keep this\nstatus: Open # state\nassignee: Alex\ntags:\n  - one", "First\nLast\n");
  const mine = base.replace("status: Open", "status: Doing").replace("First", "My first");
  const theirs = base.replace("assignee: Alex", "assignee: Sam").replace("Last", "Their last");
  assert.equal(mergedNote(base, mine, theirs), mine.replace("assignee: Alex", "assignee: Sam").replace("Last", "Their last"));
});
test("fields survive additions, deletion, reordered keys and multiline values", () => {
  const base = note("status: Open\nassignee: Alex\nsummary: |\n  Original summary");
  const mine = note("status: Doing\nsummary: |\n  Original summary\ndue: 2026-12-10");
  const theirs = note("summary: |\n  New summary\nassignee: Alex\nstatus: Open\npriority: High");
  assert.equal(mergedNote(base, mine, theirs), note("summary: |\n  New summary\nstatus: Doing\npriority: High\ndue: 2026-12-10"));
});
test("competing changes to one field require review even when its individual lines do not overlap", () => {
  const base = note("tags:\n  - one\n  - two\nstatus: Open");
  assert.equal(mergeNotes(base, base.replace("one", "mine"), base.replace("two", "theirs")).conflicts, 1);
  assert.equal(mergeNotes(base, base.replace("status: Open", "status: Doing"), base.replace("status: Open", "status: Done")).conflicts, 1);
  assert.equal(mergeNotes(base, base.replace("status: Open\n", ""), base.replace("status: Open", "status: Done")).conflicts, 1);
  assert.equal(mergedNote(base, base.replace("status: Open", "status: Done"), base.replace("status: Open", "status: Done")), base.replace("status: Open", "status: Done"));
});
test("unsafe or unknown YAML layouts and missing originals never become guessed automatic saves", () => {
  for (const raw of ["status: Open\nstatus: Doing", "settings: &shared {a: 1}\ncopy: *shared", "[one, two]", '"quoted key": one', "status: [broken"]) {
    const base=note(raw); assert.equal(mergeNotes(base,base+"Mine\n",base+"Theirs\n").conflicts,1);
  }
  assert.equal(mergeNotes(null,"Mine","Theirs").conflicts,1);
  assert.equal(mergeNotes(note("status: Open"),"# Mine\n",note("status: Done")).conflicts,1);
});
test("plain text avoids YAML interpretation, Unicode survives and body clashes still require review", () => {
  assert.equal(mergedNote("one\ntwo\n","ONE\ntwo\n","one\nTWO\n"),"ONE\nTWO\n");
  const base=note("title: \u03b1\nstatus: Open");
  assert.equal(mergedNote(base,base.replace("\u03b1","\u03b2"),base.replace("Open","Done")),base.replace("\u03b1","\u03b2").replace("Open","Done"));
  assert.equal(mergeNotes(note("status: Open"), note("status: Open","Mine\n"), note("status: Open","Theirs\n")).conflicts,1);
  const raw="---\nnot yaml\n---\n";
  assert.equal(mergeNotes(raw,raw+"mine\n",raw,{frontMatter:false}).conflicts,0);
});

test("independent additions to an empty front-matter mapping merge", () => {
  const base="---\n---\n# Note\n";
  assert.equal(mergedNote(base,note("status: Open"),note("owner: Alex")),note("owner: Alex\nstatus: Open"));
});

test("plain front-matter names with spaces and Unicode merge as distinct fields", () => {
  const base=note("due date: 2026-12-01\nw\u0142a\u015bciciel: Alex");
  assert.equal(mergedNote(base,base.replace("2026-12-01","2026-12-02"),base.replace("Alex","Sam")),base.replace("2026-12-01","2026-12-02").replace("Alex","Sam"));
});
