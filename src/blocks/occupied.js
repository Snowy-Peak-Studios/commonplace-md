// The ```occupied block: the assets that tasks in progress plan to change, and where two overlap.
import { icon } from "../icons.js";
import { occupiedAssets } from "../vault.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, fill, h, hrefFor, shownName, taskAssetsOf, taskSetupOf;

export default {
  fences: ["occupied"],
  className: "occupied-block",
  css: "occupied.css",
  boxClasses: ["occupied"],
  nameWhenEmpty: true,
  inserts: [
    { id: "occupied", group: "Views", label: "Occupied assets (all tasks)", about: "The files tasks in progress occupy now, and overlaps.", text: "```occupied\n```",
      sample: "**Occupied assets**\n\n- `Wiki/Page.md` · Write the guide\n- ⚠ `src/app.js` · two tasks" },
  ],
  fill: fillOccupied,
};

/**
 * Each ```occupied block becomes the list of assets that tasks in progress occupy now (from their ```assets blocks),
 * with the tasks on each and a warning where two or more overlap. `show: conflicts` lists only those. It's worked
 * out from the saved tasks each time, so finishing, unclaiming or editing a task updates it. Nothing is locked.
 */
function fillOccupied(root, f, context) {
  ({ fill, h, hrefFor, shownName, taskAssetsOf, taskSetupOf } = ctx = context);
  const blocks = root.querySelectorAll(".occupied-block");
  if (!blocks.length) return;
  const setup = taskSetupOf(f.repo);
  const all = setup ? taskAssetsOf(f.repo, setup).tasks : null;
  context.eachBlock(blocks, (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    if (!setup || !all) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for occupied assets…")); return; }
    const onlyConflicts = /^\s*show\s*:\s*conflicts\s*$/im.test(el.querySelector("code")?.textContent ?? "");
    const rows = occupiedAssets(all, setup).filter((r) => !onlyConflicts || r.conflict);
    const conflicts = rows.filter((r) => r.conflict).length;
    const taskRef = (t) => h("a", { href: hrefFor(f.repo, t.path), class: "occupied-task" },
      t.props.id ? h("span", { class: "st-id" }, String(t.props.id)) : null, shownName(t.path),
      h("span", { class: "muted" }, ` · ${t.props.status ?? ""}${t.props.assignee ? `, ${t.props.assignee}` : ""}`));
    el.replaceWith(h("section", { class: "occupied", "aria-label": "Occupied assets" },
      h("div", { class: "st-head" }, h("span", { class: "st-title" }, onlyConflicts ? "Asset conflicts" : "Occupied assets"),
        h("span", { class: "st-count" }, `${rows.length} ${rows.length === 1 ? "asset" : "assets"}`
          + (conflicts && !onlyConflicts ? ` · ${conflicts} with more than one task` : ""))),
      rows.length
        ? h("ul", { class: "st-list occupied-list" }, rows.map((r) => h("li", { class: r.conflict ? "conflict" : null },
          h("span", { class: "occupied-path" }, icon(r.conflict ? "warning" : r.folder ? "folder" : "file"),
            r.repo ? h("span", { class: "muted" }, `${r.repo}: `) : null, r.path + (r.folder ? "/" : "")),
          h("span", { class: "occupied-tasks" }, ...r.tasks.flatMap((t, i) => [i ? h("span", { class: "muted" }, " and ") : null, taskRef(t)])))))
        : h("p", { class: "muted sprint-empty" }, onlyConflicts ? "No two tasks in progress plan to change the same asset."
          : "No task in progress lists assets yet. A task's ```assets block lists them; it counts while the task is in progress or claimed, until it goes to Testing or is done."),
      h("p", { class: "muted assets-hint" }, "From the ```assets blocks of tasks in progress or claimed (not in Testing). A warning, not a lock: check with the other task before you change the same file.")));
  });
}
