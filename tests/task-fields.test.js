import test from "node:test";
import assert from "node:assert/strict";
import { taskSetup, setupIn, isSetupTask, taskFieldGroups } from "../src/vault.js";

const names = (setup) => taskFieldGroups(setup).map((g) => [g.name, ...g.fields.map((f) => f.key)]);
const number = (prop) => ({ name: prop, prop, kind: "number" });
const rice = ["effort", "reach", "impact", "confidence"].map(number);

test("a task's form groups the fields that are on, and leaves out empty groups and the relations", () => {
  assert.deepEqual(names(taskSetup(null)), [["Required", "priority", "area", "requested_by"], ["Status", "status", "assignee"]]);
  assert.deepEqual(names(taskSetup({ fields: { reviewer: { on: true } } })), [["Required", "type", "priority", "area", "requested_by"],
    ["Status", "status", "assignee", "reviewer"], ["Planning", "part_of", "sprint", "estimate", "due"]]);
});

test("the four parts of the RICE score make a group, and a project's other fields the last one", () => {
  const setup = taskSetup({ custom: [{ name: "Component" }, ...rice, { name: "Cost", kind: "number" }] });
  assert.deepEqual(names(setup).slice(3), [["RICE", "reach", "impact", "confidence", "effort"], ["Custom fields", "component", "cost"]]);
});

test("an own field named like a part of RICE is a custom field when the score isn't complete", () => {
  assert.deepEqual(names(taskSetup({ custom: rice.slice(0, 2) })).at(-1), ["Custom fields", "effort", "reach"]);
  assert.deepEqual(names(taskSetup({ custom: rice.map((f) => (f.prop === "impact" ? { ...f, on: false } : f)) })).at(-1), ["Custom fields", "effort", "reach", "confidence"]);
  assert.deepEqual(names(taskSetup({ custom: rice.map((f) => (f.prop === "effort" ? { ...f, kind: "text" } : f)) })).at(-1), ["Custom fields", "effort", "reach", "impact", "confidence"]);
});

test("every field that is on shows exactly once, whatever the setup", () => {
  const setup = taskSetup({ fields: { reviewer: { on: true }, type: { on: false }, status: { prop: "reach" }, due: { prop: "deadline" } }, custom: [...rice, { name: "type", kind: "link" }, { name: "Due", prop: "due" }] });
  const shown = taskFieldGroups(setup).flatMap((g) => g.fields);
  const on = setup.fields.filter((f) => f.on && f.kind !== "tasks");
  assert.equal(shown.length, on.length);
  assert.deepEqual(new Set(shown), new Set(on));
});

test("the marker's folders are found from whatever folder of the repo the vault shows", () => {
  const setup = taskSetup({ folder: "Tasks", fields: { sprint: { folder: "Sprints" } } });
  const folders = (s) => [s.folder, s.fields.find((f) => f.key === "sprint").folder];
  assert.deepEqual(folders(setupIn(setup, "Wiki", "")), ["Wiki/Tasks", "Wiki/Sprints"], "the whole repo");
  assert(isSetupTask(setupIn(setup, "Wiki", ""), "Wiki/Tasks/Weed.md"));
  for (const [folder, shown] of [["Wiki", "Wiki"], ["Wiki/", "Wiki"], ["", ""], [undefined, "Wiki"], ["../x", ""]]) assert.equal(setupIn(setup, folder, shown), setup, `${folder} in ${shown}: as it was`);
  assert.deepEqual(folders(setupIn(setup, "docs/Wiki", "docs")), ["Wiki/Tasks", "Wiki/Sprints"], "a folder above");
  assert.deepEqual(folders(setupIn(setup, "Wiki", "Other")), ["Tasks", "Sprints"], "outside what the vault shows");
  assert.equal(setupIn(taskSetup({ folder: "Wiki/Tasks" }), "Wiki", "").folder, "Wiki/Tasks", "already written from the repo's top");
  assert.deepEqual(folders(setup), ["Tasks", "Sprints"], "the marker's own setup isn't changed");
});
