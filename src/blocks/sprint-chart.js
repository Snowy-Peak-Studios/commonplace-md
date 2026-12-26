// The ```sprint-chart block: burndown or velocity, drawn from saved GitHub task history (src/sprint-charts.js).
import { isLocal } from "../local.js";
import { chartToday, loadSprintChart, sprintChartOptions } from "../sprint-charts.js";
import { pickSprint, sprints } from "../vault.js";

export default {
  fences: ["sprint-chart"],
  className: "sprint-chart-block",
  css: "sprint-chart.css",
  boxClasses: ["sprint-chart"],
  inserts: [
    { id: "sprint-chart", group: "Views", label: "Sprint chart", about: "Burndown or velocity from saved GitHub task history.", text: "```sprint-chart\nshow: burndown\nsprint: current\n```", sample: "**Burndown** · open tasks\n\nStart: 8 · Today: 5 · Ideal: 4" },
  ],
  /** Explicit blocks only; state survives preview redraws, while source and tree changes invalidate it. */
  fill: fillSprintCharts,
};

/** Small accessible SVGs; the data table below is the complete text alternative. */
function sprintChartGraphic(series) {
  const W = 640, H = 260, left = 55, right = 20, top = 20, bottom = 55;
  const width = W - left - right, height = H - top - bottom;
  const maximum = Math.max(1, series.initial || 0, ...series.rows.map(r => r.value));
  const svg = (tag, attrs = {}, text = null) => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    if (text !== null) el.textContent = text;
    return el;
  };
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${series.kind}: ${series.title}, ${series.unit}. Values are in the data table below.` });
  root.append(svg("title", {}, `${series.title}: ${series.kind}`));
  const y = n => top + height * (1 - n / maximum);
  for (const n of [0, maximum / 2, maximum]) {
    root.append(svg("line", { x1: left, y1: y(n), x2: W-right, y2: y(n), class: "chart-grid" }), svg("text", { x: left-8, y: y(n)+4, "text-anchor": "end" }, String(Math.round(n*100)/100)));
  }
  if (series.kind === "burndown") {
    const x = n => left + width * (n - series.start) / (series.finish - series.start);
    root.append(svg("polyline", { points: `${x(series.start)},${y(series.initial)} ${x(series.finish)},${y(0)}`, class: "chart-ideal", fill: "none" }));
    root.append(svg("polyline", { points: series.rows.map(r => `${x(r.at)},${y(r.value)}`).join(" "), class: "chart-actual", fill: "none" }));
    for (const row of series.rows) root.append(svg("circle", { cx: x(row.at), cy: y(row.value), r: 3, class: "chart-dot" }));
    root.append(svg("text", { x: left, y: H-20 }, new Date(series.start*86400000).toISOString().slice(5,10)), svg("text", { x: W-right, y: H-20, "text-anchor": "end" }, new Date((series.finish-1)*86400000).toISOString().slice(5,10)));
  } else {
    const step = width / series.rows.length;
    series.rows.forEach((row,i) => {
      const x = left + i*step + step*.15;
      root.append(svg("rect", { x, y: y(row.value), width: step*.7, height: y(0)-y(row.value), class: "chart-bar" }),
        svg("text", { x: x+step*.35, y: y(row.value)-6, "text-anchor": "middle" }, String(row.value)),
        svg("text", { x: x+step*.35, y: H-20, "text-anchor": "middle" }, step < 70 ? String(i+1) : row.label.length > 12 ? row.label.slice(0,10)+"…" : row.label));
    });
  }
  return root;
}

function fillSprintCharts(body, f, ctx) {
  const { h, fill, app, sprintField, sprintNotes, setup } = ctx;
  ctx.eachBlock(body.querySelectorAll(".sprint-chart-block"), (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    const content = h("div", { class: "chart-content" });
    const box = h("section", { class: "sprint-chart", "aria-label": "Sprint chart" }, content);
    el.replaceWith(box);
    const problem = (text, waits = false) => fill(content, h("h3", {}, "Sprint chart"), h("p", { role: "status", class: "muted", "data-waits": waits }, text));
    if (isLocal(f.repo)) { problem("History unavailable: local vaults have no readable GitHub history. Connect a GitHub vault to draw sprint charts."); return; }
    if (!setup || !sprintField(setup)) { problem("Sprints are off in this repo's Task fields."); return; }
    let options;
    try { options = sprintChartOptions(el.querySelector("code")?.textContent ?? ""); } catch (e) { problem(e.message); return; }
    const notes = sprintNotes(f.repo, setup).notes;
    if (!notes) { problem("Reading sprint dates…", true); return; }
    const today = chartToday(), all = sprints(notes, today), tree = app.trees.get(f.repo.id), version = tree?.version, source = ctx.gh;
    const sprint = options.show === "burndown" ? options.sprint ? pickSprint(all, options.sprint, t => tree.index.resolve(t, f.path))
      : all.find(s => s.path === f.path) ?? pickSprint(all, "current") : null;
    if (options.show === "burndown" && !sprint) { problem("No matching sprint is available. Set sprint: to a sprint's name, or current."); return; }
    const key = JSON.stringify([options, sprint, all, version, today]);
    const cache = f.sprintCharts ??= new Map();
    if (!cache.has(key) || cache.get(key).source !== source) cache.set(key, { source, series: null, error: null, load: null, views: new Set() });
    const entry = cache.get(key), current = () => app.file === f && ctx.gh === source && app.trees.get(f.repo.id) === tree && tree?.version === version;
    function draw() {
      if (!entry.series) {
        problem(entry.error ? "History unavailable. " + entry.error : "Loading sprint history…", !entry.error);
        if (entry.error) content.append(h("button", { class: "btn", type: "button", onclick: load }, "Retry chart"));
        return;
      }
      const s = entry.series, burn = s.kind === "burndown", head = burn ? "Burndown" : "Velocity";
      const table = h("table", {}, h("caption", {}, `${head}: ${s.title} (${s.unit})`), h("thead", {}, h("tr", {}, h("th", { scope: "col" }, burn ? "UTC day" : "Sprint"), h("th", { scope: "col" }, burn ? "Open" : "Done"), burn ? h("th", { scope: "col" }, "Ideal") : null)),
        h("tbody", {}, s.rows.map(row => h("tr", {}, h("th", { scope: "row" }, row.label), h("td", {}, String(row.value)), burn ? h("td", {}, String(Math.round(row.ideal*100)/100)) : null))));
      fill(content, h("h3", {}, `${head} · ${s.title}`), h("p", { class: "muted" }, `${s.unit} · UTC days · saved GitHub history · current task field setup`),
        sprintChartGraphic(s), burn ? h("p", { class: "chart-legend" }, h("span", { class: "actual-key" }, "Open work"), " · ", h("span", { class: "ideal-key" }, "Ideal from starting scope")) : null,
        h("p", { class: "muted" }, s.fallback ? "Some estimates are missing or invalid; all values use task counts." : "Epics are excluded. Cancelled work is not counted as completed velocity."),
        h("p", { class: "muted" }, burn ? "Scope and estimate changes affect the line. Today shows saved work so far; future days have no actual values." : "Done work is measured at each past sprint's end, even if a task was later reopened or deleted. Chart data has the full sprint names; numbered bars follow its row order."),
        !burn ? h("p", { class: s.unassigned ? "bad" : "muted" }, (s.unassigned ? `${s.unassigned} completed task${s.unassigned === 1 ? " has" : "s have"} no sprint in these historical snapshots. ` : "") + "Bars count sprint links saved at that time; late backfills are absent. Check unlinked completions before treating this as total throughput.") : null,
        h("details", {}, h("summary", {}, "Chart data"), h("div", { class: "chart-table" }, table)));
    }
    const refresh = () => { for (const v of entry.views) { if (v.box.isConnected) ctx.drawPart(v.draw, e => v.box.replaceWith(ctx.drawFailed("sprint-chart block", e))); else entry.views.delete(v); } };
    function load() {
      if (entry.load || !current() || !box.isConnected) return;
      entry.error = null;
      entry.load = (async () => {
        const ref = tree?.head || (await source.headSha(f.repo)).sha;
        if (!current()) throw Error("The chart selection changed.");
        return loadSprintChart(source, f.repo, setup, { options, sprint, past: all, sprintPaths: all.map(s=>s.path), ref, today, current });
      })().then(series => { if (current()) entry.series = series; }).catch(e => { if (current()) entry.error = e.message; }).finally(() => { entry.load = null; refresh(); });
      refresh();
    }
    entry.views.add({ box, draw }); draw();
    if (!entry.series && !entry.error) setTimeout(load, 0);
  });
}
