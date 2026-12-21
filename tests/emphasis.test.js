import { test } from "node:test";
import assert from "node:assert/strict";
import { EditorState, markdown, markdownLanguage } from "../vendor/vendor.js";
import { formattingChange } from "../src/formatting.js";
import { createMarkdown } from "../src/markdown.js";
import { emphasisRuns, steadyRuns } from "../src/editor.js";

const stateOf = (doc, head) => EditorState.create({ doc, selection: { anchor: head }, extensions: [markdown({ base: markdownLanguage })] });

/** Types `text` at `at` one key at a time, keeping runs as the editor does; returns each step's drawn runs. */
function typeKeys(doc, at, text) {
  let state = stateOf(doc, at);
  let runs = emphasisRuns(state);
  const steps = [];
  for (const ch of text) {
    const tr = state.update({ changes: { from: at, insert: ch }, selection: { anchor: at + 1 } });
    at++;
    const previous = runs.map((r) => ({ ...r, from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }));
    state = tr.state;
    const fresh = emphasisRuns(state);
    runs = [...fresh, ...steadyRuns(previous, state, fresh)];
    steps.push({ doc: state.doc.toString(), runs: runs.map((r) => `${r.cls}:${state.doc.sliceString(r.from, r.to)}`) });
  }
  return steps;
}

test("bold and italic runs come from the syntax tree, delimiters included", () => {
  const s = stateOf("a __bold__ and *it* here", 0);
  assert.deepEqual(emphasisRuns(s).map((r) => `${r.cls}:${s.doc.sliceString(r.from, r.to)}`), ["cm-strong:__bold__", "cm-em:*it*"]);
});

test("typing a new word at the end of bold text keeps it bold at every key", () => {
  for (const mark of ["__", "**", "_", "*"]) {
    const doc = `Note: ${mark}a speling misteak${mark}.`;
    const steps = typeKeys(doc, doc.length - 1 - mark.length, " and anothr wrod");
    const cls = mark.length === 2 ? "cm-strong" : "cm-em";
    for (const s of steps) assert.ok(s.runs.some((r) => r.startsWith(`${cls}:${mark}a speling`)), `${mark}: ${s.doc} → ${s.runs.join(", ")}`);
  }
});

test("a run is kept only while the caret is in it and its delimiters still match", () => {
  const doc = "x __word__ y";
  let state = stateOf(doc, 8);
  const runs = emphasisRuns(state);
  // A space typed before the closing marker: kept.
  let tr = state.update({ changes: { from: 8, insert: " " }, selection: { anchor: 9 } });
  let mapped = runs.map((r) => ({ ...r, from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }));
  assert.equal(steadyRuns(mapped, tr.state, emphasisRuns(tr.state)).length, 1);
  // The caret moved out: not kept, so the text shows as Markdown reads it.
  const moved = tr.state.update({ selection: { anchor: 0 } }).state;
  assert.equal(steadyRuns(mapped, moved, emphasisRuns(moved)).length, 0);
  // The closing marker deleted: not kept.
  state = stateOf(doc, 9);
  tr = state.update({ changes: { from: 8, to: 10 }, selection: { anchor: 8 } });
  mapped = emphasisRuns(state).map((r) => ({ ...r, from: tr.changes.mapPos(r.from, 1), to: tr.changes.mapPos(r.to, -1) }));
  assert.equal(steadyRuns(mapped, tr.state, emphasisRuns(tr.state)).length, 0);
});

test("formatting bold spans preserves strong syntax and rendered emphasis", () => {
  const md = createMarkdown();
  for (const original of ["**word**", "__word__"]) {
    let state = stateOf(original, 0);
    for (const italic of [true, false]) {
      const c = formattingChange(state.doc.toString(), 0, state.doc.length, "italic");
      state = state.update({ changes: { from: c.from, to: c.to, insert: c.insert }, selection: { anchor: c.anchor, head: c.head } }).state;
      const classes = emphasisRuns(state).map(r => r.cls);
      assert.ok(classes.includes("cm-strong"));
      assert.equal(classes.includes("cm-em"), italic);
      assert.equal(state.sliceDoc(state.selection.main.from, state.selection.main.to), "word");
      const html = md.render(state.doc.toString());
      assert.match(html, /<strong>word<\/strong>/);
      assert.equal(html.includes("<em>"), italic);
    }
  }
});

test("ambiguous span formatting leaves rendered bold content intact", () => {
  const md = createMarkdown();
  for (const text of ["***one*** and ***two***", "**one**\n\n**two**"]) {
    const c = formattingChange(text, 0, text.length, "italic");
    const after = c ? text.slice(0, c.from) + c.insert + text.slice(c.to) : text;
    assert.equal(after, text);
    assert.equal(md.render(after), md.render(text));
    assert.equal((md.render(after).match(/<strong>/g) || []).length, 2);
  }
});
