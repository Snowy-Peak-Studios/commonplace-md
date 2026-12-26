// The ```date-reminders block: the open tasks due today or overdue, from each task's due date. Read-only, and only in
// the app: it reminds whoever opens the note, with no device notifications.
import { fieldProp, foldName, isDoneStatus, isoDate, isoDay } from "../vault.js";

export default {
  fences: ["date-reminders"],
  className: "date-reminders-block",
  css: "date-reminders.css",
  boxClasses: ["date-reminders"],
  nameWhenEmpty: true,
  inserts: [
    { id: "date-reminders", group: "Views", label: "Date reminders", about: "Open tasks due today or overdue, from their due dates.",
      text: "```date-reminders\ndays: 0\n```", select: "0",
      sample: "**Date reminders**\n\n*Overdue*\n\n- T-4 Fix the form · Dec 7 · 3 days late · To Do\n\n*Due today*\n\n- T-6 Send the draft · Dec 10 · today · In Progress" },
  ],
  fill: fillReminders,
};

const MAX_DAYS = 30;

/** A ```date-reminders block's options: `days: N` (0 to 30, default 0) also lists the tasks due in the next N days. */
export function dateRemindersOptions(src) {
  const options = { days: 0 };
  const seen = new Set();
  for (const line of String(src ?? "").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line);
    if (!m || m[1].toLowerCase() !== "days") throw Error("Use days in a date-reminders block, e.g. days: 3.");
    if (seen.has("days")) throw Error("The date-reminders option days is repeated.");
    seen.add("days");
    if (!/^\d+$/.test(m[2]) || Number(m[2]) > MAX_DAYS) throw Error(`Days must be a whole number from 0 to ${MAX_DAYS}.`);
    options.days = Number(m[2]);
  }
  return options;
}

/** True when `day` is a real calendar day: 2026-02-30 would roll over to Mar 2, so it is not. */
const realDay = (day) => { const t = Date.parse(`${day}T00:00:00Z`); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === day; };
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86400000;

/**
 * The open tasks to be reminded of on `today` (`YYYY-MM-DD`, the device's local day), from [{ path, props }]: `overdue`
 * (due before today, oldest first), `today` (due today) and, with `days` above 0, `soon` (due in the next `days` days,
 * soonest first). Each is { path, id, status, due, days } with `days` from today (negative when late). The due date and
 * the status and type come from the setup's fields, so renamed properties and custom statuses count. Finished tasks
 * (Done, Cancelled or the setup's last status) and epics are left out, and so are tasks with no due date or due later.
 */
export function dateReminders(notes, setup, today, { days = 0 } = {}) {
  const key = Object.fromEntries(["status", "type", "due"].map((k) => [k, fieldProp(setup, k)]));
  const now = dayNumber(today);
  const groups = { overdue: [], today: [], soon: [] };
  for (const n of notes ?? []) {
    const props = n.props ?? {};
    const due = isoDay(props[key.due]);
    if (!due || !realDay(due)) continue;
    if (foldName(props[key.type]) === "epic" || isDoneStatus(props[key.status], setup)) continue;
    const away = dayNumber(due) - now;
    const group = away < 0 ? "overdue" : away === 0 ? "today" : away <= days ? "soon" : null;
    if (group) groups[group].push({ path: n.path, id: String(props.id ?? "").trim(), status: String(props[key.status] ?? "").trim(), due, days: away });
  }
  const byDue = (a, b) => a.due.localeCompare(b.due) || a.id.localeCompare(b.id, undefined, { numeric: true }) || a.path.localeCompare(b.path);
  for (const list of Object.values(groups)) list.sort(byDue);
  return groups;
}

/** "Dec 7", read in UTC like the day itself. */
const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
const howFar = (away) => (away < 0 ? `${plural(-away, "day")} late` : away === 0 ? "today" : away === 1 ? "tomorrow" : `in ${plural(away, "day")}`);

function fillReminders(root, f, ctx) {
  const { fill, h, hrefFor, shownName, taskNotes, taskSetupOf } = ctx;
  const blocks = root.querySelectorAll(".date-reminders-block");
  if (!blocks.length) return;
  const setup = taskSetupOf(f.repo);
  const notes = setup ? taskNotes(f.repo, setup).notes : null;
  ctx.eachBlock(blocks, (el) => {
    // Embedded pages keep their fence, as other task blocks do.
    if (el.parentElement.closest(".embed-page")) return;
    if (!setup || !notes) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for due tasks…")); return; }
    let options;
    try { options = dateRemindersOptions(el.querySelector("code")?.textContent); }
    catch (e) { fill(el, h("p", { class: "bad", role: "status" }, e.message)); return; }
    const groups = dateReminders(notes, setup, isoDate(), options);
    const count = groups.overdue.length + groups.today.length + groups.soon.length;
    const row = (t) => h("li", {},
      h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path)),
      h("span", { class: "dr-meta" },
        h("time", { class: "dr-due", datetime: t.due, title: t.due }, `${shortDay(t.due)} · ${howFar(t.days)}`),
        t.status ? h("span", { class: "muted" }, ` · ${t.status}`) : null));
    // Not headings: a note's headings fold and fill its ```toc, and these belong to the block.
    const group = (name, list, cls) => (list.length ? h("div", { class: `dr-group ${cls}` },
      h("p", { class: "dr-label" }, `${name} (${list.length})`), h("ul", { class: "st-list", "aria-label": name }, list.map(row))) : null);
    el.replaceWith(h("section", { class: "date-reminders", "aria-label": "Date reminders" },
      h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Date reminders"),
        h("span", { class: "st-count" }, plural(count, "task"))),
      count ? [
        group("Overdue", groups.overdue, "dr-overdue"),
        group("Due today", groups.today, "dr-today"),
        group(options.days === 1 ? "Due tomorrow" : `Due in the next ${options.days} days`, groups.soon, "dr-soon"),
      ] : h("p", { class: "muted sprint-empty" }, options.days
        ? `Nothing is due today, overdue or due in the next ${plural(options.days, "day")}.` : "Nothing is due today or overdue.")));
  });
}
