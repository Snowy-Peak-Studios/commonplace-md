import { test } from "node:test";
import assert from "node:assert/strict";
import { noteProps } from "../src/bases.js";
import { taskSetup } from "../src/vault.js";
import { addMonths, calendarEntries, calendarOptions, dateOf, entriesOn, moveDay, timeOn, viewWeeks, weekBars, weekStart } from "../src/blocks/calendar.js";

// Fictional notes; "today" is fixed so the days don't depend on the clock.
const today = "2026-12-12";
const setup = taskSetup({});
const task = (name, props) => ({ path: `Tasks/${name}.md`, props });
const note = (name, props) => ({ path: `Notes/${name}.md`, props });
const names = (entries) => entries.map((e) => e.path.split("/").at(-1).replace(".md", ""));

test("a task due December 10 is on December 10, and a task with no date isn't shown", () => {
  const entries = calendarEntries([task("Dated", { id: "T-6", status: "To Do", due: "2026-12-10" }), task("Undated", { id: "T-7", status: "To Do" }),
    task("Empty", { due: "" }), task("Words", { due: "soon" }), task("Impossible", { due: "2026-02-30" })], setup, today);
  assert.deepEqual(entries, [{ path: "Tasks/Dated.md", id: "T-6", prop: "due", start: "2026-12-10", end: "2026-12-10", time: "", endTime: "", task: true, status: "To Do", done: false, late: true }]);
  assert.deepEqual(names(entriesOn(entries, "2026-12-10")), ["Dated"]);
  assert.deepEqual(entriesOn(entries, "2026-12-09"), []);
  assert.deepEqual(entriesOn(entries, "2026-12-11"), []);
});

test("every date property counts, for notes too, but not when a note was made", () => {
  const notes = [note("Party", { date: new Date("2026-12-24T18:30:00Z"), created: "2026-12-01", Updated: "2026-12-02", tags: ["a"], pages: 2026 }),
    task("Form", { due: "2026-12-20", review: "2026-12-22 09:00", status: "Done" })];
  const entries = calendarEntries(notes, setup, today);
  assert.deepEqual(entries.map((e) => [e.path, e.prop, e.start, e.time, e.task, e.done]), [
    ["Tasks/Form.md", "due", "2026-12-20", "", true, true], ["Tasks/Form.md", "review", "2026-12-22", "09:00", true, true],
    ["Notes/Party.md", "date", "2026-12-24", "18:30", false, false]]);
  assert.deepEqual(calendarEntries(notes, setup, today, { dates: ["created", "review"] }).map((e) => e.prop), ["created", "review"]);
});

test("a start and an end date are one entry over all its days", () => {
  const on = (props, dates) => calendarEntries([note("Trip", props)], setup, today, { dates }).map((e) => [e.prop, e.start, e.end]);
  assert.deepEqual(on({ start: "2026-12-10", end: "2026-12-14" }), [["start – end", "2026-12-10", "2026-12-14"]]);
  assert.deepEqual(on({ start_date: "2026-12-10", end_date: "2026-12-10" }), [["start_date – end_date", "2026-12-10", "2026-12-10"]]);
  assert.deepEqual(on({ "Trip from": "2026-12-10", "Trip to": "2026-12-11" }), [["Trip from – Trip to", "2026-12-10", "2026-12-11"]]);
  assert.deepEqual(on({ start: "2026-12-10" }), [["start", "2026-12-10", "2026-12-10"]]);
  assert.deepEqual(on({ end: "2026-12-10" }), [["end", "2026-12-10", "2026-12-10"]]);
  assert.deepEqual(on({ start: "2026-12-14", end: "2026-12-10" }), [["end", "2026-12-10", "2026-12-10"], ["start", "2026-12-14", "2026-12-14"]], "an end before the start is no span");
  assert.deepEqual(on({ start: "2026-12-10", end: "2026-12-14" }, ["start"]), [["start", "2026-12-10", "2026-12-10"]]);
  assert.deepEqual(on({ restart: "2026-12-10", rend: "2026-12-14" }), [["restart", "2026-12-10", "2026-12-10"], ["rend", "2026-12-14", "2026-12-14"]]);
  const trip = calendarEntries([note("Trip", { start: "2026-12-30", end: "2027-01-02" })], setup, today);
  assert.equal(entriesOn(trip, "2027-01-01").length, 1);
});

test("a renamed due date and the project's own last status count", () => {
  const own = taskSetup({ folder: "Work", fields: { due: { on: true, prop: "deadline" }, status: { on: true, values: ["Open", "Shipped"] } } });
  const entries = calendarEntries([{ path: "Work/A.md", props: { deadline: "2026-12-01", status: "Open" } }, { path: "Work/B.md", props: { deadline: "2026-12-01", status: "Shipped" } }], own, today);
  assert.deepEqual(entries.map((e) => [e.path, e.late, e.done]), [["Work/A.md", true, false], ["Work/B.md", false, true]]);
});

test("dates, with or without a time", () => {
  assert.deepEqual(dateOf("2026-12-10"), { day: "2026-12-10", time: "" });
  assert.deepEqual(dateOf(new Date("2026-12-10T00:00:00Z")), { day: "2026-12-10", time: "" });
  assert.deepEqual(dateOf("2026-12-10T14:30:00+01:00"), { day: "2026-12-10", time: "14:30" });
  for (const value of ["2026-12-10 to 2026-12-12", "2026-12-101", "2026-12-10 25:99", "2026-12-10 3 people", "10.12.2026", "2026-13-01", "", null, 20261210, ["2026-12-10"], new Date(NaN)]) assert.equal(dateOf(value), null, String(value));
});

test("the days of each view, and moving between them", () => {
  assert.equal(weekStart("2026-12-13"), "2026-12-07");
  assert.equal(weekStart("2026-12-13", "sunday"), "2026-12-13");
  assert.deepEqual(viewWeeks("day", today), [[today]]);
  assert.deepEqual([viewWeeks("week", today)[0][0], viewWeeks("week", today)[0][6]], ["2026-12-07", "2026-12-13"]);
  const december = viewWeeks("month", today);
  assert.deepEqual([december.length, december[0][0], december.at(-1)[6]], [5, "2026-11-30", "2027-01-03"]);
  assert.equal(viewWeeks("month", "2027-02-10").length, 4, "February 2027 starts on a Monday");
  assert.equal(addMonths("2026-12-31", 2), "2027-02-28");
  assert.equal(addMonths("2027-01-15", -1), "2026-12-15");
  assert.deepEqual(VIEW_STEPS.map(([view, by]) => moveDay(view, "2026-12-31", by)), ["2027-01-01", "2026-12-24", "2027-01-31"]);
  // Across a clock change, still one day at a time.
  assert.equal(moveDay("day", "2026-10-25", 1), "2026-10-26");
});
const VIEW_STEPS = [["day", 1], ["week", -1], ["month", 1]];

test("a week's bars never overlap, and the rest is counted", () => {
  const notes = [note("Long", { start: "2026-12-01", end: "2026-12-09" }), note("Trip", { start: "2026-12-08", end: "2026-12-20" }), ...["A", "B", "C"].map((n) => task(n, { due: "2026-12-09" })), task("D", { due: "2026-12-07" })];
  const { bars, more } = weekBars(calendarEntries(notes, setup, today), viewWeeks("week", "2026-12-09")[0]);
  assert.deepEqual(bars.map((b) => [names([b.entry])[0], b.from, b.to, b.lane, b.before, b.after]), [
    ["Long", 0, 2, 0, true, false], ["D", 0, 0, 1, false, false], ["Trip", 1, 6, 1, false, true], ["A", 2, 2, 2, false, false]]);
  assert.deepEqual(more, [0, 0, 2, 0, 0, 0, 0]);
});

test("the block's options", () => {
  assert.deepEqual(calendarOptions(""), { view: "month", folder: "", dates: [], week: "monday" });
  assert.deepEqual(calendarOptions("view: Week\nfolder: /Notes/Trips/\ndates: Due, start_date\n# a comment\nweek: sunday"),
    { view: "week", folder: "Notes/Trips", dates: ["due", "start_date"], week: "sunday" });
  for (const [src, said] of [["view: year", /day, week or month/], ["week: friday", /monday or sunday/], ["colour: red", /Use view/], ["view: day\nview: week", /repeated/], ["constructor: x", /Use view/]]) assert.throws(() => calendarOptions(src), said);
});

test("dates as a note's front matter gives them", () => {
  const props = noteProps('---\ndue: 2026-12-10\nmeeting: 2026-12-11 9:05\nquoted: "2026-12-11T00:30:00+01:00"\nplain: 2026-12-11T00:30:00+01:00\n---\n');
  const entries = calendarEntries([task("A", props)], setup, today);
  // An unquoted time with a zone reaches the app as a moment, so it shows in UTC (docs/blocks.md says so).
  assert.deepEqual(entries.map((e) => [e.prop, e.start, e.time]), [["due", "2026-12-10", ""], ["plain", "2026-12-10", "23:30"], ["quoted", "2026-12-11", "00:30"], ["meeting", "2026-12-11", "09:05"]]);
});

test("the time an entry shows on each of its days", () => {
  const one = (props) => calendarEntries([note("A", props)], setup, today)[0];
  assert.equal(timeOn(one({ start: "2026-12-10 09:00", end: "2026-12-10 10:30" }), "2026-12-10"), "09:00–10:30");
  assert.equal(timeOn(one({ start: "2026-12-10", end: "2026-12-10 10:30" }), "2026-12-10"), "until 10:30");
  assert.equal(timeOn(one({ date: "2026-12-10 09:00" }), "2026-12-10"), "09:00");
  const trip = one({ start: "2026-12-10 09:00", end: "2026-12-12 18:00" });
  assert.deepEqual(["2026-12-10", "2026-12-11", "2026-12-12"].map((day) => timeOn(trip, day)), ["09:00", "", "until 18:00"]);
});

test("a task is late by its due date, also when that ends a span", () => {
  const own = taskSetup({ fields: { due: { on: true, prop: "end_date" } } });
  const late = (props) => calendarEntries([task("A", { status: "To Do", ...props })], own, today).map((e) => e.late);
  assert.deepEqual(late({ start_date: "2026-12-01", end_date: "2026-12-05" }), [true]);
  assert.deepEqual(late({ start_date: "2026-12-01", end_date: "2026-12-12" }), [false], "due today is not late");
  assert.deepEqual(late({ start_date: "2026-12-01" }), [false]);
});

test("odd properties don't stop the calendar", () => {
  const odd = JSON.parse('{"id":{"toString":1},"status":{"toString":1},"due":"2026-12-10","__proto__":"2026-12-11"}');
  assert.deepEqual(calendarEntries([task("Odd", odd)], setup, today).map((e) => [e.prop, e.id, e.status]), [["due", "", ""], ["__proto__", "", ""]]);
  const started = Date.now();
  assert.deepEqual(calendarEntries([note("Long", { [`${"-start".repeat(40000)}\n`]: "2026-12-10" })], setup, today), []);
  assert.ok(Date.now() - started < 500);
});
