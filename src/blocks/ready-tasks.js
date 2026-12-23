// The ```ready-tasks block: which tasks can start now and how many each one unblocks, and which wait, and for what.
// Read-only: it's worked out from every task's Blocked by each time.
import { icon } from "../icons.js";
import { readyTasks } from "../vault.js";

export default {
  fences: ["ready-tasks"],
  className: "ready-tasks-block",
  css: "ready-tasks.css",
  boxClasses: ["ready-tasks"],
  nameWhenEmpty: true,
  inserts: [
    { id: "ready-tasks", group: "Views", label: "Ready tasks", about: "Tasks that can start now, what each unblocks, and what the others wait for.", text: "```ready-tasks\n```",
      sample: "**Can start now**\n\n- T-2 Write the guide · *Unblocks 2: T-5, T-6*\n- T-3 Fix the button\n\n**Waiting**\n\n- T-5 Send the guide · *Waits for T-2*" },
  ],
  fill: fillReady,
};

/** How many tasks a part shows before the rest folds away. */
const SHOWN = 10;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function fillReady(root, f, ctx) {
  const { app, fill, h, hrefFor, shownName, taskNotes, taskSetupOf, taskStates } = ctx;
  const blocks = root.querySelectorAll(".ready-tasks-block");
  if (!blocks.length) return;
  const setup = taskSetupOf(f.repo), tree = app.trees.get(f.repo.id);
  const notes = setup && tree ? taskNotes(f.repo, setup).notes : null;

  const link = (t) => h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path));
  /** Tasks in a line of text: "T-1 Name, T-2 Name", with what is known of each when `about` says it. */
  const links = (tasks, about = () => "") => tasks.flatMap((t, i) => [i ? ", " : null, link(t), about(t)]);
  const said = (t) => ` (${[t.status || "no status", t.assignee].filter(Boolean).join(", ")})`;
  const missing = (t) => (t.missing.length ? h("span", { class: "rt-line rt-missing" }, icon("warning"),
    h("span", {}, `Blocked by ${t.missing.map((name) => `“${name}”`).join(", ")}: no such task`)) : null);
  const row = (t, more) => h("li", {}, h("span", { class: "rt-name" }, link(t)),
    t.priority ? h("span", { class: "rt-priority" }, t.priority) : null, more, missing(t));
  /** One part: its name with the count, the first rows, and the rest folded away. Not a heading: those fold the note. */
  const part = (name, tasks, more, none) => {
    const list = (some) => h("ul", { class: "st-list", "aria-label": name }, some.map((t) => row(t, more(t))));
    const rest = tasks.slice(SHOWN);
    return h("div", { class: "rt-part" }, h("p", { class: "rt-label" }, `${name} (${tasks.length})`),
      tasks.length ? list(tasks.slice(0, SHOWN)) : h("p", { class: "muted rt-none" }, none),
      rest.length ? h("details", { class: "rt-rest" }, h("summary", {}, `${rest.length} more`), list(rest)) : null);
  };

  ctx.eachBlock(blocks, (el) => {
    // Embedded pages keep their fence, as other task blocks do.
    if (el.parentElement.closest(".embed-page")) return;
    if (!notes) { fill(el, h("p", { class: "muted", role: "status" }, "Looking for tasks…")); return; }
    const found = readyTasks(notes, { setup, resolve: (target, from) => tree.index.resolve(target, from) });
    // Drawn in a part of its own: the app puts its fold arrow in the section before the tasks are read.
    const box = h("div", {});
    el.replaceWith(h("section", { class: "ready-tasks", "aria-label": "Ready tasks" },
      h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Ready tasks")), box));
    if (!found) {
      return fill(box, h("p", { class: "muted rt-none" }, "This view needs the Blocked by field. ", h("a", { href: "#/settings?fields" }, "Set up task fields"), " to turn it on."));
    }
    /** `states`: whether each free task can start or needs a decision first, from its text; null when that can't be read. */
    const draw = (states) => {
      const ready = found.ready.filter((t) => (states?.get(t.path)?.state ?? "ready") === "ready");
      const left = found.ready.length - ready.length;
      const unread = found.ready.some((t) => !states?.get(t.path));
      fill(box,
        found.circles.map((circle) => h("p", { class: "rt-circle" }, icon("warning"),
          h("span", {}, "These tasks block each other, so none of them can start: ", links(circle), ". Take one out of the other’s Blocked by."))),
        part("Can start now", ready, (t) => (t.unblocks.length
          ? h("span", { class: "rt-line" }, `Unblocks ${t.unblocks.length}: `, links(t.unblocks)) : null), "No task is free to start now."),
        left ? h("p", { class: "muted rt-note" }, `${plural(left, "free task")} left out: ${left === 1 ? "it needs" : "they need"} a decision first, or ${left === 1 ? "isn’t" : "aren’t"} written out yet.`) : null,
        unread ? h("p", { class: "muted rt-note", role: "status" }, "Some tasks couldn’t be read, so one here may still need a decision.") : null,
        part("Waiting", found.waiting, (t) => h("span", { class: "rt-line" }, "Waits for ", links(t.waits, said)), "No task waits for another."));
    };
    if (!found.ready.length) return draw(new Map());
    fill(box, h("p", { class: "muted", role: "status" }, "Looking for tasks…"));
    taskStates(f.repo, tree, found.ready.map((t) => t.path)).then(draw, () => draw(null));
  });
}
