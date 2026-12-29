// The ```board block: task cards in status columns, with optional lanes and work limits.
import { boardColumns, isoDate, pickSprint, sprints } from "../vault.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, app, fill, h, sprintNotes, taskBoard, taskNotes, taskSetupOf;

/** A board's columns and optional filters, written one per line. */
export function boardOptions(src) {
  const fields = {};
  for (const line of src.split(/\r?\n/)) {
    const match = /^\s*(columns|areas|assignee|sprint|type|swimlanes|limits)\s*:\s*(.*?)\s*$/i.exec(line);
    if (match) fields[match[1].toLowerCase()] = match[2];
  }
  const list = (key) => {
    const seen = new Set();
    return (fields[key] ?? "").split(",").map((value) => value.trim()).filter((value) => {
      const lower = value.toLowerCase();
      if (!lower || seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });
  };
  const options = { columns: list("columns"), areas: list("areas"), assignee: fields.assignee ?? "",
    sprint: fields.sprint ?? "", types: list("type") };
  if (fields.swimlanes !== undefined) {
    if (!["assignee", "area", "type", "epic"].includes(fields.swimlanes)) throw Error("Swimlanes must be assignee, area, type or epic.");
    options.swimlanes = fields.swimlanes;
  }
  if (fields.limits !== undefined) {
    options.limits = {};
    for (const item of fields.limits.split(",").map(x=>x.trim()).filter(Boolean)) {
      const m = /^(.*\S)\s+(\d+)$/.exec(item);
      if (!m || !Number.isSafeInteger(Number(m[2]))) throw Error("Limits need a column name and a nonnegative whole number, such as In Progress 5.");
      const key = m[1].trim().toLowerCase();
      if (Object.hasOwn(options.limits, key)) throw Error("A column limit is repeated.");
      Object.defineProperty(options.limits,key,{value:Number(m[2]),enumerable:true});
    }
  }
  return options;
}

export default {
  fences: ["board"],
  className: "board-block",
  css: "board.css",
  boxClasses: ["task-board"],
  // Inside an embedded page the board stays code.
  placeholder: (token, { esc, env }) => (env.depth ? null : `<div class="board-block"><pre><code>${esc(token.content)}</code></pre></div>\n`),
  inserts: [
    { id: "board", group: "Views", label: "Board", about: "Task cards in status columns.", text: "```board\ncolumns: To Do, In Progress, Done\n```", select: "To Do, In Progress, Done",
      sample: "| To Do | In Progress | Done |\n| --- | --- | --- |\n| Write the guide | Fix the save button | Write the outline |" },
  ],
  fill: fillBoards,
};

/** A board shares the task and sprint property caches with the rest of the note. */
function fillBoards(root, f, context) {
  ({ app, fill, h, sprintNotes, taskBoard, taskNotes, taskSetupOf } = ctx = context);
  const blocks = root.querySelectorAll(".board-block");
  const setup = taskSetupOf(f.repo);
  const tree = app.trees.get(f.repo.id);
  if (!blocks.length || !setup || !tree) return;
  const tasks = taskNotes(f.repo, setup);
  const resolve = (target, from) => tree.index.resolve(target, from);
  context.eachBlock(blocks, (el, index) => {
    let options;
    try { options = boardOptions(el.querySelector("code").textContent); } catch (e) { el.replaceWith(h("p", { class: "bad", role: "status" }, e.message)); return; }
    const sprintList = options.sprint ? sprintNotes(f.repo, setup).notes : [];
    if (!tasks.notes || !sprintList) {
      fill(el, h("p", { class: "board-muted", role: "status", "data-waits": true }, "Loading board…"));
      return;
    }
    const sprint = options.sprint ? pickSprint(sprints(sprintList, isoDate()), options.sprint, (target) => resolve(target, f.path)) : null;
    const identity = f.myBoards?.get(index) ?? null;
    const columns = boardColumns(tasks.notes, options, setup, { sprint, resolve, identity });
    const n = [tasks, options.sprint ? sprintNotes(f.repo, setup) : null].reduce((sum, e) => sum + (e?.at ? e.unread.length : 0), 0);
    const board = taskBoard(f, columns, setup, options, index, identity, n > 0);
    if (n) board.prepend(h("p", { class: "board-muted board-unread", role: "status" },
      `${n} ${n === 1 ? "note" : "notes"} couldn't be read just now, so a card may be missing or show older fields. Reload to try again now.`));
    el.replaceWith(board);
  });
}
