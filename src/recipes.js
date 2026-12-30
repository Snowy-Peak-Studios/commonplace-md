// Recipes, meal plans and shopping lists, without the page: reading amounts from recipes, exact sums, and the changes
// to a ```meal-plan block's own lines. src/blocks/meal-plan.js draws them, and src/cooking-history.js reads recipes with it. A recipe is someone's own text: whatever
// isn't clearly one amount stays as it's written.
import { noteProps } from "./bases.js";
import { addDays, weekStart } from "./blocks/calendar.js";
import { noteTags, parseWikilink, splitFrontMatter, toLf } from "./vault.js";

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

/** A number to three decimals, for one no fraction shows well. */
const decimals = (x, digits) => {
  const by = 10n ** BigInt(digits), all = (x.n * by * 2n + x.d) / (x.d * 2n), rest = String(all % by).padStart(digits, "0").replace(/0+$/, "");
  return `${all / by}${rest ? `.${rest}` : ""}`;
};

/** A number as people write it: "1½", "3/7"; with `decimal`, "1.2345". The sum stays exact when only "about 3.471" is shown. */
export function numberText(x, decimal = false) {
  if (decimal && 1000000n % x.d === 0n) return decimals(x, 6);
  if (x.d > 1000n) return `about ${decimals(x, 3)}`;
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
  if ((m = /^(?:(\d{1,6})\s+)?(\d{1,4})\/(\d{1,4})(?![\d/.,])/.exec(text))) { // 11/2 may be 1 1/2 with its space lost, and nobody cooks with 5/1201
    return Number(m[2]) < Number(m[3]) && Number(m[3]) <= 100 ? found(add(frac(m[1] || 0), frac(m[2], m[3]))) : null;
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
unit(["fl oz", "fluid ounce", "fluid ounces", "fluid oz"], { measure });
unit(["lb", "lbs", "pound", "pounds"], { measure });
unit(["pint", "pints"], { many: "pints", measure });
for (const word of ["tin", "can", "jar", "pack", "packet", "package", "bag", "bottle", "carton", "tub", "punnet", "sachet", "clove", "slice", "handful",
  "sprig", "stick", "stalk", "head", "piece", "portion", "cube", "rasher", "fillet", "sheet"]) unit([word, `${word}s`], { many: `${word}s` });
for (const word of ["bunch", "box", "pouch"]) unit([word, `${word}es`], { many: `${word}es` });

const UNIT_WORDS = /^(fl\.? ?oz|fluid (?:ounces?|oz)|\p{L}+)\.?(?=$|[\s,(])/iu;
const PACKS = /^[^,(]*\b(?:tins?|cans?|jars?|packs?|packets?|packages?|bags?|bottles?|cartons?|tubs?|punnets?|sachets?|box(?:es)?|pouch(?:es)?|blocks?|pots?)\b/i;
/** Words after a number that make it a name or a time, not an amount: "7 grain bread", "1 pound cake", "3 minutes of rest". */
const PRODUCTS = /^(?:(?:up|grain|seed|spice|bean|cheese|way|layer)\b|(?:pound|cup) cakes?\b|can openers?\b)/i, TIMES = /^(?:sec(?:ond)?s?|min(?:ute)?s?|h|hrs?|hours?|days?|weeks?)\b/i;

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
export const STRUCK = /~~(?=\S)[^\n]*?\S~~|<(del|s|strike)>[^\n]*?<\/\1>/gi;
/** A line cut to a length the patterns below read quickly; an ingredient that long is never clear anyway. */
const cut = (line) => (line.length > 1000 ? `${line.slice(0, 1000)}…` : line);
/** A line of someone's Markdown as plain words: no emphasis, links as their words, what is struck out gone. HTML stays as the letters it is. */
export const plainText = (text) => cut(String(text ?? "")).replace(STRUCK, "")
  .replace(/!?\[\[([^[\]\n]*)\]\]/g, (all, inner) => { const { target, heading, alias } = parseWikilink(inner); return alias || target || heading || ""; })
  .replace(/!?\[([^[\]\n]*)\]\([^()\n]*\)/g, "$1")
  .replace(/(\*\*|__|==)(?=\S)([^\n]*?\S)\1/g, "$2").replace(/(^|[\s(])([*_])(?=\S)([^*_\n]*\S)\2(?![\p{L}\p{N}])/gu, "$1$3")
  .replace(/`([^`\n]+)`/g, "$1").replace(/\\([!-/:-@[-`{-~])/g, "$1").replace(/\s+/g, " ").trim();

const OTHER_NUMBER = new RegExp(`\\p{N}|\\b(?:${NUMBER_WORDS.join("|")}|half(?![- ]fat)|quarter|third|dozen|couple|few|several|pair|hundred|thousand|million|score)\\b`, "iu");
const UNSURE_WORDS = /\b(?:or|oder|lub|albo|bis|about|approx\w*|around|roughly|plus|minus|more|less|optional|optionally|each|per|to taste|as needed|if needed|as required)\b|[+/~?&]/i;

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
  if (/^\s*(?:["”″']|(?:cm|mm|inch(?:es)?|in)\b)/i.test(read.rest)) return unclear("a length, not an amount");
  if (/^\s*and\b|^\s*\S+\s+and an?\b/i.test(read.rest)) return unclear("“and” leaves it open");
  // "½ a lemon" is half of one.
  const rest = read.rest.trim().replace(compare(read.value, ONE) < 0 ? /^(?:of )?an? (?=\S)/i : /^$/, ""), word = UNIT_WORDS.exec(rest), letter = word?.[1].length === 1 ? word[1] : "";
  if (/^t$/i.test(letter)) return unclear(`“${letter}” may be a teaspoon or a tablespoon`);
  if (letter && !/^[gl]$/i.test(letter)) return unclear(`“${letter}” isn't a clear unit`);
  if (letter === "L" && /[^s\s]s$/i.test(rest.slice(word[0].length).split(/[,(]/)[0].trim())) return unclear("“L” may be litres or large ones");
  if (/^(?:st|nd|rd|th|ish)\b/i.test(read.rest)) return unclear("not one clear number");
  if (TIMES.test(rest)) return unclear("a time, not an amount");
  // "Five spice powder", "One pot noodle": a name that starts with a number.
  const spelled = /^\p{L}/u.test(all) && !/^(?:an? |one )?(?:half|quarter|third)\b/i.test(all);
  if (PRODUCTS.test(rest) || (spelled && (compare(read.value, ONE) > 0 ? !/s\b/i.test(rest.split(/[,(]/)[0]) : /^(?:pot|pan)\b/i.test(rest)))) return unclear("the number may be part of the name");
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
const BULLET = /^(\s*)[-*+•]\s+(?:\[[ xX]\]\s+)?(.*)$/, NUMBERED = /^(\s*)\d{1,9}[.)]\s+(.*)$/;
const INGREDIENTS = /\bingredients\b/iu, STEPS = /^[^\p{L}]*(?:method|steps|instructions|directions|prepar\w*|how to)\b/iu, PREFERENCES = /^[^\p{L}]*check against preferences\b/iu;
/** Headings beside "Ingredients" that surely hold ingredients too, and those that don't. */
const MORE_INGREDIENTS = /^[^\p{L}]*(?:for (?:the|an?)|to serve|toppings?|sauces?|dressings?|fillings?|garnish|marinade|glaze|icing|frosting|dough|crust|base)\b/iu;
const OTHER_PARTS = /^[^\p{L}]*(?:notes?|my notes|about|tips?|substitut\w*|variations?|equipment|tools|utensils|nutrition\w*|sources?|storage|storing|history|comments?|tags|links|unsure|times?)\b/iu;
const NOTES = /^[^\p{L}]*(?:my )?(?:notes?|tips?)\b/iu;
const PEOPLE = "people|persons?|servings?|portions?|adults?|guests?";
const NOT_INGREDIENTS = new RegExp(`^(?:${PEOPLE}|kcal|calories|kj|stars?|cm|mm)\\b`, "i");
const YIELD_LINE = /^(?:makes|serves|yields?|servings?|portions?)\b/i;
const YIELD_NUMBER = /^(?:(?:makes|serves|yields?|servings?|portions?|for)\b\s*:?\s*)?/i;
const NOT_A_YIELD = /^\s*(?:[-–—+.,:/%x×*]|(?:cm|mm|inch(?:es)?|in|min(?:ute)?s?|hours?|h)\b)/i;

/** The thing some words count: "breakfast jars of oats" are "breakfast jars"; "" for people, servings and portions. */
const thingOf = (words) => { const thing = plainText(words).split(/[,(.]|\bof\b/i)[0].trim().toLowerCase(); return new RegExp(`^(?:${PEOPLE})\\b`, "i").test(thing) ? "" : thing; };
/** Whether two things are the same: their last words are, one or many ("jars", "breakfast jar"). */
const sameThing = (a, b) => { const [x, y] = [a, b].map((t) => singular(t.split(" ").at(-1).replace(/ves$/, "f"))); return !!x && x === y; };

/**
 * What a recipe says it makes, from [{ text, people }]: { text, number, people, thing }. The number only when it's one
 * clear number; `people` when it counts them, or servings; else `thing` is what it counts, if it says so.
 */
function yieldOf(stated) {
  const said = stated.map((x) => ({ ...x, text: plainText(x.text) })).filter((x) => x.text).slice(0, 3);
  const read = said.map(({ text, people }) => {
    const start = YIELD_NUMBER.exec(text)[0], got = readNumber(text.slice(start.length).replace(/[.!]$/, ""));
    if (!got || compare(got.value, frac(1000)) > 0 || NOT_A_YIELD.test(got.rest) || OTHER_NUMBER.test(got.rest) || UNSURE_WORDS.test(got.rest)) return null;
    const words = got.rest.trim(), word = UNIT_WORDS.exec(words);
    if (word && UNITS.get(word[1].toLowerCase())?.measure) return null;
    const counts = people || /^(?:serves|servings?|portions?|for)\b/i.test(start) || new RegExp(`^(?:${PEOPLE})\\b`, "i").test(words);
    return { number: got.value, people: counts, thing: counts ? "" : thingOf(words) };
  });
  const same = read.length && read.every((x) => x && compare(x.number, read[0].number) === 0 && x.people === read[0].people);
  const text = [...new Set(said.map((x) => (x.text.length > 120 ? `${x.text.slice(0, 120)}…` : x.text)))].join(" · ");
  return { text, ...(same ? read[0] : { number: null, people: false, thing: "" }) };
}

/** The note's own lines, with code, comments and front matter emptied: { text, level, title, whole } where level 7 is a bold line and `whole` is the line as written. */
function recipeLines(text) {
  const src = toLf(text), front = splitFrontMatter(src);
  let fence = "";
  const body = src.slice(front?.length ?? 0), written = body.split("\n");
  const read = (seen) => {
    const line = cut(seen.trimEnd());
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) { if (mark?.startsWith(fence)) { fence = ""; return { text: "" }; } return { text: "", code: line.trim() }; }
    if (mark) { fence = mark; return { text: "" }; }
    const heading = /^ {0,3}(#{1,6})\s+(.*)$/.exec(line) ?? /^ {0,3}(?:\*\*|__)([^*_]+)(?:\*\*|__)\s*:?\s*$/.exec(line);
    if (heading) return { text: line, level: heading[2] === undefined ? 7 : heading[1].length, title: plainText((heading[2] ?? heading[1]).replace(/\s#+$/, "")) };
    return /^\s*(?:ingredients|method|instructions|directions)\s*:?\s*$/i.test(line) ? { text: line, level: 7, title: plainText(line) } : { text: line };
  };
  return body.replace(/<!--[\s\S]*?(?:-->|$)|%%[\s\S]*?%%/g, (all) => all.replace(/[^\n]/g, "")).split("\n").map((seen, i) => ({ ...read(seen), whole: written[i] }));
}

const NEW_PIECE = /^\s*(?:>\s*)*(?:[-*+•]\s|\d{1,9}[.)]\s|#{1,6}\s|\||`{3}|~{3})/, NEW_KEY = /^[^\s:#][^:]{0,80}:/;
/** Lines [{ text, own, listed }] as pieces a phrase can run through, such as a paragraph or a list item: [{ text, listed }]. `own` starts one. */
function piecesOf(lines) {
  const pieces = [];
  let open = null;
  for (const { text, own, listed } of lines) {
    if (!text.trim()) { open = null; continue; }
    if (!open || own || open.listed !== listed || NEW_PIECE.test(text)) pieces.push(open = { lines: [], listed });
    open.lines.push(text);
  }
  return pieces.map((x) => ({ text: x.lines.join("\n"), listed: x.listed }));
}
/** What is struck out is gone, but in a line too long to look for it quickly it stays. */
const unstruck = (line) => (line.length > 1000 ? line : line.replace(STRUCK, ""));

/** The list items in some lines, each parsed, with the small heading it stands under; `other` is text that is no list. */
function ingredientItems(lines) {
  const items = [], other = [];
  let title = "", group = "", base = null, label = null, blank = true;
  // A list in a quote or a callout is a list too, and a drawn line is nothing.
  const plain = (text) => { const inner = text.replace(/^(?:\s*>\s?)+(?:\[![\w-]+\][+-]?)?/, ""); return /^\s*([-*_])(?:\s*\1){2,}\s*$/.test(inner) ? "" : inner; };
  lines = lines.map((l) => (l.title === undefined ? { ...l, text: plain(l.text) } : l));
  lines.forEach((l, at) => {
    const { text } = l;
    if (l.title !== undefined) { title = group = l.title.replace(/:$/, ""); base = label = null; blank = true; return; }
    if (l.code) other.push(l.code);
    if (!text.trim()) { blank = true; return; }
    const m = BULLET.exec(text) ?? NUMBERED.exec(text), last = items.at(-1);
    if (!m) {
      if (last && base !== null && (!blank || /^\s{2,}/.test(text))) last.text += ` ${text.trim()}`; // the item goes on
      else other.push(plainText(text));
      blank = false;
      return;
    }
    blank = false;
    const indent = m[1].replace(/\t/g, "    ").length, words = plainText(m[2]);
    if (base !== null && indent < base && label !== null) { group = title; label = null; base = indent; } // back out of a "Sauce:" list
    if (base === null || indent < base) base = indent;
    const next = lines.slice(at + 1).find((x) => x.text.trim());
    const inside = next && next.title === undefined && (/^\s*/.exec(next.text)[0].replace(/\t/g, "    ").length > indent);
    if (indent < base + 2 && /:$/.test(words) && !/^\d/.test(words) && (inside || /^for\b/i.test(words))) { group = words.replace(/:$/, ""); label = indent; base = null; return; }
    if (words) items.push({ text: m[2], group, under: indent >= base + 2 && last ? last.text : "" });
  });
  return {
    other: other.filter(Boolean),
    items: items.filter((x) => plainText(x.text)).slice(0, MOST_INGREDIENTS).map(({ text, group: inGroup, under }) => {
      const item = parseIngredient(text);
      return { ...(under ? { raw: item.raw, clear: false, why: `it stands under “${plainText(under).slice(0, 80)}”` } : item), group: inGroup };
    }),
    more: items.length > MOST_INGREDIENTS,
  };
}

const asText = (v) => (Array.isArray(v) ? v.map(asText).filter(Boolean).join(", ") : ["string", "number"].includes(typeof v) ? plainText(v) : "");

/**
 * A recipe note: { items, yield (yieldOf), review, preferences: [lines], notes: [what couldn't be read], tags, rest }:
 * `tags` is null when its properties can't be read, `rest` is all its text as written, uncut, but the preferences and what is
 * struck out: [{ text, listed }], a paragraph or a list item each, `listed` among the ingredients.
 * With `heading`, only that part of the note; null when it has no such heading.
 */
export function readRecipe(text, heading = "") {
  const recipe = { items: [], yield: { text: "", number: null, people: false, thing: "" }, review: "", preferences: [], notes: [], tags: null, rest: [] };
  if (text.length > LONGEST_RECIPE) return { ...recipe, notes: ["This note is too long to read as a recipe."] };
  const front = splitFrontMatter(toLf(text))?.raw ?? "", own = noteProps(text);
  if (!front.trim() || Object.keys(own).length) recipe.tags = noteTags(own);
  const props = Object.fromEntries(Object.entries(own).map(([k, v]) => [k.toLowerCase(), asText(v)]));
  let lines = recipeLines(text);
  if (heading) {
    const from = lines.findIndex((l) => l.level < 7 && ingredientKey(l.title) === ingredientKey(plainText(heading)));
    if (from < 0) return null;
    const end = lines.findIndex((l, i) => i > from && l.level <= lines[from].level);
    lines = lines.slice(from + 1, end < 0 ? undefined : end);
  }
  recipe.review = (props.review ?? "").slice(0, 80);

  // The list right under a heading, and whether it's mostly clear amounts.
  const listAt = lines.map((l) => { const m = l.title === undefined && (BULLET.exec(l.text.replace(/^\s*(?:>\s*)+/, "")) ?? NUMBERED.exec(l.text)); return m ? plainText(m[2]) : ""; });
  const amounts = (item) => { if (/^\d{1,4}([-./])\d{1,2}\1\d/.test(item)) return false; const x = parseIngredient(item); return x.clear ? !NOT_INGREDIENTS.test(x.name) : /^\d/.test(item) && !/time/.test(x.why) && !NOT_INGREDIENTS.test(item.replace(/^[\d\s.,–-]+/, "")); };
  const listUnder = (i) => { const end = lines.findIndex((l, j) => j > i && l.title !== undefined); return listAt.slice(i + 1, end < 0 ? undefined : end).filter(Boolean); };
  // A numbered list may be the ingredients or the steps: all its items decide together.
  // One that starts again at 1 is another list.
  let before = 0;
  const again = lines.map((l) => { if (l.title !== undefined) before = 0; const n = /^(\d{1,9})[.)]\s/.exec(l.text); if (!n) return false; const is = Number(n[1]) === 1 && before > 1; before = Number(n[1]); return is; });
  const numberedFrom = (i) => { const end = lines.findIndex((l, j) => j > i && (l.title !== undefined || again[j] || BULLET.test(l.text))); return lines.slice(i, end < 0 ? undefined : end).map((l, j) => (NUMBERED.test(l.text) ? listAt[i + j] : "")).filter(Boolean); };
  const known = new Map(); // once for each heading: a recipe may be long
  const mostly = (i) => { if (!known.has(i)) known.set(i, mostlyUnder(i)); return known.get(i); };
  const mostlyUnder = (i) => { const list = listUnder(i); return list.length > 0 && list.filter(amounts).length * 2 >= list.length; };

  // Each line's part: the ingredients, the preferences, or neither.
  let part = "", level = 0, headed = false, steps = false, bullets = false, counted = false, words = false;
  const parts = lines.map((l, i) => {
    if (l.title === undefined) {
      if (part === "ingredients") {
        if (BULLET.test(l.text)) { bullets = true; counted = false; }
        const number = NUMBERED.exec(l.text);
        words ||= !number && !BULLET.test(l.text) && !!l.text.trim();
        if (number && !number[1] && (level === 7 || bullets) && (!counted || again[i])) {
          const run = numberedFrom(i);
          // The first list under "Ingredients" is the ingredients, whatever it says.
          if ((!bullets && !words && !counted) || run.filter(amounts).length * 2 >= run.length) counted = true;
          else { part = ""; steps = true; } // the steps begin with no heading
        }
      } else if (NUMBERED.test(l.text)) steps = true;
      return part;
    }
    const deeper = l.level === 7 || l.level > level, inside = part === "ingredients" && deeper;
    if (PREFERENCES.test(l.title)) { part = "preferences"; level = l.level; return "heading"; }
    if (STEPS.test(l.title) && !(inside && mostly(i))) { part = ""; steps = true; return "heading"; }
    if (inside) return part;
    const named = INGREDIENTS.test(l.title) && !OTHER_PARTS.test(l.title);
    if (named || (headed && !steps && !OTHER_PARTS.test(l.title) && (mostly(i) || (MORE_INGREDIENTS.test(l.title) && listUnder(i).length)))) {
      part = "ingredients"; level = l.level; headed = true; bullets = counted = words = false;
      return /^\P{L}*ingredients\P{L}*$/iu.test(l.title) ? "heading" : part; // "Sauce ingredients" names its group
    }
    if (part && !deeper) part = "";
    return part;
  });
  let ingredients = lines.filter((_, i) => parts[i] === "ingredients");
  recipe.preferences = lines.filter((_, i) => parts[i] === "preferences").map((l) => plainText((l.title ?? l.text).replace(BULLET, "$2"))).filter(Boolean);
  if (recipe.preferences.length > MOST_PREFERENCES) recipe.preferences.splice(MOST_PREFERENCES, Infinity, "… Open the recipe to read the rest.");
  if (!headed) { // the first bulleted list before the steps
    const first = lines.findIndex((l, i) => (!parts[i] && NUMBERED.test(l.text)) || (l.title !== undefined && STEPS.test(l.title)));
    const lists = [];
    let list = null, blank = false;
    lines.slice(0, Math.max(first, 0)).forEach((l, i) => {
      if (!l.text.trim()) { blank = true; return; }
      if (!parts[i] && l.title === undefined && BULLET.test(l.text)) { if (!list) lists.push(list = []); list.push(l); }
      else if (list && l.title === undefined && (!blank || /^\s{2,}/.test(l.text))) list.push(l);
      else list = null;
      blank = false;
    });
    ingredients = lists[0] ?? [];
    if (lists.length > 1) recipe.notes.push("It has more than one list before its steps: only the first is read. Put the ingredients under a heading “Ingredients”.");
  }
  // Any other list that may be ingredients is named, so nothing goes missing without a word.
  const read = new Set(ingredients), left = new Map();
  let under = -1, done = false;
  lines.forEach((l, i) => {
    if (l.title !== undefined) under = i;
    done ||= !read.has(l) && (NUMBERED.test(l.text) || (l.title !== undefined && STEPS.test(l.title)));
    if (l.title !== undefined || read.has(l) || parts[i] === "preferences" || (!headed && !done)) return;
    const title = under < 0 ? "" : lines[under].title, more = MORE_INGREDIENTS.test(title);
    if (!listAt[i]) { // text or a table under "For the sauce"
      const piece = more && l.text.split(/[|,;]/).map(plainText).find((x) => x && amounts(x));
      const said = more ? plainText(l.text.replace(/\|/g, " ")) : ""; // "Crusty bread" is named, a sentence about serving isn't
      if (said && (piece || (said.length <= 60 && !/[.!:]$/.test(said))) && !left.has(title)) left.set(title, said);
      return;
    }
    // Equipment, nutrition and the like name amounts that nobody buys; a note or a tip may name butter for the tin.
    if (OTHER_PARTS.test(title) && !(NOTES.test(title) && amounts(listAt[i]))) return;
    const maybe = STEPS.test(title) ? mostly(under) : amounts(listAt[i]) || (!NUMBERED.test(l.text) && more) || (!NUMBERED.test(l.text) && (headed && !done && i > parts.indexOf("ingredients") && under >= 0));
    if (maybe && !left.has(title)) left.set(title, listAt[i]);
  });
  for (const [title, item] of [...left].slice(0, 5)) recipe.notes.push(`A list ${title ? `under “${title.slice(0, 80)}”` : "outside Ingredients"} isn't read: “${item.slice(0, 80)}”… If you need it, put it under “Ingredients”.`);
  recipe.rest = [...piecesOf(front.split("\n").map((text) => ({ text, own: NEW_KEY.test(text), listed: false }))),
    ...piecesOf(lines.filter((_, i) => parts[i] !== "preferences").map((l) => ({ text: l.code ? l.whole : unstruck(l.whole), own: l.title !== undefined, listed: read.has(l) })))];
  const { items, other, more } = ingredientItems(ingredients);
  recipe.items = items;
  if (more) recipe.notes.push(`Only its first ${MOST_INGREDIENTS} ingredients are read.`);
  if (!items.length) recipe.notes.push("No list of ingredients found, so nothing from it is in the shopping list. Put them in a list under a heading “Ingredients”.");
  else if (other.length) recipe.notes.push(`Under Ingredients there is also text that isn't in a list, so it isn't counted: “${other.join(" ").slice(0, 160)}”`);

  const stated = ["yield", "servings"].filter((key) => props[key]).map((key) => ({ text: props[key], people: key === "servings" }));
  if (!stated.length) {
    const inLines = lines.filter((l, i) => parts[i] !== "ingredients" && !ingredients.includes(l) && l.title === undefined)
      .map((l) => plainText(l.text.replace(BULLET, "$2"))).filter((t) => YIELD_LINE.test(t));
    const numbered = inLines.filter((t) => OTHER_NUMBER.test(t));
    stated.push(...(numbered.length ? numbered : inLines.slice(0, 1)).map((t) => ({ text: t, people: false })));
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

/** A day in words, as the device writes dates. */
export const say = (day, options) => new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, { ...options, timeZone: "UTC" });
export const longDay = (day) => say(day, { day: "numeric", month: "long", year: "numeric" });

/** A real calendar day written 2026-12-07; else "". */
export function dayOf(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return "";
  try { return addDays(value, 0) === value ? value : ""; } catch { return ""; }
}

const decoded = (path) => { try { return decodeURIComponent(path); } catch { return path; } };

/** "for 4", "for 4 jars", "x2" or "2x": { servings, thing } or { multiply }; null when it's anything else. */
function mealAmount(text) {
  const people = /^for\s+(\S.*)$/i.exec(text), by = /^[x×]\s*(\S.*)$/i.exec(text) ?? /^(\S.*?)\s*[x×]$/i.exec(text);
  if (by && !(people && !/[\d\s][x×]$/i.test(text))) { const multiply = wholeNumber(by[1]); return multiply && { multiply }; }
  const read = people && readNumber(people[1]), rest = read?.rest.trim() ?? "";
  if (!read || compare(read.value, frac(1000)) > 0 || (rest && (!/^\p{L}[\p{L}\s'-]*$/u.test(rest) || OTHER_NUMBER.test(rest) || UNSURE_WORDS.test(rest)))) return null;
  return { servings: read.value, thing: thingOf(rest) };
}

/** The first link in some text: { index, link, target, heading, name }, the name as it shows; null when there's none. */
export function linkIn(value) {
  const m = LINK.exec(value);
  if (!m) return null;
  const wiki = m[1] === undefined ? null : parseWikilink(m[1]);
  const [path, heading] = wiki ? [wiki.target, wiki.heading] : m[3].replace(/^<|>$/g, "").split("#").map(decoded);
  const target = path.replace(/^(?:\.\.?\/)+/, "");
  return { index: m.index, link: m[0], target, heading: heading || "", name: plainText(wiki?.alias || (wiki ? "" : m[2])) || target.replace(/\.md$/i, "").split("/").at(-1) || heading || "" };
}

/**
 * A meal's text after its day: { before, label, target, heading, name, link, text, servings, thing, multiply, said, why }.
 * `before` is the label as written, `said` everything after the link. With `why`, some of its words aren't understood.
 */
export function parseMeal(value) {
  const m = linkIn(value);
  const meal = { before: "", label: "", target: "", heading: "", name: "", link: "", text: "", servings: null, thing: "", multiply: null, said: "", why: "" };
  if (!m) return { ...meal, text: plainText(value) };
  const { target, heading, name, link } = m;
  // An amount may stand before the link too: "Dinner: 2x [[Soup]]".
  const front = value.slice(0, m.index).replace(/!$/, ""), early = /(?:^|\s)((?:for\s+\S.*?|[x×]\s*\S+|\S+\s*[x×]|\d+\s+\d+\/\d+\s*[x×]))\s*:?\s*$/i.exec(front), first = early && mealAmount(early[1]);
  const before = first ? front.slice(0, early.index) : front;
  Object.assign(meal, { before: before.trim() ? `${before.trim()} ` : "", label: plainText(before).replace(/\s*:$/, ""), target, heading, name, link, said: value.slice(m.index + link.length).trim() });
  if (LINK.test(meal.said)) return { ...meal, before: front, label: plainText(front).replace(/\s*:$/, ""), why: "Only the first recipe on a line is counted. Put each on a line of its own." };
  const last = meal.said ? mealAmount(meal.said.replace(/^[,(\s]+|[)\s.]+$/g, "")) : null;
  const lost = (text) => ({ ...meal, before: front, why: `“${plainText(text)}” isn't understood, so the amounts stay as in the recipe. Write “for 4” or “x2” after the link.` });
  if (meal.said && !last) return lost(meal.said);
  if (first && last) return lost(`${early[1]} … ${meal.said}`);
  if (!first && !/:\s*$/.test(before) && (OTHER_NUMBER.test(before) || /\b(?:for|x|double|twice|triple)\b|×/i.test(before))) return lost(before);
  return { ...meal, ...(first || last || {}) };
}

/** What a meal's amount says: "for 4", "for 4 jars", "×2", or "". */
export const mealAmountText = ({ servings, thing, multiply }) => (servings ? `for ${numberText(servings)}${thing ? ` ${thing}` : ""}` : multiply ? `×${numberText(multiply)}` : "");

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
  const { text: said = "", number, people, thing } = recipe?.yield ?? {}, text = said.replace(/\.$/, "");
  if (number && (meal.thing ? !people && sameThing(meal.thing, thing) : people)) {
    const by = divide(meal.servings, number);
    return { by, note: `The recipe says “${text}”, so its amounts are ×${numberText(by)}.`, why: "" };
  }
  const why = !text ? "The recipe doesn't say how much it makes, so the amounts stay as written."
    : !number ? `The recipe says “${text}”, which isn't one clear number, so the amounts stay as written.`
      : `The recipe says “${text}”, which doesn't count ${meal.thing || "people"}, so the amounts stay as written. ${people ? "Write “for 4”" : thing ? `Write “for 4 ${thing}”` : "Write a number of times"}${people || thing ? " or a number of times" : ""}, like “x2”.`;
  return { by: ONE, note: "", why };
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

/** Someone else's words in a note of yours: no Markdown, HTML, link, web address, tag or @mention may come alive. */
const asMarkdown = (text) => text.replace(/[\\`*_[\]<>~|$^]|==|%%|@|(?<![\p{L}\p{N}])#|&(?=#?\w+;)|:(?=\/\/)|(?<=[\p{L}\p{N}])\.(?=\p{L})/gu, (c) => [...c].map((x) => `\\${x}`).join(""));

/**
 * What a list from these meals may lack or have wrong, as [{ name, text }], each once: recipes that couldn't be read
 * (`missing`), parts of one that weren't, and amounts that weren't fitted; `wrong` are the block's lines that aren't read.
 */
export function listWarnings(planned, wrong = []) {
  const all = new Map(), say = (name, text) => all.set(`${name}\n${text}`, { name, text });
  for (const { meal, recipe, missing, why } of planned) {
    if (missing) say(meal.name, `Its ingredients aren't in this list. ${missing}`);
    for (const note of recipe?.notes ?? []) say(meal.name, note);
    if (why) say(meal.name, why);
  }
  for (const { text, why } of wrong) say(`“${text}”`, `This line of the plan isn't used. ${why}`);
  return [...all.values()];
}

/** The list as Markdown checkboxes. What's at home already is ticked, so nothing goes missing without a word. */
export function checklist({ lines, unclear }, warnings = []) {
  const said = ({ amount, name }) => `${amount} ${name}`;
  return [
    ...lines.map((line) => {
      const none = line.left.n === 0n, home = line.home.n > 0n;
      const notes = [home ? `${amountText(line.total, line.unit)} needed, ${amountText(line.home, line.unit)} at home` : "", line.check ? "check the amount" : ""].filter(Boolean).join("; ");
      return `- [${none ? "x" : " "}] ${asMarkdown(said(itemText(line, none ? line.total : line.left)))}${notes ? ` (${notes})` : ""}`;
    }),
    ...unclear.map(({ item, meal, by }) => `- [ ] ${asMarkdown(item.raw)} (check: ${asMarkdown(meal.name)}${compare(by, ONE) ? `, recipe ×${numberText(by)}` : ""})`),
    ...warnings.map(({ name, text }) => `- [ ] Check ${asMarkdown(name)}: ${asMarkdown(text)}`),
  ];
}

// ---- changing the note ----

/**
 * The note with `change(lines)` made to the lines inside the block whose fences are lines `start` and `close` (from 0);
 * null when a ```fence block isn't there any more as it was read (`source`). Every other line keeps its bytes, line ends too.
 */
export function editPlan(text, start, close, source, change, fence = "meal-plan") {
  const lines = text.split("\n"), bare = (line) => line.replace(/\r$/, "");
  const open = new RegExp(`^ {0,3}(\`{3,}|~{3,})\\s*${fence}(?![\\w-])`, "i").exec(lines[start] ?? ""), end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(lines[close] ?? "");
  if (!open || !end || close <= start || end[1][0] !== open[1][0] || end[1].length < open[1].length) return null;
  const inside = lines.slice(start + 1, close);
  if (inside.map(bare).join("\n") !== toLf(source)) return null;
  const eol = lines[start].endsWith("\r") ? "\r" : "", kept = new Map(inside.map((line) => [bare(line), line]));
  const next = change(inside.map(bare)).map((line) => kept.get(line) ?? line + eol);
  return [...lines.slice(0, start + 1), ...next, ...lines.slice(close)].join("\n");
}

/** The name closest to one that no note has, when only a few letters differ ("Been chili" and "Bean chilli"); else "". */
export function nearestName(typed, names) {
  const want = ingredientKey(typed).slice(0, 60), most = Math.min(4, Math.floor(want.length / 3));
  let best = "", least = most + 1;
  for (const name of most ? names : []) {
    const have = ingredientKey(name.split("/").at(-1));
    if (Math.abs(have.length - want.length) >= least) continue;
    let row = Array.from({ length: have.length + 1 }, (_, i) => i);
    for (let i = 1; i <= want.length; i++) {
      const next = [i];
      for (let j = 1; j <= have.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (want[i - 1] === have[j - 1] ? 0 : 1)));
      row = next;
    }
    if (row[have.length] < least) [best, least] = [name, row[have.length]];
  }
  return best;
}

export const oneLine = (text) => String(text ?? "").replace(/\s+/g, " ").trim();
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
