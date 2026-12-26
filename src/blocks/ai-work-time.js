// The ```ai-work-time block: recorded AI work time, grouped by area and type (src/ai-time.js).
import { aiTimeGroups, aiTimeLabel, aiTimeSamples } from "../ai-time.js";
import { yamlLoad } from "../../vendor/vendor.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, fill, h, taskNotes, taskSetupOf;

export default {
  fences: ["ai-work-time"],
  className: "ai-time-block",
  css: "ai-work-time.css",
  boxClasses: ["ai-time-chart"],
  inserts: [
    { id: "ai-work-time", group: "Views", label: "AI work time", about: "Recorded AI work time, as a chart by area and type.", text: "```ai-work-time\n```",
      sample: "**AI work time**\n\n| Area | Minutes |\n| --- | --- |\n| Features | 120 |\n| Docs | 45 |" },
  ],
  fill: fillAiTime,
};

function fillAiTime(root, f, context) {
  ({ fill, h, taskNotes, taskSetupOf } = ctx = context);
  const blocks = root.querySelectorAll(".ai-time-block");
  const setup = taskSetupOf(f.repo);
  if (!blocks.length || !setup) return;
  const entry = taskNotes(f.repo, setup);
  context.eachBlock(blocks, (el) => {
    // Embedded pages retain their fence, as other app blocks do.
    if (el.parentElement.closest(".embed-page")) return;
    if (!entry.notes) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Loading AI work history…")); return; }
    let options;
    try { options = yamlLoad(el.querySelector("code").textContent) || {}; }
    catch { fill(el, h("p", { class: "muted" }, "Check this ai-work-time block: use group: area-type, area or type.")); return; }
    const group = options.group || "area-type";
    if (!["area-type", "area", "type"].includes(group)) { fill(el, h("p", { class: "muted" }, "Use group: area-type, area or type.")); return; }
    const groups = aiTimeGroups(aiTimeSamples(entry.notes, setup), group);
    const largest = groups[0]?.mean || 1;
    el.replaceWith(h("section", { class: "ai-time-chart", "aria-label": "AI work history" },
      h("h3", {}, "AI work history"),
      h("p", { class: "muted" }, "Average recorded AI minutes by " + (group === "area-type" ? "area and type" : group) + ". Completed tasks only; never a measure of a person."),
      groups.length ? h("ul", { class: "ai-time-groups" }, groups.map((g) => h("li", {},
        h("strong", {}, g.label), h("span", {}, `${aiTimeLabel(g.mean)} average · ${g.count} task${g.count === 1 ? "" : "s"}`),
        h("div", { class: "ai-time-track", "aria-hidden": "true" }, h("span", { style: `width: ${g.mean / largest * 100}%` })),
        h("small", { class: "muted" }, `Observed ${aiTimeLabel(g.min)}–${aiTimeLabel(g.max)}${g.count === 1 ? " · one sample" : ""}`))))
        : h("p", { class: "muted" }, "No completed AI tasks with valid work_time minutes and these grouping fields yet."),
      h("small", { class: "muted" }, "work_time is AI-only whole minutes. Missing or invalid values, cancelled tasks and epics are excluded. History does not predict a guaranteed finish time.")));
  });
}
