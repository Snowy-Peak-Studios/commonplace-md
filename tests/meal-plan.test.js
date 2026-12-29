import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { add, amountText, checklist, compare, divide, editPlan, frac, hasListBelow, itemText, listWarnings, mealAmountText, nearestName, numberText, pantryProblem, parseIngredient, parseMeal, parsePlan, plainText, readNumber, readRecipe,
  scaleOf, shoppingList, subtract, times, wholeNumber, withChecklist, withMeal, withOption } from "../src/recipes.js";

/** An ingredient in short: "200 g|flour", or "?" when it isn't clear. */
const read = (line) => { const x = parseIngredient(line); return x.clear ? `${amountText(x.amount, x.unit)}|${x.name}` : "?"; };
const recipe = (items, extra = "") => readRecipe(`# R\n\n${extra}\n\n## Ingredients\n\n${items.map((x) => `- ${x}`).join("\n")}\n`);
const meal = (name, said = "", day = 0) => ({ day, name, ...parseMeal(`[[${name}]]${said ? ` ${said}` : ""}`) });
/** A shopping list from [[ingredients, "for 4", yield line], …]. */
function shop(recipes, options = {}) {
  const planned = recipes.map(([items, said = "", makes = ""], i) => { const m = meal(`R${i + 1}`, said, i), r = recipe(items, makes); return { meal: m, recipe: r, ...scaleOf(m, r) }; });
  return shoppingList(planned, { ...options, have: (options.have ?? []).map((text, line) => ({ line, text, item: parseIngredient(text) })), same: (options.same ?? []).map((names) => ({ names })) });
}
const totals = (list) => list.lines.map((x) => Object.values(itemText(x, x.total)).join(" "));
const left = (list) => list.lines.map((x) => Object.values(itemText(x, x.left)).join(" "));

test("fractions are exact: three thirds are one, and tenths add up", () => {
  const third = frac(1, 3);
  assert.deepEqual(add(add(third, third), third), frac(1));
  assert.deepEqual(add(frac(1, 10), frac(2, 10)), frac(3, 10));
  assert.deepEqual(subtract(frac(3, 4), frac(3, 4)), frac(0));
  assert.deepEqual(divide(times(frac(2, 7), frac(3)), frac(3)), frac(2, 7));
  assert.equal(compare(frac(2, 4), frac(1, 2)), 0);
  assert.equal(compare(frac(1, 3), frac(1, 2)), -1);
});

test("numbers are written as people write them", () => {
  for (const [n, d, said] of [[3, 2, "1½"], [1, 3, "⅓"], [4, 1, "4"], [3, 16, "3/16"], [19, 16, "1 3/16"], [0, 1, "0"]]) assert.equal(numberText(frac(n, d)), said);
  assert.equal(numberText(frac(5, 4), true), "1.25");
  assert.equal(numberText(frac(1, 3), true), "⅓");
  assert.equal(numberText(frac(1001, 1000), true), "1.001");
  assert.equal(read("1234.5 g flour"), "1.2345 kg|flour");
  assert.equal(numberText(frac(10007, 5003)), "about 2", "a fraction nobody can use is a rounded number that says so");
});

test("one clear number is read, however it is written", () => {
  for (const [text, n, d] of [["2", 2, 1], ["½", 1, 2], ["1½", 3, 2], ["1 ½", 3, 2], ["1 1/2", 3, 2], ["1/3", 1, 3], ["0.5", 1, 2], ["0,5", 1, 2], ["1,5", 3, 2], ["0.125", 1, 8], ["0,250", 1, 4], ["1.75", 7, 4],
    ["half", 1, 2], ["half a", 1, 2], ["a half", 1, 2], ["a quarter of a", 1, 4], ["one third", 1, 3], ["three", 3, 1], ["Two", 2, 1]]) {
    const got = readNumber(`${text} lemon`);
    assert.ok(got, text);
    assert.deepEqual(got.value, frac(n, d), text);
    assert.equal(got.rest.trim(), "lemon", text);
  }
});

test("a number that can be read in two ways isn't read", () => {
  for (const text of ["1,000", "1.000", "2.500", "1,234.5", "11/2", "3/0", "0", "007", "1/2/3", "1.2.3", "1234567", "a lemon", "-2", "half and half", "half-fat milk", "half fat milk", "one-pot"]) assert.equal(readNumber(text), null, text);
  assert.equal(wholeNumber("4 people"), null);
  assert.equal(wholeNumber("0"), null);
  assert.equal(wholeNumber("5000"), null);
  assert.deepEqual(wholeNumber(" 1½ "), frac(3, 2));
});

test("a clear ingredient is an amount, a unit and the words after it", () => {
  for (const [line, said] of [
    ["200 g flour", "200 g|flour"], ["200g flour", "200 g|flour"], ["0.2 kg flour", "200 g|flour"], ["1.5 kg potatoes", "1.5 kg|potatoes"], ["1,5 l stock", "1.5 l|stock"], ["250 millilitres milk", "250 ml|milk"],
    ["2 tablespoons plain yoghurt", "2 tbsp|plain yoghurt"], ["1 tbsp. olive oil", "1 tbsp|olive oil"], ["1½ tsp salt", "1½ tsp|salt"], ["2 Cups of rolled oats", "2 cups|rolled oats"], ["half a cup milk", "½ cup|milk"],
    ["1 tin of chickpeas, rinsed and drained", "1 tin|chickpeas, rinsed and drained"], ["2 cloves garlic", "2 cloves|garlic"], ["2 cloves", "2|cloves"], ["2 cloves, crushed", "2|cloves, crushed"],
    ["1 onion, chopped", "1|onion, chopped"], ["half a lemon", "½|lemon"], ["two eggs", "2|eggs"], ["**200 g** [[Flour|white flour]]", "200 g|white flour"], ["2 tbsp extra virgin olive oil", "2 tbsp|extra virgin olive oil"],
    ["100 ml half-fat milk", "100 ml|half-fat milk"], ["3 łyżki mąki", "3|łyżki mąki"], ["1 fl oz rum", "1 fl oz|rum"],
  ]) assert.equal(read(line), said, line);
});

test("anything that isn't clearly one amount stays exactly as written", () => {
  for (const line of ["a pinch of salt", "Salt to taste", "2 eggs or to taste", "1-2 onions", "1–2 onions", "1 to 2 onions", "2 or 3 carrots", "1,000 g flour", "1.000 g flour", "2 x 400 g tins tomatoes", "2 × 400 g tins", "2x tins tomatoes",
    "2 tins (400 g) tomatoes", "400 g tin tomatoes", "1 tbsp plus 1 tsp oil", "200 g flour, plus extra", "1 tsp each cumin and coriander", "1 onion/leek", "2 leeks & a carrot", "about 200 g rice", "200 g/7 oz butter", "~3 apples", "3 apples?",
    "200 g", "2", "200 g (sifted) 00 flour", "half a dozen eggs", "1-inch piece ginger", "an onion", "salt", "2 tbsp butter, optional", "2 slices per person", "1 lemon, half juiced", "5% milk", "½-1 cup milk"]) {
    const got = parseIngredient(line);
    assert.equal(got.clear, false, line);
    assert.equal(got.raw, line);
    assert.ok(got.why, line);
  }
  assert.equal(parseIngredient(`1 ${"very ".repeat(100)}long line`).clear, false);
});

test("the same words in the same unit are added up; g with kg and ml with l", () => {
  assert.deepEqual(totals(shop([[["200 g rice", "300 ml milk"]], [["1 kg Rice", "0.7 l milk."]]])), ["1 l milk", "1.2 kg rice"]);
  assert.deepEqual(totals(shop([[["1/3 cup oats"]], [["1/3 cup oats"]], [["⅓ cup oats"]]])), ["1 cup oats"]);
  assert.deepEqual(totals(shop([[["1 tin chickpeas"]], [["2 tins of chickpeas"]]])), ["3 tins chickpeas"]);
  assert.deepEqual(totals(shop([[["1 onion"]], [["2 onions"]]])), ["3 onions"], "counted things may be one or many");
  assert.deepEqual(totals(shop([[["1 tomato", "1 berry"]], [["2 tomatoes", "3 berries"]]])), ["4 berries", "3 tomatoes"]);
  assert.deepEqual(totals(shop([[["1 apple"], "x3"]])), ["3 × apple"], "no plural is made up");
});

test("other units, other words and other ways to prepare it are never added silently", () => {
  assert.deepEqual(totals(shop([[["1 cup oats", "1 tsp sugar", "1 tbsp honey"]], [["100 g oats", "1 tbsp sugar", "1 cup honey"]]])).length, 6);
  const list = shop([[["1 onion"]], [["1 onion, chopped"]], [["1 onion (red)"]], [["1 red onion"]]]);
  assert.deepEqual(totals(list), ["1 onion", "1 onion (red)", "1 onion, chopped", "1 red onion"]);
  assert.deepEqual(list.lines[0].near.map((x) => x.name), ["onion (red)", "onion, chopped"], "each line names the ones it wasn't added to");
  assert.deepEqual(totals(shop([[["200 g flour"]], [["2 flour"]]])).length, 2, "a weight and a count");
  assert.deepEqual(totals(shop([[["1 tin beans"]], [["1 can beans"]]])).length, 2);
});

test("a same: line joins names, over several lines too, but never units", () => {
  const same = [["scallion", "spring onion"], ["green onions", "Spring onion"]];
  assert.deepEqual(totals(shop([[["2 scallions"]], [["1 spring onion"]], [["3 green onions"]]], { same })), ["6 × scallion"]);
  assert.deepEqual(totals(shop([[["1 cup oats"]], [["100 g rolled oats"]]], { same: [["oats", "rolled oats"]] })).length, 2);
  assert.deepEqual(totals(shop([[["1 onion"]], [["1 onion, chopped"]]], { same: [["onion", "onion, chopped"]] })), ["2 × onion"]);
  assert.deepEqual(totals(shop([[["1 red pear"]], [["1 soft pear"]], [["1 ripe pear"]]], { same: [["red pear", "soft pear"], ["ripe pear", "good pear"], ["good pear", "red pear"]] })).length, 1);
});

test("unclear lines stay apart, as written, also when the recipe is made twice", () => {
  const list = shop([[["a pinch of salt", "1–2 onions", "1 onion"], "x2"], [["a pinch of salt"]]]);
  assert.deepEqual(list.unclear.map((x) => x.item.raw), ["a pinch of salt", "1–2 onions", "a pinch of salt"]);
  assert.deepEqual(totals(list), ["2 × onion"]);
  assert.match(checklist(list)[1], /^- \[ \] a pinch of salt \(check: R1, recipe ×2\)$/);
});

test("for N fits a recipe only when what it makes is one clear number of people, or of what is asked for; x2 always works", () => {
  const by = (said, makes) => { const r = recipe(["1 egg"], makes), s = scaleOf(meal("R", said), r); return s.why ? "as written" : numberText(s.by); };
  assert.equal(by("for 4", "Serves two."), "2");
  assert.equal(by("for 4", "Makes 2 portions of soup"), "2");
  assert.equal(by("for 4 bowls", "Makes two bowls."), "2");
  assert.equal(by("for 1 jar", "Makes two breakfast jars"), "½");
  assert.equal(by("for 2 loaves", "Makes 1 loaf"), "2");
  for (const [said, makes] of [["for 4", "Makes 1 loaf"], ["for 4", "Makes two bowls."], ["for 4", "Makes 12"], ["for 4 bowls", "Serves 2"], ["for 4 jars", "Makes 2 bowls"]]) assert.equal(by(said, makes), "as written", `${said}, ${makes}`);
  assert.match(scaleOf(meal("R", "for 4"), recipe(["1 egg"], "Makes 1 loaf.")).why, /“Makes 1 loaf”, which doesn't count people.*“for 4 loaf”.*“x2”/);
  assert.equal(by("for 3 people", "Serves 4"), "¾");
  assert.equal(by("for 1½", "**Serves:** 3"), "½");
  for (const makes of ["", "Serves 4–6", "Serves 4 to 6", "Makes 1 dozen", "Makes 500 g of jam", "Makes about 4", "Makes 1,000", "Serves a crowd", "Serves 4+", "Makes 1 loaf, 8 slices"]) {
    assert.equal(by("for 4", makes), "as written", makes);
    assert.equal(by("x2", makes), "2", makes);
  }
  assert.equal(by("", "Serves 4–6"), "1");
  const list = shop([[["100 g rice"], "for 4", "Serves 4–6"]]);
  assert.deepEqual(totals(list), ["100 g rice"]);
  assert.equal(list.lines[0].check, true);
  assert.match(list.lines[0].parts[0].why, /“Serves 4–6”, which isn't one clear number/);
  assert.deepEqual(totals(shop([[["1 cup milk"], "for 1", "Serves 3"], [["1 cup milk"], "for 2", "Serves 3"]])), ["1 cup milk"]);
});

test("what a recipe makes comes from its properties first, and two different numbers aren't one", () => {
  const makes = (front, body = "") => { const { text, number } = readRecipe(`---\n${front}\n---\n# R\n${body}\n`).yield; return [text, number && numberText(number)]; };
  assert.deepEqual(makes("yield: 4 bowls", "Serves 2"), ["4 bowls", "4"]);
  assert.deepEqual(makes("Servings: 4"), ["4", "4"]);
  assert.deepEqual(makes("yield: 12 cookies\nservings: 4"), ["12 cookies · 4", null]);
  assert.deepEqual(makes("yield: 1 loaf (8 slices)"), ["1 loaf (8 slices)", null]);
  assert.deepEqual(makes("yield: 20 cm tart"), ["20 cm tart", null]);
  assert.deepEqual(makes("yield: { a: 1 }"), ["", null]);
  assert.deepEqual(makes("tags: [x]", "Makes a lovely gift.\n\nServes 6."), ["Serves 6.", "6"]);
  assert.deepEqual(makes("tags: [x]", "Makes 12.\n\nServes 6."), ["Makes 12. · Serves 6.", null]);
});

test("only pantry amounts with a checked date in the week before or that week come off, never below zero", () => {
  const list = shop([[["300 g oats", "1 tin beans", "2 eggs"]]], { have: ["0.2 kg oats", "5 eggs", "1 cup oats", "some beans", "1 can beans"] });
  assert.deepEqual(left(list), ["1 tin beans", "0 eggs", "100 g oats"]);
  assert.deepEqual(totals(list), ["1 tin beans", "2 eggs", "300 g oats"]);
  assert.deepEqual(list.pantry.map((x) => x.taken), ["200 g", "2", null, null, null]);
  assert.match(list.pantry[1].why, /needs no more/);
  assert.match(list.pantry[3].why, /no clear amount/);
  assert.deepEqual(left(shop([[["300 g oats"]]], { have: ["200 g oats", "200 g oats"] })), ["0 g oats"], "two lines of one thing");
  assert.deepEqual(left(shop([[["300 g oats"]]], { have: ["200 g oats"], usable: false })), ["300 g oats"]);
  assert.deepEqual(checklist(list), ["- [ ] 1 tin beans", "- [x] 2 eggs (2 needed, 2 at home)", "- [ ] 100 g oats (300 g needed, 200 g at home)"]);
});

test("the pantry's date must be real, not to come, and from this week or the one before", () => {
  const week = "2026-12-07";
  for (const [checked, fine] of [["2026-11-29", false], ["2026-11-30", true], ["2026-12-07", true], ["2026-12-13", true], ["2026-12-14", false], ["", false]]) assert.equal(pantryProblem(checked, week, "2026-12-31") === "", fine, checked);
  assert.match(pantryProblem("2026-12-08", week, "2026-12-07"), /still to come/);
});

test("ingredients are the list under Ingredients, with its small headings as groups", () => {
  const r = readRecipe("---\nreview: needs-review\n---\n# Pie\n\n- Vegan\n\n## 🥕 Ingredients\n\n### Dough\n\n- [ ] 200 g flour\n- 1 egg\n\n### Filling\n\n* 2 apples,\n  peeled\n+ For the glaze:\n  - 1 tbsp honey\n\n## Method\n\n1. Mix 2 things.\n\n## Check against Preferences\n\n- Has egg\n- <b>Nuts</b>: none\n\n## Notes\n\n- 3 notes\n");
  assert.deepEqual(r.items.map((x) => [x.group, x.raw, x.clear]), [["Dough", "200 g flour", true], ["Dough", "1 egg", true], ["Filling", "2 apples, peeled", true], ["For the glaze", "1 tbsp honey", true]]);
  assert.equal(r.review, "needs-review");
  assert.deepEqual(r.preferences, ["Has egg", "<b>Nuts</b>: none"], "HTML stays letters");
  assert.equal(r.notes.length, 1);
  assert.match(r.notes[0], /“Notes” isn't read: “3 notes”/);
});

test("without that heading it's the first bulleted list before the steps", () => {
  assert.deepEqual(readRecipe("# A\n\nMakes two.\n\n- 1 cup oats\n- 1 apple\n\n1. Mix.\n\n- 5 notes\n").items.map((x) => x.raw), ["1 cup oats", "1 apple"]);
  const two = readRecipe("# A\n\n- 1 cup oats\n\nSauce\n\n- 1 apple\n\n1. Mix.\n");
  assert.equal(two.items.length, 1);
  assert.match(two.notes[0], /more than one list/);
  assert.match(readRecipe("# A\n\n- just a list\n").notes[0], /No list of ingredients found/);
  assert.equal(readRecipe("# A\n\n**Ingredients**\n\n- 1 egg\n\n**Sauce**\n\n- 2 plums\n\n**Method**\n\n- 3 minutes of rest\n").items.length, 2, "bold lines are headings too");
});

test("messy recipes: what isn't read is said", () => {
  const under = (body) => readRecipe(`# A\n\n## Ingredients\n\n${body}\n`);
  assert.match(under("- 1 egg\n\nSalt and pepper.").notes[0], /isn't counted: “Salt and pepper\.”/);
  assert.match(under("| a | b |\n| --- | --- |").notes[0], /No list/);
  const nested = under("- 200 g rice\n  - 300 g noodles instead");
  assert.deepEqual(nested.items.map((x) => x.clear), [true, false]);
  assert.match(nested.items[1].why, /under “200 g rice”/);
  assert.equal(under("```\n- 1 egg\n```\n<!-- - 2 eggs -->\n- 3 eggs").items.length, 1);
  assert.equal(readRecipe("## Ingredients\r\n\r\n- 1 egg\r\n- 2 plums\r\n").items[1].name, "plums");
  assert.match(readRecipe("x".repeat(300000)).notes[0], /too long/);
  const many = under(Array.from({ length: 900 }, (_, i) => `- ${i + 1} g thing${i}`).join("\n"));
  assert.equal(many.items.length, 200);
  assert.match(many.notes[0], /first 200/);
  assert.deepEqual(readRecipe("---\n: [bad\n---\n## Ingredients\n- 1 egg").items.length, 1);
  assert.equal(readRecipe("# Soups\n\n## Leek soup\n\nServes 2\n\n### Ingredients\n- 2 leeks\n\n## Pea soup\n\n### Ingredients\n- 1 cup peas\n", "pea soup").items[0].name, "peas");
  assert.equal(readRecipe("# A\n", "Nowhere"), null);
});

test("a huge or hostile line is read quickly", () => {
  const from = Date.now();
  for (const bad of ["*".repeat(100000), `- ${"_a ".repeat(40000)}`, `# ${" ".repeat(100000)}x`, `- 1 ${"( ".repeat(50000)}`, "[".repeat(100000), "%%".repeat(50001), `- 1 ${"a, ".repeat(300)}`.repeat(200)]) {
    readRecipe(`## Ingredients\n${bad}\n1. x`);
    parsePlan(bad);
  }
  assert.ok(Date.now() - from < 3000, `${Date.now() - from} ms`);
});

test("the block's lines: week, meals, pantry, same, and the ones that are wrong", () => {
  const plan = parsePlan("week: 2026-12-09\nMon: [[Lemon bowls]] for 4\n- tuesday: Dinner: [Soup](../Recipes/Leek%20soup.md) x1½\nWed: Leftovers for 2\nThu:\nhave: 200 g oats\nchecked: 2026-12-06\nsame: scallion = spring onion\n\n# a comment\nMno: x\nweek: 2026-12-14\nsame: one\n");
  assert.equal(plan.week, "2026-12-07", "any day of the week will do");
  assert.deepEqual(plan.meals.map((m) => [m.line, m.day, m.label, m.target, m.name, m.text]), [[1, 0, "", "Lemon bowls", "Lemon bowls", ""], [2, 1, "Dinner", "Recipes/Leek soup.md", "Soup", ""], [3, 2, "", "", "", "Leftovers for 2"]]);
  assert.deepEqual([plan.meals[0].servings, plan.meals[1].multiply], [frac(4), frac(3, 2)]);
  assert.equal(plan.have[0].item.name, "oats");
  assert.equal(plan.checked, "2026-12-06");
  assert.deepEqual(plan.wrong.map((x) => x.line), [10, 11, 12]);
  assert.match(parsePlan("week: 2026-02-30").wrong[0].why, /2026-12-07/);
  assert.deepEqual(parsePlan(""), { week: "", meals: [], have: [], checked: "", same: [], wrong: [] });
  assert.equal(parsePlan("Mon: [[A]]\n".repeat(150)).meals.length, 100);
});

test("a meal's amount that isn't understood says so, and nothing is guessed", () => {
  for (const said of ["for a few", "for 2-3", "x", "twice", "for 0", "for 4 or so"]) { const m = meal("A", said); assert.ok(m.why && !m.servings && !m.multiply, said); }
  assert.match(meal("A", "and [[B]]").why, /line of its own/);
  assert.deepEqual(parseMeal("[[Soups#Leek|Leek soup]] ×2").multiply, frac(2));
  assert.equal(parseMeal("[[Soups#Leek|Leek soup]]").heading, "Leek");
  assert.equal(parseMeal("[C](<A%23b.md#Leek>)").target, "A#b.md");
});

test("changes touch only the block's own lines, and keep each line end", () => {
  for (const eol of ["\n", "\r\n"]) {
    const note = ["# Week", "", "```meal-plan", "week: 2026-12-07", "Tue: [[B]]", "have: 1 egg", "```", "", "After"].join(eol);
    const source = "week: 2026-12-07\nTue: [[B]]\nhave: 1 egg";
    const change = (fn) => editPlan(note, 2, 6, source, fn);
    assert.equal(change((l) => withMeal(l, 0, "[[A]] for 4")), note.replace("Tue:", `Mon: [[A]] for 4${eol}Tue:`));
    assert.equal(change((l) => withMeal(l, 5, "Soup\n```")), note.replace(`[[B]]${eol}`, `[[B]]${eol}Sat: Soup \`\`\`${eol}`), "a typed line stays one line");
    assert.equal(change((l) => withOption(l, "week", "2026-12-14")), note.replace("12-07", "12-14"));
    assert.equal(change((l) => withOption(l, "checked", "2026-12-06")), note.replace(`1 egg${eol}`, `1 egg${eol}checked: 2026-12-06${eol}`));
    assert.equal(change((l) => l), note);
    assert.equal(editPlan(note, 2, 6, "other", (l) => l), null, "a block changed meanwhile is left alone");
    assert.equal(editPlan(note, 0, 6, source, (l) => l), null);
  }
  assert.equal(editPlan("```meal-plan\n```", 0, 1, "", (l) => withMeal(l, 0, "A")), "```meal-plan\nMon: A\n```", "an empty block");
  assert.equal(editPlan("```meal-plan\nMon: A", 0, 1, "", (l) => l), null, "a block with no end");
});

test("the list goes under the block, and a list that is there stays", () => {
  const source = "Mon: [[A]]", block = "```meal-plan\nMon: [[A]]\n```";
  const write = (text, items = ["- [ ] 1 egg"]) => withChecklist(text, 0, 2, source, "2026-12-07", items);
  const once = `${block}\n\n**Shopping list, 2026-12-07 to 2026-12-13**\n\n- [ ] 1 egg\n`;
  assert.equal(write(block), once);
  assert.equal(write(`${block}\nText`), `${once}\nText`);
  assert.equal(write(`${block}\n\nText`), `${once}\nText`);
  const twice = write(once, ["- [ ] 2 eggs"]);
  assert.ok(twice.endsWith(once.slice(block.length)), "the first list is still there, whole");
  assert.ok(twice.indexOf("2 eggs") < twice.indexOf("1 egg\n"));
  assert.match(write(`${block}\n\n- [ ] mine\n`), /1 egg\n\nEarlier list:\n\n- \[ \] mine\n$/);
  assert.equal(write(block.replace(/\n/g, "\r\n") + "\r\n\r\nText\r\n"), once.replace(/\n/g, "\r\n") + "\r\nText\r\n");
  assert.equal(withChecklist(block, 0, 2, "Mon: [[B]]", "2026-12-07", []), null);
  assert.deepEqual([block, `${block}\n\nText`, once, `${block}\n\n- [ ] mine`].map((t) => hasListBelow(t, 2)), [false, false, true, true]);
});

test("a recipe's words can't become Markdown, HTML, a link or a mention in the list", () => {
  const list = shop([[["1 <img src=x> [[Secret]] @someone #tag `x`", "a **bold** pinch of *salt* ![x](y)"]]]);
  const lines = checklist(list, [{ name: "<b>Old</b>", text: "its ingredients aren't in this list" }]);
  assert.equal(lines[0], "- [ ] 1 \\<img src=x\\> Secret \\@someone \\#tag x");
  assert.equal(lines[1], "- [ ] a bold pinch of salt x (check: R1)");
  assert.equal(lines[2], "- [ ] Check \\<b\\>Old\\</b\\>: its ingredients aren't in this list");
  const web = checklist(shop([[["1 egg https://evil.example/x www.evil.example a@b.example"]]]))[0];
  assert.doesNotMatch(web, /https?:\/\/|(?<!\\)[.@]/, "a bare web address is no link");
  assert.equal(plainText("**a** _b_ `c` [d](e) [[f|g]] snake_case 2*3*4"), "a b c d g snake_case 2*3*4");
});

test("the starter vault's own recipes add up", () => {
  const file = (name) => readFileSync(new URL(`../examples/personal-notes/${name}`, import.meta.url), "utf8");
  const plan = parsePlan(/```meal-plan\n([\s\S]*?)```/.exec(file("Notes/This week's meals.md"))[1]);
  assert.deepEqual(plan.wrong, []);
  const planned = plan.meals.filter((m) => m.link).map((m) => { const r = readRecipe(file(`Recipes/${m.target}.md`)); return { meal: m, recipe: r, ...scaleOf(m, r) }; });
  assert.ok(planned.every((x) => !x.why && !x.recipe.notes.length));
  const list = shoppingList(planned, plan);
  assert.ok(totals(list).includes("2 cups rolled oats"), totals(list).join(", "));
  assert.ok(list.unclear.some((x) => x.item.raw === "A pinch of cinnamon"));
});

test("a lone T or t is never read: it may be a tablespoon or a teaspoon", () => {
  const list = shop([[["2 T sugar"]], [["1 t sugar", "3 tsp sugar"]]], { have: ["3 t sugar"] });
  assert.deepEqual(totals(list), ["3 tsp sugar"]);
  assert.deepEqual(list.unclear.map((x) => x.item.raw), ["2 T sugar", "1 t sugar"]);
  assert.match(list.unclear[0].item.why, /teaspoon or a tablespoon/);
  assert.deepEqual(left(list), ["3 tsp sugar"]);
  assert.equal(list.pantry[0].taken, null);
});

test("ingredients beside the Ingredients heading are read when that's sure, and named when it isn't", () => {
  const got = (text) => { const r = readRecipe(text); return [r.items.map((x) => `${x.group}|${x.raw}`), r.notes]; };
  const body = "# Pie\n\n## Ingredients\n\n- 200 g flour\n\n";
  assert.deepEqual(got(`${body}## For the sauce\n\n- 200 ml cream\n- salt\n\n## Method\n\n1. Mix.\n`), [["|200 g flour", "For the sauce|200 ml cream", "For the sauce|salt"], []]);
  assert.deepEqual(got(`${body}## Method\n\n1. Mix.\n\n## Sauce ingredients\n\n- 1 egg\n`)[0], ["|200 g flour", "Sauce ingredients|1 egg"], "the word itself is sure, also after the steps");
  for (const [title, rest] of [["For the sauce", "## Method\n\n1. Mix.\n\n## For the sauce\n\n- 100 g sugar\n"], ["Extras", "## Extras\n\n- salt\n- pepper\n\n## Method\n\n1. Mix.\n"]]) {
    const [items, notes] = got(body + rest);
    assert.deepEqual(items, ["|200 g flour"]);
    assert.match(notes[0], new RegExp(`“${title}” isn't read`));
  }
  const [items, said] = got(`${body}## Method\n\n- Chop 2 onions.\n- Bake 20 minutes.\n\n## Notes\n\n- 2 eggs work too\n`);
  assert.deepEqual([items, said.length], [["|200 g flour"], 1], "steps and notes aren't ingredients");
  assert.match(said[0], /“Notes” isn't read: “2 eggs work too”/, "but a note that names an amount is mentioned");
  assert.deepEqual(got("## Ingredients\n\n> - 1 egg\n>   - 2 plums\n\n---\n\n- 3 figs\n")[0], ["|1 egg", "|2 plums", "|3 figs"], "a list in a quote is a list");
});

test("a small list under “Sauce:” is its group, all of it", () => {
  const r = readRecipe("## Ingredients\n\n- Sauce:\n  - 1 egg\n  - 2 plums\n  - 3 figs\n- 200 g rice\n");
  assert.deepEqual(r.items.map((x) => [x.group, x.raw, x.clear]), [["Sauce", "1 egg", true], ["Sauce", "2 plums", true], ["Sauce", "3 figs", true], ["", "200 g rice", true]]);
});

test("what is struck out is gone", () => {
  assert.equal(read("~~2~~3 eggs"), "3|eggs");
  assert.deepEqual(totals(shop([[["~~200 g butter~~", "<del>1 egg</del>", "150 g margarine ~~or butter~~"]]])), ["150 g margarine"]);
  assert.equal(shop([[["~~200 g butter~~"]]]).unclear.length, 0);
});

test("a number that belongs to a name, a size or a time isn't an amount", () => {
  for (const line of ["Five spice powder", "7 grain bread", "1 pound cake", "2 L eggs", "2 M eggs", "400 g large tin tomatoes", "3 minutes of rest", "2 inch piece ginger", "2nd onion", "2 dozen eggs", "1 lub dwa jajka", "1 cup and a bit milk"]) assert.equal(read(line), "?", line);
  assert.equal(read("2 L milk"), "2 l|milk");
  assert.equal(read("½ a lemon"), "½|lemon");
});

test("a meal's amount may stand before its link, and what isn't understood is said", () => {
  for (const [text, said] of [["2x [[R]]", "×2"], ["x2 [[R]]", "×2"], ["for 8 [[R]]", "for 8"], ["Dinner: 1½ x [[R]]", "×1½"], ["[[R]] 2x", "×2"], ["[[R]] for 4 jars", "for 4 jars"], ["[[R]] (for 4)", "for 4"]]) {
    const m = parseMeal(text);
    assert.deepEqual([mealAmountText(m), m.why, m.name], [said, "", "R"], text);
  }
  assert.equal(parseMeal("Dinner: 2x [[R]]").label, "Dinner");
  for (const text of ["2x [[R]] for 4", "for a few [[R]]", "double [[R]]", "2 [[R]]"]) { const m = parseMeal(text); assert.ok(m.why && !m.servings && !m.multiply, text); }
  assert.equal(parseMeal("Day 2: [[R]]").why, "", "a label may have a number");
});

test("the written list says everything the page warns about", () => {
  const r = readRecipe("# A\n\nServes 4–6\n\n## Ingredients\n\nSome oil.\n\n- 100 g rice\n\n## Method\n\n1. x\n\n## For the sauce\n\n- 1 egg\n"), m = meal("A", "for 4");
  const planned = [{ meal: m, recipe: r, ...scaleOf(m, r) }, { meal: meal("Old pie"), missing: "No note is called “Old pie”.", by: frac(1) }];
  const warnings = listWarnings(planned, [{ line: 3, text: "Mno: x", why: "Not a line of a plan." }]);
  assert.equal(warnings.length, 5);
  const lines = checklist(shoppingList(planned, { have: [], same: [], usable: true }), warnings);
  for (const said of [/^- \[ \] 100 g rice \(check the amount\)$/, /Check A: .*Some oil/, /Check A: .*For the sauce/, /Check A: .*4–6/, /Check Old pie: Its ingredients aren't in this list/, /Mno: x/]) assert.ok(lines.some((x) => said.test(x)), `${said}\n${lines.join("\n")}`);
});

test("a mistyped name finds the one it's close to, and other words find none", () => {
  const names = ["Bean chilli", "Lemon bowls", "Sauces/Pesto"];
  assert.equal(nearestName("Been chili", names), "Bean chilli");
  assert.equal(nearestName("pessto", names), "Sauces/Pesto");
  for (const words of ["Leftovers", "Pizza out", "be", ""]) assert.equal(nearestName(words, names), "", words);
});

test("very many different fractions add up quickly", () => {
  const from = Date.now(), primes = Array.from({ length: 9000 }, (_, i) => i + 2).filter((n) => { for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; });
  const recipes = Array.from({ length: 6 }, (_, i) => [primes.slice(i * 200, i * 200 + 200).map((p) => `1/${p} cup oats`)]);
  shop(recipes);
  assert.ok(Date.now() - from < 1000, `${Date.now() - from} ms`);
});

test("no ingredient goes missing without a word: numbered lists, text and tables, and parts after the steps", () => {
  const raw = (text) => readRecipe(text).items.map((x) => x.raw), notes = (text) => readRecipe(text).notes.join("\n");
  for (const head of ["**Ingredients**", "Ingredients:", "## Ingredients"]) {
    assert.deepEqual(raw(`${head}\n\n1. 200 g flour\n2. Salt\n3. 2 eggs\n4. 100 g butter\n`), ["200 g flour", "Salt", "2 eggs", "100 g butter"], head);
  }
  assert.deepEqual(raw("**Ingredients**\n\n- 200 g flour\n- salt\n\n1. Mix.\n2. Bake for 20 minutes.\n"), ["200 g flour", "salt"], "steps with no heading still begin there");
  assert.match(notes("**Ingredients**\n\n- 200 g flour\n\n1. Salt\n2. Pepper\n3. 2 eggs\n"), /2 eggs/, "a numbered list that isn't surely one or the other is named");
  assert.deepEqual(raw("**Ingredients**\n\n1. 200 g flour\n2. Salt\n3. Pepper\n4. Oil\n\nMethod:\n1. Mix.\n"), ["200 g flour", "Salt", "Pepper", "Oil"], "the first list is the ingredients");
  assert.deepEqual(raw("**Ingredients**\n\nflour and eggs\n\n1. Mix.\n2. Bake.\n"), [], "but steps after some text aren't");
  const body = "## Ingredients\n\n- 200 g flour\n\n", method = "## Method\n\n1. Mix.\n\n";
  for (const [text, named] of [
    [`${body}## For the sauce\n\n200 ml cream, 1 egg\n\n${method}`, /For the sauce.*200 ml cream/],
    [`${body}## For the sauce\n\n| Amount | What |\n| --- | --- |\n| 200 ml | cream |\n\n${method}`, /For the sauce/],
    [`${body}${method}## To serve\n\n- Crusty bread\n`, /To serve.*Crusty bread/],
    [`${body}${method}## For the sauce\n\n1. 200 ml cream\n2. 1 egg\n`, /For the sauce.*200 ml cream/],
    [`${body}${method}## To serve\n\nCrusty bread\n`, /To serve.*Crusty bread/],
    [`${body}${method}## Notes\n\n- 50 g butter for the tin\n`, /Notes.*50 g butter/],
  ]) assert.match(notes(text), named, text);
  for (const quiet of [
    `${body}${method}## To serve\n\nPut it in bowls and serve hot.\n`,
    `${body}${method}## For the sauce\n\n1. Melt the butter.\n2. Stir.\n`,
    `${body}${method}## Notes\n\n- Keeps 2 days in the fridge.\n- 2 days in the fridge\n- Nice with rice.\n`,
    `${body}${method}## Nutrition\n\n- 5 g fat\n\n## Equipment\n\n- 1 large pan\n`,
  ]) assert.equal(notes(quiet), "", quiet);
  assert.deepEqual(raw("## Ingredients\n\n- ~~200 g butter,\n  soft~~\n- 1 egg\n"), ["1 egg"], "an item struck out over two lines isn't bought");
});

test("numbered steps after numbered ingredients aren't bought, and a dated note is no amount", () => {
  const raw = (text) => readRecipe(text).items.map((x) => x.raw);
  assert.deepEqual(raw("**Ingredients**\n\n1. 200 g flour\n2. Salt\n\n1. Mix.\n2. Bake.\n"), ["200 g flour", "Salt"]);
  assert.deepEqual(raw("**Ingredients**\n\n1. 200 g flour\n1. Salt\n1. 2 eggs\n"), ["200 g flour", "Salt", "2 eggs"], "every number may be 1");
  assert.deepEqual(readRecipe("## Ingredients\n\n- 1 egg\n\n## Method\n\n1. Mix.\n\n## Changes\n\n- 2026-01-02 less salt\n- 2.1.2026 more salt\n").notes, []);
});

test("a huge recipe is read quickly", () => {
  const body = "## Ingredients\n\n- 1 egg\n\n", start = performance.now();
  for (const [head, line] of [["## Method", "1. Mix"], ["## Method", "- 2 eggs"], ["## For the sauce", "- 2 eggs"], ["**Ingredients**", "1. Mix"], ["**Ingredients**", "1. a\n2. 2 eggs"], ["**Ingredients**", "- a\n1. b"], ["", "## For x\n- 1 egg"], ["## Method", "## Part\n1. Mix"]]) {
    const text = `${body}${head}\n\n`; readRecipe(text + `${line}\n`.repeat(Math.floor((199000 - text.length) / (line.length + 1))));
  }
  assert.ok(performance.now() - start < 15000, `${Math.round(performance.now() - start)} ms`);
});

test("“for 2 box” is a number of boxes, not a doubling", () => {
  const m = parseMeal("[[A]] for 2 box");
  assert.deepEqual([m.thing, m.multiply, m.why], ["box", null, ""]);
  assert.notEqual(parseMeal("[[A]] for 2x").why, "");
});
