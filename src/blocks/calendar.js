// The ```calendar block: the notes and tasks that have a date, by day, week or month. Read-only: every entry opens its
// note. The view and the day on the screen are kept while the app is open, not saved in the note.
import { fieldProp, isDoneStatus, isoDate, isoDay, isSetupTask } from "../vault.js";

export default {
  fences: ["calendar"],
  className: "calendar-block",
  css: "calendar.css",
  boxClasses: ["calendar"],
  nameWhenEmpty: true,
  inserts: [
    { id: "calendar", group: "Views", label: "Calendar", about: "Notes and tasks on their dates, by day, week or month.",
      text: "```calendar\nview: month\n```", select: "month",
      sample: "**December 2026**\n\n| Mon | Tue | Wed | Thu | Fri |\n| --- | --- | --- | --- | --- |\n| 7 | 8 | 9 | 10 | 11 |\n| | T-4 Fix the form | | T-6 Send the draft | Team trip |" },
  ],
  fill: fillCalendars,
};

const VIEWS = ["day", "week", "month"];
const DAY_MS = 86400000;
/** Entries a month's week shows on top of each other; the rest of a day is behind "+2 more". */
export const MONTH_LANES = 3;

/** Properties that say when a note was written, not when something happens: shown only when `dates` names them. */
const QUIET = new Set(["created", "created_at", "date created", "updated", "updated_at", "modified", "modified_at", "date modified", "last_modified"]);
const SPANS = [["start", "end"], ["starts", "ends"], ["begin", "end"], ["begins", "ends"], ["from", "to"], ["from", "until"]]
  .map(([from, to]) => [new RegExp(`^(|.*[ _-])${from}([ _-].*|)$`), to]);
const LONGEST_NAME = 100; // a longer property name is no date to show

const words = (text) => text.split(",").map((x) => x.trim()).filter(Boolean);

/** A ```calendar block's options, one per line: view, folder, dates, week. */
export function calendarOptions(src) {
  const options = { view: "month", folder: "", dates: [], week: "monday" };
  const seen = new Set();
  for (const line of String(src ?? "").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line);
    const key = m?.[1].toLowerCase();
    if (!m || !Object.hasOwn(options, key)) throw Error("Use view, folder, dates or week in a calendar block, e.g. view: week.");
    if (seen.has(key)) throw Error(`The calendar option ${key} is repeated.`);
    seen.add(key);
    const value = m[2];
    if (key === "view" && !VIEWS.includes(value.toLowerCase())) throw Error("View must be day, week or month.");
    if (key === "week" && !["monday", "sunday"].includes(value.toLowerCase())) throw Error("Week must be monday or sunday, the day a week starts on.");
    if (key === "dates") options.dates = words(value).map((x) => x.toLowerCase());
    else options[key] = key === "folder" ? value.replace(/^\/+|\/+$/g, "") : value.toLowerCase();
  }
  return options;
}

// ---- days, counted in UTC so no clock change moves one ----

const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const dayOf = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10);
export const addDays = (day, n) => dayOf(dayNumber(day) + n);
/** True for a real calendar day: 2026-02-30 would roll over, so it is not. */
const realDay = (day) => { const n = dayNumber(day); return !Number.isNaN(n) && dayOf(n) === day; };

/** The same day in another month, or that month's last day (Jan 31 and one month on is Feb 28). */
export function addMonths(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** The first day of a day's week. */
export function weekStart(day, week = "monday") {
  const at = new Date(`${day}T00:00:00Z`).getUTCDay();
  return addDays(day, -(week === "sunday" ? at : (at + 6) % 7));
}

/** The weeks a view shows, each a list of days: one day, one week, or the whole weeks a month touches. */
export function viewWeeks(view, day, week = "monday") {
  if (view === "day") return [[day]];
  const whole = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
  if (view === "week") return [whole(weekStart(day, week))];
  const month = day.slice(0, 7), weeks = [];
  for (let start = weekStart(`${month}-01`, week); start.slice(0, 7) <= month; start = addDays(start, 7)) weeks.push(whole(start));
  return weeks;
}

/** The day to show after Back (`by` -1) or Forward (1). */
export const moveDay = (view, day, by) => (view === "month" ? addMonths(day, by) : addDays(day, view === "week" ? 7 * by : by));

// ---- what is on the calendar ----

/** A property's day, and its time when it has one: { day, time }; null when it isn't a date. */
export function dateOf(value) {
  if (typeof value !== "string" && !(value instanceof Date)) return null;
  const day = isoDay(value);
  if (!day || !realDay(day)) return null;
  const rest = (value instanceof Date ? value.toISOString() : value.trim()).slice(10);
  if (!rest) return { day, time: "" };
  const m = /^[T ](\d|[01]\d|2[0-3]):([0-5]\d)(:\d\d(\.\d+)?)? ?(Z|[+-]\d\d:?\d\d)?$/.exec(rest);
  if (!m) return null; // "2026-12-10 to 2026-12-12" is text, not a date
  const time = `${m[1].padStart(2, "0")}:${m[2]}`;
  return { day, time: time === "00:00" ? "" : time };
}

/** The property that ends what `key` starts: end for start, end_date for start_date, "trip end" for "trip start". */
function endOf(key, names) {
  for (const [from, to] of SPANS) {
    const m = from.exec(key);
    const end = m && `${m[1]}${to}${m[2]}`;
    if (end && names.has(end)) return end;
  }
  return "";
}

/**
 * What a calendar shows, from [{ path, props }]: one entry per date a note has, { path, id, prop, start, end, time, endTime,
 * task, status, done, late }. A start and an end date make one entry over all its days. A note with no date has none. `dates`
 * (lower case) keeps only those properties; without it every date counts, but not when a note was made or changed.
 * `late` is an open task whose due date is before `today`.
 */
export function calendarEntries(notes, setup, today, { dates = [] } = {}) {
  const due = fieldProp(setup, "due").toLowerCase(), statusKey = fieldProp(setup, "status");
  const text = (v) => (["string", "number"].includes(typeof v) ? String(v).trim() : "");
  const entries = [];
  for (const note of notes ?? []) {
    const props = note.props ?? {};
    const found = new Map(); // lower-case name -> { prop, day, time }
    for (const [prop, value] of Object.entries(props)) {
      const date = prop.length > LONGEST_NAME ? null : dateOf(value), name = prop.toLowerCase();
      if (date && (dates.length ? dates.includes(name) : !QUIET.has(name))) found.set(name, { prop, ...date });
    }
    if (!found.size) continue;
    const task = isSetupTask(setup, note.path);
    const status = task ? text(props[statusKey]) : "";
    const done = task && isDoneStatus(status, setup);
    const late = (d) => d.prop.toLowerCase() === due && d.day < today;
    const add = (d, to = null) => entries.push({
      path: note.path, id: task ? text(props.id) : "", prop: to ? `${d.prop} – ${to.prop}` : d.prop,
      start: d.day, end: (to ?? d).day, time: d.time, endTime: to?.time ?? "", task, status, done,
      late: task && !done && (late(d) || (to !== null && late(to))),
    });
    const ends = new Set();
    for (const [name, d] of found) {
      const end = endOf(name, found);
      if (!end || found.get(end).day < d.day) continue;
      ends.add(end).add(name);
      add(d, found.get(end));
    }
    for (const [name, d] of found) if (!ends.has(name)) add(d);
  }
  // Long ones first within a day, so their bars stay on top; then by time and name.
  return entries.sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end) || a.time.localeCompare(b.time)
    || a.path.localeCompare(b.path, undefined, { numeric: true }) || a.prop.localeCompare(b.prop));
}

/** The entries on one day, the ones over several days first, then by time. */
export const entriesOn = (entries, day) => entries.filter((e) => e.start <= day && day <= e.end);

/**
 * A week's bars: { bars: [{ entry, from, to, lane, before, after }], more: [hidden entries per day] }. `from` and `to`
 * count the week's days from 0; `before` and `after` say the entry goes on outside this week. No two bars in one lane
 * share a day; past `lanes` they are only counted.
 */
export function weekBars(entries, days, lanes = MONTH_LANES) {
  const first = days[0], last = days.at(-1), base = dayNumber(first);
  const ends = [], bars = [], more = days.map(() => 0);
  for (const entry of entries) {
    if (entry.end < first || entry.start > last) continue;
    const from = Math.max(0, dayNumber(entry.start) - base), to = Math.min(days.length - 1, dayNumber(entry.end) - base);
    let lane = ends.findIndex((end) => end < from);
    if (lane < 0) lane = ends.length;
    ends[lane] = to;
    if (lane < lanes) bars.push({ entry, from, to, lane, before: entry.start < first, after: entry.end > last });
    else for (let i = from; i <= to; i++) more[i]++;
  }
  return { bars, more };
}

// ---- drawing it ----

const say = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });
const longDay = (day) => say(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function viewTitle(view, day, week) {
  if (view === "day") return longDay(day);
  if (view === "month") return say(day, { month: "long", year: "numeric" });
  const from = weekStart(day, week), to = addDays(from, 6);
  return `${say(from, { month: "short", day: "numeric" })} – ${say(to, { month: "short", day: "numeric", year: "numeric" })}`;
}

/** An entry's time on one of its days: "09:00", "09:00–10:30", "until 10:30" on its last day, "" on the days between. */
export function timeOn(entry, day) {
  if (entry.start === entry.end && entry.time) return [entry.time, entry.endTime].filter(Boolean).join("–");
  return day === entry.start && entry.time ? entry.time : day === entry.end && entry.endTime ? `until ${entry.endTime}` : "";
}

/** The entries of a list of notes, worked out once: a note is drawn again at every key while its preview is open. */
const worked = new WeakMap(); // notes -> { key, setup, entries }
function entriesOf(notes, setup, today, options, source) {
  const key = `${today}\n${source}`;
  let known = worked.get(notes);
  if (known?.key !== key || known.setup !== setup) worked.set(notes, known = { key, setup, entries: calendarEntries(notes, setup, today, options) });
  return known.entries;
}

const shown = new Map(); // which note's which block -> { source, view, day }: where the person is, until the app closes

function fillCalendars(root, f, ctx) {
  const { fill, h, notesWithProps, taskSetupOf } = ctx;
  ctx.eachBlock(root.querySelectorAll(".calendar-block"), (el, n) => {
    // Embedded pages keep their fence, as other task blocks do.
    if (el.parentElement.closest(".embed-page")) return;
    const source = el.querySelector("code")?.textContent ?? "";
    let options;
    try { options = calendarOptions(source.trim() === "calendar" ? "" : source); }
    catch (e) { fill(el, h("p", { class: "bad", role: "status" }, e.message)); return; }
    const setup = taskSetupOf(f.repo);
    const under = options.folder ? `${options.folder}/`.toLowerCase() : "";
    const notes = setup ? notesWithProps(f.repo, `calendar:${under}`, (p) => /\.md$/i.test(p) && p.toLowerCase().startsWith(under)).notes : null;
    if (!notes) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for dates…")); return; }
    if (under && !notes.length) { fill(el, h("p", { class: "muted", role: "status" }, `No notes in the folder ${options.folder}.`)); return; }
    const key = `${f.repo.id}\n${f.path}\n${n}`;
    let state = shown.get(key);
    if (state?.source !== source) shown.set(key, state = { source, view: options.view, day: isoDate() });
    const box = h("div"); // redrawn by its own buttons; the note's fold arrow sits beside it and stays
    const said = h("p", { class: "cal-said", role: "status" });
    drawCalendar(box, { f, ctx, options, state, said, entriesFor: (today) => entriesOf(notes, setup, today, options, source) });
    el.replaceWith(h("section", { class: "calendar", "aria-label": "Calendar" }, box, said));
  });
}

function drawCalendar(box, cal) {
  const { f, ctx: { fill, h, hrefFor, shownName }, options, state, said } = cal;
  const { view, day } = state;
  const today = isoDate(), entries = cal.entriesFor(today); // asked for each time: the note may stay open past midnight
  // After a button, the keyboard stays on it (or on the day it went to).
  const go = (next, focus) => {
    Object.assign(state, next);
    drawCalendar(box, cal);
    said.textContent = viewTitle(state.view, state.day, options.week);
    box.querySelector(`[data-cal="${focus}"]`)?.focus();
  };
  const button = (id, text, next, props = {}) => h("button", { type: "button", "data-cal": id, onclick: () => go(next, id), ...props }, text);
  const when = (e) => (e.start === e.end ? longDay(e.start) : `${longDay(e.start)} – ${longDay(e.end)}`);
  const about = (e) => [timeOn(e, e.start), [e.id, shownName(e.path)].filter(Boolean).join(" "), e.prop, e.late ? `${e.status || "Open"}, late` : e.status, when(e)].filter(Boolean).join(" · ");
  const look = (e) => `${e.task ? "cal-task" : "cal-note"}${e.done ? " cal-done" : ""}${e.late ? " cal-late" : ""}`;
  const mark = (e) => (e.late ? "!" : e.done && !/^(cancell?ed|won.?t do)$/i.test(e.status) ? "✓" : "");
  const name = (e, d) => [mark(e) ? h("span", { class: "cal-mark", "aria-hidden": "true" }, mark(e)) : null, timeOn(e, d) ? h("span", { class: "cal-time" }, timeOn(e, d)) : null, e.id ? h("span", { class: "cal-id" }, e.id) : null, shownName(e.path)];

  const weeks = viewWeeks(view, day, options.week);
  const from = weeks[0][0], to = weeks.at(-1).at(-1);
  const inView = view === "month" ? entries.filter((e) => e.start.slice(0, 7) <= day.slice(0, 7) && e.end.slice(0, 7) >= day.slice(0, 7))
    : entries.filter((e) => e.start <= to && e.end >= from);

  // Arrow keys move over the days of a month, also into the next one.
  const onDayKey = (e) => {
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const next = by ? addDays(e.currentTarget.dataset.day, by) : e.key === "PageUp" ? addMonths(day, -1) : e.key === "PageDown" ? addMonths(day, 1) : null;
    if (!next || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    go({ day: next }, `day-${next}`);
  };

  const monthWeek = (days) => {
    const { bars, more } = weekBars(entries, days);
    return h("div", { class: "cal-week" },
      days.map((d, i) => {
        const count = entriesOn(entries, d).length;
        return h("div", { class: `cal-cell${d === today ? " cal-now" : ""}${d.slice(0, 7) === day.slice(0, 7) ? "" : " cal-out"}`, style: `grid-column: ${i + 1}` },
          h("button", { type: "button", class: "cal-day", "data-cal": `day-${d}`, "data-day": d, tabindex: d === day ? "0" : "-1", "aria-current": d === today ? "date" : null,
            "aria-label": `${longDay(d)}, ${plural(count, "entry", "entries")}`,
            onclick: () => go({ view: "day", day: d }, "view-day"), onkeydown: onDayKey }, String(Number(d.slice(8)))));
      }),
      bars.map((b) => h("a", { class: `cal-bar ${look(b.entry)}${b.before ? " cal-before" : ""}${b.after ? " cal-after" : ""}`, href: hrefFor(f.repo, b.entry.path),
        title: about(b.entry), "aria-label": about(b.entry), style: `grid-column: ${b.from + 1} / ${b.to + 2}; grid-row: ${b.lane + 2}` }, name(b.entry, days[b.from]))),
      more.map((count, i) => (count ? h("button", { type: "button", class: "cal-more", "data-cal": `more-${days[i]}`, "aria-label": `${count} more on ${longDay(days[i])}`,
        style: `grid-column: ${i + 1}; grid-row: ${MONTH_LANES + 2}`, onclick: () => go({ view: "day", day: days[i] }, "view-day") }, `+${count}`, h("span", {}, " more")) : null)));
  };

  const dayList = (d) => {
    const list = entriesOn(entries, d);
    const length = (e) => dayNumber(e.end) - dayNumber(e.start) + 1;
    return h("div", { class: `cal-list${d === today ? " cal-now" : ""}`, role: "group", "aria-label": longDay(d) },
      view === "week" ? h("p", { class: "cal-label" }, h("button", { type: "button", "data-cal": `open-${d}`, "aria-label": `Open ${longDay(d)}`, "aria-current": d === today ? "date" : null, onclick: () => go({ view: "day", day: d }, "view-day") },
        h("span", {}, say(d, { weekday: "short" })), " ", h("strong", {}, String(Number(d.slice(8)))))) : null,
      list.length ? h("ul", {}, list.map((e) => h("li", { class: look(e) }, h("a", { href: hrefFor(f.repo, e.path) }, name(e, d)),
        h("span", { class: "cal-meta" }, [e.prop, length(e) > 1 ? `day ${dayNumber(d) - dayNumber(e.start) + 1} of ${length(e)}` : "", e.late ? `${e.status || "Open"}, late` : e.status].filter(Boolean).join(" · ")))))
        : h("p", { class: "cal-none" }, view === "day" ? "Nothing on this day." : "–"));
  };

  const unit = { day: "day", week: "week", month: "month" }[view];
  fill(box,
    h("div", { class: "cal-head" },
      h("p", { class: "cal-title" }, viewTitle(view, day, options.week)),
      h("div", { class: "cal-tools" },
        button("back", "‹", { day: moveDay(view, day, -1) }, { class: "cal-step", "aria-label": `Previous ${unit}`, title: `Previous ${unit}` }),
        h("button", { type: "button", "data-cal": "today", onclick: () => go({ day: isoDate() }, "today") }, "Today"),
        button("forward", "›", { day: moveDay(view, day, 1) }, { class: "cal-step", "aria-label": `Next ${unit}`, title: `Next ${unit}` }),
        h("span", { class: "cal-views", role: "group", "aria-label": "View" },
          VIEWS.map((v) => button(`view-${v}`, v[0].toUpperCase() + v.slice(1), { view: v }, { "aria-pressed": String(v === view) }))))),
    view === "month" ? h("div", { class: "cal-month" },
      h("div", { class: "cal-names", "aria-hidden": "true" }, weeks[0].map((d) => h("span", {}, say(d, { weekday: "short" })))), weeks.map(monthWeek))
      : h("div", { class: `cal-days cal-by-${view}` }, weeks[0].map(dayList)),
    inView.length || view === "day" ? null : h("p", { class: "cal-none cal-empty" }, options.dates.length && !entries.length
      ? `No note here has a date in ${options.dates.join(" or ")}.` : `No dates in this ${unit}.`));
}
