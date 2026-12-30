import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { changedEntry, cookedText, daysBetween, findIn, homeProblem, isSearched, orderText, parseSuggestions, readAway, readHistory, suggest, usesText, withAway, withCooked, withFolder, withHome, wordsOf } from "../src/cooking-history.js";
import { editPlan, longDay, readRecipe } from "../src/recipes.js";
import { renderNote, createMarkdown } from "../src/markdown.js";

const TODAY = "2026-12-29";
const note = (items, extra = "", front = "") => `${front ? `---\n${front}\n---\n` : ""}# R\n\n${extra}\n\n## Ingredients\n\n${items.map((x) => `- ${x}`).join("\n")}\n\n## Method\n\n1. Cook.\n`;
/** A kitchen: { "Oat jars": text }, and what the block says about it. */
function kitchen(notes, source, today = TODAY) {
  const read = parseSuggestions(source), paths = Object.keys(notes).map((name) => `Recipes/${name}.md`);
  const resolve = (target) => paths.find((p) => p === `Recipes/${target}.md`) ?? null;
  const history = readHistory(read.cooked, resolve, today), away = readAway(read.away, resolve, today);
  const have = read.have.length && !homeProblem(read.checked, today) ? read.have : [];
  const list = suggest(Object.entries(notes).map(([name, text]) => ({ path: `Recipes/${name}.md`, name, ...(text === null ? { failed: true } : { recipe: readRecipe(text) }) })), { last: history.last, away: away.away, have, avoid: read.avoid, only: read.only });
  return { read, history, away, list, names: Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.map((x) => x.name)])) };
}
const plain = { A: note(["1 egg"]), B: note(["1 egg"]), C: note(["1 egg"]) };

test("longest since the last confirmed cook comes first, and only the latest day of each counts", () => {
  const k = kitchen(plain, "cooked: 2026-12-01 [[A]]\ncooked: 2026-11-01 [[B]]\ncooked: 2026-12-20 [[B]]\ncooked: 2026-12-10 [[C]]");
  assert.deepEqual(k.names.dated, ["A", "C", "B"]);
  assert.equal(cookedText(k.list.dated[0].day, TODAY), `Last cooked on ${longDay("2026-12-01")}, 28 days ago`);
});

test("a corrected date changes the order", () => {
  const lines = ["cooked: 2026-12-01 [[A]]", "cooked: 2026-12-10 [[B]]"], first = parseSuggestions(lines.join("\n")).cooked[0];
  const next = [changedEntry(lines[0], first, "2026-12-15", "[[A]]"), lines[1]];
  assert.equal(next[0], "cooked: 2026-12-15 [[A]]");
  assert.deepEqual(kitchen(plain, next.join("\n")).names.dated, ["B", "A"]);
});

test("a correction keeps the words around the day and the recipe, and mends a line that wasn't readable", () => {
  const change = (line, day, to) => changedEntry(line, parseSuggestions(line).cooked[0], day, to);
  assert.equal(change("- cooked:  2026-02-30, dinner: [[Old pie|pie]] for 4, too salty $&", "2026-02-28", "[[New $& pie]]"), "- cooked:  2026-02-28, dinner: [[New $& pie]] for 4, too salty $&");
  assert.equal(change("cooked: 2026-12-01 Lemon bowls", "2026-12-01", "[[Lemon bowls]]"), "cooked: 2026-12-01 [[Lemon bowls]]");
  assert.equal(change("cooked: yesterday [[A]]", "2026-12-28", "[[A]]"), "cooked: 2026-12-28 [[A]]");
  assert.equal(change("cooked: 2026-12-01 [[A]] and [[B]]", "2026-12-01", "[[A]]"), "cooked: 2026-12-01 [[A]]");
});

test("without a date a recipe is unknown: a group of its own, never in the order, never called uncooked or new", () => {
  const k = kitchen(plain, "cooked: 2020-01-01 [[C]]");
  assert.deepEqual([k.names.dated, k.names.unknown], [["C"], ["A", "B"]]);
  assert.equal(k.list.unknown[0].day, "");
  const said = readFileSync(new URL("../src/blocks/recipe-suggestions.js", import.meta.url), "utf8") + readFileSync(new URL("../src/cooking-history.js", import.meta.url), "utf8");
  assert.doesNotMatch(said, /never (?:been )?cooked|not cooked yet|new recipe/i);
});

test("nothing but a cooked: line is a cook: no plan, file date, review, property or dismissal", () => {
  const k = kitchen({ A: note(["1 egg"], "Last made 2026-12-01.", "review: reviewed\ncooked: 2026-12-01\ndate: 2026-12-02\nimported: 2026-12-03") }, "not now: 2026-12-01 [[A]]\nMon: [[A]]\nplanned: 2026-12-01 [[A]]");
  assert.deepEqual(k.names.unknown, ["A"]);
  assert.equal(k.history.used, 0);
  assert.deepEqual(k.read.wrong.map((x) => x.text), ["Mon: [[A]]", "planned: 2026-12-01 [[A]]"]);
});

test("ties go by name, numbers in names by size, and the block says so", () => {
  const k = kitchen({ "Stew 10": note(["1 egg"]), "Stew 9": note(["1 egg"]), apple: note(["1 egg"]), Bean: note(["1 egg"]) }, "cooked: 2026-12-01 [[Stew 10]]\ncooked: 2026-12-01 [[apple]]\ncooked: 2026-12-01 [[Bean]]\ncooked: 2026-12-01 [[Stew 9]]");
  assert.deepEqual(k.names.dated, ["apple", "Bean", "Stew 9", "Stew 10"]);
  assert.match(orderText(false), /same day: by name/);
  assert.match(orderText(true), /most things you have at home.*longest ago.*by name/);
});

test("days are counted by the calendar: over summer time, the year's end and a leap day", () => {
  assert.equal(daysBetween("2026-03-28", "2026-03-30"), 2);
  assert.equal(daysBetween("2026-10-24", "2026-10-26"), 2);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  assert.match(cookedText("2026-12-31", "2027-01-01"), /^Last cooked yesterday, /);
  assert.match(cookedText("2027-01-01", "2027-01-01"), /^Last cooked today, /);
});

test("a date that is wrong, impossible or to come, a lost recipe and a line with no link aren't used, and say why", () => {
  const lines = ["2026-02-30 [[A]]", "2026-12-30 [[A]]", "0026-12-01 [[A]]", "1.12.2026 [[A]]", "[[A]] 2026-12-01", "2026-12-01 A", "2026-12-01 [[Gone]]", "2026-12-01 [[A]] [[B]]", "2026-13-01 [[A]]", "2026-1-5 [[A]]", "", "2026-12-01 [[]]"];
  const k = kitchen(plain, lines.map((x) => `cooked: ${x}`).join("\n"));
  assert.deepEqual([k.history.used, k.history.wrong, k.history.entries.length], [0, lines.length, lines.length]);
  assert.deepEqual(k.names.dated, []);
  const why = k.history.entries.map((e) => e.problem);
  for (const [i, said] of [[0, /“2026-02-30” isn't a day/], [1, /still to come/], [2, /year/], [3, /Start with the day/], [5, /as a link/], [6, /“Gone”.*renamed or removed/], [7, /Only one recipe/], [9, /2026-1-5/]]) assert.match(why[i], said);
});

test("the same recipe twice on a day counts once, and says so", () => {
  const k = kitchen(plain, "cooked: 2026-12-01 [[A]]\ncooked: 2026-12-01 [[A|a]]\ncooked: 2026-12-02 [[A]]\ncooked: 2026-12-01 [[A#Sauce]]");
  assert.deepEqual(k.history.entries.map((e) => !!e.twice), [false, true, false, true]);
  assert.equal(k.history.used, 2);
});

test("a recipe that names an avoided word is left out with the line; whole words, one or many, capitals and accents aside", () => {
  const items = ["2 sticks Celery, sliced", "1 red chilli", "200 g crème fraîche", "50 g **pea**nuts", "1 aubergine"];
  const left = (avoid, list = items, extra = "") => kitchen({ A: note(list, extra) }, `avoid: ${avoid}`).list.left[0]?.names.map((x) => x.line);
  assert.deepEqual(left("celery"), ["2 sticks Celery, sliced"]);
  assert.deepEqual(left("chillies, creme fraiche"), ["1 red chilli", "200 g crème fraîche"]);
  assert.deepEqual(left("peanut"), ["50 g peanuts"], "marks inside a word don't hide it");
  assert.equal(left("egg, nut, frais", ["1 aubergine, 2 eggplants", "50 g peanuts", "200 g crème fraîche"]), undefined, "a part of a word isn't the word");
  assert.deepEqual(left("leaf", ["2 bay leaves"]), ["2 bay leaves"]);
  assert.deepEqual(left("tomatoes", ["1 tomato"]), ["1 tomato"]);
  assert.deepEqual(left("fish sauce", ["1 fish, with sauce", "1 tbsp Fish  sauce"]), ["1 tbsp Fish sauce"], "words stand next to each other");
  assert.deepEqual(kitchen(plain, "avoid: celery").names.unknown, ["A", "B", "C"]);
});

test("words to avoid are split so that more is left out, never less", () => {
  assert.deepEqual(parseSuggestions("avoid: peanuts and celery; soya (milk), Peanut\navoid: egg/eggs & fish").avoid.map((x) => x.text), ["peanuts", "celery", "soya", "milk", "egg", "fish"]);
  assert.match(parseSuggestions("avoid: !!!").wrong[0].why, /no word/);
});

test("an avoided word outside the ingredients is found too, but not in “nut-free” or in the preferences part", () => {
  const left = (text, name = "A") => kitchen({ [name]: text }, "avoid: celery").list.left[0]?.names[0];
  assert.deepEqual(left(note(["1 egg"], "Serve with celery salt.")).line, "Serve with celery salt.");
  assert.equal(left(note(["1 egg"], "Serve with celery salt.")).listed, false);
  assert.equal(left(note(["1 egg"], "", "allergens: celery")).line, "allergens: celery");
  assert.equal(left(note(["1 egg"]), "Celery soup").line, "Celery soup");
  assert.equal(left(note(["1 egg"], "A celery-free soup.", "tags: [celery-free]")), undefined);
  assert.equal(left(`${note(["1 egg"])}\n## Check against Preferences\n\n- No celery in it\n`), undefined);
  assert.equal(left(note(["1 egg", "~~1 stick celery~~"])), undefined, "struck out is gone");
  assert.equal(left(note(["1 onion [[Celery|green]]"])).line, "1 onion green", "a link's own name counts");
});

test("what couldn't be read is never shown as fine", () => {
  const notes = { Lost: null, Empty: "# Nothing\n\nWords.\n", Text: `${note(["1 egg"])}`.replace("- 1 egg", "- 1 egg\n\nSome oil and stock."), Long: "x".repeat(300000), Line: note([`1 egg ${"very ".repeat(200)}`]), Fine: note(["1 egg"]) };
  const k = kitchen(notes, "avoid: celery\ncooked: 2026-12-01 [[Empty]]");
  assert.deepEqual(k.names.unchecked, ["Empty", "Line", "Long", "Lost", "Text"]);
  assert.ok(k.list.unchecked.every((x) => x.why.length && x.why.every(Boolean)));
  assert.deepEqual(k.names.unknown, ["Fine"]);
  const free = kitchen(notes, "cooked: 2026-12-01 [[Empty]]");
  assert.deepEqual([free.names.dated, free.names.unknown, free.names.unchecked], [["Empty"], ["Fine", "Line", "Text"], ["Long", "Lost"]], "with nothing to avoid they're suggested, with what wasn't read");
  assert.ok([...free.list.dated, ...free.list.unknown].filter((x) => x.name !== "Fine").every((x) => !x.whole && x.why.length));
});

test("only: keeps the recipes with every tag; the others are named, and unreadable properties aren't no tags", () => {
  const k = kitchen({ A: note(["1 egg"], "", "tags: [Vegan, quick]"), B: note(["1 egg"], "", "tags: vegan/raw"), C: note(["1 egg"]), D: note(["1 egg"], "", "tags: [vegan") }, "only: #vegan");
  assert.deepEqual([k.names.unknown, k.names.left, k.names.unchecked], [["A", "B"], ["C"], ["D"]]);
  assert.deepEqual(k.list.left[0].tags, ["vegan"]);
  assert.deepEqual(kitchen({ A: note(["1 egg"], "", "tags: [Vegan, quick]"), B: note(["1 egg"], "", "tags: vegan") }, "only: vegan, #quick").names.unknown, ["A"]);
});

test("every recipe is in one group, whatever the options", () => {
  const notes = { A: note(["1 egg"], "", "tags: vegan"), B: note(["1 leek"]), C: null, D: "# D", E: note(["2 eggs"], "", "tags: vegan") };
  for (const source of ["", "only: vegan", "avoid: egg", "avoid: leek\nonly: vegan\nnot now: 2026-12-28 [[E]]\ncooked: 2026-12-01 [[A]]"]) assert.deepEqual(Object.values(kitchen(notes, source).names).flat().sort(), ["A", "B", "C", "D", "E"], source);
});

test("what's at home changes the order only when it was checked in the last 7 days", () => {
  const notes = { A: note(["1 egg", "1 leek"]), B: note(["1 tin of chickpeas, rinsed", "2 lemons", "1 onion"]), C: note(["1 lemon"]) };
  const cooked = "cooked: 2026-11-01 [[A]]\ncooked: 2026-12-01 [[B]]\ncooked: 2026-12-02 [[C]]\n";
  const order = (home) => kitchen(notes, cooked + home).names.dated.join("");
  assert.equal(order(""), "ABC");
  assert.equal(order("have: chickpeas, 1 lemon\nchecked: 2026-12-22"), "BCA");
  assert.equal(order("have: lemon\nchecked: 2026-12-29"), "BCA", "the same number of things: longest ago first");
  assert.equal(order("have: chickpeas, lemon\nchecked: 2026-12-21"), "ABC");
  assert.equal(order("have: chickpeas, lemon"), "ABC");
  assert.equal(order("have: chickpeas, lemon\nchecked: 2026-12-30"), "ABC");
  const [b] = kitchen(notes, `${cooked}have: chickpeas, lemon, flour\nchecked: 2026-12-29`).list.dated;
  assert.equal(usesText(b.uses), "Uses 2 things you have: chickpeas, lemon. Also needs 1 other.");
  assert.deepEqual(b.uses.at, ["chickpeas", "lemon", ""]);
  assert.equal(usesText({ used: ["lemon"], others: 0 }), "Uses 1 thing you have: lemon. Nothing else is on its list.");
  assert.match(usesText({ used: [], others: 4 }, false), /^Uses nothing you have at home\. It needs 4 things\. Some .* couldn't be read\.$/);
  for (const [checked, said] of [["", /No day/], ["2026-12-30", /still to come/], ["2026-12-21", /8 days ago.*isn't used/], ["2026-12-22", /^$/]]) assert.match(homeProblem(checked, TODAY), said);
  assert.deepEqual(parseSuggestions("have: 1,5 l stock, 2 , 200 g rice").have.map((x) => x.text), ["stock", "rice"], "a number is nothing to look for");
});

test("“Not now” lasts 7 days from its date, and a wrong one is said", () => {
  const away = (day, today = TODAY) => kitchen(plain, `not now: ${day} [[A]]`, today).names.away.length;
  assert.deepEqual([away("2026-12-29"), away("2026-12-23"), away("2026-12-22"), away("2026-12-30")], [1, 1, 0, 0]);
  assert.deepEqual([away("2026-12-28", "2027-01-03"), away("2026-12-28", "2027-01-04")], [1, 0]);
  const k = kitchen(plain, "not now: 2026-12-10 [[A]]\nnot-now: 2026-12-27 [[A]]\nnot now: 2026-12-31 [[B]]\nnot now: 2026-12-28 [[Gone]]\nnot now: [[C]]");
  assert.deepEqual([k.names.away, k.away.over, k.away.wrong.length], [["A"], 1, 3]);
  assert.equal(k.away.away.get("Recipes/A.md").until, "2027-01-03");
});

test("the block's options, comments, repeated lines and the ones that are wrong", () => {
  const read = parseSuggestions("# a comment\nfrom: /Recipes/\nfrom: Baking\n- only: #vegan, quick\nchecked: 2026-12-01\nchecked: 2026-12-02\nchecked: soon\nhello\nhave:\n");
  assert.deepEqual(read.from.map((x) => x.folder), ["Recipes", "Baking"]);
  assert.deepEqual(read.only, ["vegan", "quick"]);
  assert.equal(read.checked, "2026-12-01");
  assert.deepEqual(read.wrong.map((x) => x.line), [5, 6, 7]);
  assert.equal(parseSuggestions("checked: 2026-02-30").checked, "");
});

test("changes touch only their own lines, and keep each line end", () => {
  for (const eol of ["\n", "\r\n"]) {
    const text = ["# Food", "", "```recipe-suggestions", "from: Recipes", "cooked: 2026-12-01 [[A]]", "not now: 2026-12-10 [[B]]", "```", "", "After"].join(eol), source = text.split("\n").slice(3, 6).map((l) => l.trim()).join("\n");
    const change = (edit) => editPlan(text, 2, 6, source, edit, "recipe-suggestions");
    assert.equal(change((l) => withCooked(l, "2026-12-29", "[[B]]")), text.replace(`[[A]]${eol}`, `[[A]]${eol}cooked: 2026-12-29 [[B]]${eol}`));
    assert.equal(change((l) => withAway(l, "2026-12-29", "[[B]]", [2])), text.replace("2026-12-10", "2026-12-29"));
    assert.equal(change((l) => withHome(l, " chickpeas,  lemon, ", "2026-12-29")), text.replace("cooked:", `have: chickpeas, lemon${eol}checked: 2026-12-29${eol}cooked:`));
    assert.equal(editPlan(text, 2, 6, source, (l) => l), null, "another block's change isn't made here");
    assert.equal(editPlan(text, 2, 6, `${source}x`, (l) => l, "recipe-suggestions"), null, "a note that changed meanwhile");
  }
  assert.deepEqual(withHome(["have: a", "x", "checked: 2026-12-01", "have: b"], "c", "2026-12-29"), ["have: c", "checked: 2026-12-29", "x"]);
  assert.deepEqual(withHome(["from: R", "have: a", "checked: 2026-12-01"], " ", "2026-12-29"), ["from: R"]);
  assert.deepEqual(withFolder(["cooked: 2026-12-01 [[A]]"], "Recipes"), ["from: Recipes", "cooked: 2026-12-01 [[A]]"]);
  assert.deepEqual(withFolder(["from: Recipe", "only: x"], "Recipes", 0), ["from: Recipes", "only: x"]);
});

test("a long recipe full of signs is searched quickly", () => {
  for (const piece of ["<!--", "~~a ", "<a ", "[[a|", "](", "-\n", "Aa", "*a_", "花生", "free celer-free "]) {
    const started = performance.now();
    leaves("celery, soy sauce", note(["1 egg"], piece.repeat(180000 / piece.length)));
    assert.ok(performance.now() - started < 1500, piece);
  }
});

test("a thousand recipes and a long history are sorted quickly", () => {
  const items = Array.from({ length: 12 }, (_, i) => `${i + 1} thing${i} of some kind`);
  const recipes = Array.from({ length: 1000 }, (_, i) => ({ path: `Recipes/R${i}.md`, name: `R${i}`, recipe: readRecipe(note([...items, i % 7 ? "1 egg" : "1 stick celery"], "Words about it. ".repeat(40))) }));
  const source = [...Array.from({ length: 2000 }, (_, i) => `cooked: 2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")} [[R${i % 900}]]`), "avoid: celery, peanuts", "have: eggs", "checked: 2026-12-29"].join("\n");
  const start = performance.now(), read = parseSuggestions(source), history = readHistory(read.cooked, (t) => `Recipes/${t}.md`, TODAY);
  const list = suggest(recipes, { last: history.last, have: read.have, avoid: read.avoid });
  assert.deepEqual([list.left.length, list.dated.length + list.unknown.length], [143, 857]);
  const first = performance.now() - start;
  assert.ok(first < 4000, `${Math.round(first)} ms`);
  const again = performance.now();
  suggest(recipes, { last: history.last, have: read.have, avoid: read.avoid });
  assert.ok(performance.now() - again < 500, `drawn again: ${Math.round(performance.now() - again)} ms`);
});

test("hostile lines and recipes are read quickly", () => {
  const start = performance.now();
  for (const bad of ["[", "[[", "[[a]]", "[a](", "for 1 ", "2026-12-01 ", "a-", "- ", "`", "~~x", "free-", " and ", "'a", "\u0301", "<del>"]) {
    parseSuggestions(`${`cooked: 2026-12-01 ${bad.repeat(2000)}\n`.repeat(50)}avoid: ${bad.repeat(20000)}\nhave: ${bad.repeat(20000)}\n${bad.repeat(20000)}`);
    const recipe = readRecipe(note([bad.repeat(5000)], `${bad.repeat(300)}\n`.repeat(100)));
    suggest([{ path: "a.md", name: "a", recipe }], { last: new Map(), avoid: parseSuggestions("avoid: celery").avoid });
  }
  assert.ok(performance.now() - start < 8000, `${Math.round(performance.now() - start)} ms`);
  assert.equal(parseSuggestions("cooked: 2026-12-01 [[A]]\n".repeat(6000)).wrong.at(-1).text, "…");
});

test("words are compared without marks, and an apostrophe can be no gap", () => {
  assert.equal(wordsOf("Milk, 2 Eggs"), " milk 2 egg ", "most lines have one reading");
  assert.ok(wordsOf("Cow's *milk*, 2 Eggs").split("\n").includes(" cow milk 2 egg "));
  const free = wordsOf("nut-free, but almonds", true);
  assert.ok(!free.includes(" nut ") && free.includes(" almond "));
});

test("the starter vault's block and the guide's example read without a wrong line", () => {
  for (const [file, dir] of [["examples/personal-notes/Notes/What to cook.md", "examples/personal-notes"], ["example-vault/How To/Markdown and blocks.md", "example-vault"]]) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8"), blocks = [...text.matchAll(/^```recipe-suggestions\n([\s\S]*?)^```$/gm)];
    const read = parseSuggestions(blocks.at(-1)[1]);
    assert.deepEqual(read.wrong, []);
    const history = readHistory(read.cooked, (t) => { readFileSync(new URL(`../${dir}/Recipes/${t}.md`, import.meta.url)); return `Recipes/${t}.md`; }, TODAY);
    assert.ok(history.used > 1 && history.wrong === 0);
  }
});

test("the block's place in the note is known, but not inside a list", () => {
  const html = (text) => renderNote(createMarkdown(), text, { resolve: () => null, href: (p) => p, fromPath: "A.md", depth: 0 }).html;
  assert.match(html("a\n\n```recipe-suggestions\nfrom: R\n```\n"), /class="recipe-suggestions-block" data-start="2" data-close="4"/);
  assert.match(html("- a\n\n  ```recipe-suggestions\n  from: R\n  ```\n"), /data-start="-1"/);
});

/** The line that leaves a recipe out, or undefined when it's suggested; "?" when it couldn't be checked. */
const leaves = (avoid, text, name = "A") => { const { list } = kitchen({ [name]: text }, `avoid: ${avoid}`); return list.left[0]?.names[0].line ?? (list.unchecked.length ? "?" : undefined); };
const found = (avoid, line, text = note([line])) => assert.ok(![undefined, "?"].includes(leaves(avoid, text)), `avoid: ${avoid} finds “${line}”`);

test("an avoided word is found with a number or a sign joined to it", () => {
  for (const line of ["2eggs", "½egg", "eggs¹", "3x eggs", "egg2", "(egg)", "“eggs”", "egg/milk", "1.egg", "egg…", "egg—whole", "#egg", "@egg", "ｅｇｇｓ", "e\u200bgg", "e\u00adgg", "e&shy;ggs", "&#101;gg", "&#x65;gg"]) found("egg", line);
  found("e471", "a pinch of E471");
});

test("signs are gaps between words, and marks inside a word don't hide it: both readings are tried", () => {
  for (const line of ["contains_celery", "contains-celery", "containsCelery", "cel**ery** salt", "cel<b>ery</b>", "**cel**ery", "`cel`ery", "contains_cel**ery**", "cel-ery", "cel<!-- x -->ery", "salt|celery|oil", "[[Celery]]", "[cel](x)ery"]) {
    found("celery", line);
    found("celery", line, note(["1 leek"], `Words: ${line}.`));
  }
  found("celery", "a tag", note(["1 leek"], "", "tags: [soup, contains_celery]"));
  found("celery", "a tag", note(["1 leek"], "", "tags: [soup, containsCelery]"));
  for (const [avoid, line] of [["soy sauce", "2 tbsp soy-sauce"], ["soy-sauce", "2 tbsp soy sauce"], ["soy sauce", "2 tbsp soysauce"], ["soy sauce", "2 tbsp soy\u00a0sauce"], ["soy sauce", "2 tbsp soy&nbsp;sauce"], ["cheese", "1 pack mac'n'cheese"], ["avoine", "1 l lait d’avoine"], ["cow's milk", "1 l cows milk"], ["cows milk", "1 l cow’s milk"]]) found(avoid, line);
});

test("letters like ł, ø and ß are found both ways", () => {
  for (const [a, b] of [["masło", "maslo"], ["Weißbrot", "Weissbrot"], ["smør", "smor"], ["smør", "smoer"], ["đậu", "dau"], ["æbler", "aebler"], ["œuf", "oeuf"], ["fındık", "findik"], ["Nüsse", "Nuesse"], ["Nüsse", "Nusse"], ["jalapeño", "jalapeno"], ["FINDIK", "findik"], ["İncir", "incir"], ["Käse", "Kaese"], ["þorskur", "thorskur"]]) {
    found(a, `1 ${b}`);
    found(b, `1 ${a}`);
  }
  found("花生", "2勺花生酱");
  found("ถั่ว", "น้ำมันถั่วลิสง");
});

test("no line is cut before it's searched, and what is struck out in a short one is still gone", () => {
  const long = `${"Stir it well. ".repeat(100)}Then add the celery and serve.`;
  assert.match(leaves("celery", note(["1 egg"], long)), /add the celery/, "the shown piece has the word");
  assert.match(leaves("celery", note(["1 egg"], `~~${"old ".repeat(300)}~~ ${long}`)), /celery/);
  assert.match(leaves("celery", note([`1 egg ${"and more ".repeat(150)} with celery`])), /celery/);
  assert.equal(leaves("celery", note([`1 egg ${"and more ".repeat(150)}`])), "?", "an ingredient too long to read isn't fine");
  assert.equal(leaves("celery", note(["1 egg"], "Stir it well. ".repeat(100))), undefined, "a long step is read whole, so it's fine");
  assert.match(leaves("celery", note(["1 egg"], "<!-- has celery salt -->")), /celery/, "a hidden comment is shown, not passed over");
  assert.equal(leaves("celery", note(["1 egg", "~~1 stick celery~~"], "~~Add the celery.~~")), undefined);
});

test("the word before a “nut-free” is still found, and “nut free” without its hyphen is a nut", () => {
  for (const text of ["Contains celery, gluten-free.", "Contains celery, gluten free.", "Celery gluten-free", "Cut the celery free."]) assert.equal(leaves("celery", note(["1 egg"], text)) === undefined, false, text);
});

test("two blocks with other words keep their results side by side", () => {
  const one = { name: "Pie", recipe: readRecipe(note(["1 egg"])) }, a = { avoid: parseSuggestions("avoid: egg").avoid, have: [] }, b = { avoid: parseSuggestions("avoid: nut").avoid, have: [] };
  findIn(one, a); findIn(one, b);
  assert.deepEqual([isSearched(one, a), isSearched(one, b), findIn(one, a).names.length, findIn(one, b).names.length], [true, true, 1, 0]);
});

test("“free” makes a word fine only in “nut-free”", () => {
  for (const text of ["Fry the celery free of leaves.", "Celery, free from leaves.", "Cut the celery free from its root", "Lay the celery free on a tray.", "Leave the celery free\nof leaves.", "Celery-free of charge? Celery free of leaves."]) found("celery", text, note(["1 egg"], text));
  for (const text of ["A celery-free soup.", "(celery-free)"]) assert.equal(leaves("celery", note(["1 egg"], text)), undefined, text);
  found("sugar-free jelly", "a step", note(["1 egg"], "Add the sugar-free jelly."));
});

test("a phrase over two lines of one paragraph is found, but not over two items of a list", () => {
  assert.match(leaves("soy sauce", note(["1 egg"], "Season with a little soy\nsauce and serve.")), /soy sauce/);
  found("celery", "a word over two lines", note(["1 egg"], "Then add the cel-\nery and serve."));
  assert.equal(leaves("fish sauce", note(["1 fish", "sauce, any"])), undefined);
});

test("words to avoid are split at and, or, und, oder, i and lub too; what is struck out doesn't hide the next", () => {
  const words = (line) => parseSuggestions(`avoid: ${line}`).avoid.map((x) => x.text);
  assert.deepEqual(words("orzechy i seler lub mleko"), ["orzechy", "seler", "mleko"]);
  assert.deepEqual(words("Nüsse und Sellerie oder Milch"), ["Nüsse", "Sellerie", "Milch"]);
  assert.deepEqual(words("~~peanuts~~ celery"), ["celery"]);
  assert.deepEqual(words("no nuts, any fish"), ["nuts", "fish"]);
});

test("an avoided word in the part “Check against Preferences” doesn't leave a recipe out, but it's said", () => {
  const { list } = kitchen({ A: `${note(["1 l stock"])}\n## Check against Preferences\n\n- Celery is in most stock\n` }, "avoid: celery");
  assert.deepEqual(list.unknown[0].noted.map((x) => x.line), ["Celery is in most stock"]);
});

test("a cooking date that is struck out isn't used, and can be mended", () => {
  for (const line of ["cooked: 2026-12-01 ~~[[A]]~~", "cooked: ~~2026-12-01 [[A]]~~", "cooked: 2026-12-01 <del>[[A]]</del>"]) {
    const k = kitchen(plain, line);
    assert.match(k.history.entries[0].problem, /struck out/, line);
    assert.equal(kitchen(plain, changedEntry(line, k.history.entries[0], "2026-12-02", "[[A]]")).history.used, 1, line);
  }
  assert.equal(kitchen(plain, "cooked: 2026-12-01 [[A]] ~~with leeks~~").history.used, 1);
});

test("many long recipes are read in slices that leave the page time, and each result is kept", async () => {
  const { inSlices } = await import("../src/recipe-notes.js"), { findIn } = await import("../src/cooking-history.js");
  const long = note(["1 egg", "2 leeks"], `${"Stir it well and wait for a while. ".repeat(27)}\n\n`.repeat(195));
  assert.ok(long.length > 180000);
  const recipes = [], words = { avoid: parseSuggestions("avoid: celery, peanuts").avoid, have: [] }, started = performance.now();
  let last = performance.now(), longest = 0;
  const watch = setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 1);
  try { await new Promise((done) => inSlices(Array.from({ length: 100 }, (_, i) => i), (i) => { recipes[i] = readRecipe(long); findIn({ name: `R${i}`, recipe: recipes[i] }, words); }, done)); } finally { clearInterval(watch); }
  assert.ok(longest < 200, `the page waited ${Math.round(longest)} ms at most, of ${Math.round(performance.now() - started)}`);
  const again = performance.now();
  for (const [i, recipe] of recipes.entries()) findIn({ name: `R${i}`, recipe }, words);
  assert.ok(performance.now() - again < 20, "kept");
});

test("“the whole vault” looks everywhere, and words to avoid are written on one line", async () => {
  const { withAvoid } = await import("../src/cooking-history.js");
  assert.deepEqual(parseSuggestions("from: /").from, [{ line: 0, folder: "" }]);
  assert.deepEqual(withAvoid(["from: R", "avoid: a", "cooked: x", "avoid: b"], " celery,  nuts ,"), ["from: R", "avoid: celery, nuts", "cooked: x"]);
  assert.deepEqual(withAvoid(["from: R", "only: x", "cooked: x"], "celery"), ["from: R", "only: x", "avoid: celery", "cooked: x"]);
  assert.deepEqual(withAvoid(["from: R", "avoid: a"], " "), ["from: R"]);
});
