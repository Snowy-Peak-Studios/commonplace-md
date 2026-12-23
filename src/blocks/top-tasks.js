// The ```top-tasks block: the tasks to work on next, with Claim, chosen by the options written in it.
import { listProp, waitingDays } from "../vault.js";
import { noteProps } from "../bases.js";
import { taskOrder } from "../vault.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, suggestBox;

/** How many tasks a ```top-tasks block shows when it doesn't say (and the box says so), and the most it can ask for. */
export const TOP_TASKS_COUNT = 3;
const TOP_TASKS_MAX = 20;

/**
 * Which sprint a ```top-tasks block takes its tasks from: only the current one, the current one and then the
 * next when it has none left, or every task (`off`, also when the line is left out or not known).
 */
export const TOP_TASKS_SPRINTS = ["current-only", "current-then-next", "off"];
const SPRINT_WORDS = { current: "current-only", "current-and-next": "current-then-next", next: "current-then-next", none: "off", no: "off", all: "off" };

/**
 * What each task in a top tasks box shows besides its name and Claim, when the block has no `fields:` line:
 * whether it can be started now, its priority and its area. `state` and `parent` are the box's own; any other
 * name is a task property (or a Task field, kept in the property the project's setup names).
 */
export const TOP_TASKS_FIELDS = ["state", "priority", "area"];

/**
 * The options of a ```top-tasks block, one per line, all written in the block, nothing taken from elsewhere:
 * `range: 3` (how many tasks; `count` in older blocks), `areas: Features, Docs` (or `[Features, Docs]`),
 * `order: priority-newest` (see `TASK_ORDERS`), `sprint: current-only` (see `TOP_TASKS_SPRINTS`),
 * `owner: Your Name` (whom Claim claims for) and `fields: parent, state, priority, area` (what each task shows
 * besides its name and Claim, in that order; lower case, each once; an empty line shows nothing more). Other lines
 * are ignored. A missing or odd range is three, a missing or odd order `priority-newest`, and missing fields
 * `TOP_TASKS_FIELDS`, with `countSet`, `orderSet` or `fieldsSet` false so the box can say so.
 */
export function topTasksOptions(src) {
  const out = { areas: [], count: TOP_TASKS_COUNT, countSet: false, order: "priority-newest", orderSet: false, sprint: "off", owner: "",
    fields: [...TOP_TASKS_FIELDS], fieldsSet: false };
  const unquote = (s) => s.trim().replace(/^["']|["']$/g, "").trim();
  for (const line of String(src ?? "").split("\n")) {
    const m = line.match(/^\s*(areas|count|range|order|sprint|owner|fields)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === "fields") {
      const names = m[2].replace(/^\[|\]$/g, "").split(",").map((f) => unquote(f).toLowerCase()).filter((f) => f && f !== "name" && f !== "claim");
      Object.assign(out, { fields: [...new Set(names)], fieldsSet: true });
    } else if (key === "areas") {
      out.areas = m[2].replace(/^\[|\]$/g, "").split(",").map(unquote).filter(Boolean);
    } else if (key === "sprint") {
      const v = unquote(m[2]).toLowerCase().replace(/[\s_]+/g, "-");
      out.sprint = TOP_TASKS_SPRINTS.includes(v) ? v : SPRINT_WORDS[v] ?? "off";
    } else if (key === "order") {
      const order = taskOrder(unquote(m[2]));
      if (order) Object.assign(out, { order, orderSet: true });
    } else if (key === "owner") {
      out.owner = unquote(m[2]);
    } else if (/^\d+$/.test(m[2])) {
      out.count = Math.min(TOP_TASKS_MAX, Math.max(1, Number(m[2])));
      out.countSet = true;
    }
  }
  return out;
}

export default {
  fences: ["top-tasks"],
  className: "top-tasks-block",
  css: "top-tasks.css",
  placeholder(token, { esc }) {
    const { areas, count, countSet, order, orderSet, sprint, owner, fields, fieldsSet } = topTasksOptions(token.content);
    return `<div class="top-tasks-block" data-areas="${esc(areas.join(", "))}" data-count="${count}"`
      + `${countSet ? "" : ' data-count-default="1"'} data-order="${order}"${orderSet ? "" : ' data-order-default="1"'}`
      + ` data-sprint="${sprint}" data-owner="${esc(owner)}" data-fields="${esc(fields.join(","))}"${fieldsSet ? "" : ' data-fields-default="1"'}>`
      + `<pre><code>${esc(token.content)}</code></pre></div>\n`;
  },
  inserts: [
    { id: "top-tasks", group: "Views", label: "Top tasks", about: "Tasks to work on next, with Claim.", text: "```top-tasks\nrange: 3\nowner: Your name\n```", select: "Your name",
      sample: "**Tasks for today**\n\n1. Write the guide · High · Docs\n2. Fix the save button · Medium · Bugs\n3. Add a reading list · Low · Features" },
  ],
  fill: fillTopTasks,
};

/**
 * Each ```top-tasks block on the page becomes the box, with only the options written in it: `range`, `areas`,
 * `sprint` and `owner` (whom Claim claims for). The page can set `waiting_days` for deferrals. A page
 * without the block has no box, an inbox too. In a repo without tasks, the block's code stays.
 */
function fillTopTasks(root, f, context) {
  ({ suggestBox } = ctx = context);
  const blocks = root.querySelectorAll(".top-tasks-block");
  if (!blocks.length) return;
  const waitDays = waitingDays(noteProps(f.text).waiting_days);
  context.eachBlock(blocks, (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    const shown = (el.dataset.areas || "").split(",").map((a) => a.trim()).filter(Boolean);
    const box = suggestBox(f.repo, { areas: listProp(shown), shown, who: el.dataset.owner || "", waitDays,
      count: Number(el.dataset.count) || TOP_TASKS_COUNT, countSet: !el.dataset.countDefault,
      order: el.dataset.order || "priority-newest", orderSet: !el.dataset.orderDefault, sprintMode: el.dataset.sprint || "off",
      fields: el.dataset.fieldsDefault ? [...TOP_TASKS_FIELDS] : (el.dataset.fields || "").split(",").filter(Boolean), fieldsSet: !el.dataset.fieldsDefault });
    if (box) el.replaceWith(box);
  });
}
