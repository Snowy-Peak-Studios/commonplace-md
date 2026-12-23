// The ```github-issue block: a linked issue's title, state, assignees and labels (src/issue-view.js).
import { isLocal } from "../local.js";
import { noteProps } from "../bases.js";
import { githubIssueBox } from "../issue-view.js";

export default {
  fences: ["github-issue"],
  className: "github-issue-block",
  css: "github-issue.css",
  boxClasses: ["github-issue"],
  inserts: [
    { id: "github-issue", group: "Task sections", label: "GitHub issue", about: "A linked issue’s title, state, assignees and labels, loaded when you ask.", text: "```github-issue\n```", sample: "**GitHub issue**\n\nNo issue linked. Link an issue when you have one." },
  ],
  fill(body, f, ctx) {
    ctx.eachBlock(body.querySelectorAll(".github-issue-block"), (el) => {
      if (el.parentElement.closest(".embed-page")) return;
      const client = ctx.gh;
      el.replaceWith(githubIssueBox({ h: ctx.h, src: el.querySelector("code")?.textContent ?? "", own: noteProps(f.text).issue,
        github: client, local: isLocal(f.repo), cache: f.issueCards ??= new Map(), current: () => ctx.app.file === f && ctx.gh === client }));
    });
  },
};
