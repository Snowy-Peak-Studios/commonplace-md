// Saved pause state and elapsed pause intervals. No clock runs for a person.
const lower = value => String(value ?? "").trim().toLowerCase();
const timestamp = value => value instanceof Date ? value.getTime() : typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
const minutes = value => {
  if (value == null || value === "") return 0;
  if ((typeof value !== "number" && typeof value !== "string") || !Number.isFinite(Number(value)) || Number(value) < 0) throw Error("Paused minutes must be a nonnegative number.");
  return Number(value);
};
/** Paused and Waiting are one state: Waiting is the older name, still read in older notes. */
export const PAUSED = "Paused";
export const isPausedStatus = value => ["paused", "waiting"].includes(lower(value));
export const isPaused = (props, statusKey = "status") => isPausedStatus(props?.[statusKey]);
/** Review and finished work can't be paused; `done` tells a setup's finished statuses. */
const NOT_PAUSABLE = /^(testing|review|in review|done|cancell?ed|won'?t do)$/;
export const canPause = (props, { statusKey = "status", done = () => false } = {}) =>
  !isPaused(props, statusKey) && !NOT_PAUSABLE.test(lower(props?.[statusKey])) && !done(props?.[statusKey]);
/** The status Resume goes back to: the one saved at the pause, else To Do. */
export function resumeStatus(props, { done = () => false } = {}) {
  const from = String(props?.paused_from ?? "").trim();
  return from && !isPausedStatus(from) && !NOT_PAUSABLE.test(lower(from)) && !done(from) ? from : "To Do";
}
/** Clears what a pause wrote, for the keys the note has (an older Waiting note has `waiting_since`). */
export const pauseClears = props => ["paused_since", "paused_from", "waiting_since"].filter(k => props?.[k] != null && props[k] !== "").map(k => [k, ""]);

/** Completed pauses since a claim, plus only the overlapping part of an open pause. */
export function pausedMinutes(props, { now = Date.now(), since = 0, baseline = 0 } = {}) {
  if (!Number.isFinite(now) || !Number.isFinite(since)) throw Error("Invalid work interval.");
  const recorded = minutes(props.paused_minutes), before = minutes(baseline);
  if (recorded < before) throw Error("The paused-time total went backwards.");
  let total = recorded - before;
  if (props.paused_since != null && props.paused_since !== "") {
    const start = timestamp(props.paused_since);
    if (!Number.isFinite(start) || start > now) throw Error("The pause start is missing, invalid or in the future.");
    total += Math.max(0, now - Math.max(start, since)) / 60000;
  }
  return total;
}

/**
 * Atomic field edits for one task or epic; child notes and the assignee are never changed. Pause works in any
 * state but review and finished ones, and saves the state it left (`paused_from`); Resume goes back to it.
 */
export function pauseEdits(props, { statusKey = "status", action, now = Date.now(), done = () => false } = {}) {
  if (!Number.isFinite(now)) throw Error("Invalid pause time.");
  minutes(props.paused_minutes);
  if (action === "pause") {
    if (!canPause(props, { statusKey, done })) throw Error("Work in Testing, finished or already paused can't be paused.");
    return [[statusKey, PAUSED], ["paused_since", new Date(now).toISOString()], ["paused_from", String(props[statusKey] ?? "").trim() || "To Do"]];
  }
  if (action !== "resume" || !isPaused(props, statusKey)) throw Error("Only paused work can be resumed.");
  // An older Waiting note has no pause start: it resumes with no paused time added.
  const timed = props.paused_since != null && props.paused_since !== "";
  const total = timed ? pausedMinutes(props, { now }) : null;
  return [[statusKey, resumeStatus(props, { done })], ...pauseClears(props), ...(timed ? [["paused_minutes", total]] : [])];
}

/** An epic's saved pause wins; otherwise every unfinished direct part must itself be paused. Cycles are not paused. */
export function epicPaused(notes, path, { statusKey = "status", typeKey = "type", parentKey = "part_of", resolve, done = () => false, target = value => String(value ?? "") } = {}, seen = new Set()) {
  const note = notes.find(n => n.path === path);
  if (!note || seen.has(path)) return false;
  if (isPaused(note.props, statusKey)) return true;
  if (lower(note.props[typeKey]) !== "epic" || done(note.props[statusKey])) return false;
  const next = new Set(seen).add(path);
  const open = notes.filter(n => n.path !== path && !done(n.props[statusKey]) && target(n.props[parentKey]) && resolve(target(n.props[parentKey]), n.path) === path);
  return open.length > 0 && open.every(n => epicPaused(notes, n.path, { statusKey, typeKey, parentKey, resolve, done, target }, next));
}
