// The ```local-only-links block: links from shared notes into a _local_only folder, which others can't follow.
import { LOCAL_ONLY, linkCandidates, localOnlyFrom } from "../vault.js";
import { icon } from "../icons.js";

// The app's helpers, set by fill on every render (blockContext in src/app.js).
let ctx, app, baseCache, fill, h, hrefFor, keepBaseCache, readNotes, redrawNote, shownName;

export default {
  fences: ["local-only-links"],
  className: "local-only-block",
  boxClasses: ["local-only-links"],
  nameWhenEmpty: true,
  inserts: [
    { id: "local-only-links", group: "Views", label: "Links into _local_only", about: "Links from shared notes into a _local_only folder, which stays on one device.", text: "```local-only-links\n```",
      sample: "**Links into _local_only** · 1 link\n\n- ⚠ Plan · line 4: `[[Draft]]` → _local_only/Draft.md" },
  ],
  fill: fillLocalOnlyLinks,
};

/**
 * Every link from a note into a `_local_only` folder that isn't its own (`localOnlyFrom`), for the vault's notes,
 * read once per tree version: each note's links are kept by blob sha (`linkCandidates`), and resolved against the
 * current tree, so a page added later counts. `links` is null until they're in; the open note is drawn again then.
 */
const localOnlyLoads = new Map();
function localOnlyLinksOf(repo) {
  const tree = app.trees.get(repo.id);
  if (!tree) return { links: null };
  const known = localOnlyLoads.get(repo.id);
  if (known?.version === tree.version) return known;
  const entry = { version: tree.version, links: known?.links ?? null };
  const paths = [...tree.files.keys()].filter((p) => /\.md$/i.test(p));
  entry.load = (async () => {
    const cache = baseCache("linkCandidates", repo);
    const missing = paths.filter((p) => !Object.hasOwn(cache, tree.files.get(p)));
    if (missing.length) {
      for (const [p, text] of await readNotes(repo, tree, missing)) cache[tree.files.get(p)] = linkCandidates(text, p);
      const live = new Set(tree.files.values());
      keepBaseCache("linkCandidates", repo, (sha) => live.has(sha));
    }
    return paths.flatMap((p) => localOnlyFrom(cache[tree.files.get(p)] ?? [], p, (t, from) => tree.index.resolve(t, from))
      .map((l) => ({ ...l, from: p })));
  })().then((links) => { entry.links = links; redrawNote(); }, () => { localOnlyLoads.delete(repo.id); });
  localOnlyLoads.set(repo.id, entry);
  return entry;
}

/**
 * Each ```local-only-links block becomes the list of links from notes into a `_local_only` folder that isn't their
 * own: notes there stay on one device (the folder is listed in .gitignore), so such a link leads nowhere for everyone else.
 * Each row names the note (with its line) and the target; a warning, nothing is changed.
 */
function fillLocalOnlyLinks(root, f, context) {
  ({ app, baseCache, fill, h, hrefFor, keepBaseCache, readNotes, redrawNote, shownName } = ctx = context);
  const blocks = root.querySelectorAll(".local-only-block");
  if (!blocks.length) return;
  const { links } = localOnlyLinksOf(f.repo);
  context.eachBlock(blocks, (el) => {
    if (el.parentElement.closest(".embed-page")) return;
    if (!links) { fill(el, h("p", { class: "muted", role: "status", "data-waits": true }, "Looking for links into _local_only…")); return; }
    el.replaceWith(h("section", { class: "occupied local-only-links", "aria-label": "Links into _local_only" },
      h("div", { class: "st-head" }, h("span", { class: "st-title" }, "Links into _local_only"),
        h("span", { class: "st-count" }, `${links.length} ${links.length === 1 ? "link" : "links"}`)),
      links.length
        ? h("ul", { class: "st-list occupied-list" }, links.map((l) => h("li", { class: "conflict" },
          h("span", { class: "occupied-path" }, icon("warning"),
            h("a", { href: hrefFor(f.repo, l.from) }, shownName(l.from)), l.line ? h("span", { class: "muted" }, ` · line ${l.line}`) : null),
          h("span", { class: "occupied-tasks" }, h("code", {}, l.raw), h("span", { class: "muted" }, " → "), l.target))))
        : h("p", { class: "muted sprint-empty" }, "No note links into a _local_only folder."),
      h("p", { class: "muted assets-hint" }, `A ${LOCAL_ONLY} folder is for notes that stay on one device (list it in the repo's .gitignore), so a link into it from anywhere else leads nowhere for everyone else. Notes inside one may link to each other.`)));
  });
}
