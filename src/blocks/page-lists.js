// The ```toc and ```subpages blocks: the page's headings, or the pages that have it as their parent.
import { isSetupTask, linkTarget, pageListDepth, subpagesOf, tocTree } from "../vault.js";
import { yamlLoad } from "../../vendor/vendor.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, app, cleanDir, dirName, fill, h, hrefFor, linkEnv, md, notesWithProps, sanitize, shownName, taskSetupOf;

export default {
  fences: ["toc","subpages"],
  className: "page-list-block",
  css: "page-lists.css",
  boxClasses: ["page-list"],
  placeholder: (token, { lang, esc }) => `<div class="page-list-block" data-kind="${lang}"><pre><code>${esc(token.content || lang)}</code></pre></div>\n`,
  inserts: [
    { id: "toc", group: "Views", label: "Table of contents", about: "This page's headings, as links.", text: "```toc\n```",
      sample: "**Contents**\n\n- Heading\n  - Smaller heading\n- Another heading" },
    { id: "subpages", group: "Views", label: "Subpages", about: "The pages under this one, from their parent property.", text: "```subpages\ndepth: 1\n```",
      sample: "**Subpages**\n\n- [[A page under this one]]\n- [[Another page]]" },
  ],
  fill: fillPageLists,
};

/**
 * A ```toc block lists the page's headings, each a link to its place; a ```subpages block lists the pages whose
 * `parent` property leads to this page (not the project's tasks, which the board lists). Both follow the page as
 * it changes, and stay as their source in embedded pages.
 */
function fillPageLists(root, f, context) {
  ({ app, cleanDir, dirName, fill, h, hrefFor, linkEnv, md, notesWithProps, sanitize, shownName, taskSetupOf } = ctx = context);
  context.eachBlock(root.querySelectorAll(".page-list-block"), (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    const kind = el.dataset.kind;
    // An empty block shows its name as its source (see markdown.js), which is no option.
    const source = el.querySelector("code").textContent;
    let options;
    try { options = source.trim() === kind ? {} : yamlLoad(source) || {}; } catch { options = null; }
    const depth = options && typeof options === "object" ? pageListDepth(kind, options) : null;
    if (depth == null) {
      fill(el, h("p", { class: "muted" }, kind === "toc" ? "Check this toc block: depth is 2 to 6 (the smallest heading it shows)." : "Check this subpages block: depth is 1 to 3 (how many levels of pages)."));
      return;
    }
    el.replaceWith(kind === "toc" ? tocBox(root, f, depth) : subpagesBox(f, depth, linkTarget(options.page)));
  });
}

function tocBox(root, f, depth) {
  const headings = [...root.querySelectorAll(":scope > [data-heading]")].filter((x) => /^H[1-6]$/.test(x.tagName))
    .map((x) => ({ name: x.dataset.heading, shown: x.textContent.trim() || x.dataset.heading, level: Number(x.tagName[1]) }));
  const shown = new Map(headings.map((x) => [x.name, x.shown]));
  const list = (nodes) => h("ul", {}, nodes.map((n) => h("li", {},
    h("a", { class: "wikilink", href: hrefFor(f.repo, f.path, n.name), "data-path": f.path, "data-heading": n.name, "data-target": shownName(f.path) }, shown.get(n.name) || n.name),
    n.children.length ? list(n.children) : null)));
  const tree = tocTree(headings, depth);
  return h("nav", { class: "page-list", "aria-label": "Contents" }, h("strong", {}, "Contents"),
    tree.length ? list(tree) : h("p", { class: "muted" }, "No headings on this page yet. Add ## headings to list them here."));
}

/** `page:` (a name or a link) lists that page's subpages instead of this page's. */
function subpagesBox(f, depth, page = "") {
  const tree = app.trees.get(f.repo.id);
  const entry = notesWithProps(f.repo, "pages", (p) => /\.md$/i.test(p));
  const head = h("strong", {}, "Subpages");
  if (!tree || !entry.notes) return h("nav", { class: "page-list", "aria-label": "Subpages" }, head, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for subpages…"));
  const of = page ? tree.index.resolve(page, f.path) : f.path;
  if (!of) return h("nav", { class: "page-list", "aria-label": "Subpages" }, head, h("p", { class: "muted" }, `No page is called “${page}”, so this subpages block shows nothing.`));
  const setup = taskSetupOf(f.repo);
  // Tasks (the board lists them) and templates (their `parent` is for the notes made from them) are left out.
  const template = cleanDir(f.repo.template || "");
  const templates = template ? dirName(template) : "";
  const isTemplate = (p) => p === template || (!!templates && p.startsWith(`${templates}/`));
  const pages = subpagesOf(entry.notes, of, { resolve: (t, from) => tree.index.resolve(t, from), skip: (p) => isTemplate(p) || (!!setup && isSetupTask(setup, p)), depth });
  // A page's `description` property shows after its name, as a line of Markdown (code, links, bold).
  const props = new Map(entry.notes.map((n) => [n.path, n.props]));
  const about = (path) => {
    const said = props.get(path)?.description;
    if (typeof said !== "string" || !said.trim()) return null;
    const span = h("span", { class: "page-list-about" });
    span.innerHTML = sanitize(md.renderInline(said.trim(), linkEnv(f.repo, path)));
    return [": ", span];
  };
  const list = (nodes) => h("ul", {}, nodes.map((n) => h("li", {},
    h("a", { class: "wikilink", href: hrefFor(f.repo, n.path), "data-path": n.path, "data-heading": "", "data-target": shownName(n.path) }, shownName(n.path)),
    about(n.path), n.children.length ? list(n.children) : null)));
  return h("nav", { class: "page-list", "aria-label": "Subpages" }, head,
    pages.length ? list(pages) : h("p", { class: "muted" }, `No pages have ${shownName(of)} as their parent yet. Add parent: "[[${shownName(of)}]]" to a page's properties to list it here.`));
}
