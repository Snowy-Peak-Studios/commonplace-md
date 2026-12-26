// The ```delivery-plan block: tasks as cards on a timeline of sprints, one row per epic (or area). Drag a card to
// another sprint in its row, or pick one in its sprint menu, to save its new sprint in one commit.
import { deliveryMoveEdits, deliveryPlan, deliveryPlanOptions, isoDate, sprints } from "../vault.js";

export default {
  fences: ["delivery-plan"],
  className: "delivery-plan-block",
  css: "delivery-plan.css",
  boxClasses: ["delivery-plan"],
  // Inside an embedded page the plan stays code, as a board does.
  placeholder: (token, { esc, env }) => (env.depth ? null : `<div class="delivery-plan-block"><pre><code>${esc(token.content)}</code></pre></div>\n`),
  inserts: [
    { id: "delivery-plan", group: "Views", label: "Delivery plan", about: "Tasks on a timeline of sprints, one row per epic; drag to plan.",
      text: "```delivery-plan\nrows: epic\nsprints: 4\n```", select: "epic",
      sample: "| | Sprint 2 | Sprint 3 |\n| --- | --- | --- |\n| Get set up | T-3 Try the app on a phone | T-5 Add a reading list |" },
  ],
  fill: fillPlans,
};

/** "Dec 13", in UTC like the sprint dates themselves. */
const shortDay = (day) => (day ? new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" }) : "");
const dayNumber = (day) => Date.parse(`${day}T00:00:00Z`) / 86400000;
/** Over, but not delivered: such a card is quiet like a finished one, without the check mark. */
const DROPPED = /^(cancell?ed|won['’]?t do)$/i;
/** Where today falls in the running sprint, as a CSS length. */
const todayAt = (share) => `${Math.round(Math.min(1, Math.max(0, share)) * 1000) / 10}%`;

function fillPlans(root, f, ctx) {
  const { app, h, fill, hrefFor, shownName, canWrite, taskNotes, taskSetupOf, sprintField, sprintNotes, moveTaskSprint, toast } = ctx;
  const blocks = root.querySelectorAll(".delivery-plan-block");
  const setup = taskSetupOf(f.repo), tree = app.trees.get(f.repo.id);
  if (!blocks.length || !setup || !tree) return;
  const resolve = (target, from) => tree.index.resolve(target, from);
  ctx.eachBlock(blocks, (el) => {
    const say = (text, cls = "bad") => el.replaceWith(h("p", { class: cls, role: "status" }, text));
    let options;
    try { options = deliveryPlanOptions(el.querySelector("code").textContent); } catch (e) { say(e.message); return; }
    if (!sprintField(setup)) { say("Sprints are off in this repo's Task fields. Turn on Sprint to plan by sprint."); return; }
    const tasks = taskNotes(f.repo, setup).notes, all = sprintNotes(f.repo, setup).notes;
    if (!tasks || !all) { fill(el, h("p", { class: "dp-muted", role: "status", "data-waits": true }, "Loading delivery plan…")); return; }
    const today = isoDate(), list = sprints(all, today);
    const plan = deliveryPlan(tasks, list, options, setup, { resolve, today });
    if (!plan.columns.some((c) => c.path)) { say("No sprints with dates yet. Give a sprint note a start and an end date to plan with it.", "dp-muted"); return; }
    const running = list.filter((s) => s.when === "now"), current = running.length === 1 ? running[0] : null;
    el.replaceWith(planView(plan, options, current));
  });

  function planView(plan, options, current) {
    const writable = canWrite(f.repo);
    const targets = [...plan.columns.filter((c) => c.path), { path: "", name: options.unplanned ? "Unplanned" : "No sprint" }];
    let dragged = null;
    const now = plan.columns.find((c) => c.when === "now" && c.start && c.end);
    const todayLine = now ? todayAt((dayNumber(plan.today) - dayNumber(now.start) + 0.5) / (dayNumber(now.end) - dayNumber(now.start) + 1)) : "";
    const move = async (card, target, control) => {
      let edits;
      try { edits = deliveryMoveEdits(card, target, setup, current); }
      catch (e) { toast(e.message, "error"); if (control.tagName === "SELECT") control.value = card.sprint; return; }
      if (!edits.length) return;
      await moveTaskSprint(f.repo, card, edits, control, target.path ? `moved to ${target.name}` : "taken out of its sprint");
    };
    const head = (column) => {
      if (!column.path) return h("div", { class: "dp-sprint dp-unplanned", role: "columnheader" }, h("strong", {}, column.name),
        h("span", { class: "dp-muted" }, "Open tasks with no sprint"));
      const span = column.start && column.end ? dayNumber(column.end) - dayNumber(column.start) + 1 : 0;
      const into = span && column.when === "now" ? (dayNumber(plan.today) - dayNumber(column.start) + 0.5) / span : null;
      return h("div", { class: "dp-sprint" + (column.when === "now" ? " dp-now" : ""), role: "columnheader" },
        h("a", { href: hrefFor(f.repo, column.path) }, column.name),
        h("span", { class: "dp-muted" }, column.end ? `${shortDay(column.start)} – ${shortDay(column.end)}` : `From ${shortDay(column.start)}`),
        column.release ? h("span", { class: "dp-release", title: `${column.name} ends, and its work is released, on ${column.release}` }, `Release · ${shortDay(column.release)}`) : null,
        into !== null ? h("span", { class: "dp-track", title: `Today, ${shortDay(plan.today)}` },
          h("span", { class: "dp-today", style: `left: ${todayAt(into)}` }), h("span", { class: "dp-today-label", style: `left: ${todayAt(into)}` }, "Today")) : null);
    };
    const cardView = (card, row) => {
      const title = shownName(card.path), label = card.id || title;
      const control = writable ? h("select", { "aria-label": `Sprint of ${label}`, title: "Move to sprint" },
        targets.map((t) => h("option", { value: t.path, selected: t.path === card.sprint }, t.name))) : null;
      control?.addEventListener("change", () => move(card, targets.find((t) => t.path === control.value), control));
      const meta = [card.status, card.assignee, card.via === "due" ? `due ${shortDay(card.due)}` : ""].filter(Boolean).join(" · ");
      const tile = h("article", { class: "dp-card" + (card.done ? " dp-done" : "") + (card.done && !DROPPED.test(card.status) ? " dp-delivered" : "") + (card.blockers.length ? " dp-flagged" : ""), "data-path": card.path },
        h("a", { href: hrefFor(f.repo, card.path) }, card.id ? h("span", { class: "dp-muted" }, card.id) : null, title),
        meta ? h("div", { class: "dp-meta" }, meta) : null,
        card.blockers.map((b) => h("p", { class: "dp-blocked", role: "note" },
          h("a", { href: hrefFor(f.repo, b.path) }, b.id || shownName(b.path)), b.sprint ? ` blocks it and lands later, in ${b.sprint}` : " blocks it and isn't planned yet")),
        control);
      if (writable) {
        tile.draggable = true;
        tile.addEventListener("dragstart", (event) => {
          if (control.disabled) { event.preventDefault(); return; }
          dragged = { card, row: row.key, control };
          event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", card.path);
        });
        tile.addEventListener("dragend", () => { dragged = null; });
      }
      return tile;
    };
    const grid = h("div", { class: "dp-grid", role: "table", "aria-label": "Delivery plan", style: `--dp-columns: ${plan.columns.length}` },
      h("div", { class: "dp-row", role: "row" }, h("div", { class: "dp-corner", role: "columnheader" }, options.rows === "epic" ? "Epic" : "Area"), plan.columns.map(head)));
    for (const row of plan.rows) {
      const cells = plan.columns.map((column, i) => {
        const cell = h("div", { class: "dp-cell" + (column.when === "now" ? " dp-now" : ""), role: "cell", "aria-label": `${row.label} · ${column.name}`, "data-sprint": column.path,
          style: column.when === "now" && todayLine ? `--dp-today: ${todayLine}` : null },
          row.cells[i].map((card) => cardView(card, row)));
        if (writable) {
          cell.addEventListener("dragover", (event) => {
            if (!dragged || dragged.row !== row.key || dragged.card.sprint === column.path) return;
            event.preventDefault(); event.dataTransfer.dropEffect = "move";
          });
          cell.addEventListener("drop", (event) => {
            if (!dragged || dragged.row !== row.key) return;
            event.preventDefault(); const { card, control } = dragged; dragged = null;
            move(card, column, control);
          });
        }
        return cell;
      });
      const total = new Set(row.cells.flat().map((c) => c.path)).size;
      grid.append(h("div", { class: "dp-row", role: "row", "data-row": row.key },
        h("div", { class: "dp-row-head", role: "rowheader" }, options.rows === "epic" && row.value ? h("a", { href: hrefFor(f.repo, row.value) }, row.label) : row.label,
          h("span", { class: "dp-muted" }, String(total))), cells));
    }
    const notes = [
      plan.rows.length ? null : "No tasks are planned in these sprints yet.",
      plan.hidden ? `${plan.hidden} more task${plan.hidden === 1 ? " is" : "s are"} planned in sprints outside this view.` : null,
      plan.undated ? `${plan.undated} sprint${plan.undated === 1 ? " has" : "s have"} no start date, so ${plan.undated === 1 ? "it isn't" : "they aren't"} on the timeline.` : null,
      writable ? "Drag a card to another sprint in its row, or pick one in its menu: the new sprint saves in one commit." : null,
    ].filter(Boolean);
    return h("section", { class: "delivery-plan", "aria-label": "Delivery plan" },
      h("div", { class: "dp-scroll", tabindex: "0", role: "region", "aria-label": "Delivery plan timeline" }, grid),
      notes.map((text) => h("p", { class: "dp-muted dp-note" }, text)));
  }
}
