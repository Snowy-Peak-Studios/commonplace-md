// Recipes, meal plans and shopping lists, without the page: reading amounts from recipes, exact sums, and the changes
// to a ```meal-plan block's own lines. src/blocks/meal-plan.js draws them. A recipe is someone's own text: whatever
// isn't clearly one amount stays as it's written.
import { noteProps } from "./bases.js";
import { addDays, weekStart } from "./blocks/calendar.js";
import { parseWikilink, splitFrontMatter, toLf } from "./vault.js";

// ---- exact numbers: a fraction of two whole numbers, so 1/3 + 1/3 + 1/3 is 1 ----

const gcd = (a, b) => (b ? gcd(b, a % b) : a);
export function frac(n, d = 1) {
  const top = BigInt(n), bottom = BigInt(d), by = gcd(top < 0n ? -top : top, bottom) || 1n;
  return { n: top / by, d: bottom / by };
}
export const add = (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d);
export const subtract = (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d);
export const times = (a, b) => frac(a.n * b.n, a.d * b.d);
export const divide = (a, b) => frac(a.n * b.d, a.d * b.n);
/** Below 0, 0 or above 0, as in a sort. */
export const compare = (a, b) => Number(a.n * b.d - b.n * a.d > 0n) - Number(a.n * b.d - b.n * a.d < 0n);
const ZERO = frac(0), ONE = frac(1);

const SIGNS = { "½": [1, 2], "⅓": [1, 3], "⅔": [2, 3], "¼": [1, 4], "¾": [3, 4], "⅕": [1, 5], "⅖": [2, 5], "⅗": [3, 5], "⅘": [4, 5],
  "⅙": [1, 6], "⅚": [5, 6], "⅐": [1, 7], "⅛": [1, 8], "⅜": [3, 8], "⅝": [5, 8], "⅞": [7, 8], "⅑": [1, 9], "⅒": [1, 10] };
const SIGN_FOR = new Map(Object.entries(SIGNS).map(([sign, [n, d]]) => [`${n}/${d}`, sign]));
const NUMBER_WORDS = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

/** A number as people write it: "1½", "3/7"; with `decimal`, "1.25" when three decimals are enough. */
export function numberText(x, decimal = false) {
  if (decimal && 1000n % x.d === 0n) {
    const thousandths = (x.n * 1000n) / x.d;
    const rest = String(thousandths % 1000n).padStart(3, "0").replace(/0+$/, "");
    return `${thousandths / 1000n}${rest ? `.${rest}` : ""}`;
  }
  const whole = x.n / x.d, part = x.n % x.d;
  if (!part) return String(whole);
  const sign = SIGN_FOR.get(`${part}/${x.d}`);
  return sign ? `${whole || ""}${sign}` : `${whole ? `${whole} ` : ""}${part}/${x.d}`;
}

const HALF_WORDS = /^(?:(?:an?|one)\s+)?half(?!-)(?!\s+(?:and|fat|cream|moon|skimmed|cooked|baked|dozen|a\s+dozen)\b)(?:\s+of)?(?:\s+an?)?(?=\s|$)/i;
const PART_WORDS = /^(?:an?|one)\s+(quarter|third)(?!-)(?:\s+of)?(?:\s+an?)?(?=\s|$)/i;

/** The number a text starts with, and what comes after it: { value, rest }; null when it can be read in two ways. */
export function readNumber(text) {
  let m;
  const found = (value) => (value.n > 0n ? { value, rest: text.slice(m[0].length) } : null);
  if ((m = /^(\d{0,6})\s?([½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅐⅛⅜⅝⅞⅑⅒])/.exec(text))) return found(add(frac(m[1] || 0), frac(...SIGNS[m[2]])));
  if ((m = /^(?:(\d{1,6})\s+)?(\d{1,4})\/(\d{1,4})(?![\d/.,])/.exec(text))) { // 11/2 may be 1 1/2 with its space lost
    return Number(m[2]) < Number(m[3]) ? found(add(frac(m[1] || 0), frac(m[2], m[3]))) : null;
  }
  if ((m = /^(\d{1,6})[.,](\d{1,4})(?![\d/]|[.,]\d)/.exec(text))) { // 1,000 and 1.000 are a thousand or one
    return m[2].length === 3 && m[1] !== "0" ? null : found(add(frac(m[1]), frac(m[2], 10 ** m[2].length)));
  }
  if ((m = /^(?!0\d)(\d{1,6})(?![\d/]|[.,]\d)/.exec(text))) return found(frac(m[1]));
  if ((m = HALF_WORDS.exec(text))) return found(frac(1, 2));
  if ((m = PART_WORDS.exec(text))) return found(frac(1, m[1].toLowerCase() === "third" ? 3 : 4));
  if ((m = /^([a-z]+)(?=\s|$)/i.exec(text)) && NUMBER_WORDS.includes(m[1].toLowerCase())) return found(frac(NUMBER_WORDS.indexOf(m[1].toLowerCase()) + 1));
  return null;
}

/** A text that is one number and nothing else, up to 1000; else null. */
export function wholeNumber(text) {
  const read = readNumber(String(text ?? "").trim());
  return read && !read.rest.trim() && compare(read.value, frac(1000)) <= 0 ? read.value : null;
}

// ---- units ----

const UNITS = new Map();
/** `family`: units of one family are added up, `by` how many of its base unit each is. Only g and kg, and ml and l. */
function unit(words, { family = words[0], by = 1, many = words[0], measure = false } = {}) {
  for (const word of words) UNITS.set(word, { family, by: frac(by), one: words[0], many, measure });
}
const measure = true;
unit(["g", "gr", "gram", "grams", "gramme", "grammes"], { measure });
unit(["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "kilogramme", "kilogrammes"], { family: "g", by: 1000, measure });
unit(["mg", "milligram", "milligrams"], { measure });
unit(["ml", "millilitre", "millilitres", "milliliter", "milliliters"], { measure });
unit(["l", "litre", "litres", "liter", "liters"], { family: "ml", by: 1000, measure });
unit(["cl", "centilitre", "centilitres", "centiliter", "centiliters"], { measure });
unit(["dl", "decilitre", "decilitres", "deciliter", "deciliters"], { measure });
unit(["tsp", "tsps", "teaspoon", "teaspoons"], { measure });
unit(["tbsp", "tbsps", "tbs", "tablespoon", "tablespoons"], { measure });
unit(["cup", "cups"], { many: "cups", measure });
unit(["oz", "ounce", "ounces"], { measure });
unit(["fl oz", "fluid ounce", "fluid ounces"], { measure });
unit(["lb", "lbs", "pound", "pounds"], { measure });
unit(["pint", "pints"], { many: "pints", measure });
for (const word of ["tin", "can", "jar", "pack", "packet", "package", "bag", "bottle", "carton", "tub", "punnet", "sachet", "clove", "slice", "handful",
  "sprig", "stick", "stalk", "head", "piece", "portion", "cube", "rasher", "fillet", "sheet"]) unit([word, `${word}s`], { many: `${word}s` });
for (const word of ["bunch", "box", "pouch"]) unit([word, `${word}es`], { many: `${word}es` });

const UNIT_WORDS = /^(fl\.? ?oz|fluid ounces?|\p{L}+)\.?(?=$|[\s,(])/iu;
const PACKS = /^(?:tins?|cans?|jars?|packs?|packets?|packages?|bags?|bottles?|cartons?|tubs?|punnets?|sachets?|box(?:es)?|pouch(?:es)?|blocks?|pots?)\b/i;

/** An amount in a family's base unit, with its unit: 1200 of "g" is "1.2 kg". */
export function amountText(x, of) {
  if (!of) return numberText(x);
  if (of.family === "g" || of.family === "ml") {
    const big = compare(x, frac(1000)) >= 0;
    return `${numberText(big ? divide(x, frac(1000)) : x, true)} ${big ? (of.family === "g" ? "kg" : "l") : of.family}`;
  }
  return `${numberText(x)} ${compare(x, ONE) > 0 ? of.many : of.one}`;
}

// ---- one ingredient ----

const LONGEST_LINE = 300;
/** A line cut to a length the patterns below read quickly; an ingredient that long is never clear anyway. */
const cut = (line) => (line.length > 1000 ? `${line.slice(0, 1000)}…` : line);
/** A line of someone's Markdown as plain words: no emphasis, links as their words. HTML stays as the letters it is. */
export const plainText = (text) => cut(String(text ?? ""))
  .replace(/!?\[\[([^[\]\n]*)\]\]/g, (all, inner) => { const { target, heading, alias } = parseWikilink(inner); return alias || target || heading || ""; })
  .replace(/!?\[([^[\]\n]*)\]\([^()\n]*\)/g, "$1")
  .replace(/(\*\*|__|~~|==)(?=\S)([^\n]*?\S)\1/g, "$2").replace(/(^|[\s(])([*_])(?=\S)([^*_\n]*\S)\2(?![\p{L}\p{N}])/gu, "$1$3")
  .replace(/`([^`\n]+)`/g, "$1").replace(/\\([!-/:-@[-`{-~])/g, "$1").replace(/\s+/g, " ").trim();

const OTHER_NUMBER = new RegExp(`\\p{N}|\\b(?:${NUMBER_WORDS.join("|")}|half(?![- ]fat)|quarter|third|dozen|couple|few|several|pair)\\b`, "iu");
const UNSURE_WORDS = /\b(?:or|about|approx\w*|around|roughly|plus|minus|more|less|optional|optionally|each|per|to taste|as needed|if needed|as required)\b|[+/~?&]/i;

/** The words two lines must share to be one ingredient: capitals, spaces and a last full stop don't count. */
export const ingredientKey = (name) => name.normalize("NFC").toLowerCase().replace(/\s+/g, " ").replace(/[\s.;,:]+$/, "").trim();

const singular = (word) => (/[^aeiou]ies$/.test(word) ? `${word.slice(0, -3)}y` : /(?:ss|sh|ch|x|o)es$/.test(word) ? word.slice(0, -2) : /[^sui]s$/.test(word) ? word.slice(0, -1) : word);
/** For things that are counted (1 onion, 2 onions): the key with its last word, before a comma or bracket, as one. */
const countedKey = (key) => key.replace(/^[^,(]*/, (words) => words.trimEnd().replace(/\S+$/, singular) + (words.match(/\s+$/)?.[0] ?? ""));

/**
 * One ingredient line: { raw, clear: true, amount, unit, name } (the amount in its unit's family; no unit when things
 * are counted), or { raw, clear: false, why } when it isn't clearly one amount of one thing.
 */
export function parseIngredient(line) {
  const all = plainText(line), raw = all.length > LONGEST_LINE ? `${all.slice(0, LONGEST_LINE)}…` : all;
  const unclear = (why) => ({ raw, clear: false, why });
  if (raw !== all) return unclear("the line is very long");
  const read = readNumber(all);
  if (!read) return unclear(/^\d/.test(all) ? "the number can be read in two ways" : "no clear amount");
  if (/^\s*[-–—:.,%°*×=]|^\s*x(?![\p{L}])/iu.test(read.rest)) return unclear(/^\s*[x×*]/i.test(read.rest) ? "a pack, or more than one number" : "a range, or not one clear number");
  if (OTHER_NUMBER.test(read.rest)) return unclear("more than one number");
  const doubt = UNSURE_WORDS.exec(read.rest);
  if (doubt) return unclear(`“${doubt[0]}” leaves it open`);
  const rest = read.rest.trim(), word = UNIT_WORDS.exec(rest);
  let of = word ? UNITS.get(word[1].toLowerCase().replace(/^fl\.? ?oz$/, "fl oz")) ?? null : null;
  let name = (of ? rest.slice(word[0].length) : rest).trim().replace(/^of\s+/i, "");
  if (of && !/^[\p{L}(]/u.test(name)) { // "2 cloves": what is counted is the ingredient itself
    if (of.measure) return unclear("no ingredient after the amount");
    of = null;
    name = rest;
  }
  if (!/\p{L}/u.test(name)) return unclear("no ingredient after the amount");
  if (of?.measure && PACKS.test(name)) return unclear("a pack, not a loose amount");
  return { raw, clear: true, amount: times(read.value, of?.by ?? ONE), unit: of, name: name.replace(/[\s.;,:]+$/, "") };
}

// ---- a recipe ----

const LONGEST_RECIPE = 200000, MOST_INGREDIENTS = 200, MOST_PREFERENCES = 40;
const BULLET = /^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?(.*)$/, NUMBERED = /^(\s*)\d{1,9}[.)]\s+(.*)$/;
const INGREDIENTS = /^[^\p{L}]*ingredients\b/iu, STEPS = /^[^\p{L}]*(?:method|steps|instructions|directions|preparation|how to)\b/iu, PREFERENCES = /^[^\p{L}]*check against preferences\b/iu;
const YIELD_LINE = /^(?:makes|serves|yields?|servings?|portions?)\b/i;
const YIELD_NUMBER = /^(?:(?:makes|serves|yields?|servings?|portions?|for)\b\s*:?\s*)?/i;
const NOT_A_YIELD = /^\s*(?:[-–—+.,:/%x×*]|(?:cm|mm|inch(?:es)?|in|min(?:ute)?s?|hours?|h)\b)/i;

/** What a recipe says it makes: { text, number }; the number only when it's one clear number of people or things. */
function yieldOf(texts) {
  const said = [...new Set(texts.map(plainText).filter(Boolean))].slice(0, 3).map((t) => (t.length > 120 ? `${t.slice(0, 120)}…` : t));
  const numbers = said.map((text) => {
    const read = readNumber(text.replace(YIELD_NUMBER, "").replace(/[.!]$/, ""));
    if (!read || NOT_A_YIELD.test(read.rest) || OTHER_NUMBER.test(read.rest) || UNSURE_WORDS.test(read.rest)) return null;
    const word = UNIT_WORDS.exec(read.rest.trim());
    return word && UNITS.get(word[1].toLowerCase())?.measure ? null : read.value;
  });
  const same = numbers.length && numbers.every((x) => x && compare(x, numbers[0]) === 0);
  return { text: said.join(" · "), number: same ? numbers[0] : null };
}

/** The note's own lines, with code, comments and front matter emptied: { text, level, title } where level 7 is a bold line. */
function recipeLines(text) {
  const src = toLf(text), front = splitFrontMatter(src);
  let fence = "";
  return src.slice(front?.length ?? 0).replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?%%/g, (all) => all.replace(/[^\n]/g, "")).split("\n").map((whole) => {
    const line = cut(whole.trimEnd());
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { if (mark?.startsWith(fence)) fence = ""; return { text: "" }; }
    if (mark) { fence = mark; return { text: "" }; }
    const heading = /^ {0,3}(#{1,6})\s+(.*)$/.exec(line) ?? /^ {0,3}(?:\*\*|__)([^*_]+)(?:\*\*|__)\s*:?\s*$/.exec(line);
    if (heading) return { text: line, level: heading[2] === undefined ? 7 : heading[1].length, title: plainText((heading[2] ?? heading[1]).replace(/\s#+$/, "")) };
    return /^\s*(?:ingredients|method|instructions|directions)\s*:?\s*$/i.test(line) ? { text: line, level: 7, title: plainText(line) } : { text: line };
  });
}

/** The list items in some lines, each parsed, with the small heading it stands under; `other` is text that is no list. */
function ingredientItems(lines) {
  const items = [], other = [];
  let group = "", first = null, blank = true;
  for (const { text, title } of lines) {
    if (title !== undefined) { group = title.replace(/:$/, ""); first = null; blank = true; continue; }
    if (!text.trim()) { blank = true; continue; }
    const m = BULLET.exec(text) ?? NUMBERED.exec(text), last = items.at(-1);
    if (!m) {
      if (last && first !== null && (!blank || /^\s{2,}/.test(text))) last.text += ` ${text.trim()}`; // the item goes on
      else other.push(plainText(text));
      blank = false;
      continue;
    }
    const indent = m[1].replace(/\t/g, "    ").length;
    first ??= indent;
    if (indent < first + 2 && /:\s*(?:\*\*|__)?\s*$/.test(m[2]) && !/^\d/.test(plainText(m[2]))) group = plainText(m[2]).replace(/:$/, "");
    else if (plainText(m[2])) items.push({ text: m[2], group, under: indent >= first + 2 && !!last && last.group === group && last.text });
    blank = false;
  }
  return {
    other: other.filter(Boolean),
    items: items.slice(0, MOST_INGREDIENTS).map(({ text, group: inGroup, under }) => {
      const item = parseIngredient(text);
      return { ...(under ? { raw: item.raw, clear: false, why: `it stands under “${plainText(under).slice(0, 80)}”` } : item), group: inGroup };
    }),
    more: items.length > MOST_INGREDIENTS,
  };
}

const asText = (v) => (Array.isArray(v) ? v.map(asText).filter(Boolean).join(", ") : ["string", "number"].includes(typeof v) ? plainText(v) : "");

/**
 * A recipe note: { items, yield: { text, number }, review, preferences: [lines], notes: [what couldn't be read] }.
 * With `heading`, only that part of the note; null when it has no such heading.
 */
export function readRecipe(text, heading = "") {
  const recipe = { items: [], yield: { text: "", number: null }, review: "", preferences: [], notes: [] };
  if (text.length > LONGEST_RECIPE) return { ...recipe, notes: ["This note is too long to read as a recipe."] };
  const props = Object.fromEntries(Object.entries(noteProps(text)).map(([k, v]) => [k.toLowerCase(), asText(v)]));
  let lines = recipeLines(text);
  if (heading) {
    const from = lines.findIndex((l) => l.level < 7 && ingredientKey(l.title) === ingredientKey(plainText(heading)));
    if (from < 0) return null;
    const end = lines.findIndex((l, i) => i > from && l.level <= lines[from].level);
    lines = lines.slice(from + 1, end < 0 ? undefined : end);
  }
  recipe.review = (props.review ?? "").slice(0, 80);

  // Each line's part: the ingredients, the preferences, or neither.
  let part = "", level = 0;
  const parts = lines.map((l) => {
    const pseudo = l.level === 7;
    if (l.title !== undefined) {
      if (PREFERENCES.test(l.title)) { part = "preferences"; level = l.level; return "heading"; }
      if (STEPS.test(l.title)) { part = ""; return "heading"; }
      if (INGREDIENTS.test(l.title) && (part !== "ingredients" || l.level <= level)) { part = "ingredients"; level = l.level; return "heading"; }
      if (part && !(pseudo || l.level > level)) part = "";
    } else if (part === "ingredients" && level === 7 && NUMBERED.test(l.text)) part = ""; // a bold "Ingredients" has no level that ends it
    return part;
  });
  let ingredients = lines.filter((_, i) => parts[i] === "ingredients");
  const headed = parts.some((p, i) => p === "heading" && INGREDIENTS.test(lines[i].title));
  recipe.preferences = lines.filter((_, i) => parts[i] === "preferences").map((l) => plainText((l.title ?? l.text).replace(BULLET, "$2"))).filter(Boolean);
  if (recipe.preferences.length > MOST_PREFERENCES) recipe.preferences.splice(MOST_PREFERENCES, Infinity, "… Open the recipe to read the rest.");
  if (!headed) { // the first bulleted list before the steps
    const steps = lines.findIndex((l, i) => !parts[i] && NUMBERED.test(l.text));
    const lists = [];
    let list = null, blank = false;
    lines.slice(0, Math.max(steps, 0)).forEach((l, i) => {
      if (!l.text.trim()) { blank = true; return; }
      if (!parts[i] && l.title === undefined && BULLET.test(l.text)) { if (!list) lists.push(list = []); list.push(l); }
      else if (list && l.title === undefined && (!blank || /^\s{2,}/.test(l.text))) list.push(l);
      else list = null;
      blank = false;
    });
    ingredients = lists[0] ?? [];
    if (lists.length > 1) recipe.notes.push("It has more than one list before its steps: only the first is read. Put the ingredients under a heading “Ingredients”.");
  }
  const { items, other, more } = ingredientItems(ingredients);
  recipe.items = items;
  if (more) recipe.notes.push(`Only its first ${MOST_INGREDIENTS} ingredients are read.`);
  if (!items.length) recipe.notes.push("No list of ingredients found, so nothing from it is in the shopping list. Put them in a list under a heading “Ingredients”.");
  else if (other.length) recipe.notes.push(`Under Ingredients there is also text that isn't in a list, so it isn't counted: “${other.join(" ").slice(0, 160)}”`);

  const stated = ["yield", "servings"].map((key) => props[key]).filter(Boolean);
  if (!stated.length) {
    const inLines = lines.filter((l, i) => parts[i] !== "ingredients" && !ingredients.includes(l) && l.title === undefined)
      .map((l) => plainText(l.text.replace(BULLET, "$2"))).filter((t) => YIELD_LINE.test(t));
    const numbered = inLines.filter((t) => OTHER_NUMBER.test(t));
    stated.push(...(numbered.length ? numbered : inLines.slice(0, 1)));
  }
  recipe.yield = yieldOf(stated);
  return recipe;
}

// ---- the block's own lines ----

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_LINE = /^\s*(?:[-*+]\s+)?(mon|tue|wed|thu|fri|sat|sun)(?:day|s|sday|nesday|r|rs|rsday|urday)?\s*:\s*(.*)$/i;
const OPTION_LINE = /^\s*(?:[-*+]\s+)?(week|have|checked|same)\s*:\s*(.*)$/i;
const LINK = /\[\[([^[\]]+)\]\]|\[([^[\]]*)\]\((<[^<>]+>|[^()\s]+)\)/;
export const MOST_MEALS = 100;
const MOST_LINES = 1000;

/** A real calendar day written 2026-12-07; else "". */
function dayOf(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return "";
  try { return addDays(value, 0) === value ? value : ""; } catch { return ""; }
}

const decoded = (path) => { try { return decodeURIComponent(path); } catch { return path; } };

/** A meal's text after its day: { before, label, target, heading, name, link, text, servings, multiply, said, why }. */
export function parseMeal(value) {
  const m = LINK.exec(value);
  const meal = { before: "", label: "", target: "", heading: "", name: "", link: "", text: "", servings: null, multiply: null, said: "", why: "" };
  if (!m) return { ...meal, text: plainText(value) };
  const wiki = m[1] === undefined ? null : parseWikilink(m[1]);
  const [path, heading] = wiki ? [wiki.target, wiki.heading] : m[3].replace(/^<|>$/g, "").split("#").map(decoded);
  Object.assign(meal, { before: value.slice(0, m.index), label: plainText(value.slice(0, m.index)).replace(/\s*:$/, ""), target: path.replace(/^(?:\.\.?\/)+/, ""), heading: heading || "", link: m[0], said: value.slice(m.index + m[0].length).trim() });
  meal.name = plainText(wiki?.alias || (wiki ? "" : m[2])) || meal.target.replace(/\.md$/i, "").split("/").at(-1) || meal.heading;
  if (!meal.said) return meal;
  if (LINK.test(meal.said)) return { ...meal, why: "Only the first recipe on a line is counted. Put each on a line of its own." };
  const people = /^for\s+(.+?)(?:\s+(?:people|persons?|servings?|portions?))?$/i.exec(meal.said), by = /^[x×]\s*(\S.*)$/i.exec(meal.said);
  if (people) meal.servings = wholeNumber(people[1]);
  else if (by) meal.multiply = wholeNumber(by[1]);
  if (!meal.servings && !meal.multiply) meal.why = `“${plainText(meal.said)}” isn't understood, so the amounts stay as in the recipe. Write “for 4” or “x2”.`;
  return meal;
}

/** The words between ```meal-plan and its end: { week, meals, have, checked, same, wrong }, each with its line number. */
export function parsePlan(source) {
  const plan = { week: "", meals: [], have: [], checked: "", same: [], wrong: [] };
  const lines = toLf(String(source ?? "")).split("\n");
  const wrong = (line, text, why) => plan.wrong.push({ line, text: text.trim().slice(0, 160), why });
  const once = new Set();
  lines.slice(0, MOST_LINES).forEach((whole, line) => {
    const text = cut(whole.trimEnd());
    if (!text.trim() || text.trim().startsWith("#")) return;
    const day = DAY_LINE.exec(text), option = day ? null : OPTION_LINE.exec(text);
    if (day) {
      if (!day[2]) return; // a day with nothing on it
      if (plan.meals.length >= MOST_MEALS) return wrong(line, text, `Only the first ${MOST_MEALS} meals are counted.`);
      plan.meals.push({ line, day: DAYS.findIndex((d) => d.toLowerCase() === day[1].toLowerCase()), ...parseMeal(day[2]) });
      return;
    }
    const key = option?.[1].toLowerCase(), value = option?.[2] ?? "";
    if (!key) return wrong(line, text, "Start the line with a day (Mon:), week:, have:, checked: or same:.");
    if (key === "have") { if (value) plan.have.push({ line, text: plainText(value), item: parseIngredient(value) }); return; }
    if (key === "same") {
      const names = value.split("=").map(plainText).filter(Boolean);
      if (names.length < 2) return wrong(line, text, "Write two names with = between them, as in same: scallion = spring onion.");
      plan.same.push({ line, names });
      return;
    }
    if (once.has(key)) return wrong(line, text, `There is more than one ${key}: line. The first is used.`);
    once.add(key);
    const date = dayOf(value);
    if (!date) return wrong(line, text, "Write the date as 2026-12-07.");
    plan[key] = key === "week" ? weekStart(date) : date;
  });
  if (lines.length > MOST_LINES) wrong(MOST_LINES, "…", `Only the first ${MOST_LINES} lines are read.`);
  return plan;
}

/** Why the `have:` lines can't be used, or "": they count only when checked in the week before or in the planned week. */
export function pantryProblem(checked, week, today) {
  if (!checked) return "No date says when you checked them, so nothing is taken off the list.";
  if (checked > today) return `They're marked as checked on ${checked}, which is still to come, so nothing is taken off the list.`;
  if (checked < addDays(week, -7) || checked > addDays(week, 6)) return `They were checked on ${checked}, not in this week or the week before, so nothing is taken off the list.`;
  return "";
}

/** How many times a meal takes its recipe: { by, note, why }; `why` says that the amounts couldn't be fitted to it. */
export function scaleOf(meal, recipe) {
  if (meal.multiply) return { by: meal.multiply, note: "", why: "" };
  if (!meal.servings) return { by: ONE, note: "", why: meal.why };
  const { text: said = "", number } = recipe?.yield ?? {}, text = said.replace(/\.$/, "");
  if (number) {
    const by = divide(meal.servings, number);
    return { by, note: `The recipe says “${text}”, so its amounts are ×${numberText(by)}.`, why: "" };
  }
  return { by: ONE, note: "", why: text ? `The recipe says “${text}”, which isn't one clear number, so the amounts stay as written.`
    : "The recipe doesn't say how much it makes, so the amounts stay as written." };
}

// ---- the shopping list ----

/** Joins the names of the `same:` lines: a function from a name to what stands for it. */
function joiner(same) {
  const root = new Map(), names = new Map();
  const find = (key) => { while (root.has(key) && root.get(key) !== key) key = root.get(key); return key; };
  for (const { names: list } of same) {
    const known = list.map((name) => find(ingredientKey(name))).find((key) => names.has(key)); // an earlier line has it
    const first = known ?? ingredientKey(list[0]);
    if (!names.has(first)) names.set(first, list[0]);
    for (const name of list) for (const key of [ingredientKey(name), countedKey(ingredientKey(name))]) {
      const at = find(key);
      if (at !== first) root.set(at, first);
      else if (!root.has(key)) root.set(key, first);
    }
  }
  return (name, counted) => {
    const key = ingredientKey(name), one = countedKey(key);
    const joined = root.has(key) ? find(key) : counted && root.has(one) ? find(one) : null;
    return joined === null ? { key: counted ? one : key, name: "" } : { key: `= ${joined}`, name: names.get(joined) ?? "" };
  };
}

/** A clear line's words: "2 cups rolled oats", "3 onions", "2 × apple" when no recipe wrote the plural. */
export function itemText({ unit: of, name, names }, amount) {
  if (of) return { amount: amountText(amount, of), name };
  const many = compare(amount, ONE) > 0, plural = (n) => countedKey(ingredientKey(n)) !== ingredientKey(n);
  const fits = names.find((n) => plural(n) === many) ?? name;
  return { amount: `${numberText(amount)}${many && !plural(fits) ? " ×" : ""}`, name: fits };
}

/**
 * The week's list from [{ meal, recipe, by, why }]: { lines, unclear, pantry }. A line is one ingredient in one unit, with
 * its parts, total, what's at home and what's left; `unclear` are the ingredients as written; `pantry` says for each
 * `have:` line what it took off. `usable` is false when the pantry can't be used (pantryProblem).
 */
export function shoppingList(planned, { have = [], same = [], usable = true } = {}) {
  const join = joiner(same), lines = new Map(), unclear = [];
  const keyOf = (item) => { const at = join(item.name, !item.unit); return { ...at, key: `${item.unit?.family ?? ""}\n${at.key}` }; };
  for (const { meal, recipe, by = ONE, why = "" } of planned) for (const item of recipe?.items ?? []) {
    if (!item.clear) { unclear.push({ item, meal, by, why }); continue; }
    const { key, name } = keyOf(item), amount = times(item.amount, by);
    const line = lines.get(key) ?? { key, unit: item.unit, name: name || item.name, names: [], joined: !!name, total: ZERO, home: ZERO, parts: [], check: false };
    line.names.push(...(name ? [name] : [item.name]));
    line.total = add(line.total, amount);
    line.parts.push({ item, meal, by, amount, why });
    line.check ||= !!why;
    lines.set(key, line);
  }
  const pantry = have.map(({ line: at, text, item }) => {
    if (!item.clear) return { at, text, taken: null, why: `Not taken off: ${item.why}.` };
    if (!usable) return { at, text, taken: null, why: "" };
    const line = lines.get(keyOf(item).key);
    if (!line) return { at, text, taken: null, why: "Not taken off: nothing in the list has the same words and unit." };
    const left = subtract(line.total, line.home), taken = compare(item.amount, left) < 0 ? item.amount : left;
    line.home = add(line.home, taken);
    return { at, text, taken: amountText(taken, item.unit), why: compare(item.amount, left) > 0 ? "The list needs no more than that." : "" };
  });
  const all = [...lines.values()].map((line) => ({ ...line, left: subtract(line.total, line.home) }));
  // Lines that may be the same thing but weren't added: other units, or other words after a comma or in brackets.
  const near = new Map(), base = (line) => countedKey(ingredientKey(line.name.split(/[,(]/)[0]));
  all.sort((a, b) => ingredientKey(a.name).localeCompare(ingredientKey(b.name)) || a.key.localeCompare(b.key));
  for (const line of all) near.set(base(line), [...(near.get(base(line)) ?? []), line]);
  for (const line of all) line.near = near.get(base(line)).filter((x) => x !== line);
  return { lines: all, unclear, pantry };
}

/** Someone else's words in a note of yours: no Markdown, HTML, link, tag or @mention may come alive. */
const asMarkdown = (text) => text.replace(/[\\`*_[\]<>~|$^]|==|%%|(?<![\p{L}\p{N}])[@#]|&(?=#?\w+;)/gu, (c) => [...c].map((x) => `\\${x}`).join(""));

/** The list as Markdown checkboxes. What's at home already is ticked, so nothing goes missing without a word. */
export function checklist({ lines, unclear }, unread = []) {
  const said = ({ amount, name }) => `${amount} ${name}`;
  return [
    ...lines.map((line) => {
      const none = line.left.n === 0n, home = line.home.n > 0n;
      const notes = [home ? `${amountText(line.total, line.unit)} needed, ${amountText(line.home, line.unit)} at home` : "", line.check ? "check the amount" : ""].filter(Boolean).join("; ");
      return `- [${none ? "x" : " "}] ${asMarkdown(said(itemText(line, none ? line.total : line.left)))}${notes ? ` (${notes})` : ""}`;
    }),
    ...unclear.map(({ item, meal, by }) => `- [ ] ${asMarkdown(item.raw)} (check: ${asMarkdown(meal.name)}${compare(by, ONE) ? `, recipe ×${numberText(by)}` : ""})`),
    ...unread.map((name) => `- [ ] Check ${asMarkdown(name)}: its ingredients aren't in this list`),
  ];
}

// ---- changing the note ----

/**
 * The note with `change(lines)` made to the lines inside the block whose fences are lines `start` and `close` (from 0);
 * null when the block isn't there any more as it was read (`source`). Every other line keeps its bytes, line ends too.
 */
export function editPlan(text, start, close, source, change) {
  const lines = text.split("\n"), bare = (line) => line.replace(/\r$/, "");
  const open = /^ {0,3}(`{3,}|~{3,})\s*meal-plan\b/i.exec(lines[start] ?? ""), end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[close] ?? "");
  if (!open || !end || close <= start || end[1][0] !== open[1][0] || end[1].length < open[1].length) return null;
  const inside = lines.slice(start + 1, close);
  if (inside.map(bare).join("\n") !== toLf(source)) return null;
  const eol = lines[start].endsWith("\r") ? "\r" : "", kept = new Map(inside.map((line) => [bare(line), line]));
  const next = change(inside.map(bare)).map((line) => kept.get(line) ?? line + eol);
  return [...lines.slice(0, start + 1), ...next, ...lines.slice(close)].join("\n");
}

const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
export const mealLine = (day, value) => `${DAYS[day]}: ${oneLine(value)}`;

/** Sets the one `week:` or `checked:` line, above everything else when there's none. */
export function withOption(lines, key, value) {
  const at = lines.findIndex((line) => OPTION_LINE.exec(line)?.[1].toLowerCase() === key), line = `${key}: ${value}`;
  if (at >= 0) return lines.map((x, i) => (i === at ? line : x));
  return key === "week" ? [line, ...lines] : [...lines, line];
}

/** Adds a meal after the last one on that day or an earlier one. */
export function withMeal(lines, day, value) {
  const { meals } = parsePlan(lines.join("\n"));
  const before = meals.filter((m) => m.day <= day).at(-1);
  const at = before ? before.line + 1 : meals.length ? meals[0].line : lines.findIndex((line) => /^\s*week\s*:/i.test(line)) + 1;
  return [...lines.slice(0, at), mealLine(day, value), ...lines.slice(at)];
}

/** What the list's title starts with, to see that there's one under the block already. */
const LIST_TITLE = "**Shopping list, ";

/** Whether a checklist stands right under the block's closing fence. */
export function hasListBelow(text, close) {
  const below = toLf(text).split("\n").slice(close + 1).filter((line) => line.trim()).slice(0, 3);
  return !!below[0] && (below[0].startsWith(LIST_TITLE) || /^\s*[-*+]\s+\[[ xX]\]/.test(below[0]));
}

/** The note with the week's list under the block. A list that is there stays below it, untouched. */
export function withChecklist(text, start, close, source, week, items) {
  if (editPlan(text, start, close, source, (lines) => lines) === null) return null;
  const lines = text.split("\n"), eol = lines[close].endsWith("\r") ? "\r" : "";
  const next = lines.slice(close + 1).find((line) => line.trim()) ?? "";
  // Two lists with nothing between them would read as one.
  const list = ["", `${LIST_TITLE}${week} to ${addDays(week, 6)}**`, "", ...items, ...(/^\s*(?:[-*+]|\d+[.)])\s/.test(next) ? ["", "Earlier list:"] : [])];
  const gap = lines[close + 1] === undefined || lines[close + 1].trim() ? [""] : [];
  // The fence may be the note's last line, with no line end of its own.
  return [...lines.slice(0, close + 1), ...[...list, ...gap].map((line) => line + eol), ...lines.slice(close + 1)].join("\n");
}
