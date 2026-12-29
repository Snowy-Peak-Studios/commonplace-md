// The ```meal-plan block: a week's meals with links to their recipes, and the shopping list they add up to. The recipes
// are read, never changed; the plan's form changes only the block's own lines. How amounts are read and added up is in
// src/recipes.js, which has no page. A recipe is someone's own text, so everything here shows it as plain text.
import { addDays, weekStart } from "./calendar.js";
import { isoDate, isSetupTask } from "../vault.js";
import { icon } from "../icons.js";
import { DAYS, amountText, checklist, compare, editPlan, frac, hasListBelow, itemText, listWarnings, mealAmountText, mealLine, nearestName, numberText, pantryProblem, parseIngredient, parseMeal, parsePlan, readRecipe, scaleOf,
  shoppingList, wholeNumber, withChecklist, withMeal, withOption } from "../recipes.js";

export default {
  fences: ["meal-plan"],
  className: "meal-plan-block",
  css: "meal-plan.css",
  boxClasses: ["meal-plan"],
  // Its lines in the note (`data-start`, `data-close`: the fences) are known only for a block directly in the note.
  placeholder(token, { esc, env }) {
    const at = token.level === 0 && token.map && !env.inNoteSection ? (env.lineOffset ?? 0) + token.map[0] : -1;
    return `<div class="meal-plan-block" data-start="${at}" data-close="${at < 0 ? -1 : at + token.map[1] - token.map[0] - 1}"><pre><code>${esc(token.content)}</code></pre></div>\n`;
  },
  inserts: [
    { id: "meal-plan", group: "Views", label: "Meal plan and shopping list", about: "A week's meals from your recipe notes, and one shopping list for them.",
      text: "```meal-plan\nMon: [[Recipe]] for 2\n```", select: "Recipe",
      sample: "**Meals this week**\n\n| | |\n| --- | --- |\n| Mon | Lemon bowls, for 4 |\n| Tue | Oat jars, ×2 |\n\n**Shopping list**\n\n- 3 lemons\n- 400 g rice" },
  ],
  fill: fillMealPlans,
};

const MATCHES = 40; // recipe names offered while typing
const MANY_RECIPES = 5; // more than this many start closed
const RETRY = 30000; // a recipe that couldn't be read is asked for again after this long, or by its button

// ---- the recipes, read once for each version of a note ----

const recipes = new Map(); // repo, path, version and heading -> a recipe, null (no such heading) or { failed: when }
const reading = new Set();
const keyOf = (repo, tree, path) => `${repo.id}\n${path}\n${tree.files.get(path)}`;

/** A meal's recipe: { path, recipe }, or why there's none: { missing }, { failed }, { waits }. */
function recipeOf(f, tree, meal) {
  const path = tree.index.resolve(meal.target, f.path);
  if (!path) return { missing: `No note is called “${meal.target}”. It may be renamed or removed.` };
  if (!/\.md$/i.test(path)) return { missing: `“${meal.target}” isn't a note.` };
  const text = recipes.get(keyOf(f.repo, tree, path));
  if (text === undefined || (text.failed && Date.now() - text.failed > RETRY)) return { path, waits: true };
  if (text.failed) return { path, failed: true };
  let recipe = text.parts.get(meal.heading);
  if (recipe === undefined) text.parts.set(meal.heading, recipe = readRecipe(text.text, meal.heading));
  return recipe ? { path, recipe } : { path, missing: `This note has no heading “${meal.heading}”.` };
}

async function readRecipes({ readNotes, redrawNote }, repo, tree, paths) {
  const wanted = [...new Set(paths)].filter((p) => !reading.has(keyOf(repo, tree, p))), keys = new Map(wanted.map((p) => [p, keyOf(repo, tree, p)]));
  if (!wanted.length) return;
  for (const key of keys.values()) reading.add(key);
  let texts = new Map();
  try { texts = await readNotes(repo, tree, wanted); } catch { /* each of them says it couldn't be read */ }
  if (recipes.size > 500) recipes.clear();
  for (const [path, key] of keys) {
    reading.delete(key);
    recipes.set(key, texts.has(path) ? { text: texts.get(path), parts: new Map() } : { failed: Date.now() });
  }
  redrawNote();
}

// ---- drawing it ----

const say = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });
const longDay = (day) => say(day, { day: "numeric", month: "long", year: "numeric" });
const dayName = (n) => say(addDays("2026-12-07", n), { weekday: "long" });

const states = new Map(); // which note's which block -> what is open, typed and ticked, until the app closes

function fillMealPlans(root, f, ctx) {
  ctx.eachBlock([...root.querySelectorAll(".meal-plan-block")].filter((el) => !el.parentElement.closest(".embed-page")), (el, n) => {
    const key = `${f.repo.id}\n${f.path}\n${n}`;
    if (!states.has(key)) states.set(key, { forms: [], made: 0, last: { how: "", number: "2" }, notice: null, home: "", homeError: "", open: new Map(), ticked: "", said: "" });
    const start = Number(el.dataset.start), close = Number(el.dataset.close);
    const own = start >= 0 && close > start;
    const plan = { f, ctx, n, start, close, state: states.get(key), box: null,
      source: own ? f.text.split("\n").slice(start + 1, close).join("\n") : el.querySelector("code")?.textContent ?? "" };
    const closed = own && editPlan(f.text, start, close, plan.source, (lines) => lines) !== null;
    plan.write = closed && ctx.canWrite(f.repo) && !f.locked;
    plan.blocked = plan.write || !ctx.canWrite(f.repo) || f.locked ? "" : own ? "To change the plan here, first close its block in Edit with a line of three backticks."
      : "To change the plan here, put its block directly in the note, not inside a list, a quote or another block.";
    plan.box = ctx.h("div"); // redrawn by its own buttons; the note's fold arrow sits beside it and stays
    const said = ctx.h("p", { class: "mp-said", role: "status" });
    if (plan.state.said) setTimeout(() => { said.textContent = plan.state.said; plan.state.said = ""; }, 50); // read out only when it changes
    // Shown beside the fold arrow while the block is folded: its first line, as `fold-part` stays then.
    plan.folded = ctx.h("span", { class: "fold-part mp-folded" });
    draw(plan);
    el.replaceWith(ctx.h("section", { class: "meal-plan", "aria-label": "Meal plan", "data-n": n, "data-src-line": el.dataset.srcLine }, plan.folded, plan.box, said));
  });
}

/** Gives the keyboard to a control of this block, after the note or the block was drawn again; in a text, at its end. */
function focusOn({ f, n }, id) {
  const el = f.dom.preview.querySelector(`.meal-plan[data-n="${n}"] [data-mp="${id}"]`);
  el?.focus();
  if (el?.matches("input:not([type=checkbox], [type=date])")) el.setSelectionRange(el.value.length, el.value.length);
}

/** The forms still open keep their meal when lines above it come or go. */
function follow(forms, was, now) {
  let same = 0;
  while (same < was.length && same < now.length && was[same] === now[same]) same++;
  for (const form of forms) if (form.line >= same) form.line += now.length - was.length;
}

/** Changes the block's own lines in the note, as an unsaved change like any other; `notice` is what the page then says. */
function change(plan, edit, said, focus, notice = null) {
  const { f, ctx, state } = plan;
  if (ctx.app.file !== f || !plan.write) return false;
  if (ctx.app.saving) { ctx.toast("Wait for the note to finish saving.", "info"); return false; }
  let was = [], now = [];
  const next = editPlan(f.text, plan.start, plan.close, plan.source, (lines) => { was = lines; now = edit(lines); return now; });
  if (next === null) { ctx.toast("The plan changed meanwhile. Look at it again, then make your change.", "error"); return false; }
  follow(state.forms, was, now);
  Object.assign(state, { said, notice: notice && { ...notice, was, now: now.join("\n") } });
  if (!ctx.applyPreviewEdit(f, next)) draw(plan);
  focusOn(plan, focus);
  return true;
}

function draw(plan) {
  const { f, ctx, state, box, source } = plan, { app, fill, h, hrefFor } = ctx;
  const today = isoDate(), read = parsePlan(source), week = read.week || weekStart(today), tree = app.trees.get(f.repo.id);
  const again = (focus) => { draw(plan); focusOn(plan, focus); };
  const button = (id, name, sign, onclick, props = {}) => h("button", { type: "button", class: "icon-btn", "data-mp": id, "aria-label": name, title: name, onclick, ...props }, sign);
  const warn = (text, ...more) => h("p", { class: "mp-warn" }, icon("warning"), h("span", {}, text, ...more));
  /** A part that opens, and stays open when the block is drawn again. */
  const fold = (id, cls, opens, summary, ...inside) => h("details", { class: cls, open: state.open.get(id) ?? opens, ontoggle: (e) => { if (e.target.isConnected) state.open.set(id, e.target.open); } },
    // The press itself is kept too: the toggle comes later, and the block may be drawn again before it.
    h("summary", { "data-mp": id, onclick: (e) => state.open.set(id, !e.currentTarget.parentElement.open) }, summary), ...inside);
  const title = (text) => h("p", { class: "mp-title", role: "heading", "aria-level": 3 }, text);

  // What each meal cooks, and how many times.
  const meals = read.meals.map((meal) => {
    const found = !meal.link ? {} : tree ? recipeOf(f, tree, meal) : { waits: true };
    return { meal, ...found, ...(found.recipe ? scaleOf(meal, found.recipe) : { by: frac(1), note: "", why: meal.why }) };
  });
  const waits = meals.filter((m) => m.waits);
  if (tree && waits.length) readRecipes(ctx, f.repo, tree, waits.map((m) => m.path));

  // ---- the week ----
  const many = (n) => `${n} ${n === 1 ? "meal" : "meals"}`;
  const toWeek = (to, focus) => change(plan, (lines) => withOption(lines, "week", to), `Week of ${longDay(to)}. ${many(meals.length)} kept.`, focus, meals.length ? { kept: true } : null);
  const span = `Meals, ${say(week, { day: "numeric", month: "short" })} – ${say(addDays(week, 6), { day: "numeric", month: "short", year: "numeric" })}`;
  plan.folded.textContent = `${span} · ${many(meals.length)}`;
  const notice = plan.write && state.notice?.now === source ? state.notice : null; // gone with the next change
  const clear = () => {
    const gone = new Set(read.meals.map((m) => m.line));
    const kept = state.forms;
    state.forms = kept.map((x) => (x.line < 0 ? x : { ...x, line: -1, at: x.day })); // their meals go, their words don't
    if (!change(plan, (lines) => lines.filter((_, i) => !gone.has(i)), `${many(meals.length)} cleared.`, "undo", { cleared: meals.length })) state.forms = kept;
  };
  const tell = !notice ? null : h("p", { class: "mp-notice" }, notice.kept ? `Your ${many(meals.length)} ${meals.length === 1 ? "was" : "were"} kept. ` : `${many(notice.cleared)} cleared. `,
    notice.kept ? h("button", { type: "button", class: "btn small", "data-mp": "clear", onclick: clear }, "Clear meals")
      : h("button", { type: "button", class: "btn small", "data-mp": "undo", onclick: () => change(plan, () => notice.was, "The meals are back.", "back") }, "Undo"));
  const head = h("div", { class: "mp-head" }, title(span),
    plan.write ? h("div", { class: "mp-week", role: "group", "aria-label": "Week" },
      button("back", "Previous week", "‹", () => toWeek(addDays(week, -7), "back"), { class: "mp-step" }),
      h("input", { type: "date", class: "input", "data-mp": "week", "aria-label": "A day in the week to plan", title: "Pick any day of a week", value: week, required: true,
        // Only a whole date typed or picked, not each key: the field is drawn again after a change.
        onchange: (e) => { if (e.target.value && weekStart(e.target.value) !== week) toWeek(weekStart(e.target.value), "week"); } }),
      button("forward", "Next week", "›", () => toWeek(addDays(week, 7), "forward"), { class: "mp-step" })) : null);

  // ---- one meal, and the form that adds or changes one ----
  const link = (m) => (m.path ? h("a", { class: "wikilink", href: hrefFor(f.repo, m.path, m.meal.heading || null) }, m.meal.name) : h("span", { class: "mp-lost" }, m.meal.name || m.meal.text));
  /** Opens a form; one that is open and untouched makes room for it, and one with words in it stays. */
  const openForm = (form) => {
    state.forms = state.forms.filter((x) => x.touched());
    state.forms.push({ id: ++state.made, thing: "", error: "", ...form, first: form.name, touched() { return ["name", "how", "number", "day"].some((x) => this[x] !== form[x]); } });
    again(`name-${state.made}`);
  };
  // A form whose meal is gone or was changed in Edit goes on as a new meal, with its words.
  for (const form of state.forms) if (form.line >= 0) {
    const mine = (m) => m.link + m.text + m.said === form.was, at = read.meals.find((m) => m.line === form.line && mine(m)) ?? read.meals.find(mine);
    if (at) form.line = at.line; else Object.assign(form, { line: -1, at: form.day });
  }
  const problem = (m) => (m.missing ? warn(m.missing) : m.failed ? warn("This recipe couldn't be read. ",
    h("button", { type: "button", class: "btn small", onclick: () => { recipes.delete(keyOf(f.repo, tree, m.path)); again(`day-${m.meal.day}`); } }, icon("reload"), "Try again")) : null);
  const mealRow = (m) => {
    const { meal } = m, name = meal.name || meal.text;
    const open = state.forms.find((x) => x.line === meal.line);
    if (open) return h("li", {}, mealForm(plan, open, tree, read, again));
    return h("li", { class: "mp-meal" },
      h("div", { class: "mp-what" }, meal.label ? h("span", { class: "muted" }, `${meal.label}: `) : null, link(m), mealAmountText(meal) ? h("span", { class: "chip" }, mealAmountText(meal)) : null,
        problem(m), m.why ? warn(m.why) : m.note ? h("small", {}, m.note) : null),
      plan.write ? h("span", { class: "mp-tools" },
        button(`change-${meal.line}`, `Change ${name} on ${dayName(meal.day)}`, icon("edit"), () => openForm({ line: meal.line, was: meal.link + meal.text + meal.said, day: meal.day, before: meal.before,
          // Words that aren't understood show in the field as they are, so none of them is lost.
          name: meal.why ? `${meal.link} ${meal.said}`.trim() : name, link: meal.why ? `${meal.link} ${meal.said}`.trim() : meal.link,
          how: meal.servings ? (meal.thing ? "of" : "for") : meal.multiply ? "times" : "", thing: meal.thing, number: numberText(meal.servings ?? meal.multiply ?? frac(2)) })),
        button(`remove-${meal.line}`, `Remove ${name} from ${dayName(meal.day)}`, icon("trash"), () => change(plan, (lines) => lines.filter((_, i) => i !== meal.line), `${name} removed.`, `add-${meal.day}`))) : null);
  };
  const days = h("ul", { class: "mp-days" }, DAYS.map((_, day) => {
    const date = addDays(week, day), mine = meals.filter((m) => m.meal.day === day), adding = state.forms.filter((x) => x.line < 0 && x.at === day);
    return h("li", { class: `mp-day${date === today ? " mp-today" : ""}` },
      h("span", { class: "mp-date", tabindex: "-1", "data-mp": `day-${day}`, "aria-current": date === today ? "date" : null }, h("strong", {}, say(date, { weekday: "short" })), ` ${say(date, { day: "numeric", month: "short" })}`),
      h("div", { class: "mp-meals" }, mine.length ? h("ul", {}, mine.map(mealRow)) : adding.length ? null : h("span", { class: "mp-none" }, "–"), adding.map((x) => mealForm(plan, x, tree, read, again))),
      plan.write && !adding.length ? button(`add-${day}`, `Add a meal on ${dayName(day)}`, icon("plus"), () => openForm({ line: -1, at: day, day, name: "", before: "", link: "", ...state.last })) : null);
  }));

  // ---- each recipe once: its review and the person's own preferences ----
  const cooked = new Map();
  for (const m of meals) if (m.recipe) { const id = `${m.path}#${m.meal.heading}`; (cooked.get(id) ?? cooked.set(id, []).get(id)).push(m); }
  const review = (said) => (/needs[- ]review/i.test(said) ? h("span", { class: "chip mp-review" }, "Needs review") : h("span", { class: "chip" }, said ? `Review: ${said}` : "No review state"));
  const recipeRows = [...cooked].map(([id, [m, ...more]]) => h("li", {},
    h("div", { class: "mp-recipe" }, link(m), review(m.recipe.review), h("small", {}, m.recipe.yield.text || "Doesn't say how much it makes")),
    more.length ? h("small", { class: "mp-line" }, `Planned ${more.length + 1} times, so it's counted ${more.length + 1} times.`) : null,
    m.recipe.notes.map((x) => warn(x)),
    m.recipe.preferences.length ? fold(`prefs ${id}`, "mp-prefs", false, "Check against Preferences", h("ul", {}, m.recipe.preferences.map((x) => h("li", {}, x))))
      : h("small", { class: "mp-line" }, "No “Check against Preferences” part.")));

  const needs = [...cooked.values()].filter(([m]) => /needs[- ]review/i.test(m.recipe.review)).length, prefs = [...cooked.values()].filter(([m]) => m.recipe.preferences.length).length;
  const cook = [`Recipes (${cooked.size})`, needs ? `${needs} need${needs === 1 ? "s" : ""} review` : "", prefs ? `${prefs} with preferences to check` : ""].filter(Boolean).join(", ");

  // ---- the shopping list ----
  const away = pantryProblem(read.checked, week, today);
  const list = shoppingList(meals, { have: read.have, same: read.same, usable: !away });
  const warnings = listWarnings(meals.map((m) => (m.failed ? { ...m, missing: "It couldn't be read." } : m)), read.wrong);
  const when = (m, item) => `${DAYS[m.day]} · ${m.name}${item.group ? ` (${item.group})` : ""}`;
  const badge = (why = "") => h("span", { class: "chip mp-check" }, `check this${why ? `: ${why}` : ""}`);
  const words = (x) => Object.values(itemText(x, x.total)).join(" ");
  const line = (x) => {
    const none = x.left.n === 0n, some = x.home.n > 0n, to = itemText(x, none ? x.total : x.left), near = [...new Set(x.near.map((y) => (y.name === x.name ? words(y) : y.name)))];
    return h("li", {}, fold(`line ${x.key}`, `mp-item${none ? " mp-home" : ""}`, false,
      [h("span", { class: "mp-name" }, h("strong", {}, to.amount), ` ${to.name}`), none ? h("span", { class: "chip" }, "at home") : some ? h("span", { class: "chip" }, `${amountText(x.home, x.unit)} at home`) : null, x.check ? badge("amount not scaled") : null,
        near.length ? h("small", { class: "mp-near" }, `see also ${near.slice(0, 3).join("; ")}`) : null],
      h("ul", { class: "mp-sum" },
        x.parts.map((p) => h("li", {}, `${when(p.meal, p.item)}: “${p.item.raw}”`, compare(p.by, frac(1)) ? ` ×${numberText(p.by)} = ${amountText(p.amount, x.unit)}` : "", p.why ? h("span", { class: "mp-why" }, ` ${p.why.replace(/\.$/, "")}`) : null)),
        x.parts.length > 1 ? h("li", {}, `Together: ${amountText(x.total, x.unit)}`) : null,
        some ? h("li", {}, `At home, checked on ${longDay(read.checked)}: −${amountText(x.home, x.unit)}`) : null,
        some ? h("li", {}, `To buy: ${none ? "nothing" : amountText(x.left, x.unit)}`) : null,
        x.joined ? h("li", {}, "Counted as one ingredient by your same: line") : null,
        x.near.length ? h("li", {}, `Not added, as the words or the unit differ: ${x.near.map(words).join("; ")}`) : null)));
  };
  const raw = ({ item, meal, by }) => h("li", { class: "mp-raw" }, h("span", { class: "mp-name" }, item.raw), badge(),
    h("small", {}, `${when(meal, item)}: ${item.why}.${compare(by, frac(1)) ? ` The recipe is ×${numberText(by)}, but this line isn't changed.` : ""}`));
  const some = list.lines.length + list.unclear.length;
  const shopping = h("div", { class: "mp-part" }, title("Shopping list"),
    waits.length ? h("p", { class: "muted", role: "status", "data-waits": true }, "Reading the recipes…") : [
      h("p", { class: "mp-hint" }, "This list isn't a check for allergies or diets. Read each recipe and label yourself."),
      list.lines.length ? h("ul", { class: "mp-list", "aria-label": "Added up" }, list.lines.map(line)) : null,
      list.unclear.length ? h("p", { class: "mp-sub" }, "As the recipes say it: not one clear amount") : null,
      list.unclear.length ? h("ul", { class: "mp-list", "aria-label": "Check these" }, list.unclear.map(raw)) : null,
      warnings.length ? h("p", { class: "mp-sub" }, "Look at these before you shop") : null,
      warnings.length ? h("ul", { "aria-label": "Warnings" }, warnings.map((x) => h("li", {}, warn(`${x.name}: ${x.text}`)))) : null,
      some ? null : h("p", { class: "mp-none" }, "Nothing here yet. Add a meal with a link to a recipe.")],
    home(plan, { read, list, away, today, fold, button, warn, again }),
    plan.write && !waits.length && some ? writeForm(plan, { week, items: checklist(list, warnings), again }) : null);

  fill(box, head, tell,
    read.wrong.length ? h("ul", { class: "mp-wrong", "aria-label": "Lines to check" }, read.wrong.slice(0, 20).map((x) => h("li", {}, warn(h("q", {}, x.text), ` ${x.why}`))),
      read.wrong.length > 20 ? h("li", {}, `And ${read.wrong.length - 20} more.`) : null) : null,
    plan.blocked ? h("p", { class: "mp-hint" }, plan.blocked) : null,
    days,
    recipeRows.length ? fold("recipes", "mp-part mp-cook", !matchMedia("(max-width: 860px)").matches && cooked.size <= MANY_RECIPES, h("span", {}, cook), h("ul", { class: "mp-recipes" }, recipeRows)) : null,
    shopping);
}

/** The form for one meal: its day, its recipe or words, and how much of it. What's typed stays when the note is drawn again. */
function mealForm(plan, form, tree, read, again) {
  const { f, ctx, state } = plan, { h, shownName } = ctx, id = (name) => `${name}-${form.id}`;
  const find = (name) => { const path = name.trim() && tree?.index.resolve(name, f.path); return path && /\.md$/i.test(path) ? path : ""; };
  const setup = ctx.taskSetupOf(f.repo);
  const notes = [...(tree?.files.keys() ?? [])].filter((p) => /\.md$/i.test(p) && p !== f.path && !(setup && isSetupTask(setup, p)))
    .sort((a, b) => /recipe/i.test(b) - /recipe/i.test(a) || a.localeCompare(b));
  /** A link's name for a note: the short one when it leads there, else its path. */
  const nameOf = (path) => { const short = shownName(path); return find(short) === path ? short : path.replace(/\.md$/i, ""); };
  const linkTo = (path) => { const name = nameOf(path); return /[[\]|#]/.test(name) ? `[${shownName(path).replace(/[[\]]/g, "")}](<${encodeURI(path).replace(/#/g, "%23")}>)` : `[[${name}]]`; };
  const done = () => { state.forms = state.forms.filter((x) => x !== form); };
  const back = () => (form.line < 0 ? `add-${form.at}` : `change-${form.line}`);
  const cancel = () => { const to = back(); done(); again(to); };
  const typedLink = () => { const typed = form.name.trim(); return typed === form.first && form.link ? form.link : parseMeal(typed).link; };
  /** The recipe that is named now, when it's read: what it makes decides what "how much" can count. */
  const makes = () => {
    const link = typedLink(), path = link ? "" : find(form.name);
    if (!tree || (!link && !path)) return null;
    const got = recipeOf(f, tree, link ? parseMeal(link) : { target: path, heading: "" });
    if (got.waits) readRecipes(ctx, f.repo, tree, [got.path]);
    return got.recipe?.yield ?? null;
  };
  const names = h("datalist", { id: `mp-recipes-${plan.n}-${form.id}` }), hint = h("small", { class: "mp-hint", role: "status" });
  const error = h("p", { class: "mp-bad", role: "alert" }, form.error);
  const number = h("input", { class: "input", "data-mp": id("number"), inputmode: "decimal", autocomplete: "off", value: form.number, oninput: () => { form.number = number.value; } });
  const many = h("label", { hidden: !form.how }, "How many", number);
  const how = h("select", { class: "input", "data-mp": id("how"), onchange: () => { form.how = how.value; many.hidden = !form.how; } });
  /** The choices for this recipe: people when it counts them or says nothing yet, or the things it makes. */
  const choices = () => {
    const made = makes(), thing = made?.number && !made.people ? made.thing : "";
    if (thing) form.thing = thing;
    if (thing && form.how === "for" && form.line < 0) form.how = "of"; // the last choice, in this recipe's words
    if (made && !thing && form.how === "of" && form.line < 0) form.how = "for";
    const all = [["", "As the recipe says"], thing && form.how !== "for" ? null : ["for", "For this many people"], form.thing && (thing || form.how === "of") ? ["of", `This many ${form.thing}`] : null, ["times", "This many times the recipe"]].filter(Boolean);
    how.replaceChildren(...all.map(([value, text]) => h("option", { value, selected: value === form.how }, text)));
    many.hidden = !form.how;
  };
  const paint = () => {
    const typed = form.name.trim().toLowerCase(), path = find(form.name), link = typedLink();
    names.replaceChildren(...notes.filter((p) => p.toLowerCase().includes(typed)).slice(0, MATCHES).map((p) => h("option", { value: nameOf(p) })));
    const lost = link && !parseMeal(link).why && !find(parseMeal(link).target);
    const near = typed && !path && (!link || lost) ? nearestName(lost ? parseMeal(link).target : form.name, notes.map(nameOf)) : "";
    hint.replaceChildren(...[!typed || form.name === form.first || link ? "" : path ? `Links to ${path}.` : "No note has this name, so it's added as plain words, with nothing for the shopping list. ",
      near ? h("button", { type: "button", class: "btn small", "data-mp": id("near"), onclick: () => { form.name = near; again(id("name")); } }, `Did you mean ${near}?`) : ""].filter(Boolean));
    choices();
  };
  const field = h("input", { class: "input", "data-mp": id("name"), list: names.id, autocomplete: "off", placeholder: "A recipe's name, or any words", value: form.name, oninput: () => { form.name = field.value; paint(); } });
  const day = h("select", { class: "input", "data-mp": id("on"), onchange: () => { form.day = Number(day.value); } }, DAYS.map((_, i) => h("option", { value: i, selected: i === form.day }, dayName(i))));
  const wrong = (text, focus) => { form.error = text; again(id(focus)); };
  const submit = (e) => {
    e.preventDefault();
    const typed = form.name.trim(), path = find(typed), kept = typed === form.first && form.link, asLink = parseMeal(kept || typed);
    if (!typed) return wrong("Write a recipe's name or a meal.", "name");
    const amount = form.how ? wholeNumber(form.number) : null;
    if (form.how && !amount) return wrong("Write one number up to 1000, like 4 or 1½.", "number");
    if (amount && !(kept || path || asLink.link)) return wrong("Only a recipe in this vault can have an amount. Pick its name, or choose “As the recipe says”.", "how");
    if (amount && !path && (asLink.said || asLink.servings || asLink.multiply)) return wrong("There are words after the recipe already. Take them out, or choose “As the recipe says”.", "name");
    const size = !amount ? "" : form.how === "times" ? ` x${numberText(amount)}` : ` for ${numberText(amount)}${form.how === "of" ? ` ${form.thing}` : ""}`;
    const value = form.before + (kept || (asLink.link ? typed : path ? linkTo(path) : typed)) + size;
    const adding = form.line < 0, at = form.line, last = state.last;
    done();
    if (kept || path || asLink.link) state.last = { how: form.how === "of" ? "for" : form.how, number: form.number.trim() || "2" };
    const lines = (all) => (adding ? withMeal(read.week ? all : withOption(all, "week", weekStart(isoDate())), form.day, value) : all.map((x, i) => (i === at ? mealLine(form.day, value) : x)));
    if (!change(plan, lines, `${typed} ${adding ? "added to" : "is on"} ${dayName(form.day)}.`, adding ? `add-${form.day}` : `change-${at}`)) { state.forms.push(form); state.last = last; }
  };
  paint();
  return h("form", { class: "mp-form", "aria-label": form.line < 0 ? "Add a meal" : "Change this meal", onsubmit: submit, onkeydown: (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancel(); } } },
    h("label", { class: "mp-wide" }, "Recipe or meal", field), names, hint,
    h("label", {}, "How much", how), many, h("label", {}, "Day", day), error,
    h("div", { class: "mp-actions" }, h("button", { type: "submit", class: "btn small" }, icon(form.line < 0 ? "plus" : "check"), form.line < 0 ? "Add" : "Keep changes"),
      h("button", { type: "button", class: "btn small ghost", onclick: cancel }, "Cancel")));
}

/** What the person has at home: the block's have: lines, what each took off the list, and a form to correct them. */
function home(plan, { read, list, away, today, fold, button, warn, again }) {
  const { ctx: { h }, state } = plan;
  if (!plan.write && !read.have.length && !read.same.length) return null;
  const field = h("input", { class: "input", "data-mp": "home-field", "aria-label": "Something you have at home", autocomplete: "off", placeholder: "200 g rolled oats", value: state.home, oninput: () => { state.home = field.value; } });
  const submit = (e) => {
    e.preventDefault();
    const typed = field.value.trim();
    if (!parseIngredient(typed).clear) { state.homeError = "Start with one clear amount, like 200 g rolled oats."; return again("home-field"); }
    Object.assign(state, { home: "", homeError: "" });
    if (!change(plan, (lines) => { const at = parsePlan(lines.join("\n")).have.at(-1)?.line ?? lines.length - 1; return [...lines.slice(0, at + 1), `have: ${typed}`, ...lines.slice(at + 1)]; }, `${typed} added.`, "home-field")) state.home = typed;
  };
  return fold("home", `mp-pantry${read.have.length || read.same.length ? "" : " mp-screen"}`, false, `At home already${read.have.length ? ` (${read.have.length})` : ""}`,
    h("p", { class: "mp-hint" }, "Only what is written here comes off the list, and only when you checked it in this week or the week before."),
    read.have.length ? h("ul", { class: "mp-have" }, list.pantry.map((x) => h("li", {}, h("span", { class: "mp-name" }, x.text),
      plan.write ? button(`have-${x.at}`, `Remove ${x.text}`, icon("trash"), () => change(plan, (lines) => lines.filter((_, i) => i !== x.at), `${x.text} removed.`, "home-field")) : null,
      h("small", {}, [x.taken ? `Taken off the list: ${x.taken}.` : "", x.why].filter(Boolean).join(" "))))) : null,
    read.have.length ? (away ? warn(away) : h("p", { class: "mp-hint" }, `Checked on ${longDay(read.checked)}.`)) : null,
    plan.write && read.have.length && read.checked !== today ? h("button", { type: "button", class: "btn small", "data-mp": "checked", onclick: () => change(plan, (lines) => withOption(lines, "checked", today), "Marked as checked today.", "home") }, icon("check"), "I checked these today") : null,
    plan.write ? h("form", { class: "mp-add-home", onsubmit: submit }, field, h("button", { type: "submit", class: "btn small" }, icon("plus"), "Add")) : null,
    plan.write && state.homeError ? h("p", { class: "mp-bad mp-screen", role: "alert" }, state.homeError) : null,
    read.same.length ? h("p", { class: "mp-hint" }, `Counted as the same: ${read.same.map((x) => x.names.join(" = ")).join("; ")}.`) : null);
}

/** The person's own check, which turns on the button that writes the list under the block. */
function writeForm(plan, { week, items, again }) {
  const { f, ctx, state } = plan, { h } = ctx, signature = [week, ...items].join("\n"), ticked = state.ticked === signature; // a changed list wants a new look
  const write = (e) => {
    e.preventDefault();
    if (!ticked || ctx.app.file !== f) return;
    if (ctx.app.saving) return ctx.toast("Wait for the note to finish saving.", "info");
    const next = withChecklist(f.text, plan.start, plan.close, plan.source, week, items);
    if (next === null) return ctx.toast("The plan changed meanwhile. Look at the list again.", "error");
    state.ticked = "";
    ctx.applyPreviewEdit(f, next);
    focusOn(plan, "tick");
    ctx.toast("The list is under the plan. Save the note to keep it.", "ok");
  };
  return h("form", { class: "mp-write", onsubmit: write },
    h("label", {}, h("input", { type: "checkbox", "data-mp": "tick", checked: ticked, onchange: (e) => { state.ticked = e.target.checked ? signature : ""; again("tick"); } }), "I've checked it"),
    h("button", { type: "submit", class: "btn primary", disabled: !ticked }, icon("todo"), "Write the list under the plan"),
    h("small", { class: "mp-hint" }, hasListBelow(f.text, plan.close) ? "There is a list under the plan already. It stays as it is: the new one goes above it." : "It becomes an ordinary checklist you can change and tick."));
}
