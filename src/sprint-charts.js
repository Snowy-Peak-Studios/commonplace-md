// Sprint charts use saved GitHub snapshots; no current task list is substituted for missing history.
import { yamlLoad } from "../vendor/vendor.js";
import { splitFrontMatter, fieldProp, isSetupTask, isDoneStatus, finishedTaskStatus, linkTarget, LinkIndex } from "./vault.js";

const DAY = 86400000;
export const chartToday = () => new Date().toISOString().slice(0, 10);
function dayNumber(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw Error("A sprint needs valid start and end dates.");
  const n = Date.parse(day + "T00:00:00Z");
  if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== day) throw Error("A sprint has an invalid date.");
  return n / DAY;
}
const dayAt = n => new Date(n * DAY).toISOString().slice(0, 10);
export function sprintChartOptions(src) {
  const options = {};
  for (const line of src.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^(show|sprint|range):\s*(.*?)\s*$/.exec(line);
    if (!m) throw Error("Use show, sprint or range in a sprint-chart block.");
    if (Object.hasOwn(options, m[1])) throw Error("A sprint-chart option is repeated.");
    options[m[1]] = m[2];
  }
  const show = options.show || "burndown";
  if (!["burndown", "velocity"].includes(show)) throw Error("Use show: burndown or show: velocity.");
  const range = options.range === undefined ? 6 : Number(options.range);
  if (!Number.isInteger(range) || range < 1 || range > 12) throw Error("Range must be from 1 to 12 past sprints.");
  return { show, sprint: options.sprint || "", range };
}

/** Start-of-sprint baseline, followed by UTC day-end snapshots; today is saved work so far. */
export function burndownDays(sprint, today) {
  const start = dayNumber(sprint.start), end = dayNumber(sprint.end), now = dayNumber(today);
  if (end < start || end - start >= 90) throw Error("A chart needs a sprint lasting 1–90 days.");
  if (now < start) throw Error("This sprint has not started yet.");
  const out = [{ date: sprint.start, at: start, until: new Date(start * DAY - 1).toISOString(), baseline: true }];
  for (let n = start; n <= Math.min(end, now); n++) out.push({ date: dayAt(n), at: n + 1, until: new Date((n + 1) * DAY - 1).toISOString(), baseline: false });
  return out;
}

function sprintMembers(notes, sprint, setup, sprintPaths) {
  const index = new LinkIndex([...sprintPaths, ...notes.map(n => n.path)]);
  return notes.filter(n => isSetupTask(setup, n.path) && String(n.props[fieldProp(setup, "type")] ?? "").trim().toLowerCase() !== "epic"
    && index.resolve(linkTarget(n.props[fieldProp(setup, "sprint")]), n.path) === sprint.path);
}
function scale(notes, setup) {
  const prop = fieldProp(setup, "estimate");
  const valid = n => n.props[prop] !== "" && n.props[prop] != null && (typeof n.props[prop] === "number" || typeof n.props[prop] === "string" && n.props[prop].trim() !== "") && Number.isFinite(Number(n.props[prop])) && Number(n.props[prop]) >= 0;
  const estimates = notes.length > 0 && notes.every(valid);
  return { unit: estimates ? setup?.fields.find(f => f.key === "estimate")?.unit || "points" : "tasks",
    fallback: notes.length > 0 && !estimates, value: n => estimates ? Number(n.props[prop]) : 1 };
}

export function burndownSeries(sprint, snapshots, setup, sprintPaths = [sprint.path]) {
  const members = snapshots.map(s => sprintMembers(s.notes, sprint, setup, sprintPaths));
  const units = scale(members.flat(), setup), status = fieldProp(setup, "status");
  const values = members.map(ns => ns.filter(n => !isDoneStatus(n.props[status], setup)).reduce((sum, n) => sum + units.value(n), 0));
  const start = dayNumber(sprint.start), finish = dayNumber(sprint.end) + 1, initial = values[0] ?? 0;
  return { kind: "burndown", title: sprint.name, unit: units.unit, fallback: units.fallback,
    rows: snapshots.map((s, i) => ({ label: s.baseline ? s.date + " start" : s.date, at: s.at, value: values[i], ideal: initial * Math.max(0, (finish - s.at) / (finish - start)) })),
    start, finish, initial };
}

/** Successful completions at each sprint's saved end date, not their status today. */
export function velocitySeries(samples, setup, sprintPaths = samples.map(s => s.sprint.path)) {
  const status = fieldProp(setup, "status"), final = finishedTaskStatus(setup).toLowerCase();
  const done = samples.map(s => sprintMembers(s.notes, s.sprint, setup, sprintPaths).filter(n => String(n.props[status] ?? "").trim().toLowerCase() === final && !/^(cancelled|canceled|won.t do)$/i.test(String(n.props[status] ?? "").trim())));
  const units = scale(done.flat(), setup);
  const sprintIndex = new LinkIndex(sprintPaths);
  const unassigned = new Set(samples.flatMap(s => s.notes.filter(n => isSetupTask(setup, n.path) && String(n.props[fieldProp(setup, "type")] ?? "").trim().toLowerCase() !== "epic" && String(n.props[status] ?? "").trim().toLowerCase() === final && (!linkTarget(n.props[fieldProp(setup, "sprint")]) || !sprintIndex.resolve(linkTarget(n.props[fieldProp(setup, "sprint")]), n.path))).map(n => n.path))).size;
  return { kind: "velocity", title: "Past sprints", unit: units.unit, fallback: units.fallback, unassigned,
    rows: samples.map((s, i) => ({ label: s.sprint.name, date: s.sprint.end, value: done[i].reduce((sum, n) => sum + units.value(n), 0) })) };
}

// Only immutable historical properties live here, in memory, scoped to a client and vault.
const historicalClients = new WeakMap();
function historicalBlobs(github, repo) {
  if (!historicalClients.has(github)) historicalClients.set(github, new Map());
  const scopes = historicalClients.get(github);
  const key = JSON.stringify([repo.owner, repo.repo, repo.branch, repo.folder || ""]);
  const cache = scopes.get(key) || new Map();
  scopes.delete(key); scopes.set(key, cache);
  if (scopes.size > 8) scopes.delete(scopes.keys().next().value);
  return cache;
}
function historicalProps(text) {
  const fm = splitFrontMatter(text), props = fm ? yamlLoad(fm.raw) ?? {} : {};
  if (typeof props !== "object" || Array.isArray(props)) throw Error("A historical task has invalid properties.");
  return props;
}

/** A bounded reader. Raw history never passes through the editable device mirror. */
export function sprintSnapshotReader(github, repo, setup, { ref, current = () => true } = {}) {
  const revisions = new Map(), trees = new Map(), seen = new Set(), blobs = historicalBlobs(github, repo);
  const prefix = repo.folder ? repo.folder.replace(/\/+$/, "") + "/" : "";
  const check = () => { if (!current()) throw Error("The chart selection changed."); };
  return async until => {
    check();
    if (!ref) throw Error("The branch revision is unavailable. Reload from GitHub and retry.");
    if (!revisions.has(until)) revisions.set(until, github.commitBefore(repo, until, ref));
    const sha = await revisions.get(until); check();
    if (!sha) return []; // before the repository's first commit: a known empty snapshot
    if (!trees.has(sha)) trees.set(sha, (async () => {
      const data = await github.treeAt(repo, sha); check();
      if (data.truncated) throw Error("GitHub returned an incomplete tree. No partial chart is shown.");
      const files = data.tree.filter(e => e.type === "blob" && e.path.startsWith(prefix) && isSetupTask(setup, e.path.slice(prefix.length)));
      if (files.length > 2000) throw Error("This snapshot has over 2000 task notes; no partial chart is shown.");
      const notes = [];
      for (let i = 0; i < files.length; i += 50) {
        check();
        const batch = files.slice(i, i + 50);
        for (const f of batch) seen.add(f.sha);
        if (seen.size > 5000) throw Error("This chart needs over 5000 task revisions. Try a shorter velocity range.");
        const missing = [...new Set(batch.map(f => f.sha))].filter(sha => !blobs.has(sha));
        if (missing.length) {
          const loading = github.blobTextsAt(repo, missing).then(texts => texts.map(historicalProps));
          missing.forEach((sha, j) => {
            const pending = loading.then(props => props[j]).catch(error => {
              if (blobs.get(sha) === pending) blobs.delete(sha);
              throw error;
            });
            blobs.set(sha, pending);
          });
        }
        const props = await Promise.all(batch.map(f => blobs.get(f.sha)));
        while (blobs.size > 5000) blobs.delete(blobs.keys().next().value);
        check();
        batch.forEach((f,j) => notes.push({ path: f.path.slice(prefix.length), props: structuredClone(props[j]) }));
      }
      check(); return notes;
    })());
    return trees.get(sha);
  };
}

export async function loadSprintChart(github, repo, setup, { options, sprint = null, past = [], sprintPaths = [], ref, today = chartToday(), current }) {
  const snapshot = sprintSnapshotReader(github, repo, setup, { ref, current });
  if (options.show === "burndown") {
    if (!sprint) throw Error("No matching sprint is available.");
    const samples = [];
    for (const day of burndownDays(sprint, today)) samples.push({ ...day, notes: await snapshot(day.until) });
    return burndownSeries(sprint, samples, setup, sprintPaths);
  }
  const chosen = past.filter(s => s.end && s.end < today).sort((a,b) => b.end.localeCompare(a.end) || b.path.localeCompare(a.path)).slice(0, options.range).reverse();
  if (!chosen.length) throw Error("No past sprints with end dates are available.");
  const samples = [];
  for (const s of chosen) { dayNumber(s.end); samples.push({ sprint: s, notes: await snapshot(s.end + "T23:59:59.999Z") }); }
  return velocitySeries(samples, setup, sprintPaths);
}
