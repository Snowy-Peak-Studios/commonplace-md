// The task and sprint boxes: ```subtasks, ```relations, ```commits, ```task-history, ```assets, ```sprint and
// ```rating. One placeholder for all, with the block's name and options; the boxes come from src/app.js, which
// also draws them in the task form and the inbox.
import { emptyResult, isFinishedStatus, TASK_BLOCKS, SPRINT_BLOCKS, ASSET_BLOCKS, RATING_BLOCKS, fieldProp, isDoneStatus } from "../vault.js";
import { handoffText, lastHandoff, taskHistoryReference } from "../task-history.js";

/** The blocks the app draws a box in, besides ```top-tasks and ```mermaid: each box shows only where its block is. */
export const APP_BLOCKS = [...TASK_BLOCKS, ...SPRINT_BLOCKS, ...ASSET_BLOCKS, ...RATING_BLOCKS, "task-history"];

/**
 * The options of a task's or a sprint's block (```subtasks, ```relations, ```commits, ```sprint), one per line:
 * `task: C-12` (a task's ID, name or `[[link]]`: show that task's box, on any page) and, for ```sprint,
 * `sprint: current` (or `next`, or a sprint's name or link; left out, the page's own), `show: progress` (only the
 * head, goal and progress bar, without the task list; anything else or left out: all of it) and `owner: Your Name`
 * with an optional `login: your-login` (also count that person's tasks in the sprint). Other lines are ignored.
 */
export function appBlockOptions(src) {
  const out = { task: "", sprint: "", show: "", owner: "", login: "" };
  for (const line of String(src ?? "").split("\n")) {
    const m = line.match(/^\s*(task|sprint|show|owner|login)\s*:\s*(.*?)\s*$/i);
    if (m) out[m[1].toLowerCase()] = m[2].trim().replace(/^["']|["']$/g, "").trim();
  }
  out.show = /^progress$/i.test(out.show) ? "progress" : "";
  out.login = out.login.replace(/^@/, "");
  return out;
}

export default {
  fences: APP_BLOCKS,
  className: "app-block",
  css: "task-boxes.css",
  boxClasses: ["subtasks", "task-history", "assets", "sprint-box", "note-rating"],
  // A task's ```subtasks, ```relations and ```commits, and a sprint's ```sprint: the app puts the box there.
  // A `task:` line shows another task's box, on any page; a ```sprint block's `show`, `owner` and `login` say
  // how much of the sprint's box it shows and whose tasks it also counts.
  placeholder(token, { lang, esc }) {
    const o = lang === "task-history" ? { task: taskHistoryReference(token.content) } : appBlockOptions(token.content);
    // An ```assets block's lines are paths, not options; an empty one says so, since its code shows the block's name.
    const keys = lang === "sprint" ? ["task", "sprint", "show", "owner", "login"] : lang === "assets" ? [] : lang === "task-history" ? ["task"] : ["task", "sprint"];
    const attrs = keys.map((k) => (o[k] ? ` data-${k}="${esc(o[k])}"` : "")).join("")
      + (lang === "assets" && !token.content.trim() ? ' data-empty="1"' : "");
    return `<div class="app-block" data-block="${lang}"${attrs}><pre><code>${esc(token.content || lang)}</code></pre></div>\n`;
  },
  inserts: [
    { id: "subtasks", group: "Task sections", label: "Subtasks", about: "A task's child tasks and their progress, from their parent property.", text: "```subtasks\n```",
      sample: "**Subtasks** · 1 of 2 done\n\n- [x] Write the outline\n- [ ] Write the guide" },
    { id: "relations", group: "Task sections", label: "Relations", about: "Links between tasks: blocked by, relates to.", text: "```relations\n```",
      sample: "**Relations**\n\n- Blocked by [[Write the outline]]" },
    { id: "assets", group: "Task sections", label: "Occupied assets", about: "The files a task expects to change, one per line.", text: "```assets\nWiki/Page.md\n```", select: "Wiki/Page.md",
      sample: "**Occupied assets**\n\n- `Wiki/Page.md`" },
    { id: "commits", group: "Task sections", label: "Commits", about: "A task's commits, from its commits property.", text: "```commits\n```",
      sample: "**Commits**\n\n- `a1b2c3d` Add the guide" },
    { id: "task-history", group: "Task sections", label: "Task history", about: "Work notes, commit links and saved field changes in one timeline.", text: "```task-history\n```",
      sample: "**Task history**\n\n- Status: To Do → In Progress · Example author\n- Text changed · View commit" },
    { id: "rating", group: "Views", label: "Stars", about: "0 to 5 stars for this note, kept in its rating property.", text: "```rating\n```",
      sample: "**Stars** · 4 of 5 ★★★★☆" },
    { id: "sprint", group: "Views", label: "Sprint", about: "The current sprint's progress and tasks.", text: "```sprint\n```",
      sample: "**Sprint 3** · 4 of 9 tasks done · 6 of 14 days gone\n\n- [x] Write the outline\n- [ ] Write the guide" },
  ],
  fill(body, f, ctx) {
    const { setup, isTask, isSprint, props } = ctx;
    const unified = isTask && [...body.querySelectorAll('.app-block[data-block="task-history"]')]
      .some(el => !el.dataset.task && !el.closest(".embed-page"));
    if (unified) {
      body.querySelectorAll(':scope > details[data-section="work-history"]').forEach(el => el.remove());
      body.querySelectorAll('.app-block[data-block="commits"]').forEach(el => { if (!el.dataset.task && !el.closest(".embed-page")) el.remove(); });
    }
    fillAppBlocks(ctx, body, {
      subtasks: isTask && (() => ctx.subtasksBox(f, setup)),
      relations: isTask && (() => ctx.relationsBox(f, setup)),
      commits: isTask && (() => ctx.commitsBox(f, props)),
      "task-history": isTask && (() => ctx.taskHistoryBox(f)),
      sprint: isSprint && ((d) => ctx.sprintBox(f, setup, null, d)),
      assets: isTask && ((d, el) => ctx.assetsBox(f, d.empty ? "" : el.querySelector("code")?.textContent ?? "", setup)),
      rating: () => ctx.ratingRow(f),
    }, setup && ((kind, d) => kind === "sprint" ? ctx.otherSprintBox(f, setup, d.sprint, d) : ctx.otherTaskBox(f, setup, kind, d.task, isTask ? props : null)));
    if (isTask) ctx.drawPart(() => showHandoff(ctx, body, f));
    if (isTask) ctx.drawPart(() => showNoResult(ctx, body, f));
  },
};

/** A finished task whose review has an empty `result:` line says so in its Review section. Nothing is written in the note. */
function showNoResult({ h, setup, props }, body, f) {
  if (!isFinishedStatus(props?.[fieldProp(setup, "status")], setup) || !emptyResult(f.text)) return;
  body.querySelector(':scope > [data-section="review"]')?.append(h("div", { class: "review-no-result" }, h("p", {}, h("strong", {}, "Test result")), h("p", {}, "No test result saved.")));
}

/**
 * An unfinished task whose history has a saved handoff shows the newest one above its text, so whoever opens it
 * sees where the last one stopped. The history keeps it too; nothing is written in the note.
 */
function showHandoff(ctx, body, f) {
  const { h, setup, props } = ctx;
  if (isDoneStatus(props?.[fieldProp(setup, "status")], setup)) return;
  const handoff = lastHandoff(f.text);
  if (!handoff) return;
  // Without styles of its own, so that no words are in the note but out of sight here.
  const show = (markdown) => {
    const el = ctx.historyContent(f.repo, f.path, markdown);
    for (const styled of el.querySelectorAll("[style]")) styled.removeAttribute("style");
    return el;
  };
  const about = handoff.about ? show(handoff.about) : null, whole = handoff.parts.length ? null : show(handoff.markdown);
  const parts = handoff.parts.map((part) => ({ ...part, el: show(part.markdown || "—") }));
  const name = [String(props?.id ?? "").trim(), ctx.shownName(f.path)].filter(Boolean).join(" ");
  // What is copied is what the box shows, so nothing hidden in the note's source goes into a new session.
  const copy = () => ctx.copyOut(handoffText({ about: about && shownText(about), text: whole ? shownText(whole) : "",
    parts: parts.map((part) => ({ ...part, text: shownText(part.el) })) }, { name, path: ctx.fullPath(f.repo, f.path) }));
  const box = h("section", { class: "last-handoff", "aria-label": "Last handoff" },
    h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Last handoff"),
      h("button", { class: "btn", type: "button", title: "Copy the next step, the open questions and the checks, to paste into a new session", onclick: copy }, "Copy for a new session")),
    about ? h("div", { class: "handoff-about" }, about) : null,
    whole ?? h("dl", {}, parts.flatMap((part) => [h("dt", {}, part.name, part.who ? ` ${part.who}` : null), h("dd", {}, part.el)])),
    handoff.later ? h("p", { class: "st-note" }, "Work notes were added after this handoff: see the task's history.") : null);
  const title = body.firstElementChild;
  if (title?.tagName === "H1") title.after(box); else body.prepend(box);
}

/** The words an element shows, with what plain text would lose: ticks, list marks and where its links lead. */
function shownText(el) {
  const added = [];
  const add = (place, text) => { const mark = document.createTextNode(text); place(mark); added.push(mark); };
  for (const li of el.querySelectorAll("li")) {
    const list = li.parentElement;
    add((t) => li.prepend(t), list.tagName === "OL" ? `${list.start + [...list.children].indexOf(li)}. ` : "- ");
  }
  for (const box of el.querySelectorAll('input[type="checkbox"]')) add((t) => box.after(t), box.checked ? "[x] " : "[ ] ");
  for (const a of el.querySelectorAll("a[href]")) {
    let to = a.getAttribute("href"); // a web address stays encoded, so it brings no words of its own
    if (/^#\/[^/]*\//.test(to)) { // a note's address in the app is `#/vault/path`
      to = to.replace(/^#\/[^/]*\//, "");
      try { to = decodeURIComponent(to).replace(/\s+/g, " "); } catch { /* as it is */ }
    }
    if (a.innerText.trim() && to !== a.textContent) add((t) => a.after(t), ` (${to})`);
  }
  const text = el.innerText;
  for (const mark of added) mark.remove();
  return text.replace(/\n{2,}/g, "\n").replace(/^(-|\d+\.)[ \t]*\n/gm, "$1 ").trim(); // a mark stays on its item's line
}

/**
 * Puts each box where its block is written in the note (```subtasks, ```relations, ```commits, ```sprint, ```rating).
 * A box with nothing to show leaves no trace; a block on a page that isn't a task (or a sprint), or one
 * inside an embedded page, keeps its code, as it does outside the app. No block, no box.
 */
function fillAppBlocks(ctx, body, boxes, other) {
  ctx.eachBlock(body.querySelectorAll(".app-block"), (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    // A block with a `task:` (or, for a sprint, `sprint:`) line shows that task's or sprint's box, on any page.
    const box = (el.dataset.task || el.dataset.sprint) && other ? other(el.dataset.block, el.dataset) : undefined;
    if (box !== undefined) { el.replaceWith(box ?? ""); return; }
    const make = boxes[el.dataset.block];
    if (make) el.replaceWith(make(el.dataset, el) ?? "");
  });
}
