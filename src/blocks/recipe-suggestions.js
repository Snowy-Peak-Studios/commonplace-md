// The ```recipe-suggestions block: recipes to cook again, by the cooking dates the person wrote in it, with why each is
// there. Nothing is a cook but a cooked: line, and nothing is written without a press. The order, the history and the
// changes are in src/cooking-history.js, which has no page. A recipe is someone's own text, so all of it shows as plain text.
import { icon } from "../icons.js";
import { addDays } from "./calendar.js";
import { AWAY_DAYS, cookedText, changedEntry, daysBetween, findIn, homeProblem, isSearched, orderText, parseSuggestions, readAway, readHistory, suggest, usesText, withAvoid, withAway, withCooked, withFolder, withHome } from "../cooking-history.js";
import { changeLines, follow, forgetRecipe, inSlices, ownBlock, placeholderFor, readRecipes, recipeAt, recipeLinks } from "../recipe-notes.js";
import { dayOf, longDay, nearestName, plainText } from "../recipes.js";
import { foldersOf, isoDate, isSetupTask } from "../vault.js";

export default {
  fences: ["recipe-suggestions"],
  className: "recipe-suggestions-block",
  css: "recipe-suggestions.css",
  boxClasses: ["recipe-suggestions"],
  placeholder: placeholderFor("recipe-suggestions-block"),
  inserts: [
    { id: "recipe-suggestions", group: "Views", label: "Recipe suggestions", about: "Recipes you haven't cooked for a while, from the cooking dates you write down.",
      text: "```recipe-suggestions\nfrom: Recipes\n```", select: "Recipes",
      sample: "**Recipe suggestions**\n\n- **Lemon bowls**: last cooked on 1 December 2026, 28 days ago\n- **Oat jars**: last cooked on 10 December 2026, 19 days ago" },
  ],
  fill: fillSuggestions,
};

const named = (folder) => folder || "the whole vault";
const FIRST = 3, MORE = 10; // suggestions shown at first, and with each "Show more"
const ROWS = 50; // rows of any longer list shown at a time
const MATCHES = 40; // recipe names offered while typing

const states = new Map(); // which note's which block -> what is open, shown and typed, until the app closes
const resolved = new WeakMap(); // a vault's links -> the notes they lead to: a long history names the same ones again and again

function fillSuggestions(root, f, ctx) {
  ctx.eachBlock([...root.querySelectorAll(".recipe-suggestions-block")].filter((el) => !el.parentElement.closest(".embed-page")), (el, n) => {
    const key = `${f.repo.id}\n${f.path}\n${n}`;
    if (!states.has(key)) states.set(key, { cooking: new Map(), dates: [], made: 0, notice: null, avoid: null, home: null, place: "", began: false, job: null, open: new Map(), shown: new Map(), said: "" });
    const list = { ...ownBlock(el, f, ctx, "recipe-suggestions", "the suggestions"), n, state: states.get(key) };
    list.read = parseSuggestions(list.source);
    list.box = ctx.h("div"); // redrawn by its own buttons; the note's fold arrow sits beside it and stays
    list.folded = ctx.h("span", { class: "fold-part rs-folded" }); // shown beside the fold arrow while the block is folded
    const said = ctx.h("p", { class: "rs-said", role: "status" });
    draw(list);
    // Read out only when it changes; when the note is drawn again before that, the next one says it and has the focus.
    if (list.state.said) setTimeout(() => { if (said.isConnected) { said.textContent = list.state.said; list.state.said = ""; } }, 50);
    if (list.state.place) setTimeout(() => { if (document.activeElement === document.body) focusOn(list, list.state.place); });
    el.replaceWith(ctx.h("section", { class: "recipe-suggestions", "aria-label": "Recipe suggestions", "data-n": n, "data-own-buttons": list.write, "data-src-line": el.dataset.srcLine }, list.folded, list.box, said));
  });
}

/** Gives the keyboard to the first of these controls that is there, after the note or the block was drawn again, and shows it. */
function focusOn({ f, n, state }, ...ids) {
  const all = [...f.dom.preview.querySelectorAll(`.recipe-suggestions[data-n="${n}"] [data-rs]`)];
  const el = ids.map((id) => all.find((x) => x.dataset.rs === id)).find(Boolean);
  state.place = "";
  if (!el) return;
  el.focus();
  if (el.matches("input:not([type=date])")) el.setSelectionRange(el.value.length, el.value.length);
  (el.closest(".rs-notice") ?? el).scrollIntoView({ block: "nearest" });
  if (el.tabIndex >= 0) return;
  state.place = el.dataset.rs; // a text, not a control: a redraw doesn't bring the focus back by itself
  // A redraw takes it off the page; when it's still there a moment later, the person went on.
  el.addEventListener("blur", () => setTimeout(() => { if (el.isConnected && document.hasFocus() && state.place === el.dataset.rs) state.place = ""; }));
}

/** Changes the block's own lines in the note, as an unsaved change like any other. `text` says it, with Undo, in the part `at`; `path` is the recipe it's about, and `see` offers to go to the suggestions. */
function change(list, edit, text, { at = "", path = "", focus = "notice", see = false }) {
  const { f, ctx, state } = list, made = changeLines(list, edit);
  if (!made) return false;
  const { was, now, next } = made;
  follow(state.dates, was, now);
  Object.assign(state, { said: text, notice: at ? { text, at, path, see, was, now: now.join("\n") } : null });
  if (!ctx.applyPreviewEdit(f, next)) draw(list);
  focusOn(list, focus, "title");
  return true;
}

/** Finds a link's note, or null; each only once for a vault as it is now. */
function resolver(tree, from) {
  if (!resolved.has(tree.index)) resolved.set(tree.index, new Map());
  const known = resolved.get(tree.index);
  return (target) => {
    const key = `${from}\n${target}`;
    if (!known.has(key)) known.set(key, tree.index.resolve(target, from));
    return known.get(key);
  };
}

/** The recipe notes in the block's folders, and what isn't there or isn't read yet. */
function lookIn(list, tree) {
  const { f, ctx, read } = list, setup = ctx.taskSetupOf(f.repo);
  const notes = [...tree.files.keys()].filter((p) => /\.md$/i.test(p) && p !== f.path && !(setup && isSetupTask(setup, p)));
  const under = (folder) => (p) => !folder || p.toLowerCase().startsWith(`${folder.toLowerCase()}/`);
  const lost = read.from.filter(({ folder }) => ![...tree.files.keys()].some(under(folder)));
  const paths = notes.filter((p) => read.from.some(({ folder }) => under(folder)(p))), names = new Map();
  const found = paths.map((path) => ({ path, name: ctx.shownName(path), ...recipeAt(f.repo, tree, path, "", true) }));
  for (const { name } of found) names.set(name, (names.get(name) ?? 0) + 1);
  return { lost, paths, waits: found.filter((x) => x.waits),
    recipes: found.map((x) => ({ path: x.path, name: x.name, folder: names.get(x.name) > 1 ? ctx.dirName(x.path) : "", recipe: x.recipe ?? x.last ?? null, parse: x.parse, failed: !!x.failed, coming: x.waits && !x.last })) };
}

function draw(list) {
  const { f, ctx, state, box, read } = list, { app, fill, h, hrefFor } = ctx, today = isoDate(), tree = app.trees.get(f.repo.id);
  list.again = (...focus) => { draw(list); focusOn(list, ...focus); };
  const { again } = list;
  const warn = (text, ...more) => h("p", { class: "rs-warn" }, icon("warning"), h("span", {}, text, ...more));
  const hint = (...text) => h("p", { class: "rs-hint" }, ...text);
  const press = (id, sign, text, onclick, props = {}) => h("button", { type: "button", class: "btn small", "data-rs": id, onclick, ...props }, sign ? icon(sign) : null, text);
  const iconPress = (id, sign, name, onclick) => h("button", { type: "button", class: "icon-btn", "data-rs": id, "aria-label": name, title: name, onclick }, icon(sign));
  /** Buttons stand in a form: that keeps the feedback card away from a finger on them, and leaves them off paper. */
  const tools = (cls, ...buttons) => h("form", { class: cls, onsubmit: (e) => e.preventDefault() }, ...buttons);
  /** A part that opens, and stays open when the block is drawn again. */
  const fold = (id, cls, summary, ...inside) => h("details", { class: cls, open: state.open.get(id) ?? false, ontoggle: (e) => { if (e.target.isConnected) state.open.set(id, e.target.open); } },
    // The press itself is kept too: the toggle comes later, and the block may be drawn again before it.
    h("summary", { "data-rs": id, onclick: (e) => state.open.set(id, !e.currentTarget.parentElement.open) }, summary), ...inside);
  const title = (text, level = 4) => h("p", { class: level === 3 ? "rs-title" : "rs-sub", role: "heading", "aria-level": level }, text);
  const link = (path, name, folder = "") => [h("a", { class: "wikilink", "data-rs": `open ${path}`, href: hrefFor(f.repo, path) }, name), folder ? h("small", {}, `in ${folder}`) : null];

  const looked = tree ? lookIn(list, tree) : { lost: [], paths: [], waits: [], recipes: [] };
  if (looked.waits.length) readRecipes(ctx, f.repo, tree, looked.waits.map((x) => x.path));
  const loading = !tree || looked.recipes.some((x) => x.coming);
  const resolve = tree ? resolver(tree, f.path) : () => null;
  const history = readHistory(read.cooked, resolve, today), dismissed = readAway(read.away, resolve, today);
  const away = read.have.length ? homeProblem(read.checked, today) : "", useHome = read.have.length > 0 && !away;
  // Taking many long recipes apart takes a while: it's done in slices, and the note is drawn again when it's ready.
  const words = { avoid: read.avoid, have: useHome ? read.have : [] }, job = state.job = {};
  const toRead = loading ? [] : looked.recipes.filter((x) => x.parse || (x.recipe && !isSearched(x, words)));
  const looking = loading || !inSlices(toRead, (x) => { if (x.parse) { x.recipe = x.parse(); x.parse = null; } if (x.recipe) findIn(x, words); },
    (atOnce) => { if (!atOnce) ctx.redrawNote(); }, () => state.job === job && app.file === f);
  // In the whole vault most notes are no recipes; they're counted, not listed one by one.
  const inFolder = (p) => read.from.some(({ folder }) => folder && p.toLowerCase().startsWith(`${folder.toLowerCase()}/`));
  const others = looking || !read.from.some((x) => !x.folder) ? [] : looked.recipes.filter((x) => x.recipe && !x.recipe.items.length && !x.recipe.notes.some((y) => /too long/.test(y)) && !history.last.has(x.path) && !inFolder(x.path));
  const all = suggest(looking ? [] : looked.recipes.filter((x) => !others.includes(x)), { last: history.last, away: dismissed.away, ...words, only: read.only });

  /** What was just changed, with Undo, in the part it was pressed in; gone with the next change. */
  const notice = list.write && state.notice?.now === list.source ? state.notice : null;
  let told = false;
  const tell = (at) => {
    if (!notice || told || notice.at !== at) return null;
    told = true;
    return h("div", { class: "rs-notice" }, h("p", { tabindex: "-1", "data-rs": "notice" }, notice.text),
      tools("rs-actions", notice.see && !looking ? press("see", null, "See suggestions", () => { again("group dated", "group unknown", "nothing", "title"); toTop(); }) : null, press("undo", null, "Undo", () => change(list, () => notice.was, "Undone.", { focus: notice.path ? `open ${notice.path}` : notice.at }))));
  };
  const toTop = () => document.activeElement?.closest("[data-rs]")?.scrollIntoView({ block: "start" });
  const linkTo = (path) => recipeLinks(f, tree, ctx).linkTo(path);

  /** Some rows of a list, and how many there are, with a button for more; `focus` finds the first new one. `paper` makes a short row of each other one for print. */
  const rows = (id, items, row, { first = ROWS, step = ROWS, cls = "rs-rows", keep = () => false, focus = (x) => `open ${x.path}`, what = ["recipe", "recipes"], where = "", paper = null } = {}) => {
    const shown = state.shown.get(id) ?? first, more = Math.min(step, items.length - shown), text = `Show ${more} more ${what[more === 1 ? 0 : 1]}`;
    return [h("ul", { class: cls }, items.filter((x, i) => i < shown || keep(x)).map(row)),
      more > 0 && paper ? h("ul", { class: `${cls} rs-paper` }, items.filter((x, i) => i >= shown && !keep(x)).map(paper)) : null,
      more > 0 ? h("div", { class: `rs-more${paper ? " rs-screen" : ""}` }, h("p", { class: "rs-hint" }, `${shown} of ${items.length} shown.`),
        tools("", press(`more ${id}`, null, text, () => { state.shown.set(id, shown + step); again(focus(items[shown])); }, { "aria-label": `${text} ${where}`.trim() }))) : null];
  };

  // ---- one suggestion ----
  const review = (said) => (/needs[- ]review/i.test(said) ? h("span", { class: "chip rs-check" }, "Needs review") : h("span", { class: "chip" }, said ? `Review: ${said}` : "No review state"));
  const dismiss = (x, at, day = isoDate()) => change(list, (lines) => withAway(lines, day, linkTo(x.path), read.away.filter((e) => !e.problem && resolve(e.target) === x.path).map((e) => e.line)),
    `${x.name} stays away until ${longDay(addDays(day, AWAY_DAYS))}.`, { at, path: x.path });
  const why = (x) => [x.day ? h("p", {}, `${cookedText(x.day, today)}.`) : null, x.uses ? h("p", {}, usesText(x.uses, x.whole)) : null, ...x.why.map((text) => warn(text)),
    ...x.noted.map(({ term, line }) => warn(`Its “Check against Preferences” part names “${term.text}”: `, h("q", {}, line)))];
  /** `lacks` is what no recipe in the group has: that stands once above them. */
  const card = (x, at, lacks) => {
    const { path, recipe } = x, cooking = state.cooking.get(path);
    return h("li", { class: "rs-card" },
      h("div", { class: "rs-name" }, link(path, x.name, x.folder), recipe.review || !lacks.review ? review(recipe.review) : null),
      why(x),
      !list.write ? null : cooking ? cookForm(list, x, cooking, at, linkTo) : tools("rs-actions",
        press(`cook ${path}`, "check", "I cooked this", () => { state.cooking.set(path, { day: isoDate(), error: "" }); again(`day ${path}`); }, { "aria-label": `I cooked ${x.name}` }),
        press(`away ${path}`, null, "Not now", () => dismiss(x, at), { class: "btn small ghost", "aria-label": `Not now: ${x.name}` })),
      recipe.items.length ? fold(`items ${path}`, "rs-inside", `Ingredients (${recipe.items.length})`, h("ul", {}, recipe.items.map((item, i) => h("li", {}, item.raw, x.uses?.at[i] ? " " : null, x.uses?.at[i] ? h("span", { class: "chip" }, `at home: ${x.uses.at[i]}`) : null)))) : null,
      recipe.preferences.length ? fold(`prefs ${path}`, "rs-inside", "Check against Preferences", h("ul", {}, recipe.preferences.map((text) => h("li", {}, text)))) : lacks.preferences ? null : h("small", { class: "rs-line" }, "No “Check against Preferences” part."));
  };
  const group = (id, name, about, items) => {
    if (!items.length) return null;
    const some = items.length > 1, lacks = { review: some && !items.some((x) => x.recipe.review), preferences: some && !items.some((x) => x.recipe.preferences.length) };
    const none = [lacks.review ? "a review state" : "", lacks.preferences ? "a “Check against Preferences” part" : ""].filter(Boolean);
    return h("div", { class: "rs-part" }, h("div", { tabindex: "-1", "data-rs": `group ${id}` }, title(`${name} (${items.length})`)), hint(about, none.length ? ` None of them has ${none.join(" or ")}.` : ""), tell(id),
      rows(id, items, (x) => card(x, id, lacks), { first: FIRST, step: MORE, cls: "rs-cards", keep: (x) => state.cooking.has(x.path), paper: (x) => h("li", {}, h("div", { class: "rs-name" }, h("a", { class: "wikilink", href: hrefFor(f.repo, x.path) }, x.name), x.recipe.review || !lacks.review ? review(x.recipe.review) : null), why(x)) }));
  };

  // ---- what isn't suggested, each with why ----
  const failed = looked.recipes.filter((x) => x.failed);
  const unchecked = all.unchecked.length ? fold("unchecked", "rs-part", h("span", {}, `Couldn't be checked (${all.unchecked.length})`),
    hint("These aren't suggested, as something in them couldn't be read. Open one to look for yourself."),
    failed.length ? tools("", press("retry", "reload", "Try again", () => { for (const x of failed) forgetRecipe(f.repo, tree, x.path); again("unchecked"); })) : null,
    rows("unchecked", all.unchecked, (x) => h("li", {}, h("div", { class: "rs-name" }, link(x.path, x.name, x.folder)), x.why.map((text) => warn(text))), { where: "that couldn't be checked" })) : null;
  const left = all.left.length ? fold("left", "rs-part", h("span", {}, `Left out (${all.left.length})`),
    rows("left", all.left, (x) => h("li", {}, h("div", { class: "rs-name" }, link(x.path, x.name, x.folder)),
      x.names.map(({ term, line, listed }) => h("p", {}, `Names “${term.text}”${listed ? "" : " outside its ingredients"}: `, h("q", {}, line))),
      x.tags.length ? h("p", {}, `Doesn't have the tag ${x.tags.map((t) => `#${t}`).join(", ")}.`) : null), { where: "that are left out" })) : null;
  const gone = [...dismissed.away.values()];
  const later = gone.length || dismissed.over ? fold("later", "rs-part", h("span", {}, `Not now (${gone.length})`), tell("later"),
    gone.length ? rows("later", gone, (e) => h("li", { class: "rs-row" }, h("div", {}, link(e.path, e.name), h("p", {}, `Comes back on ${longDay(e.until)}.`)),
      list.write ? tools("", press(`back ${e.path}`, null, "Bring back", () => change(list, (lines) => lines.filter((_, i) => !read.away.some((y) => y.line === i && !y.problem && resolve(y.target) === e.path)), `${e.name} is back.`, { focus: `open ${e.path}` }), { "aria-label": `Bring back ${e.name}` })) : null), { where: "under Not now" }) : null,
    dismissed.over ? hint(`${dismissed.over} older “not now” ${dismissed.over === 1 ? "line is" : "lines are"} over and ${dismissed.over === 1 ? "does" : "do"} nothing.`) : null) : null;

  // ---- the whole block ----
  const wrong = [...read.wrong, ...dismissed.wrong].sort((a, b) => a.line - b.line), folders = read.from.map((x) => named(x.folder)).join(", ");
  const begin = tree && looked.lost.length === read.from.length; // no folder yet, or none that is there
  /** Goes to a part of the block, opened. */
  const jump = (id) => () => { if (!id.startsWith("group")) state.open.set(id, true); again(id); toTop(); };
  const counts = [[all.dated.length, "with a cooking date", "group dated"], [all.unknown.length, "without a date", "group unknown"], [all.away.length, "not now", "later"], [all.left.length, "left out", "left"], [all.unchecked.length, "couldn't be checked", "unchecked"]].filter(([n]) => n);
  const suggested = all.dated.length + all.unknown.length;
  list.folded.textContent = `Recipe suggestions${looking || begin ? "" : ` · ${suggested} ${suggested === 1 ? "recipe" : "recipes"}`}`;
  const main = looking ? h("p", { class: "muted", role: "status", "data-waits": true }, `Looking for recipes${folders ? ` in ${folders}` : ""}…`) : begin ? null : !looked.paths.length ? h("p", { class: "rs-hint" }, `There are no notes in ${folders}.`) : [
    hint(`${looked.paths.length} ${looked.paths.length === 1 ? "note" : "notes"} in ${folders}.`, others.length ? ` ${others.length} of them ${others.length === 1 ? "has" : "have"} no list of ingredients, so ${others.length === 1 ? "it isn't" : "they aren't"} taken as recipes.` : ""),
    counts.length ? tools("rs-counts", ...counts.map(([n, text, id]) => press(`count ${id}`, null, `${n} ${text}`, jump(id)))) : null,
    h("p", { class: "rs-hint rs-paper" }, `${counts.map(([n, text]) => `${n} ${text}`).join(", ")}.`),
    looked.waits.length ? h("p", { class: "muted", role: "status", "data-waits": true }, `Reading ${looked.waits.length === 1 ? "a changed recipe" : `${looked.waits.length} changed recipes`}…`) : null,
    hint(read.avoid.length ? `Words you avoid: ${read.avoid.map((term) => { const n = all.left.filter((x) => x.names.some((y) => y.term.words === term.words)).length; return `${term.text} (${n ? `in ${n}` : "in none"})`; }).join(", ")}. ` : "", "This isn't a check for allergies or diets: read each recipe and label yourself."),
    away ? warn(`At home: ${away}`) : null,
    all.dated.length ? null : hint("No recipe here has a cooking date to go by. When you've cooked one, press “I cooked this”: only the days you save count."),
    group("dated", "Cooked before", orderText(useHome), all.dated),
    group("unknown", "No cooking date written here", `When you last cooked these isn't known, so they aren't in the order${all.dated.length ? " above" : ""}. ${useHome ? "First what uses the most things you have at home, then by name." : "They go by name."}`, all.unknown),
    suggested ? null : h("p", { tabindex: "-1", "data-rs": "nothing" }, "Nothing to suggest right now. The parts below say why."),
    unchecked, left];
  const avoid = avoidPart(list, { fold, hint, tell }), first = !read.avoid.length && !begin; // with nothing to avoid yet, it's easy to see where to say so
  const parts = [later, first ? null : avoid, homePart(list, { away, today, fold, hint, warn, tell }), ...datesPart(list, { history, looked, loading: looking, folders, today, tree, resolve, fold, hint, warn, tell, tools, press, iconPress, link, rows })];
  fill(box, h("div", { tabindex: "-1", "data-rs": "title" }, title("Recipe suggestions", 3)),
    wrong.length ? h("ul", { class: "rs-wrong", "aria-label": "Lines to check" }, wrong.slice(0, 20).map((x) => h("li", {}, warn(h("q", {}, x.text), ` ${x.why}`))), wrong.length > 20 ? h("li", {}, `And ${wrong.length - 20} more.`) : null) : null,
    list.blocked ? hint(list.blocked) : null,
    looked.lost.map((x) => warn(`There's no folder “${x.folder}” in this vault.`)),
    begin ? beginForm(list, tree, looked.lost[0], hint) : null,
    first ? avoid : null, main, parts);
  if (state.began && !looking) { state.began = false; state.said = `Looking in ${folders}. ${looked.paths.length} ${looked.paths.length === 1 ? "note" : "notes"}, ${suggested} to suggest.`; }
  if (notice && !told) box.firstChild.after(tell(notice.at)); // its part is empty now
}

/** A date field that is the same element each time the block is drawn, so a day typed halfway stays. */
function dayField(ctx, form, id) {
  form.input ??= ctx.h("input", { type: "date", class: "input", max: isoDate(), value: form.day, oninput: () => { form.day = form.input.value; } });
  form.input.dataset.rs = id;
  return form.input;
}

/** Why a day can't be saved as a cooking date, or "". */
function dayProblem(day) {
  if (!dayOf(day)) return "Pick the day you cooked it.";
  return day > isoDate() ? "That day is still to come. Pick today or an earlier day." : day < "1900" ? "Look at the year again." : "";
}

const escapes = (cancel) => (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); } };

/** "I cooked this": the day, today unless changed. Only its own button writes it down. */
function cookForm(list, x, form, at, linkTo) {
  const { ctx, state, read, again } = list, { h } = ctx, { path } = x, id = `day ${path}`;
  const cancel = () => { state.cooking.delete(path); again(`cook ${path}`); };
  const submit = (e) => {
    e.preventDefault();
    const day = form.input.value;
    const twice = read.cooked.some((y) => !y.problem && y.day === day && resolver(ctx.app.trees.get(list.f.repo.id), list.f.path)(y.target) === path);
    form.error = dayProblem(day) || (twice ? "This day is in your cooking dates already." : "");
    if (form.error) return again(id);
    state.cooking.delete(path);
    if (!change(list, (lines) => withCooked(lines, day, linkTo(path)), `${x.name}: cooked on ${longDay(day)}.`, { at, path })) state.cooking.set(path, form);
  };
  return h("form", { class: "rs-form", "aria-label": `When you cooked ${x.name}`, novalidate: true, onsubmit: submit, onkeydown: escapes(cancel) },
    h("label", {}, "Day you cooked it", dayField(ctx, form, id)),
    h("div", { class: "rs-actions" }, h("button", { type: "submit", class: "btn small" }, icon("check"), "Save this day"), h("button", { type: "button", class: "btn small ghost", onclick: cancel }, "Cancel")),
    h("p", { class: "rs-bad", role: "alert" }, form.error));
}

/** With no folder to look in: which one, from those that are there. */
function beginForm(list, tree, lost, hint) {
  const { ctx: { h }, state } = list, folders = foldersOf([...tree.files.keys()].filter((p) => /\.md$/i.test(p)));
  if (!list.write || !tree.files.size) return hint("Say which folder your recipes are in, with a line such as from: Recipes in this block. from: / is the whole vault.");
  const near = lost && nearestName(lost.folder, folders), like = state.folder ?? (near || folders.find((x) => /recipe/i.test(x)) || folders[0]);
  const field = h("select", { class: "input", "data-rs": "folder", onchange: () => { state.folder = field.value; } }, folders.map((x) => h("option", { value: x, selected: x === like }, x)), h("option", { value: "/", selected: like === "/" }, "The whole vault"));
  return h("form", { class: "rs-form", "aria-label": "Where your recipes are", onsubmit: (e) => {
    e.preventDefault();
    state.began = true;
    if (!change(list, (lines) => withFolder(lines, field.value, lost?.line), `Looking in ${named(field.value === "/" ? "" : field.value)}.`, { focus: "title" })) state.began = false;
  } }, h("label", {}, "Which folder are your recipes in?", field), h("div", { class: "rs-actions" }, h("button", { type: "submit", class: "btn small" }, icon("search"), "Look here")));
}

/** The words the person doesn't want in a recipe: set, changed and found here, with what looking for them can't do. */
function avoidPart(list, { fold, hint, tell }) {
  const { ctx: { h }, state, read } = list, n = read.avoid.length;
  if (!list.write && !n) return null;
  const field = h("input", { class: "input", "data-rs": "avoid-field", autocomplete: "off", placeholder: "peanuts, celery", value: state.avoid ?? read.shunned, oninput: () => { state.avoid = field.value; } });
  const submit = (e) => {
    e.preventDefault();
    const words = field.value, before = state.avoid;
    state.avoid = null;
    if (!change(list, (lines) => withAvoid(lines, words), words.trim() ? "Your words to avoid are noted." : "No words to avoid are noted.", { at: "avoid", see: true })) state.avoid = before;
  };
  return fold("avoid", `rs-part${n ? "" : " rs-screen"}`, h("span", {}, n ? `Words to avoid (${n})` : "Words to avoid: none yet"), tell("avoid"),
    n ? h("p", {}, read.avoid.map((x) => x.text).join(", ")) : null,
    hint("A recipe that names one of these isn't suggested: it stands under “Left out”, with the line. Only whole words are found: “nut” doesn't find “hazelnut”, so write each word you mean. This isn't a check for allergies."),
    list.write ? h("form", { class: "rs-form", "aria-label": "Words to avoid", onsubmit: submit }, h("label", { class: "rs-wide" }, "Words to avoid, with commas between", field),
      h("div", { class: "rs-actions" }, h("button", { type: "submit", class: "btn small" }, icon("check"), "Save these words"))) : null);
}

/** What the person says is at home now: only this counts, and only for some days. */
function homePart(list, { away, today, fold, hint, warn, tell }) {
  const { ctx: { h }, state, read } = list;
  if (!list.write && !read.have.length) return null;
  const typed = state.home ?? read.home, ago = read.checked ? daysBetween(read.checked, today) : 0;
  const field = h("input", { class: "input", "data-rs": "home-field", autocomplete: "off", placeholder: "chickpeas, lemon", value: typed, oninput: () => { state.home = field.value; } });
  const submit = (e) => {
    e.preventDefault();
    const words = field.value, before = state.home;
    state.home = null;
    if (!change(list, (lines) => withHome(lines, words, isoDate()), words.trim() ? "What's at home is noted, checked today." : "Nothing is noted as at home.", { at: "home", see: true })) state.home = before;
  };
  return fold("home", `rs-part${read.have.length ? "" : " rs-screen"}`, h("span", {}, `At home now${read.have.length ? ` (${read.have.length})` : ""}${read.have.length ? (away ? ", not used" : ago ? `, checked ${ago} ${ago === 1 ? "day" : "days"} ago` : ", checked today") : ""}`), tell("home"),
    read.have.length ? h("p", {}, read.have.map((x) => x.text).join(", ")) : null, away ? warn(away) : null,
    hint("Recipes that use these come first. It counts for 7 days after you checked. Amounts aren't compared."),
    list.write ? h("form", { class: "rs-form", "aria-label": "At home now", onsubmit: submit }, h("label", { class: "rs-wide" }, "Things you have, with commas between", field),
      h("div", { class: "rs-actions" }, h("button", { type: "submit", class: "btn small" }, icon("check"), "I have these today"))) : null);
}

/** Every cooking date written in the block, the latest first; those that aren't used stand on top, with why. */
function datesPart(list, { history, looked, loading, folders, tree, resolve, fold, hint, warn, tell, tools, press, iconPress, link, rows }) {
  const { ctx: { h }, state, again } = list, { entries } = history;
  if (!list.write && !entries.length) return [];
  // A form whose line is gone or was changed in Edit goes on as a new date, with what was typed.
  for (const form of state.dates) if (form.line >= 0) form.line = (entries.find((e) => e.line === form.line && e.raw === form.was) ?? entries.find((e) => e.raw === form.was))?.line ?? -1;
  const openForm = (form) => { state.dates.push({ id: ++state.made, error: "", ...form, first: form.name }); again(`date ${state.made}`); };
  const known = new Set(looked.paths), form = (x) => dateForm(list, x, { entries, tree, resolve });
  const row = (e) => {
    const open = state.dates.find((x) => x.line === e.line);
    if (open) return h("li", {}, form(open));
    const name = e.name || plainText(e.words) || e.raw, when = e.day ? longDay(e.day) : e.written;
    return h("li", { class: "rs-row" }, h("div", {}, e.problem ? [h("q", {}, e.raw.slice(0, 300)), warn(`Not used. ${e.problem}`)]
      : [h("span", { class: "rs-day" }, when), " ", ...link(e.path, e.name),
        e.twice ? warn("The same recipe and day stand on another line. It counts once.") : null,
        e.heading ? h("small", { class: "rs-line" }, `Links to “${e.heading}” in the note. The day counts for the whole note.`) : null,
        !loading && looked.paths.length && !known.has(e.path) ? h("small", { class: "rs-line" }, `Not in ${folders}, so it isn't suggested.`) : null]),
    list.write ? tools("rs-tools",
      iconPress(`change ${e.line}`, "edit", `Change ${name}, ${when || "no day"}`, () => openForm({ line: e.line, was: e.raw, day: e.day, name: e.problem.startsWith("Only one") || !e.link ? plainText(e.words) : e.name, link: e.problem.startsWith("Only one") ? "" : e.link })),
      iconPress(`remove ${e.line}`, "trash", `Remove ${name}, ${when || "no day"}`, () => change(list, (lines) => lines.filter((_, i) => i !== e.line), `Removed: ${name}${when ? `, ${when}` : ""}.`, { at: "dates" }))) : null);
  };
  const sorted = [...entries].sort((a, b) => !!b.problem - !!a.problem || (a.problem ? a.line - b.line : a.day < b.day ? 1 : a.day > b.day ? -1 : a.line - b.line));
  const adding = state.dates.filter((x) => x.line < 0);
  return [history.wrong ? warn(`${history.wrong} cooking ${history.wrong === 1 ? "date isn't" : "dates aren't"} used. Look under Cooking dates.`) : null,
    fold("dates", "rs-part", h("span", {}, `Cooking dates (${entries.length})`), tell("dates"),
      hint("Only these days count as cooked. Opening, planning or importing a recipe never does."),
      list.write && !adding.length ? tools("", press("add", "plus", "Add a cooking date", () => openForm({ line: -1, was: "", day: isoDate(), name: "", link: "" }))) : null,
      adding.map(form),
      entries.length ? rows("dates", sorted, row, { keep: (e) => state.dates.some((x) => x.line === e.line), focus: (e) => `change ${e.line}`, what: ["cooking date", "cooking dates"] }) : null)];
}

/** Changes one cooking date, or adds one: its day and its recipe. */
function dateForm(list, form, { entries, tree, resolve }) {
  const { f, ctx, state, again } = list, { h } = ctx, { find, notes, nameOf, linkTo } = recipeLinks(f, tree, ctx), id = `name ${form.id}`;
  const done = () => { state.dates = state.dates.filter((x) => x !== form); }, back = form.line < 0 ? "add" : `change ${form.line}`;
  const cancel = () => { done(); again(back, "dates"); };
  const names = h("datalist", { id: `rs-recipes-${list.n}-${form.id}` }), said = h("p", { class: "rs-hint", role: "status" });
  const paint = () => {
    const typed = form.name.trim();
    names.replaceChildren(...notes.filter((p) => p.toLowerCase().includes(typed.toLowerCase())).slice(0, MATCHES).map((p) => h("option", { value: nameOf(p) })));
    const near = typed && !find(typed) ? nearestName(typed, notes.map(nameOf)) : "";
    said.replaceChildren(...(near ? [h("button", { type: "button", class: "btn small", "data-rs": `near ${form.id}`, onclick: () => { form.name = near; again(id); } }, `Did you mean ${near}?`)] : []));
  };
  const field = h("input", { class: "input", "data-rs": id, list: names.id, autocomplete: "off", placeholder: "A recipe's name", value: form.name, oninput: () => { form.name = field.value; paint(); } });
  const submit = (e) => {
    e.preventDefault();
    const day = form.input.value, typed = form.name.trim(), kept = typed === form.first && form.link, path = kept ? resolve(entries.find((x) => x.line === form.line)?.target ?? "") : find(typed);
    const wrong = dayProblem(day), lost = kept || path ? "" : typed ? "No note has this name. Pick one from the list." : "Write the recipe's name.";
    const twice = path && entries.some((x) => x.line !== form.line && !x.problem && x.path === path && x.day === day) ? "This recipe has that day already." : "";
    form.error = wrong || lost || twice;
    if (form.error) return again(!wrong && lost ? id : `date ${form.id}`);
    const at = form.line, entry = entries.find((x) => x.line === at), to = kept || linkTo(path);
    done();
    if (!change(list, (lines) => (at < 0 ? withCooked(lines, day, to) : lines.map((x, i) => (i === at ? changedEntry(x, entry, day, to) : x))), `${typed}: cooked on ${longDay(day)}.`, { at: "dates" })) state.dates.push(form);
  };
  paint();
  return h("form", { class: "rs-form", "aria-label": form.line < 0 ? "Add a cooking date" : "Change this cooking date", novalidate: true, onsubmit: submit, onkeydown: escapes(cancel) },
    form.was && !form.day ? h("p", { class: "rs-hint rs-wide" }, "The line says: ", h("q", {}, form.was.slice(0, 300))) : null,
    h("label", {}, "Day you cooked it", dayField(ctx, form, `date ${form.id}`)), h("label", {}, "Recipe", field), names, said,
    h("div", { class: "rs-actions" }, h("button", { type: "submit", class: "btn small" }, icon(form.line < 0 ? "plus" : "check"), form.line < 0 ? "Add" : "Keep changes"), h("button", { type: "button", class: "btn small ghost", onclick: cancel }, "Cancel")),
    h("p", { class: "rs-bad", role: "alert" }, form.error));
}
