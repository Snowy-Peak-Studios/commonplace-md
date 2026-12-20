import { test } from "node:test";
import assert from "node:assert/strict";
import { taskSetup } from "../src/vault.js";
import { dateReminders, dateRemindersOptions } from "../src/blocks/date-reminders.js";

// Fictional tasks; "today" is fixed so the days don't depend on the clock.
const today = "2026-03-10";
const setup = taskSetup({});
const paths = (list) => list.map((t) => t.path);

test("a task due today shows as due today, and one due yesterday as overdue", () => {
  const notes = [
    { path: "Tasks/Send the draft.md", props: { id: "T-6", status: "In Progress", due: "2026-03-10" } },
    { path: "Tasks/Fix the form.md", props: { id: "T-4", status: "To Do", due: "2026-03-09" } },
  ];
  const r = dateReminders(notes, setup, today);
  assert.deepEqual(paths(r.today), ["Tasks/Send the draft.md"]);
  assert.deepEqual(r.overdue, [{ path: "Tasks/Fix the form.md", id: "T-4", status: "To Do", due: "2026-03-09", days: -1 }]);
  assert.deepEqual(r.soon, []);
});

test("YAML dates count as the same calendar day", () => {
  const notes = [{ path: "Tasks/A.md", props: { status: "To Do", due: new Date("2026-03-10T00:00:00Z") } }];
  assert.deepEqual(paths(dateReminders(notes, setup, today).today), ["Tasks/A.md"]);
});

test("tasks with no due date, a bad one or a later one are left out", () => {
  const notes = [
    { path: "Tasks/No date.md", props: { status: "To Do" } },
    { path: "Tasks/Empty.md", props: { status: "To Do", due: "" } },
    { path: "Tasks/Not a date.md", props: { status: "To Do", due: "soon" } },
    { path: "Tasks/Later.md", props: { status: "To Do", due: "2026-03-11" } },
    { path: "Tasks/Impossible.md", props: { status: "To Do", due: "2026-02-30" } },
  ];
  assert.deepEqual(dateReminders(notes, setup, today), { overdue: [], today: [], soon: [] });
});

test("done tasks and epics are left out", () => {
  const notes = [
    { path: "Tasks/Done.md", props: { status: "Done", due: "2026-03-01" } },
    { path: "Tasks/Cancelled.md", props: { status: "Cancelled", due: "2026-03-10" } },
    { path: "Tasks/Epic.md", props: { type: "Epic", status: "In Progress", due: "2026-03-02" } },
    { path: "Tasks/Open.md", props: { status: "Paused", due: "2026-03-02" } },
  ];
  const r = dateReminders(notes, setup, today);
  assert.deepEqual(paths(r.overdue), ["Tasks/Open.md"]);
  assert.deepEqual(r.today, []);
});

test("a renamed due property, type property and custom statuses are read from the setup", () => {
  const custom = taskSetup({ fields: { due: { prop: "deadline" }, type: { prop: "kind" }, status: { prop: "state", values: ["Open", "Doing", "Shipped"] } } });
  const notes = [
    { path: "Tasks/Renamed.md", props: { state: "Doing", deadline: "2026-03-10" } },
    { path: "Tasks/Old name.md", props: { state: "Doing", due: "2026-03-10" } },
    { path: "Tasks/Shipped.md", props: { state: "Shipped", deadline: "2026-03-01" } },
    { path: "Tasks/Big.md", props: { kind: "epic", state: "Doing", deadline: "2026-03-01" } },
  ];
  const r = dateReminders(notes, custom, today);
  assert.deepEqual(r.today, [{ path: "Tasks/Renamed.md", id: "", status: "Doing", due: "2026-03-10", days: 0 }]);
  assert.deepEqual(r.overdue, []);
});

test("overdue is oldest first, then by ID; days: N adds the tasks due soon", () => {
  const notes = [
    { path: "Tasks/C.md", props: { id: "T-10", status: "To Do", due: "2026-03-05" } },
    { path: "Tasks/B.md", props: { id: "T-9", status: "To Do", due: "2026-03-05" } },
    { path: "Tasks/A.md", props: { id: "T-11", status: "To Do", due: "2026-02-27" } },
    { path: "Tasks/Soon.md", props: { id: "T-12", status: "To Do", due: "2026-03-13" } },
    { path: "Tasks/Next.md", props: { id: "T-13", status: "To Do", due: "2026-03-11" } },
    { path: "Tasks/Too far.md", props: { id: "T-14", status: "To Do", due: "2026-03-14" } },
  ];
  assert.deepEqual(paths(dateReminders(notes, setup, today).overdue), ["Tasks/A.md", "Tasks/B.md", "Tasks/C.md"]);
  assert.deepEqual(dateReminders(notes, setup, today).soon, []);
  const soon = dateReminders(notes, setup, today, { days: 3 }).soon;
  assert.deepEqual(soon.map((t) => [t.path, t.days]), [["Tasks/Next.md", 1], ["Tasks/Soon.md", 3]]);
});

test("the days option: 0 to 30, default 0", () => {
  assert.deepEqual(dateRemindersOptions(""), { days: 0 });
  assert.deepEqual(dateRemindersOptions("days: 7\n"), { days: 7 });
  assert.deepEqual(dateRemindersOptions("# a comment\nDays: 30"), { days: 30 });
  assert.throws(() => dateRemindersOptions("days: 31"), /0 to 30/);
  assert.throws(() => dateRemindersOptions("days: -1"), /0 to 30/);
  assert.throws(() => dateRemindersOptions("days: 2\ndays: 3"), /repeated/);
  assert.throws(() => dateRemindersOptions("show: all"), /Use days/);
});
