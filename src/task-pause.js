// Saved pause state and elapsed pause intervals. No clock runs for a person.
const lower = value => String(value ?? "").trim().toLowerCase();
const timestamp = value => value instanceof Date ? value.getTime() : typeof value === "string" && value.trim() ? Date.parse(value) : NaN;
const minutes = value => {
  if (value == null || value === "") return 0;
  if ((typeof value !== "number" && typeof value !== "string") || !Number.isFinite(Number(value)) || Number(value) < 0) throw Error("Paused minutes must be a nonnegative number.");
  return Number(value);
};
export const isPaused = (props, statusKey = "status") => lower(props?.[statusKey]) === "paused";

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

/** Atomic field edits for one task or epic; child notes and the assignee are never changed. */
export function pauseEdits(props, { statusKey = "status", action, now = Date.now() } = {}) {
  if (!Number.isFinite(now)) throw Error("Invalid pause time.");
  const status = lower(props[statusKey]);
  minutes(props.paused_minutes);
  if (action === "pause") {
    if (status !== "in progress" || props.paused_since) throw Error("Only work in progress without an open pause can be paused.");
    return [[statusKey, "Paused"], ["paused_since", new Date(now).toISOString()]];
  }
  if (action !== "resume" || status !== "paused" || !props.paused_since) throw Error("Only paused work with a saved start can be resumed.");
  const total = pausedMinutes(props, { now });
  return [[statusKey, "In Progress"], ["paused_since", null], ["paused_minutes", total]];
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
