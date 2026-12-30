// The blocks the app draws in a note, one module each in this folder, listed once below (one per line, so two
// changes that each add a block don't touch the same line). src/markdown.js, src/inserts.js and src/app.js read
// this list: a new block needs its module, a line here, its lines in sw.js's SHELL and its docs, nothing else.
//
// A block module's default export:
//   fences       the fence names it takes (```name)
//   className    the class of the placeholder src/markdown.js writes: <div class="…"><pre><code>its text</code></pre></div>
//   css          its own stylesheet beside it in this folder (e.g. "board.css"), which src/app.js links after the
//                shared ones in src/styles/ (the tokens on :root, dark mode, layout, what several blocks use) (optional)
//   boxClasses   other classes the drawn box has, so it folds as one block (optional)
//   nameWhenEmpty  an empty block's placeholder holds the fence name, so its code shows the block (optional)
//   placeholder  (token, { lang, esc, md, env }) => html, when the default placeholder isn't enough; null leaves
//                the fence to the next rule, so it shows as code (optional)
//   inserts      its Insert menu entries (see src/inserts.js for the fields)
//   fill         (body, f, ctx) => draws every placeholder of this block in a rendered note; ctx holds the app's
//                helpers and this render's task setup (blockContext in src/app.js). Runs in the browser only.
//                It goes through them with ctx.eachBlock(elements, (el, n) => …): one that fails shows a short
//                message in its place, and the rest of the note is drawn.
//                A box with its own buttons sets data-own-buttons on itself: on a phone the feedback card, which
//                would cover them, is then away while the note is shown (src/styles/toolbar.css).
// Modules here may import the app's other modules, but not src/app.js or src/markdown.js.
import taskBoxes from "./task-boxes.js";
import githubIssue from "./github-issue.js";
import pageLists from "./page-lists.js";
import base from "./base.js";
import topTasks from "./top-tasks.js";
import needsAttention from "./needs-attention.js";
import newTasks from "./new-tasks.js";
import inboxOverview from "./inbox-overview.js";
import sprintChart from "./sprint-chart.js";
import board from "./board.js";
import deliveryPlan from "./delivery-plan.js";
import localOnlyLinks from "./local-only-links.js";
import occupied from "./occupied.js";
import aiWorkTime from "./ai-work-time.js";
import dateReminders from "./date-reminders.js";
import calendar from "./calendar.js";
import readyTasks from "./ready-tasks.js";
import mealPlan from "./meal-plan.js";
import recipeSuggestions from "./recipe-suggestions.js";

/** In this order they fill a note, and their entries show in the Insert menu (within each group). */
export const BLOCKS = [
  taskBoxes,
  githubIssue,
  pageLists,
  base,
  topTasks,
  needsAttention,
  newTasks,
  inboxOverview,
  sprintChart,
  board,
  deliveryPlan,
  localOnlyLinks,
  occupied,
  aiWorkTime,
  dateReminders,
  calendar,
  readyTasks,
  mealPlan,
  recipeSuggestions,
];

/** The block for a fence name, if one of these draws it. */
export const BLOCK_FOR_FENCE = new Map(BLOCKS.flatMap((block) => block.fences.map((fence) => [fence, block])));

/** The blocks' own stylesheets, from the app's root, in the order above: linked after src/styles/. */
export const BLOCK_STYLESHEETS = BLOCKS.filter((block) => block.css).map((block) => `src/blocks/${block.css}`);

/** Every class a block's placeholder or box has, for whatever treats a block as one piece (folding). */
export const BLOCK_CLASSES = [...new Set(BLOCKS.flatMap((block) => [block.className, ...(block.boxClasses ?? [])]))];

/** The placeholder for a block's fence: its own, or the block's code in an element with its class. */
export function blockPlaceholder(block, token, render) {
  if (block.placeholder) return block.placeholder(token, render);
  const { lang, esc } = render;
  const code = block.nameWhenEmpty ? token.content || lang : token.content;
  return `<div class="${block.className}"><pre><code>${esc(code)}</code></pre></div>\n`;
}
