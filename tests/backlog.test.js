import { test } from "node:test";
import assert from "node:assert/strict";
import { backlogTasks, backlogParams, backlogHref, taskSetup } from "../src/vault.js";

const notes = [
  { path: "Tasks/Old bug.md", props: { id: "T-2", status: "To Do", priority: "High", type: "Bug", area: "Bugs" } },
  { path: "Tasks/New idea.md", props: { id: "T-10", status: "To Do", priority: "High", assignee: "Ada" } },
  { path: "Tasks/Low one.md", props: { id: "T-11", status: "To Do", priority: "Low" } },
  { path: "Tasks/Working.md", props: { id: "T-5", status: "In Progress", priority: "Medium", assignee: ["Ben", "Ada"] } },
  { path: "Tasks/Put aside.md", props: { id: "T-6", status: "Waiting" } },
  { path: "Tasks/Review me.md", props: { id: "T-7", status: "Testing", sprint: "[[Sprint 2]]" } },
  { path: "Tasks/Finished.md", props: { id: "T-1", status: "Done" } },
  { path: "Tasks/No status.md", props: {} },
];
const names = (list) => list.map((t) => t.name);

test("the backlog lists open tasks by status, then priority, then the newest first", () => {
  assert.deepEqual(names(backlogTasks(notes)),
    ["New idea", "Old bug", "Low one", "Working", "Review me", "Put aside", "No status"]);
});

test("finished tasks come only when asked for", () => {
  const all = backlogTasks(notes, null, { done: true });
  assert.equal(all.length, notes.length);
  assert.deepEqual(all.filter((t) => t.done).map((t) => t.name), ["Finished"]);
});

test("the backlog keeps the picked statuses and the tasks that match the text", () => {
  assert.deepEqual(names(backlogTasks(notes, null, { statuses: ["to do", "Testing"] })), ["New idea", "Old bug", "Low one", "Review me"]);
  assert.deepEqual(names(backlogTasks(notes, null, { q: "ada" })), ["New idea", "Working"]);
  assert.deepEqual(names(backlogTasks(notes, null, { q: "t-1" })), ["New idea", "Low one"]);
  assert.deepEqual(names(backlogTasks(notes, null, { q: "bug" })), ["Old bug"]);
  assert.deepEqual(names(backlogTasks(notes, null, { q: "T-1", done: true })), ["New idea", "Low one", "Finished"]);
});

test("each task carries its fields as text", () => {
  const [working] = backlogTasks(notes, null, { statuses: ["In Progress"] });
  assert.deepEqual(working, {
    path: "Tasks/Working.md", name: "Working", id: "T-5", status: "In Progress", priority: "Medium",
    assignee: "Ben, Ada", area: "", type: "", sprint: "", done: false,
  });
  assert.equal(backlogTasks(notes, null, { statuses: ["Testing"] })[0].sprint, "Sprint 2");
});

test("a project's own statuses, priorities and property names set the order", () => {
  const setup = taskSetup({
    fields: {
      status: { values: ["Ready", "Doing", "Finished"], prop: "state" },
      priority: { values: ["Must", "Could"] },
    },
  });
  const own = [
    { path: "T/a.md", props: { state: "Doing", priority: "Must" } },
    { path: "T/b.md", props: { state: "Ready", priority: "Could" } },
    { path: "T/c.md", props: { state: "Ready", priority: "Must" } },
    { path: "T/d.md", props: { state: "Finished" } },
  ];
  assert.deepEqual(names(backlogTasks(own, setup)), ["c", "b", "a"]);
  assert.deepEqual(names(backlogTasks(own, setup, { done: true })), ["c", "b", "a", "d"]);
});

test("the backlog's filter goes into its address and back", () => {
  assert.equal(backlogHref("v1"), "#/backlog?vault=v1");
  assert.equal(backlogHref(""), "#/backlog");
  const href = backlogHref("v1", { statuses: ["To Do", "In Progress"], done: true });
  assert.equal(href, "#/backlog?vault=v1&status=To+Do&status=In+Progress&done=1");
  assert.deepEqual(backlogParams(new URLSearchParams(href.split("?")[1])), { statuses: ["To Do", "In Progress"], done: true });
  assert.deepEqual(backlogParams(new URLSearchParams("status=&status=To%20Do&status=To%20Do")), { statuses: ["To Do"], done: false });
});
