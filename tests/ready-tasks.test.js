// What can start now, what each task unblocks and what the others wait for (the ```ready-tasks block).
import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedTasks, readyTasks, suggestTasks, taskSetup } from "../src/vault.js";

const on = taskSetup({});
const t = (name, props = {}, folder = "Tasks") => ({ path: `${folder}/${name}.md`, props: { id: name, status: "To Do", ...props } });
const by = (...names) => names.map((n) => `[[${n}]]`);
const look = (notes, setup = on) => readyTasks(notes, { setup, resolve: (name) => notes.find((n) => n.path.endsWith(`/${name}.md`))?.path ?? null });
const ids = (tasks) => tasks.map((x) => x.id);

test("the free tasks that unblock the most come first, then by priority and newest", () => {
  const found = look([t("T-1", { priority: "High" }), t("T-2", { priority: "Low" }), t("T-3"), t("T-4", { priority: "High" }), t("T-5"),
    t("T-6", { blocked_by: by("T-2", "T-3") }), t("T-7", { blocked_by: by("T-2"), priority: "High" })]);
  assert.deepEqual(ids(found.ready), ["T-2", "T-3", "T-4", "T-1", "T-5"]);
  assert.deepEqual(found.ready.map((x) => ids(x.unblocks)), [["T-7", "T-6"], ["T-6"], [], [], []]);
  assert.deepEqual(found.waiting.map((x) => [x.id, ids(x.waits)]), [["T-7", ["T-2"]], ["T-6", ["T-2", "T-3"]]]);
  assert.deepEqual(found.circles, []);
});

test("a finished task doesn't block, and isn't counted as unblocked", () => {
  const found = look([t("T-1", { status: "Done" }), t("T-2", { status: "Cancelled" }), t("T-3", { blocked_by: by("T-1", "T-2") }),
    t("T-4", { status: "Done", blocked_by: by("T-3") })]);
  assert.deepEqual([ids(found.ready), found.ready[0].unblocks, found.waiting], [["T-3"], [], []]);
});

test("a task in progress, claimed or in review isn't offered, but others still wait for it", () => {
  const found = look([t("T-1", { status: "In Progress", assignee: "Ann" }), t("T-2", { assignee: "Ann" }), t("T-3", { status: "Testing" }),
    t("T-4", { blocked_by: by("T-1", "T-2", "T-3") })]);
  assert.deepEqual(ids(found.ready), []);
  assert.deepEqual(found.waiting[0].waits.map((x) => [x.id, x.status, x.assignee]), [["T-3", "Testing", ""], ["T-2", "To Do", "Ann"], ["T-1", "In Progress", "Ann"]]);
});

test("paused tasks and epics aren't offered", () => {
  assert.deepEqual(ids(look([t("T-1", { status: "Paused" }), t("T-2", { status: "waiting" }), t("T-3", { type: "Epic" }), t("T-4")]).ready), ["T-4"]);
});

test("a blocker that isn't there doesn't block, and is named", () => {
  const found = look([t("T-1", { blocked_by: by("Gone", "T-2") }), t("T-2", { blocked_by: by("Nowhere") }), t("T-3", { blocked_by: by("T-3") })]);
  assert.deepEqual(ids(found.ready), ["T-2", "T-3"]);
  assert.deepEqual([found.ready[0].missing, found.ready[1].missing, found.waiting[0].missing], [["Nowhere"], [], ["Gone"]]);
  assert.deepEqual(found.circles, [], "a task that names itself is no circle");
});

test("tasks that block each other are a circle, apart from those that only wait for it or lead to it", () => {
  const found = look([t("T-1", { blocked_by: by("T-2") }), t("T-2", { blocked_by: by("T-1") }), t("T-3", { blocked_by: by("T-2") }),
    t("T-4", { blocked_by: by("T-3", "T-6") }), t("T-5", { blocked_by: by("T-4") }), t("T-6", { blocked_by: by("T-5") }), t("T-7"), t("T-8", { blocked_by: by("T-7") })]);
  assert.deepEqual(found.circles.map(ids), [["T-6", "T-5", "T-4"], ["T-2", "T-1"]]);
  assert.deepEqual(ids(found.ready), ["T-7"]);
  assert.equal(found.waiting.length, 7, "they're in the waiting part too");
  const broken = look([t("T-1", { blocked_by: by("T-2") }), t("T-2", { status: "Done", blocked_by: by("T-1") })]);
  assert.deepEqual([broken.circles, ids(broken.ready)], [[], ["T-1"]], "a finished task ends the circle");
});

test("a task that isn't read is never offered, and holds up the tasks that name it", () => {
  const notes = [t("T-1", { blocked_by: by("T-2") }), { path: "Tasks/T-2.md", props: {} }, t("T-3", { blocked_by: by("T-4") }), t("T-5")];
  const resolve = (name) => `Tasks/${name}.md`; // T-4 is in the file list, but not among the notes yet
  const found = readyTasks(notes, { setup: on, resolve, unread: ["Tasks/T-2.md", "Tasks/T-4.md"] });
  assert.deepEqual(ids(found.ready), ["T-5"]);
  assert.deepEqual(found.waiting.map((x) => [x.id, x.waits.map((w) => [w.path, w.unread]), x.missing]), [["T-3", [["Tasks/T-4.md", true]], []], ["T-1", [["Tasks/T-2.md", true]], []]]);
});

test("lists, links without quotes and other odd values count as in Tasks for today", () => {
  const values = [[["Ann"]], ["", "Ann"], { name: "Ann" }, 7, new Date(0), [[]], [], [""], null, ["Ann", "Bo"]];
  const words = [[["In Progress"]], ["Paused"], [["Done"]], ["To Do"], [["To Do"]], { a: 1 }, 3, null, ["", "Done"]];
  const kinds = [[["Epic"]], ["Epic"], ["Task", "Epic"], { a: 1 }, null];
  const notes = [...values.map((assignee) => ({ assignee })), ...words.map((status) => ({ status })), ...kinds.map((type) => ({ type }))].map((p, i) => t(`T-${i}`, p));
  const resolve = () => null, over = [["Done"], ["", "Done"]].map(String);
  // A list with an empty first item is read by its first word here; there it counts as a word of its own.
  const today = suggestTasks(notes, { count: 99 }).filter((n) => !over.includes(String(n.props.status))).map((n) => n.props.id);
  assert.deepEqual(ids(readyTasks(notes, { setup: on, resolve }).ready).sort(), today.sort());
  const blocks = look([t("T-1", { status: [["Done"]] }), t("T-2", { blocked_by: by("T-1") })]);
  assert.deepEqual([ids(blocks.ready), blocks.waiting], [["T-2"], []]);
});

test("a value that can't be written as text doesn't stop the rest, and its task isn't offered", () => {
  const odd = { toString: 1 };
  const found = look([t("T-1", { assignee: odd }), t("T-2", { status: [odd] }), t("T-3", { blocked_by: by("T-1") }), t("T-4"), t("T-5", { blocked_by: [odd] })]);
  assert.deepEqual([ids(found.ready), ids(found.waiting)], [["T-4"], ["T-3"]]);
});

test("long chains and big circles are worked out quickly", () => {
  const n = 3000, chain = Array.from({ length: n }, (_, i) => t(`T-${i}`, i ? { blocked_by: by(`T-${i - 1}`) } : {}));
  const paths = new Map(chain.map((x) => [x.props.id, x.path])), resolve = (name) => paths.get(name) ?? null;
  const start = performance.now();
  assert.equal(readyTasks(chain, { setup: on, resolve }).waiting.length, n - 1);
  chain[0].props.blocked_by = by(`T-${n - 1}`);
  assert.equal(readyTasks(chain, { setup: on, resolve }).circles[0].length, n);
  assert.ok(performance.now() - start < 3000);
});

test("a vault's own field names, statuses and tasks folder are followed", () => {
  const setup = taskSetup({ folder: "Work", fields: { status: { prop: "state", values: ["New", "Doing", "Finished"] }, assignee: { prop: "who" }, type: { prop: "kind" },
    priority: { prop: "weight" }, blocked_by: { prop: "needs" } } });
  const w = (name, props) => ({ path: `Work/${name}.md`, props: { id: name, state: "New", ...props } });
  const found = look([w("W-1", { state: "Finished" }), w("W-2", { needs: by("W-1") }), w("W-3", { needs: by("W-2") }), w("W-4", { state: "Doing" }),
    w("W-5", { who: "Ann" }), w("W-6", { kind: "Epic" }), w("W-7", { weight: "High", blocked_by: by("W-3") })], setup);
  assert.deepEqual(ids(found.ready), ["W-2", "W-7"]);
  assert.deepEqual(ids(found.waiting), ["W-3"]);
});

test("without the Blocked by field there is nothing to say", () => {
  assert.equal(look([t("T-1")], taskSetup({ fields: { blocked_by: { on: false } } })), null);
  assert.equal(look([t("T-1")], taskSetup(null)), null);
});

test("it offers the same tasks as Tasks for today", () => {
  const some = (list) => list[Math.floor(Math.random() * list.length)];
  for (let run = 0; run < 200; run++) {
    const notes = Array.from({ length: 12 }, (_, i) => t(`T-${i}`, { status: some(["To Do", "", "In Progress", "Testing", "Paused", "Done", "Blocked", "Won't do"]),
      assignee: some(["", "", "Ann"]), type: some(["Task", "Epic", ""]), priority: some(["High", "Low", ""]), blocked_by: some([[], by(`T-${(i * 7 + run) % 14}`)]) }));
    const resolve = (name) => notes.find((n) => n.props.id === name)?.path ?? null;
    const today = suggestTasks(notes, { count: 99, blocked: blockedTasks(notes, { setup: on, resolve }) });
    const { ready, waiting } = readyTasks(notes, { setup: on, resolve });
    assert.deepEqual(ids(ready).sort(), today.map((n) => n.props.id).sort());
    const over = (n) => /^(done|won't do)$/i.test(n.props.status), blocked = blockedTasks(notes, { setup: on, resolve });
    assert.deepEqual(waiting.map((x) => x.path).sort(), notes.filter((n) => blocked.has(n.path) && !over(n)).map((n) => n.path).sort());
  }
});
