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
/** How many tasks one line names. */
const NAMED = 8;
/** Whether each task can start, by vault, path and the version of its text, so a redraw asks for nothing twice. */
const known = new Map();
/** The last read of each vault's: { key, load, failed }. What couldn't be read is asked for again after a while. */
const reads = new Map();
const AGAIN = 30000;
const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

function fillReady(root, f, ctx) {
  const { app, drawFailed, drawPart, fill, h, hrefFor, shownName, taskNotes, taskSetupOf, taskStates } = ctx;
  const blocks = root.querySelectorAll(".ready-tasks-block");
  if (!blocks.length) return;
  const setup = taskSetupOf(f.repo), tree = app.trees.get(f.repo.id);
  const read = setup && tree ? taskNotes(f.repo, setup) : null, notes = read?.notes ?? null;
  // While notes are read, the fields known before still count; a note without any, or one that couldn't be read, may be
  // taken or done by now.
  const fields = new Map(notes?.map((n) => [n.path, n.props]));
  const unread = (read?.unread ?? []).filter((path) => read.at || !Object.keys(fields.get(path) ?? {}).length);

  /** Reads what isn't known of these tasks, once for every block and redraw that asks meanwhile. */
  const id = (path) => `${f.repo.id}\n${path}\n${tree.files.get(path)}`;
  const readStates = (paths) => {
    const key = paths.map(id).join("\n"), last = reads.get(f.repo.id);
    if (last?.key === key && (!last.failed || Date.now() - last.failed < AGAIN)) return last;
    const next = { key, failed: 0 };
    next.load = taskStates(f.repo, tree, paths).catch(() => new Map()).then((states) => {
      for (const path of paths) if (states.get(path)) known.set(id(path), states.get(path)); else next.failed = Date.now();
    });
    reads.set(f.repo.id, next);
    return next;
  };

  const link = (t) => h("a", { href: hrefFor(f.repo, t.path) }, t.id ? h("span", { class: "st-id" }, t.id) : null, shownName(t.path));
  /** Tasks in a line of text: "T-1 Name, T-2 Name", with what is known of each when `about` says it. */
  const links = (tasks, about = () => "") => [...tasks.slice(0, NAMED).flatMap((t, i) => [i ? ", " : null, link(t), about(t)]),
    tasks.length > NAMED ? ` and ${tasks.length - NAMED} more` : null];
  const said = (t) => (t.unread ? " (not read)" : ` (${[t.status || "no status", t.assignee].filter(Boolean).join(", ")})`);
  const missing = (t) => (t.missing.length ? h("span", { class: "rt-line rt-missing" }, icon("warning"),
    h("span", {}, `Blocked by ${t.missing.slice(0, NAMED).map((name) => `“${name}”`).join(", ")}${t.missing.length > NAMED ? ` and ${t.missing.length - NAMED} more` : ""}: no such task`)) : null);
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
    if (!notes) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for tasks…")); return; }
    const found = readyTasks(notes, { setup, unread, resolve: (target, from) => tree.index.resolve(target, from) });
    // Drawn in a part of its own: the app puts its fold arrow in the section, before the tasks are read too.
    const box = h("div", {});
    el.replaceWith(h("section", { class: "ready-tasks", "aria-label": "Ready tasks" },
      h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Ready tasks")), box));
    if (!found) {
      return fill(box, h("p", { class: "muted rt-none" }, "This view needs the Blocked by field. ", h("a", { href: "#/settings?fields" }, "Set up task fields"), " to turn it on."));
    }
    /** A free task that needs a decision first isn't offered; its text says so. */
    const draw = () => {
      const state = (t) => known.get(id(t.path))?.state;
      const ready = found.ready.filter((t) => (state(t) ?? "ready") === "ready");
      const left = found.ready.length - ready.length;
      fill(box,
        read.at && unread.length ? h("p", { class: "muted rt-note", role: "status" }, `${plural(unread.length, "task")} couldn’t be read just now, so ${unread.length === 1 ? "it isn’t" : "they aren’t"} listed. Reload to try again now.`) : null,
        found.circles.map((circle) => h("p", { class: "rt-circle" }, icon("warning"),
          h("span", {}, "These tasks block each other, so none of them can start: ", links(circle), ". Take one out of the other’s Blocked by."))),
        part("Can start now", ready, (t) => (t.unblocks.length
          ? h("span", { class: "rt-line" }, `Unblocks ${t.unblocks.length}: `, links(t.unblocks)) : null), "No task is free to start now."),
        left ? h("p", { class: "muted rt-note" }, `${plural(left, "free task")} left out: ${left === 1 ? "it needs" : "they need"} a decision first, or ${left === 1 ? "isn’t" : "aren’t"} written out yet.`) : null,
        found.ready.some((t) => !state(t)) ? h("p", { class: "muted rt-note", role: "status" }, "The text of some tasks couldn’t be read, so one here may still need a decision.") : null,
        part("Waiting", found.waiting, (t) => h("span", { class: "rt-line" }, "Waits for ", links(t.waits, said)), "No task waits for another."));
    };
    const missed = found.ready.map((t) => t.path).filter((path) => !known.has(id(path)));
    if (!missed.length) return draw();
    const asked = readStates(missed);
    if (asked.failed) return draw();
    fill(box, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for tasks…"));
    asked.load.then(() => drawPart(draw, (e) => fill(box, drawFailed("ready-tasks block", e))));
  });
}
