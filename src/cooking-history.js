// What the ```recipe-suggestions block knows and says, without the page: the cooking dates the person wrote in it, the
// order they give, what's at home and what to avoid, and the changes to the block's own lines. Only a cooked: line is a
// cook: no opening, planning, import or file date counts. src/blocks/recipe-suggestions.js draws it.
import { addDays } from "./blocks/calendar.js";
import { dayOf, linkIn, longDay, oneLine, parseIngredient, plainText, STRUCK } from "./recipes.js";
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

// Letters that Unicode doesn't take apart, as people write them without a mark.
const LETTERS = { ß: "ss", æ: "ae", œ: "oe", ø: "o", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i", ħ: "h", ŧ: "t", ŋ: "n", ƒ: "f" };
const LETTER = new RegExp(`[${Object.keys(LETTERS).join("")}]`, "g");
const NAMED = { nbsp: " ", shy: "", szlig: "ß", aelig: "æ", oelig: "œ", oslash: "ø", eth: "ð", thorn: "þ", zwnj: "", zwj: "" };
const RAISED = /[™℠ªº\u02b0-\u02bb\u02bd-\u02ff\u1d2c-\u1d6a\u1d78\u1d9b-\u1dbf]/g; // a mark after a word, not a letter of it
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu;

/** A letter or a sign written as &#101; or &eacute; */
function unescaped(all, code, name) {
  if (code) { const n = /^x/i.test(code) ? parseInt(code.slice(1), 16) : Number(code); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : " "; }
  return NAMED[name.toLowerCase()] ?? /^([a-z])(?:acute|grave|uml|circ|tilde|cedil|ring|caron)$/i.exec(name)?.[1] ?? " ";
}

/** A text's words, with one form for each: no capitals or accents, one and many alike, numbers apart from letters. */
function tokens(text, free) {
  // "Nüsse", "Nuesse" and "Nusse" are one word; so are "smør", "smoer" and "smor".
  const plain = text.toLowerCase().replace(LETTER, (x) => LETTERS[x]).replace(NO_SPACES, " $& ");
  const out = [];
  let end = -1;
  for (const m of plain.matchAll(/\p{L}+|\p{N}+/gu)) {
    const after = m.index + m[0].length;
    // "Nut-free" is no nut: the mark before it keeps a search for " nut " away. "Egg, nut free" may be about both, so it isn't read so.
    if (free && m[0] === "free" && out.length && m.index === end + 1 && /[-‐]/.test(plain[end])) out.push(` \u0001${out.pop().slice(1)}`);
    out.push(` ${stem(m[0].replace(/([aou])e/g, "$1").replace(/aa/g, "a"))}`);
    end = after;
  }
  return `${out.join("")} `;
}

const INSIDE = /<!--[\s\S]{0,500}?-->|<\/?[a-z][^<>]{0,500}>/gi; // a comment or a tag
const SIGNED = /[\p{L}\p{N}][^\p{L}\p{N}\s.,;:!?]+[\p{L}\p{N}]|\p{Ll}\p{Lu}|-\s*\n|[<[]/u; // where the readings below can differ
/**
 * A text as " word word ", so that a word or a phrase is found whole. Signs can stand between words ("contains_celery") or
 * inside one ("cel**ery**"), and nobody knows which, so each reading stands on a line of its own: more is found, never less.
 * `free`: "nut-free" is no nut.
 */
export function wordsOf(text, free = false) {
  const plain = text.replace(/&(?:#(x[\da-f]{1,6}|\d{1,7})|([a-z]{2,8}));/gi, unescaped).replace(RAISED, " ").normalize("NFKD").replace(/[\p{M}\p{Cf}]/gu, "").replace(/[’‘ʼ`´]/g, "'");
  if (!SIGNED.test(plain)) return tokens(plain, free);
  const apart = (x) => x.replace(/(\p{Ll})(?=\p{Lu})/gu, "$1 "); // "containsCelery"
  const inside = plain.match(INSIDE) ?? [], bare = plain.replace(INSIDE, "").replace(/\]\([^()\n]{0,500}\)/g, "").replace(/\[\[[^[\]|\n]{0,300}\|/g, "");
  return [...new Set([apart(plain.replace(INSIDE, " ")), ...(inside.length ? [inside.join(" . ")] : []), // each sign is a gap
    apart(bare.replace(/[*~=\\'[\]]/g, "")), // Markdown's own signs and apostrophes aren't
    bare.replace(/-\s*\n\s*/g, "").replace(/[-‐_*~=\\'[\]]/g, "")].map((x) => tokens(x, free)))].join("\n"); // no sign is
}

const HAS_WORD = /\p{L}/u;
const has = (words, term) => term.ways.some((x) => words.includes(x));
/** The words of an option, each once: [{ text, words, ways }], `ways` to look for it. `split` says what stands between two. */
function terms(values, split) {
  const all = new Map();
  for (const text of values.flatMap((v) => v.replace(STRUCK, ", ").split(split)).map(oneLine)) {
    const words = wordsOf(text);
    if (!HAS_WORD.test(words) || all.has(words)) continue;
    const ways = [...words.split("\n"), tokens(text.normalize("NFKD").replace(/[\p{M}\p{Cf}]|[^\p{L}\p{N}]/gu, ""))].filter((x) => HAS_WORD.test(x)); // "soysauce" is "soy sauce"
    all.set(words, { text, words, ways: [...new Set(ways.flatMap((x) => [x, x.replace(/ (\S+)(?= free )/g, " \u0001$1")]))] });
  }
  return [...all.values()];
}

// ---- the block's own lines ----

const KEY_LINE = /^\s*(?:[-*+]\s+)?(from|only|avoid|have|checked|cooked|not[ -]now)\s*:\s*(.*)$/i;
const keyOf = (line) => KEY_LINE.exec(line)?.[1].toLowerCase().replace("-", " ") ?? "";

/** A line with a day and a recipe: { line, raw, written, day, link, target, heading, name, words, problem }. */
function entryOf(line, raw, value, key) {
  const [, first, rest] = /^(\S*)\s*(.*)$/.exec(value), struck = value.replace(STRUCK, ""), written = /^(\d{4}-\d{1,2}-\d{1,2})[,:;]?$/.exec(first)?.[1] ?? "";
  const words = written ? rest : value, found = linkIn(words), day = dayOf(written) >= FIRST_YEAR ? written : "";
  const problem = raw.length > LONGEST_LINE ? "This line is too long to read."
    : struck !== value && (!linkIn(struck) || (!written && /\d{4}-\d/.test(value))) ? "This is struck out."
    : !written ? `Start with the day, as in ${key}: 2026-12-01 [[Recipe]].`
      : !dayOf(written) ? `“${written}” isn't a day in the calendar. Write it as 2026-12-01.`
        : !day ? `The year in “${written}” looks wrong.`
          : !found ? "Write the recipe as a link, like [[Recipe]]."
            : linkIn(words.slice(found.index + found.link.length)) ? "Only one recipe can stand on a line. Put each on a line of its own." : "";
  return { line, raw, written, day, link: "", target: "", heading: "", name: "", ...found, words, problem };
}

/** The words between ```recipe-suggestions and its end: { from, only, avoid, have, shunned, home, checked, cooked, away, wrong }; `shunned` and `home` are avoid: and have: as written. A folder "" is the whole vault. */
export function parseSuggestions(source) {
  const read = { from: [], only: [], avoid: [], have: [], shunned: "", home: "", checked: "", cooked: [], away: [], wrong: [] };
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
  read.shunned = said.avoid.join(", ");
  read.avoid = terms(said.avoid.flatMap((v) => v.replace(STRUCK, ", ").split(/[,;()&+/|]|\.\s|\s(?:and|or|und|oder|i|lub)\s/i)).map((v) => v.trim().replace(/^(?:no|any|all|without)\s+(?=\S)/i, "")), /[,;]/);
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
/** A recipe's words, made once: each ingredient's, each other piece's, and its preferences'. */
function searchable(recipe) {
  if (!searched.has(recipe)) searched.set(recipe, { items: recipe.items.map((x) => wordsOf(x.raw)), rest: null, preferences: null });
  return searched.get(recipe);
}

/** Whether every ingredient could be read, so that a word that isn't found isn't there. */
const allRead = (recipe) => recipe.items.length > 0 && !recipe.notes.length && !recipe.items.some((x) => x.raw.endsWith("…"));

const SHOWN = 300; // letters of a line shown as the reason
/** The line of a piece that names a term, or the words around it when the line is long. */
function lineWith(text, term) {
  const one = text.split("\n").find((x) => has(wordsOf(x), term)) ?? text, line = plainText(one).replace(/^(?:> ?)*[-*+•] (?:\[[ xX]\] )?/, "");
  if (one.length <= SHOWN) return line || one.trim();
  const parts = one.match(/\S{1,100}\s*/g), size = 24;
  for (let i = 0; i < parts.length; i += size / 2) {
    const some = parts.slice(i, i + size).join("");
    if (has(wordsOf(some), term)) return `${i ? "… " : ""}${plainText(some).slice(0, 600)}${i + size < parts.length ? " …" : ""}`;
  }
  return `${line.slice(0, SHOWN)}…`;
}

/** Where a recipe names the words to avoid: [{ term, line, listed }], the first place of each; `listed` when it's an ingredient. */
function namesOf({ name, recipe }, avoid) {
  if (!avoid.length) return [];
  const text = searchable(recipe);
  text.rest ??= recipe.rest.map((x) => wordsOf(x.text, !x.listed));
  const title = wordsOf(name, true);
  return avoid.flatMap((term) => {
    const at = text.items.findIndex((x) => has(x, term));
    if (at >= 0) return [{ term, line: recipe.items[at].raw, listed: true }];
    if (has(title, term)) return [{ term, line: plainText(name).slice(0, SHOWN), listed: false }];
    const found = text.rest.findIndex((x) => has(x, term));
    return found < 0 ? [] : [{ term, line: lineWith(recipe.rest[found].text, term), listed: recipe.rest[found].listed }];
  });
}

/** What its part "Check against Preferences" says about the words to avoid: [{ term, line }]. */
function notedOf(recipe, avoid) {
  if (!avoid.length || !recipe.preferences.length) return [];
  const words = searchable(recipe).preferences ??= recipe.preferences.map((x) => wordsOf(x));
  return avoid.flatMap((term) => { const at = words.findIndex((x) => has(x, term)); return at < 0 ? [] : [{ term, line: recipe.preferences[at].slice(0, SHOWN) }]; });
}

/** What a recipe uses of what's at home: { used: [words], at: which of them each ingredient is or "", others: how many are none }. */
function usesOf(recipe, have) {
  const { items } = searchable(recipe), at = items.map((x) => have.find((term) => has(x, term))?.text ?? "");
  return { used: have.filter((term) => items.some((x) => has(x, term))).map((x) => x.text), at, others: at.filter((x) => !x).length };
}

const results = new WeakMap(); // a recipe -> the words looked for -> what was found: two blocks may look for other words
const MOST_RESULTS = 12;
const wanted = ({ name }, { avoid, have }) => [name, ...avoid.map((x) => x.words), "", ...have.map((x) => x.words)].join("\u0002");
/** Whether a recipe was searched for these words already. */
export const isSearched = (one, words) => !!results.get(one.recipe)?.has(wanted(one, words));
/** What a recipe names of the words { avoid, have }: { names, noted, uses }, kept until the words or the recipe change. */
export function findIn(one, words) {
  const { recipe } = one, key = wanted(one, words);
  if (!results.has(recipe)) results.set(recipe, new Map());
  const kept = results.get(recipe);
  if (!kept.has(key)) {
    if (kept.size >= MOST_RESULTS) kept.delete(kept.keys().next().value);
    kept.set(key, { names: namesOf(one, words.avoid), noted: notedOf(recipe, words.avoid), uses: words.have.length && recipe.items.length ? usesOf(recipe, words.have) : null });
  }
  return kept.get(key);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const byName = (a, b) => collator.compare(a.name, b.name) || (a.path < b.path ? -1 : 1);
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
    const { names, noted, uses } = findIn(one, { avoid, have });
    if (names.length) { put("left", { names, tags: [] }); continue; }
    const lacks = recipe.tags ? only.filter((tag) => !hasTag(recipe.tags, tag)) : [];
    if (lacks.length) { put("left", { names: [], tags: lacks }); continue; }
    if (only.length && !recipe.tags) { put("unchecked", { why: ["Its properties can't be read, so its tags aren't known."] }); continue; }
    const whole = allRead(recipe), none = !recipe.items.length && !recipe.notes.some((x) => /too long/.test(x));
    const why = none ? ["No list of ingredients was found. Put them in a list under a heading “Ingredients”."] : whole ? [] : recipe.notes.length ? recipe.notes : ["An ingredient in it is too long to read."];
    if (!whole && (avoid.length || (!recipe.items.length && !day))) { put("unchecked", { why }); continue; }
    put(away.has(path) ? "away" : day ? "dated" : "unknown", { why, whole, uses, noted });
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
  if (!used.length) return `Uses nothing you have at home. It needs ${others} ${others === 1 ? "thing" : "things"}.${more}`;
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
export function changedEntry(whole, entry, day, to) {
  if (/struck out/.test(entry.problem)) { // what is written now isn't struck out
    whole = whole.replace(/~~|<\/?(?:del|s|strike)>/gi, "");
    entry = entryOf(entry.line, whole, KEY_LINE.exec(whole)?.[2] ?? "", "cooked");
  }
  const { written, link, problem } = entry;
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

/** The words to avoid, on one line; without words the lines go. */
export function withAvoid(lines, words) {
  const text = oneLine(words).replace(/^[,;\s]+|[,;\s]+$/g, ""), at = lines.findIndex((x) => keyOf(x) === "avoid"), kept = lines.filter((x) => keyOf(x) !== "avoid");
  if (!text) return kept;
  const to = at < 0 ? lines.findLastIndex((x) => ["from", "only"].includes(keyOf(x))) + 1 : at;
  return [...kept.slice(0, to), `avoid: ${text}`, ...kept.slice(to)];
}
