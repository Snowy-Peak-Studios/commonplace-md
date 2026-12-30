// What the ```recipe-suggestions block knows and says, without the page: the cooking dates the person wrote in it, the
// order they give, what's at home and what to avoid, and the changes to the block's own lines. Only a cooked: line is a
// cook: no opening, planning, import or file date counts. src/blocks/recipe-suggestions.js draws it.
import { addDays } from "./blocks/calendar.js";
import { dayOf, linkIn, longDay, oneLine, parseIngredient, plainText } from "./recipes.js";
import { tagKey, toLf } from "./vault.js";

export const HOME_DAYS = 7; // what's at home counts this many days after it was checked
export const AWAY_DAYS = 7; // a dismissed suggestion stays away this many days
const MOST_LINES = 5000, LONGEST_LINE = 1000, FIRST_YEAR = "1900";

/** Whole days from one calendar day to another: clock changes and the year's end don't matter. */
export const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
const days = (n) => `${n} ${n === 1 ? "day" : "days"}`;

// ---- whole words, the same for one and many ----

const stems = new Map();
/** One form for a word in the singular and the plural, compared only with others made here: chilli and chillies, leaf and leaves. */
function stem(word) {
  let is = stems.get(word);
  if (is === undefined) {
    is = word.replace(/([^s])s$/, "$1").replace(/(o|x|ch|sh|ss)e$/, "$1").replace(/(?:ie|y)$/, "i").replace(/(?:ve|fe)$/, "f");
    if (stems.size > 50000) stems.clear();
    stems.set(word, is);
  }
  return is;
}

const HIDDEN = /[\u00ad\u200b-\u200f\u2060-\u2064\ufeff]/g;
/** A text as " word word ", without capitals, accents and Markdown signs; `free`: "nut-free" is no nut. */
export function wordsOf(text, free = false) {
  const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").replace(HIDDEN, "").replace(/[*_`~]/g, "").toLowerCase();
  const found = [];
  let end = -1;
  for (const m of plain.matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)) {
    if (free && m[0] === "free" && found.length && m.index === end + 1 && /[- ]/.test(plain[end])) found.pop();
    else found.push(stem(m[0].replace(/['’]/g, "")));
    end = m.index + m[0].length;
  }
  return ` ${found.join(" ")} `;
}

const HAS_WORD = /\p{L}/u;
/** The words of an option, each once: [{ text, words }]. `split` says what stands between two. */
function terms(values, split) {
  const all = new Map();
  for (const text of values.flatMap((v) => v.split(split)).map(oneLine)) {
    const words = wordsOf(text);
    if (HAS_WORD.test(words) && !all.has(words)) all.set(words, { text, words });
  }
  return [...all.values()];
}

// ---- the block's own lines ----

const KEY_LINE = /^\s*(?:[-*+]\s+)?(from|only|avoid|have|checked|cooked|not[ -]now)\s*:\s*(.*)$/i;
const keyOf = (line) => KEY_LINE.exec(line)?.[1].toLowerCase().replace("-", " ") ?? "";

/** A line with a day and a recipe: { line, raw, written, day, link, target, heading, name, words, problem }. */
function entryOf(line, raw, value, key) {
  const [, first, rest] = /^(\S*)\s*(.*)$/.exec(value), written = /^(\d{4}-\d{1,2}-\d{1,2})[,:;]?$/.exec(first)?.[1] ?? "";
  const words = written ? rest : value, found = linkIn(words), day = dayOf(written) >= FIRST_YEAR ? written : "";
  const problem = raw.length > LONGEST_LINE ? "This line is too long to read."
    : !written ? `Start with the day, as in ${key}: 2026-12-01 [[Recipe]].`
      : !dayOf(written) ? `“${written}” isn't a day in the calendar. Write it as 2026-12-01.`
        : !day ? `The year in “${written}” looks wrong.`
          : !found ? "Write the recipe as a link, like [[Recipe]]."
            : linkIn(words.slice(found.index + found.link.length)) ? "Only one recipe can stand on a line. Put each on a line of its own." : "";
  return { line, raw, written, day, link: "", target: "", heading: "", name: "", ...found, words, problem };
}

/** The words between ```recipe-suggestions and its end: { from, only, avoid, have, home, checked, cooked, away, wrong }; `home` is have: as written. */
export function parseSuggestions(source) {
  const read = { from: [], only: [], avoid: [], have: [], home: "", checked: "", cooked: [], away: [], wrong: [] };
  const lines = toLf(String(source ?? "")).split("\n");
  const wrong = (line, text, why) => read.wrong.push({ line, text: text.trim().slice(0, 160), why });
  const said = { only: [], avoid: [], have: [] };
  let checked = false;
  lines.slice(0, MOST_LINES).forEach((whole, line) => {
    const raw = whole.trim();
    if (!raw || raw.startsWith("#")) return;
    const m = KEY_LINE.exec(raw.length > LONGEST_LINE ? raw.slice(0, LONGEST_LINE) : raw), key = keyOf(raw.slice(0, LONGEST_LINE)), value = m?.[2].trim() ?? "";
    if (!key) return wrong(line, raw, "Start the line with from:, only:, avoid:, have:, checked:, cooked: or not now:.");
    if (key === "cooked") return void read.cooked.push(entryOf(line, raw, value, key));
    if (key === "not now") return void read.away.push(entryOf(line, raw, value, key));
    if (!value) return;
    if (raw.length > LONGEST_LINE) wrong(line, raw, `Only its first ${LONGEST_LINE} letters are read. Use more lines.`);
    if (key === "from") return void read.from.push({ line, folder: value.replace(/^\/+|\/+$/g, "") });
    if (key === "checked") {
      if (checked) return wrong(line, raw, "There is more than one checked: line. The first is used.");
      checked = true;
      read.checked = dayOf(value);
      if (!read.checked) wrong(line, raw, "Write the day as 2026-12-01.");
      return;
    }
    said[key].push(value);
    if (key !== "only" && !HAS_WORD.test(value)) wrong(line, raw, "There is no word in it to look for.");
  });
  if (lines.length > MOST_LINES) wrong(MOST_LINES, "…", `Only the first ${MOST_LINES} lines are read.`);
  read.only = [...new Map(said.only.flatMap((v) => v.split(/[,\s]+/)).map((t) => [tagKey(t), t.replace(/^#/, "")]).filter(([k]) => k)).values()];
  // "peanuts and celery" are two things: more words to avoid leave out more, never less.
  read.avoid = terms(said.avoid, /[,;()&+/|]|\.\s|\s(?:and|or)\s/i);
  read.home = said.have.join(", ");
  // An amount isn't compared: "200 g rice" is rice.
  read.have = terms(said.have.flatMap((v) => v.split(/[,;]/)).map((v) => { const x = parseIngredient(v.trim()); return x.clear ? x.name : v; }), /[,;]/);
  return read;
}

// ---- the history ----

/**
 * The cooking dates against the vault: { entries, last, used, wrong }. Each entry gets its `path`, a `problem` when it isn't
 * used, or `twice` when another line has the same recipe and day; `last` is each recipe's latest day.
 * `resolve(target)` finds a link's note, or null.
 */
export function readHistory(cooked, resolve, today) {
  const last = new Map(), seen = new Set();
  const entries = cooked.map((e) => {
    if (e.problem) return e;
    const { path, problem } = check(e, resolve, today);
    if (problem) return { ...e, path, problem };
    const key = `${path}\n${e.day}`, twice = seen.has(key);
    seen.add(key);
    if (!(last.get(path) >= e.day)) last.set(path, e.day);
    return { ...e, path, twice };
  });
  return { entries, last, used: seen.size, wrong: entries.filter((e) => e.problem).length };
}

function check(e, resolve, today) {
  if (e.day > today) return { problem: "This day is still to come." };
  const path = e.target ? resolve(e.target) : null;
  if (!path) return { problem: e.target ? `No note is called “${e.target}”. It may be renamed or removed.` : "The link names no note." };
  return /\.md$/i.test(path) ? { path, problem: "" } : { problem: `“${e.target}” isn't a note.` };
}

/** The dismissed suggestions: { away: path -> its entry with `until`, over: how many are past, wrong: [{ text, why }] }. */
export function readAway(lines, resolve, today) {
  const away = new Map(), wrong = [];
  let over = 0;
  for (const e of lines) {
    const { path, problem } = e.problem ? e : check(e, resolve, today);
    if (problem) { wrong.push({ line: e.line, text: e.raw.slice(0, 160), why: problem }); continue; }
    const until = addDays(e.day, AWAY_DAYS);
    if (until <= today) over++;
    else if (!(away.get(path)?.until >= until)) away.set(path, { ...e, path, until });
  }
  return { away, over, wrong };
}

/** Why what's at home can't be used, or "". */
export function homeProblem(checked, today) {
  if (!checked) return "No day says when you looked, so it isn't used.";
  if (checked > today) return `It's marked as checked on ${longDay(checked)}, which is still to come, so it isn't used.`;
  const ago = daysBetween(checked, today);
  return ago > HOME_DAYS ? `You looked on ${longDay(checked)}, ${days(ago)} ago. That's more than ${days(HOME_DAYS)}, so it isn't used.` : "";
}

// ---- the suggestions ----

const searched = new WeakMap();
/** A recipe's words, made once: each ingredient's, and all its other lines'. */
function searchable(recipe) {
  if (!searched.has(recipe)) searched.set(recipe, { items: recipe.items.map((x) => wordsOf(x.raw)), rest: null });
  return searched.get(recipe);
}

/** Whether every ingredient could be read, so that a word that isn't found isn't there. */
const allRead = (recipe) => recipe.items.length > 0 && !recipe.notes.length && !recipe.items.some((x) => x.raw.endsWith("…")) && !recipe.rest.some((x) => x.length > LONGEST_LINE);

/** Where a recipe names the words to avoid: [{ term, line, listed }], the first place of each; `listed` when it's an ingredient. */
function namesOf({ name, recipe }, avoid) {
  const text = searchable(recipe);
  return avoid.flatMap((term) => {
    const at = text.items.findIndex((x) => x.includes(term.words));
    if (at >= 0) return [{ term, line: recipe.items[at].raw, listed: true }];
    text.rest ??= [name, ...recipe.rest].map((x) => wordsOf(x, true)).join("\n");
    const found = text.rest.indexOf(term.words);
    if (found < 0) return [];
    const line = text.rest.slice(0, found).split("\n").length - 1;
    return [{ term, line: plainText(line ? recipe.rest[line - 1] : name).slice(0, 300), listed: false }];
  });
}

/** What a recipe uses of what's at home: { used: [words], at: which of them each ingredient is or "", others: how many are none }. */
function usesOf(recipe, have) {
  const at = searchable(recipe).items.map((x) => have.find((term) => x.includes(term.words))?.text ?? "");
  const used = have.filter((term) => searchable(recipe).items.some((x) => x.includes(term.words))).map((x) => x.text);
  return { used, at, others: at.filter((x) => !x).length };
}

const names = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a, b) => names.compare(a.name, b.name) || (a.path < b.path ? -1 : 1);
const hasTag = (tags, want) => tags.some((t) => tagKey(t) === tagKey(want) || tagKey(t).startsWith(`${tagKey(want)}/`));

/**
 * Sorts [{ path, name, recipe }] (`failed` when a note couldn't be read) into { dated, unknown, away, left, unchecked }. Each
 * is in one of them: `left` with `names` or `tags` it lacks, `unchecked` with `why`. `have` is empty when it isn't to be used.
 */
export function suggest(candidates, { last, away = new Map(), have = [], avoid = [], only = [] }) {
  const to = { dated: [], unknown: [], away: [], left: [], unchecked: [] };
  for (const one of candidates) {
    const { path, recipe } = one, day = last.get(path) ?? "", put = (where, more) => to[where].push({ ...one, day, ...more });
    if (!recipe) { put("unchecked", { why: ["This note couldn't be read."] }); continue; }
    const named = namesOf(one, avoid);
    if (named.length) { put("left", { names: named, tags: [] }); continue; }
    const lacks = recipe.tags ? only.filter((tag) => !hasTag(recipe.tags, tag)) : [];
    if (lacks.length) { put("left", { names: [], tags: lacks }); continue; }
    if (only.length && !recipe.tags) { put("unchecked", { why: ["Its properties can't be read, so its tags aren't known."] }); continue; }
    const whole = allRead(recipe), none = !recipe.items.length && !recipe.notes.some((x) => /too long/.test(x));
    const why = none ? ["No list of ingredients was found. Put them in a list under a heading “Ingredients”."] : whole ? [] : [...recipe.notes, ...(recipe.notes.length ? [] : ["A line in it is too long to read."])];
    if (!whole && (avoid.length || (!recipe.items.length && !day))) { put("unchecked", { why }); continue; }
    put(away.has(path) ? "away" : day ? "dated" : "unknown", { why, whole, uses: have.length && recipe.items.length ? usesOf(recipe, have) : null });
  }
  const most = (a, b) => (b.uses?.used.length ?? 0) - (a.uses?.used.length ?? 0);
  to.dated.sort((a, b) => most(a, b) || (a.day < b.day ? -1 : a.day > b.day ? 1 : byName(a, b)));
  to.unknown.sort((a, b) => most(a, b) || byName(a, b));
  for (const list of [to.away, to.left, to.unchecked]) list.sort(byName);
  return to;
}

/** How the suggestions are ordered, in one line. */
export const orderText = (useHome) => (useHome ? "First what uses the most things you have at home, then what you last cooked longest ago, then by name."
  : "What you last cooked longest ago comes first. Cooked on the same day: by name.");

export function cookedText(day, today) {
  const ago = daysBetween(day, today);
  return ago === 0 ? `Last cooked today, ${longDay(day)}` : ago === 1 ? `Last cooked yesterday, ${longDay(day)}` : `Last cooked on ${longDay(day)}, ${days(ago)} ago`;
}

/** "Uses 2 things you have: chickpeas, lemon. Also needs 4 others." */
export function usesText({ used, others }, whole = true) {
  const more = whole ? "" : " Some of its ingredients couldn't be read.";
  if (!used.length) return `Names nothing you have at home. It needs ${others} ${others === 1 ? "thing" : "things"}.${more}`;
  return `Uses ${used.length} ${used.length === 1 ? "thing" : "things"} you have: ${used.join(", ")}. ${others ? `Also needs ${others} ${others === 1 ? "other" : "others"}.` : "Nothing else is on its list."}${more}`;
}

// ---- changing the block's lines ----

/** Puts a line after the last one of its kind, else at the end. */
function withLine(lines, key, line) {
  const at = lines.findLastIndex((x) => keyOf(x) === key);
  return at < 0 ? [...lines, line] : [...lines.slice(0, at + 1), line, ...lines.slice(at + 1)];
}
export const withCooked = (lines, day, link) => withLine(lines, "cooked", `cooked: ${day} ${link}`);

/** Dismisses a recipe today; `old` are the numbers of its earlier not now: lines, which go. */
export const withAway = (lines, day, link, old = []) => withLine(lines.filter((_, i) => !old.includes(i)), "not now", `not now: ${day} ${link}`);

/** A cooked: line with another day or recipe. Words of the person's own around them stay. */
export function changedEntry(whole, { written, link, problem }, day, to) {
  const at = whole.indexOf(written);
  if (!written || !link || /^Only one recipe/.test(problem)) return `cooked: ${day} ${to}`;
  return whole.slice(0, at) + day + whole.slice(at + written.length).replace(link, () => to);
}

/** What's at home, on one line, checked on that day; without words both lines go. */
export function withHome(lines, words, day) {
  const text = oneLine(words).replace(/^[,;\s]+|[,;\s]+$/g, ""), is = (key) => (x) => keyOf(x) === key;
  const at = lines.findIndex((x) => is("have")(x) || is("checked")(x)), kept = lines.filter((x) => !is("have")(x) && !is("checked")(x));
  if (!text) return kept;
  const put = at < 0 ? lines.findIndex((x) => is("cooked")(x) || is("not now")(x)) : at, to = put < 0 ? kept.length : put;
  return [...kept.slice(0, to), `have: ${text}`, `checked: ${day}`, ...kept.slice(to)];
}

/** The folder to look in, on top, or in place of the line that names one that isn't there. */
export const withFolder = (lines, folder, at = -1) => (at < 0 ? [`from: ${folder}`, ...lines] : lines.map((x, i) => (i === at ? `from: ${folder}` : x)));
