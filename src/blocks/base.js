// The ```base block: a base view written in the page (what a .base file holds), drawn like a .base file's table.
// Its source stays the code's text, not an attribute, like a Mermaid diagram's. Embedded .base files are drawn by
// fillBases in src/app.js, which also draws this block's view (baseView).

export default {
  fences: ["base"],
  className: "base-block",
  css: "base.css",
  boxClasses: ["base-view"],
  inserts: [
    { id: "base", group: "Views", label: "Base table", about: "A table of notes with filters, formulas and views.", text: "```base\nfilters: 'file.inFolder(\"Notes\")'\nviews:\n  - type: table\n    name: Notes\n```", select: "Notes",
      sample: "| Name | Modified |\n| --- | --- |\n| First note | 2026-01-02 |\n| Second note | 2026-01-01 |" },
  ],
  /** Not inside an embedded page: there the code stays. */
  fill(body, f, ctx) {
    ctx.eachBlock(body.querySelectorAll(".base-block"), (el, n) => {
      if (el.parentElement.closest(".embed-page")) return;
      el.replaceWith(ctx.baseView(f.repo, f.path, { source: el.querySelector("code")?.textContent ?? "", n }));
    });
  },
};
