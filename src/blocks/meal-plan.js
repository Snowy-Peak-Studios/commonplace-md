// The ```meal-plan block: a week's meals with links to their recipes, and the shopping list they add up to. The recipes
// are read, never changed; the plan's form changes only the block's own lines. How amounts are read and added up is in
// src/recipes.js, which has no page. A recipe is someone's own text, so everything here shows it as plain text.
import { addDays, weekStart } from "./calendar.js";
import { isoDate, isSetupTask } from "../vault.js";
import { icon } from "../icons.js";
import { DAYS, amountText, checklist, compare, editPlan, frac, hasListBelow, itemText, mealLine, numberText, pantryProblem, parseIngredient, parseMeal, parsePlan, readRecipe, scaleOf,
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
    if (!states.has(key)) states.set(key, { form: null, home: "", homeError: "", open: new Set(), ticked: "", said: "" });
    const start = Number(el.dataset.start), close = Number(el.dataset.close);
    const own = start >= 0 && close > start;
    const plan = { f, ctx, n, start, close, state: states.get(key), box: null,
      source: own ? f.text.split("\n").slice(start + 1, close).join("\n") : el.querySelector("code")?.textContent ?? "" };
    const closed = own && editPlan(f.text, start, close, plan.source, (lines) => lines) !== null;
    plan.write = closed && ctx.canWrite(f.repo) && !f.locked;
    plan.blocked = plan.write || !ctx.canWrite(f.repo) || f.locked ? "" : own ? "To change the plan here, first close its block in Edit with a line of three backticks."
      : "To change the plan here, put its block directly in the note, not inside a list, a quote or another block.";
    plan.box = ctx.h("div"); // redrawn by its own buttons; the note's fold arrow sits beside it and stays
    draw(plan);
    const said = ctx.h("p", { class: "mp-said", role: "status" });
    if (plan.state.said) setTimeout(() => { said.textContent = plan.state.said; plan.state.said = ""; }, 50); // read out only when it changes
    el.replaceWith(ctx.h("section", { class: "meal-plan", "aria-label": "Meal plan", "data-n": n, "data-src-line": el.dataset.srcLine }, plan.box, said));
  });
}

/** Gives the keyboard to a control of this block, after the note or the block was drawn again. */
const focusOn = ({ f, n }, id) => f.dom.preview.querySelector(`.meal-plan[data-n="${n}"] [data-mp="${id}"]`)?.focus();

/** Changes the block's own lines in the note, as an unsaved change like any other. */
function change(plan, lines, said, focus) {
  const { f, ctx, state } = plan;
  if (ctx.app.file !== f || !plan.write) return false;
  if (ctx.app.saving) { ctx.toast("Wait for the note to finish saving.", "info"); return false; }
  const next = editPlan(f.text, plan.start, plan.close, plan.source, lines);
  if (next === null) { ctx.toast("The plan changed meanwhile. Look at it again, then make your change.", "error"); return false; }
  state.said = said;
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
  const fold = (id, cls, summary, ...inside) => h("details", { class: cls, open: state.open.has(id), ontoggle: (e) => state.open[e.target.open ? "add" : "delete"](id) },
    h("summary", { "data-mp": id }, summary), ...inside);
  const title = (text) => h("p", { class: "mp-title", role: "heading", "aria-level": 3 }, text);

  // What each meal cooks, and how many times.
  const meals = read.meals.map((meal) => {
    const found = !meal.link ? {} : tree ? recipeOf(f, tree, meal) : { waits: true };
    return { meal, ...found, ...(found.recipe ? scaleOf(meal, found.recipe) : { by: frac(1), note: "", why: meal.why }) };
  });
  const waits = meals.filter((m) => m.waits);
  if (tree && waits.length) readRecipes(ctx, f.repo, tree, waits.map((m) => m.path));

  // ---- the week ----
  const toWeek = (to, focus) => change(plan, (lines) => withOption(lines, "week", to), `Week of ${longDay(to)}. The meals stay on their days.`, focus);
  const head = h("div", { class: "mp-head" }, title(`Meals, ${say(week, { day: "numeric", month: "short" })} – ${say(addDays(week, 6), { day: "numeric", month: "short", year: "numeric" })}`),
    plan.write ? h("div", { class: "mp-week", role: "group", "aria-label": "Week" },
      button("back", "Previous week", "‹", () => toWeek(addDays(week, -7), "back"), { class: "mp-step" }),
      h("input", { type: "date", class: "input", "data-mp": "week", "aria-label": "A day in the week to plan", title: "Pick any day of a week", value: week, required: true,
        // Only a whole date typed or picked, not each key: the field is drawn again after a change.
        onchange: (e) => { if (e.target.value && weekStart(e.target.value) !== week) toWeek(weekStart(e.target.value), "week"); } }),
      button("forward", "Next week", "›", () => toWeek(addDays(week, 7), "forward"), { class: "mp-step" })) : null);

  // ---- one meal, and the form that adds or changes one ----
  const link = (m) => (m.path ? h("a", { class: "wikilink", href: hrefFor(f.repo, m.path, m.meal.heading || null) }, m.meal.name) : h("span", { class: "mp-lost" }, m.meal.name || m.meal.text));
  const amount = ({ servings, multiply }) => (servings ? `for ${numberText(servings)}` : multiply ? `×${numberText(multiply)}` : "");
  const problem = (m) => (m.missing ? warn(m.missing) : m.failed ? warn("This recipe couldn't be read. ",
    h("button", { type: "button", class: "btn small", onclick: () => { recipes.delete(keyOf(f.repo, tree, m.path)); again(`day-${m.meal.day}`); } }, icon("reload"), "Try again")) : null);
  const mealRow = (m) => {
    const { meal } = m, name = meal.name || meal.text;
    if (state.form?.line === meal.line && state.form.was === meal.link + meal.text) return h("li", {}, mealForm(plan, tree, read, again));
    return h("li", { class: "mp-meal" },
      h("div", { class: "mp-what" }, meal.label ? h("span", { class: "muted" }, `${meal.label}: `) : null, link(m), amount(meal) ? h("span", { class: "chip" }, amount(meal)) : null,
        problem(m), m.why ? warn(m.why) : m.note ? h("small", {}, m.note) : null),
      plan.write ? h("span", { class: "mp-tools" },
        button(`change-${meal.line}`, `Change ${name} on ${dayName(meal.day)}`, icon("edit"), () => {
          state.form = { line: meal.line, was: meal.link + meal.text, day: meal.day, name, first: name, before: meal.before, link: meal.link,
            how: meal.servings ? "for" : meal.multiply ? "times" : "", number: numberText(meal.servings ?? meal.multiply ?? frac(2)), error: "" };
          again("name");
        }),
        button(`remove-${meal.line}`, `Remove ${name} from ${dayName(meal.day)}`, icon("trash"), () => {
          const kept = state.form;
          state.form = null; // its line may move
          if (!change(plan, (lines) => lines.filter((_, i) => i !== meal.line), `${name} removed.`, `add-${meal.day}`)) state.form = kept;
        })) : null);
  };
  const days = h("ul", { class: "mp-days" }, DAYS.map((_, day) => {
    const date = addDays(week, day), mine = meals.filter((m) => m.meal.day === day), adding = state.form?.line === -1 && state.form.at === day;
    return h("li", { class: `mp-day${date === today ? " mp-today" : ""}` },
      h("span", { class: "mp-date", tabindex: "-1", "data-mp": `day-${day}`, "aria-current": date === today ? "date" : null }, h("strong", {}, say(date, { weekday: "short" })), ` ${say(date, { day: "numeric", month: "short" })}`),
      h("div", { class: "mp-meals" }, mine.length ? h("ul", {}, mine.map(mealRow)) : adding ? null : h("span", { class: "mp-none" }, "–"), adding ? mealForm(plan, tree, read, again) : null),
      plan.write && !adding ? button(`add-${day}`, `Add a meal on ${dayName(day)}`, icon("plus"), () => {
        state.form = { line: -1, at: day, day, name: "", first: "", before: "", link: "", how: "", number: "2", error: "" };
        again("name");
      }) : null);
  }));

  // ---- each recipe once: its review and the person's own preferences ----
  const cooked = new Map();
  for (const m of meals) if (m.recipe) { const id = `${m.path}#${m.meal.heading}`; (cooked.get(id) ?? cooked.set(id, []).get(id)).push(m); }
  const review = (said) => (/needs[- ]review/i.test(said) ? h("span", { class: "chip mp-review" }, "Needs review") : h("span", { class: "chip" }, said ? `Review: ${said}` : "No review state"));
  const recipeRows = [...cooked].map(([id, [m, ...more]]) => h("li", {},
    h("div", { class: "mp-recipe" }, link(m), review(m.recipe.review), h("small", {}, m.recipe.yield.text || "Doesn't say how much it makes")),
    more.length ? h("small", { class: "mp-line" }, `Planned ${more.length + 1} times, so it's counted ${more.length + 1} times.`) : null,
    m.recipe.notes.map((x) => warn(x)),
    m.recipe.preferences.length ? fold(`prefs ${id}`, "mp-prefs", "Check against Preferences", h("ul", {}, m.recipe.preferences.map((x) => h("li", {}, x))))
      : h("small", { class: "mp-line" }, "No “Check against Preferences” part.")));

  // ---- the shopping list ----
  const away = pantryProblem(read.checked, week, today);
  const list = shoppingList(meals, { have: read.have, same: read.same, usable: !away });
  const unread = [...new Set(meals.filter((m) => m.missing || m.failed || (m.recipe && !m.recipe.items.length)).map((m) => m.meal.name))];
  const when = (m) => `${DAYS[m.day]} · ${m.name}`;
  const badge = () => h("span", { class: "chip mp-check" }, "check this");
  const line = (x) => {
    const none = x.left.n === 0n, some = x.home.n > 0n, to = itemText(x, none ? x.total : x.left);
    return h("li", {}, fold(`line ${x.key}`, `mp-item${none ? " mp-home" : ""}`,
      [h("span", { class: "mp-name" }, h("strong", {}, to.amount), ` ${to.name}`), none ? h("span", { class: "chip" }, "at home") : some ? h("span", { class: "chip" }, `${amountText(x.home, x.unit)} at home`) : null, x.check ? badge() : null],
      h("ul", { class: "mp-sum" },
        x.parts.map((p) => h("li", {}, `${when(p.meal)}: “${p.item.raw}”`, compare(p.by, frac(1)) ? ` ×${numberText(p.by)} = ${amountText(p.amount, x.unit)}` : "", p.why ? h("span", { class: "mp-why" }, ` ${p.why}`) : null)),
        x.parts.length > 1 || some ? h("li", {}, `Together: ${amountText(x.total, x.unit)}`) : null,
        some ? h("li", {}, `At home, checked on ${longDay(read.checked)}: −${amountText(x.home, x.unit)}`) : null,
        some ? h("li", {}, `To buy: ${none ? "nothing" : amountText(x.left, x.unit)}`) : null,
        x.joined ? h("li", {}, `Counted as one ingredient by your same: line.`) : null,
        x.near.length ? h("li", {}, `Not added, as the words or the unit differ: ${x.near.map((y) => Object.values(itemText(y, y.total)).join(" ")).join("; ")}.`) : null)));
  };
  const raw = ({ item, meal, by }) => h("li", { class: "mp-raw" }, h("span", { class: "mp-name" }, item.raw), badge(),
    h("small", {}, `${when(meal)}: ${item.why}.${compare(by, frac(1)) ? ` The recipe is ×${numberText(by)}, but this line isn't changed.` : ""}`));
  const some = list.lines.length + list.unclear.length;
  const shopping = h("div", { class: "mp-part" }, title("Shopping list"),
    waits.length ? h("p", { class: "muted", role: "status", "data-waits": true }, "Reading the recipes…") : [
      h("p", { class: "mp-hint" }, "This list isn't a check for allergies or diets. Read each recipe and label yourself."),
      list.lines.length ? h("ul", { class: "mp-list", "aria-label": "Added up" }, list.lines.map(line)) : null,
      list.unclear.length ? h("p", { class: "mp-sub" }, "As the recipes say it: not one clear amount") : null,
      list.unclear.length ? h("ul", { class: "mp-list", "aria-label": "Check these" }, list.unclear.map(raw)) : null,
      unread.length ? warn(`Not in this list: the ingredients of ${unread.join(", ")}.`) : null,
      some ? null : h("p", { class: "mp-none" }, "Nothing here yet. Add a meal with a link to a recipe.")],
    home(plan, { read, list, away, today, fold, button, warn, again }),
    plan.write && !waits.length && some ? writeForm(plan, { week, list, unread, again }) : null);

  fill(box, head,
    read.wrong.length ? h("ul", { class: "mp-wrong", "aria-label": "Lines to check" }, read.wrong.slice(0, 20).map((x) => h("li", {}, warn(h("q", {}, x.text), ` ${x.why}`))),
      read.wrong.length > 20 ? h("li", {}, `And ${read.wrong.length - 20} more.`) : null) : null,
    plan.blocked ? h("p", { class: "mp-hint" }, plan.blocked) : null,
    days,
    recipeRows.length ? h("div", { class: "mp-part" }, title("Recipes"), h("ul", { class: "mp-recipes" }, recipeRows)) : null,
    shopping);
}

/** The form for one meal: its day, its recipe or words, and how much of it. What's typed stays when the note is drawn again. */
function mealForm(plan, tree, read, again) {
  const { f, ctx, state } = plan, { h, shownName } = ctx, form = state.form;
  const find = (name) => { const path = name.trim() && tree?.index.resolve(name, f.path); return path && /\.md$/i.test(path) ? path : ""; };
  const setup = ctx.taskSetupOf(f.repo);
  const notes = [...(tree?.files.keys() ?? [])].filter((p) => /\.md$/i.test(p) && p !== f.path && !(setup && isSetupTask(setup, p)))
    .sort((a, b) => /recipe/i.test(b) - /recipe/i.test(a) || a.localeCompare(b));
  /** A link's name for a note: the short one when it leads there, else its path. */
  const nameOf = (path) => { const short = shownName(path); return find(short) === path ? short : path.replace(/\.md$/i, ""); };
  const linkTo = (path) => { const name = nameOf(path); return /[[\]|#]/.test(name) ? `[${shownName(path).replace(/[[\]]/g, "")}](<${encodeURI(path).replace(/#/g, "%23")}>)` : `[[${name}]]`; };
  const back = form.line < 0 ? `add-${form.at}` : `change-${form.line}`;
  const cancel = () => { state.form = null; again(back); };
  const names = h("datalist", { id: `mp-recipes-${plan.n}` }), hint = h("small", { class: "mp-hint", role: "status" });
  const error = h("p", { class: "mp-bad", role: "alert" }, form.error);
  const number = h("input", { class: "input", "data-mp": "number", inputmode: "decimal", autocomplete: "off", value: form.number, oninput: () => { form.number = number.value; } });
  const many = h("label", { hidden: !form.how }, "How many", number);
  const paint = () => {
    const typed = form.name.trim().toLowerCase();
    names.replaceChildren(...notes.filter((p) => p.toLowerCase().includes(typed)).slice(0, MATCHES).map((p) => h("option", { value: nameOf(p) })));
    const path = find(form.name);
    hint.textContent = !typed || form.name === form.first || parseMeal(form.name).link ? "" : path ? `Links to ${path}.` : "No note has this name, so it's added as plain words, with nothing for the shopping list.";
  };
  const field = h("input", { class: "input", "data-mp": "name", list: names.id, autocomplete: "off", placeholder: "A recipe's name, or any words", value: form.name, oninput: () => { form.name = field.value; paint(); } });
  const day = h("select", { class: "input", "data-mp": "day", onchange: () => { form.day = Number(day.value); } }, DAYS.map((_, i) => h("option", { value: i, selected: i === form.day }, dayName(i))));
  const how = h("select", { class: "input", "data-mp": "how", onchange: () => { form.how = how.value; many.hidden = !form.how; } },
    [["", "As the recipe says"], ["for", "For this many people"], ["times", "This many times the recipe"]].map(([value, text]) => h("option", { value, selected: value === form.how }, text)));
  const wrong = (text, focus) => { form.error = text; again(focus); };
  const submit = (e) => {
    e.preventDefault();
    const typed = form.name.trim(), path = find(typed), kept = typed === form.first && form.link, asLink = parseMeal(typed);
    if (!typed) return wrong("Write a recipe's name or a meal.", "name");
    const amount = form.how ? wholeNumber(form.number) : null;
    if (form.how && !amount) return wrong("Write one number up to 1000, like 4 or 1½.", "number");
    const isLink = kept || path || asLink.link;
    if (amount && !isLink) return wrong("Only a recipe in this vault can have an amount. Pick its name, or choose “As the recipe says”.", "how");
    if (amount && !kept && asLink.said) return wrong("The amount is there twice. Take it out of the name.", "name");
    const size = amount ? (form.how === "for" ? ` for ${numberText(amount)}` : ` x${numberText(amount)}`) : "";
    const value = form.before + (kept || (asLink.link ? typed : path ? linkTo(path) : typed)) + size;
    state.form = null;
    const lines = (all) => (form.line < 0 ? withMeal(read.week ? all : withOption(all, "week", weekStart(isoDate())), form.day, value) : all.map((x, i) => (i === form.line ? mealLine(form.day, value) : x)));
    if (!change(plan, lines, `${typed} ${form.line < 0 ? "added to" : "is on"} ${dayName(form.day)}.`, form.line < 0 ? `add-${form.day}` : back)) state.form = form;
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
  return fold("home", `mp-pantry${read.have.length || read.same.length ? "" : " mp-screen"}`, `At home already${read.have.length ? ` (${read.have.length})` : ""}`,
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
function writeForm(plan, { week, list, unread, again }) {
  const { f, ctx, state } = plan, { h } = ctx, items = checklist(list, unread), signature = [week, ...items].join("\n"), ticked = state.ticked === signature; // a changed list wants a new look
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
