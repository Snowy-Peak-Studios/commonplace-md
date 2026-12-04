import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSetup, deliveryPlan, deliveryPlanOptions, deliveryMoveEdits, sprints, LinkIndex } from "../src/vault.js";

// Fictional sprints and tasks; the setup renames the sprint and parent fields to check fieldProp is used.
const setup = taskSetup({ fields: { sprint: { prop: "iteration", on: true }, part_of: { prop: "parent_task" }, due: { on: true } } });
const sprintNotes = [
  { path: "Sprints/Sprint 1.md", props: { start: "2026-01-05", end: "2026-01-18" } },
  { path: "Sprints/Sprint 2.md", props: { start: "2026-01-19", end: "2026-02-01" } },
  { path: "Sprints/Sprint 3.md", props: { start: "2026-02-02", end: "2026-02-15" } },
  { path: "Sprints/Sprint 4.md", props: { start: "2026-02-16", end: "2026-03-01" } },
  { path: "Sprints/Sprint 5.md", props: { start: "2026-03-02", end: "2026-03-15" } },
  { path: "Sprints/Someday.md", props: {} },
];
const notes = [
  { path: "Tasks/Launch.md", props: { id: "X-1", type: "Epic", status: "In Progress" } },
  { path: "Tasks/Write the page.md", props: { id: "X-2", status: "Done", iteration: "[[Sprint 1]]", parent_task: "[[Launch]]", area: "Docs" } },
  { path: "Tasks/Pick a name.md", props: { id: "X-3", status: "In Progress", iteration: "[[Sprint 2]]", parent_task: "[[Write the page]]", area: ["Docs", "Art"], assignee: "Ann Example" } },
  { path: "Tasks/Ship it.md", props: { id: "X-4", status: "To Do", iteration: "[[Sprint 3]]", parent_task: "[[Launch]]", blocked_by: ["[[Fix the form]]", "[[Write the page]]"] } },
  { path: "Tasks/Fix the form.md", props: { id: "X-5", status: "To Do", iteration: "[[Sprint 4]]", area: "Code" } },
  { path: "Tasks/Due soon.md", props: { id: "X-6", status: "To Do", due: "2026-01-25", area: "Code" } },
  { path: "Tasks/Loose idea.md", props: { id: "X-7", status: "To Do", blocked_by: "[[Never planned]]" } },
  { path: "Tasks/Never planned.md", props: { id: "X-8", status: "To Do" } },
  { path: "Tasks/Old done.md", props: { id: "X-9", status: "Done" } },
  { path: "Tasks/Far away.md", props: { id: "X-10", status: "To Do", iteration: "[[Sprint 5]]" } },
  { path: "Tasks/Waits for later.md", props: { id: "X-11", status: "To Do", iteration: "[[Sprint 2]]", blocked_by: "[[Never planned]]" } },
];
const index = new LinkIndex([...notes, ...sprintNotes].map((n) => n.path));
const resolve = (target, from) => index.resolve(target, from);
const plan = (src, today = "2026-01-26") => deliveryPlan(notes, sprints(sprintNotes, today), deliveryPlanOptions(src), setup, { resolve, today });
const ids = (cell) => cell.map((c) => c.id);

test("delivery plan options: defaults, values and clear errors", () => {
  assert.deepEqual(deliveryPlanOptions(""), { rows: "epic", sprints: 4, past: 1, areas: [], unplanned: false });
  assert.deepEqual(deliveryPlanOptions("rows: Area\nsprints: 6\npast: 0\nareas: Docs, docs, Code\nunplanned: yes\n# a note"),
    { rows: "area", sprints: 6, past: 0, areas: ["Docs", "Code"], unplanned: true });
  assert.throws(() => deliveryPlanOptions("rows: person"), /Rows must be epic or area/);
  assert.throws(() => deliveryPlanOptions("sprints: 0"), /from 1 to 12/);
  assert.throws(() => deliveryPlanOptions("past: -1"), /from 0 to 12/);
  assert.throws(() => deliveryPlanOptions("sprints: 2\nsprints: 3"), /repeated/);
  assert.throws(() => deliveryPlanOptions("columns: To Do"), /Use rows, sprints/);
  assert.throws(() => deliveryPlanOptions("unplanned: maybe"), /yes or no/);
});

test("delivery plan: the sprints in view start one before the current one, oldest first", () => {
  const p = plan("");
  assert.deepEqual(p.columns.map((c) => c.name), ["Sprint 1", "Sprint 2", "Sprint 3", "Sprint 4"]);
  assert.equal(p.columns[1].when, "now");
  assert.equal(p.columns[1].release, "2026-02-01");
  assert.equal(p.undated, 1, "a sprint with no start date isn't on the timeline");
  assert.equal(p.hidden, 1, "X-10 is in Sprint 5, outside the view");
  assert.deepEqual(plan("past: 0\nsprints: 2").columns.map((c) => c.name), ["Sprint 2", "Sprint 3"]);
  // No sprint running and none next: the last sprints, ending with the latest.
  assert.deepEqual(plan("sprints: 2", "2026-06-01").columns.map((c) => c.name), ["Sprint 4", "Sprint 5"]);
  // Before any sprint: the next one leads.
  assert.deepEqual(plan("sprints: 2", "2025-12-01").columns.map((c) => c.name), ["Sprint 1", "Sprint 2"]);
});

test("delivery plan: rows per epic follow parent links up; a due date places an unsprinted task", () => {
  const p = plan("");
  assert.deepEqual(p.rows.map((r) => r.label), ["X-1 Launch", "No epic"]);
  const [launch, none] = p.rows;
  assert.deepEqual(launch.cells.map(ids), [["X-2"], ["X-3"], ["X-4"], []]);
  assert.deepEqual(none.cells.map(ids), [[], ["X-6", "X-11"], [], ["X-5"]]);
  const due = none.cells[1][0];
  assert.equal(due.via, "due");
  assert.equal(due.due, "2026-01-25");
  assert.equal(due.sprint, "Sprints/Sprint 2.md");
  assert.equal(launch.cells[0][0].done, true);
  assert.equal(launch.cells[1][0].assignee, "Ann Example");
  assert.ok(!p.rows.some((r) => r.cells.flat().some((c) => c.id === "X-1")), "epics are rows, not cards");
});

test("delivery plan: a card is flagged when an open blocker lands later or isn't planned", () => {
  const p = plan("");
  const ship = p.rows[0].cells[2][0];
  assert.deepEqual(ship.blockers, [{ path: "Tasks/Fix the form.md", id: "X-5", sprint: "Sprint 4" }], "a done blocker doesn't count");
  const waits = p.rows[1].cells[1].find((c) => c.id === "X-11");
  assert.deepEqual(waits.blockers, [{ path: "Tasks/Never planned.md", id: "X-8", sprint: "" }]);
});

test("delivery plan: area rows, an area filter and the Unplanned column of open tasks", () => {
  const p = plan("rows: area\nunplanned: yes");
  assert.deepEqual(p.rows.map((r) => r.label), ["Art", "Code", "Docs", "No area"]);
  assert.deepEqual(ids(p.rows.find((r) => r.label === "Art").cells[1]), ["X-3"], "a task with two areas shows in both rows");
  assert.equal(p.columns.at(-1).name, "Unplanned");
  assert.deepEqual(ids(p.rows.find((r) => r.label === "No area").cells.at(-1)), ["X-7", "X-8"], "done tasks with no sprint stay out");
  const filtered = plan("rows: area\nareas: code");
  assert.deepEqual(filtered.rows.map((r) => r.label), ["Code"]);
});

test("delivery plan moves: one sprint edit, none for the same sprint, and work in progress stays put", () => {
  const p = plan("");
  const [s1, s2, s3] = p.columns;
  const ship = p.rows[0].cells[2][0];
  assert.deepEqual(deliveryMoveEdits(ship, s2, setup, s2), [["iteration", "[[Sprint 2]]"]]);
  assert.deepEqual(deliveryMoveEdits(ship, s3, setup, s2), []);
  assert.deepEqual(deliveryMoveEdits(ship, { path: "", name: "No sprint" }, setup, s2), [["iteration", ""]]);
  const working = p.rows[0].cells[1][0];
  assert.throws(() => deliveryMoveEdits(working, s1, setup, s2), /X-3 is in progress, so it stays in Sprint 2/);
  assert.deepEqual(deliveryMoveEdits(working, s1, setup, null), [["iteration", "[[Sprint 1]]"]], "with no single running sprint, nothing forces it back");
  const due = p.rows[1].cells[1][0];
  assert.deepEqual(deliveryMoveEdits(due, s3, setup, s2), [["iteration", "[[Sprint 3]]"]], "moving a due-date card gives it a sprint");
});
