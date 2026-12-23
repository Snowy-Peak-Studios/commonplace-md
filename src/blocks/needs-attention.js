// The ```needs-attention block: reviews, questions, mentions and assignments for one person.

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, attentionBox;

/** What a ```needs-attention block can show, in the order the box lists them. */
const DEFAULT_ATTENTION = ["questions", "mentions"];
export const ATTENTION_SHOWS = ["reviews", ...DEFAULT_ATTENTION, "assignments"];

/**
 * The options of a ```needs-attention block, one per line, all written in the block: `show: questions, mentions`
 * (plus "reviews" and "assignments"; "both" means questions and mentions, "all" shows every kind; omitted, both, with `showSet` false so the box can
 * say so), `owner: Your Name` (whose questions: the tasks they asked for, review or whose agent has them) and
 * `login: your-login` (whose mentions: `@` and that GitHub login; the `@` may be written too). Other lines are
 * ignored. `review-statuses` is a comma-separated list, defaulting to Testing.
 */
export function attentionOptions(src) {
  const out = { owner: "", login: "", show: [...DEFAULT_ATTENTION], showSet: false, reviewStatuses: ["Testing"] };
  const unquote = (s) => s.trim().replace(/^["']|["']$/g, "").trim();
  for (const line of String(src ?? "").split("\n")) {
    const m = line.match(/^\s*(owner|login|show|review-statuses)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    if (key === "owner") out.owner = unquote(m[2]);
    else if (key === "login") out.login = unquote(m[2]).replace(/^@/, "");
    else if (key === "review-statuses") {
      const values = m[2].trim().replace(/^\[|\]$/g, "").split(",").map(unquote).filter(Boolean);
      if (values.length) out.reviewStatuses = [...new Set(values)];
    } else {
      const words = m[2].toLowerCase().replace(/^\[|\]$/g, "").split(/[\s,]+/).map(unquote).filter(Boolean);
      const picked = words.includes("all") ? [...ATTENTION_SHOWS]
        : ATTENTION_SHOWS.filter((kind) => words.some((word) => word === kind || word + "s" === kind
          || (word === "both" && DEFAULT_ATTENTION.includes(kind))));
      if (picked.length) Object.assign(out, { show: picked, showSet: true });
    }
  }
  return out;
}

export default {
  fences: ["needs-attention"],
  className: "attention-block",
  css: "needs-attention.css",
  boxClasses: ["attention"],
  // A ```needs-attention block: the app puts the questions and mentions box (or one of them) there.
  placeholder(token, { lang, esc }) {
    const { owner, login, show, showSet, reviewStatuses } = attentionOptions(token.content);
    return `<div class="attention-block" data-owner="${esc(owner)}" data-login="${esc(login)}" data-show="${show.join(",")}"`
      + `${show.includes("reviews") ? ` data-review-statuses="${esc(JSON.stringify(reviewStatuses))}"` : ""}`
      + `${showSet ? "" : ' data-show-default="1"'}><pre><code>${esc(token.content || lang)}</code></pre></div>\n`;
  },
  inserts: [
    { id: "needs-attention", group: "Views", label: "Needs attention", about: "Reviews, questions and mentions for a person.", text: "```needs-attention\nshow: reviews, questions, mentions\nowner: Your name\n```", select: "Your name",
      sample: "**For review** · Write the guide\n\n**Questions** · Which colour for the logo?\n\n**Mentions** · @you on Fix the save button" },
  ],
  fill: fillAttention,
};

/** Puts the box where each ```needs-attention block is (the top of an inbox), but not inside an embed. */
function fillAttention(root, f, context) {
  ({ attentionBox } = ctx = context);
  context.eachBlock(root.querySelectorAll(".attention-block"), (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    const show = (el.dataset.show || "questions,mentions").split(",").filter(Boolean);
    let reviewStatuses = ["Testing"];
    try { reviewStatuses = JSON.parse(el.dataset.reviewStatuses || '["Testing"]'); } catch { /* use Testing for an older block */ }
    const box = attentionBox(f.repo, { owner: el.dataset.owner || "", login: el.dataset.login || "", show, showSet: !el.dataset.showDefault, reviewStatuses, note: f });
    if (box) el.replaceWith(box);
  });
}
