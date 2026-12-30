// The ```meal-plan block: a week's meals, the exact shopping list and the checklist it writes, by mouse, touch and
// keyboard, on made-up recipes. Every GitHub request is answered here; what Save sends is compared line by line.
// Usage: BASE=http://127.0.0.1:<port>/ node meal-plan.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const NOW = "2026-12-08T10:00:00"; // a Tuesday, on the page's own clock
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
const cors = { "Access-Control-Allow-Origin": "*" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
const PLAN = "# Our week\n\nText before.\n\n```meal-plan\nweek: 2026-12-07\nMon: Dinner: [[Lemon bowls]] for 4 bowls\nTue: Breakfast: [[Oat jars]] x2\nTue: [[Leek soup]] for 4\nWed: Leftovers\nThu: Breakfast: [[Oat jars]]\nhave: 1 cup rolled oats\nhave: 0.2 kg rice\nchecked: 2026-12-06\n```\n\nText after.\n";
const docs = {
  "Home.md": PLAN,
  "Empty.md": "# Empty\n\n```meal-plan\n```\n",
  "Odd.md": "# Odd\n\n```meal-plan\nweek: soon\nMno: [[Oat jars]]\nMon: [[Old pie]] for 2\nTue: [[Hostile]] x2\nWed: [[Slow stew]]\nFri: [[Oat jars]] for a few\n```\n\nText after.\n",
  "Listed.md": "# Listed\n\n- A point\n\n  ```meal-plan\n  Mon: [[Oat jars]]\n  ```\n",
  "Windows.md": "# Windows\r\n\r\n```meal-plan\r\nweek: 2026-12-07\r\nMon: [[Oat jars]]\r\n```\r\n\r\nText after.\r\n",
  "Two.md": "# Two\n\n```meal-plan\nweek: 2026-12-07\nMon: [[Oat jars]]\n```\n\n```meal-plan\nweek: 2026-12-14\nMon: [[Lemon bowls]]\n```\n\nText after.\n",
  "Callout.md": "# Callout\n\n> [!note] Plans\n> ```meal-plan\n> Mon: [[Oat jars]]\n> ```\n\nText after.\n",
  "Locked.md": Buffer.from("# Locked\n\nA café.\n\n```meal-plan\nMon: [[Oat jars]]\n```\n", "latin1"), // not saved as UTF-8, so it's only read
  "Fold.md": "# Fold\n\n## This week\n\nSome words.\n\n```meal-plan\nweek: 2026-12-07\nMon: [[Oat jars]]\nTue: [[Oat jars]]\n```\n",
  "Recipes/Lemon bowls.md": "---\nreview: needs-review\n---\n# Lemon bowls\n\nMakes two bowls.\n\n## Ingredients\n\n- 200 g rice\n- 1 lemon\n- 1 onion, chopped\n- 1/3 cup olive oil\n- 1 tin of chickpeas, rinsed\n\n## Method\n\n1. Cook.\n\n## Check against Preferences\n\n- Nobody here likes coriander, so leave it out\n- Sesame: not in it, check the tin's label\n",
  "Recipes/Oat jars.md": "---\nreview: reviewed\nyield: 2 jars\n---\n# Oat jars\n\n- 1 cup rolled oats\n- 1 lemon\n- A pinch of cinnamon\n\n1. Mix.\n",
  "Recipes/Leek soup.md": "# Leek soup\n\nServes 4–6.\n\n## Ingredients\n\n- 3 leeks\n- 1 onion\n- 1–2 potatoes\n- 1 l stock\n- 2 x 400 g tins beans\n\n## Method\n\n1. Cook.\n",
  "Recipes/Hostile.md": "# Hostile\n\n## Ingredients\n\n- 2 <img src=x onerror=\"window.hacked=1\"> plums\n- <script>window.hacked=1</script> salt\n\n## Check against Preferences\n\n<b onclick=\"window.hacked=1\">bold</b>\n",
  "Recipes/Slow stew.md": "# Slow stew\n\n## Ingredients\n\n- 1 kg carrots\n",
};
const first = { ...docs };
const errors = [];
let saved = [], lost = new Set(), push = true, passed = 0;
const check = async (name, fn) => { try { await fn(); passed++; console.log("PASS " + name); } catch (e) { errors.push(`${name}: ${e.message}`); await page?.screenshot({ path: `${OUT}/failure-${errors.length}.png` }).catch(() => {}); console.log("FAIL " + name + "\n" + e.stack); } };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });

async function open(note = "Home.md", { scheme = "light", width = 1280, height = 1000, phone = false } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((now) => {
    const Real = Date, shift = new Real(now).getTime() - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
    // The feedback card leads to a real form: a press that lands on it is a mistake, and goes nowhere.
    addEventListener("click", (e) => { if (e.target.closest?.(".suggestion-box")) { e.preventDefault(); throw Error("A press landed on the feedback card"); } }, true);
  }, NOW);
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote origin " + u.origin); return r.abort(); }
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
    if (u.pathname === "/graphql") {
      const query = JSON.parse(r.postData()).query, repository = {};
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const [path, text] = Object.entries(docs).find(([, t]) => hash(t) === oid) ?? []; repository[name] = text == null || lost.has(path) ? null : { text: String(text), isBinary: false }; }
      return r.respond(json({ data: { repository } }));
    }
    const path = decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    if (r.method() === "PUT" && path) {
      const text = Buffer.from(JSON.parse(r.postData()).content, "base64").toString("utf8");
      saved.push({ path, text });
      docs[path] = text;
      return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "c".repeat(40) } }));
    }
    if (r.method() !== "GET") { errors.push(`Unexpected ${r.method()} ${u.pathname}`); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push } }));
    if (u.pathname.includes("/git/blobs/")) return r.respond(json({}, 502));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([p, text]) => ({ path: p, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    if (path) return r.respond(docs[path] == null ? json({}, 404) : json({ content: Buffer.from(docs[path]).toString("base64"), sha: hash(docs[path]) }));
    return r.respond(json({}, 404));
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "food", label: "Kitchen", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", inbox: "Home.md", notes: "Notes", vault: false };
    for (const [key, value] of [["repos", [repo]], ["token", "fixture-token"], ["user", { login: "example-user" }]]) localStorage.setItem("commonplace:" + key, JSON.stringify(value));
  });
  await page.goto(`${BASE}#/food/${encodeURIComponent(note)}`);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelector(".meal-plan") && !document.querySelector(".meal-plan [data-waits]"));
  return page;
}
const close = (page) => page.browserContext().close();
const reset = () => { for (const key of Object.keys(docs)) delete docs[key]; Object.assign(docs, first); saved = []; };
const all = (page, selector) => page.$$eval(`.meal-plan ${selector}`, (els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
const list = (page) => page.$$eval(".meal-plan .mp-item summary", (els) => els.map((e) => [...e.children].map((x) => x.innerText.trim()).join(" | ")));
/** Finds a control and uses it in one step: the note may be drawn again between two. */
const at = (id) => (/^(name|how|number|on|near)$/.test(id) ? `.meal-plan [data-mp^="${id}-"]` : `.meal-plan [data-mp="${id}"]`); // a form's controls end in its own number
const press = (page, id) => page.waitForFunction((at) => { const el = document.querySelector(at); if (!el || el.disabled) return false; el.focus(); el.click(); return true; }, {}, at(id));
const type = (page, id, text) => page.waitForFunction((at, text) => { const el = document.querySelector(at); if (!el) return false; el.focus(); el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return true; }, {}, at(id), text);
const submit = (page, form = ".mp-form") => page.waitForFunction((form) => { const el = document.querySelector(`.meal-plan ${form} [type=submit]`); if (!el || el.disabled) return false; el.click(); return true; }, {}, form);
const focus = (page) => page.evaluate(() => document.activeElement?.dataset?.mp?.replace(/^(name|how|number|on|near)-\d+$/, "$1") ?? document.activeElement?.tagName);
const until = (page, fn, ...args) => page.waitForFunction(fn, { timeout: 8000 }, ...args);
async function save(page) {
  const before = saved.length;
  await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
  for (let i = 0; saved.length === before && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(saved.length, before + 1, "one save");
  return saved.at(-1).text;
}
/** A picture of the whole block, in a window tall enough for it. */
const shot = async (page, name, selector = ".meal-plan") => {
  const size = page.viewport();
  await page.setViewport({ ...size, height: 3000 });
  await (await page.$(selector)).screenshot({ path: `${OUT}/${name}.png` });
  await page.setViewport(size);
};
const fits = (page) => page.evaluate(() => { const c = document.querySelector(".meal-plan"), r = c.getBoundingClientRect(); return r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth && [...c.querySelectorAll("*")].filter((e) => !e.closest(".mp-said") && e.getClientRects().length && e.getBoundingClientRect().right > r.right + 1).map((e) => e.className || e.tagName); });

let page = await open();
await check("the week from Monday to Sunday, each meal with its recipe and what its amount does", async () => {
  assert.equal((await all(page, ".mp-day")).length, 7);
  const meals = await all(page, ".mp-what");
  assert.match(meals[0], /^Dinner: Lemon bowls ?for 4 bowls The recipe says “Makes two bowls”, so its amounts are ×2\.$/);
  assert.match(meals[2], /Leek soup ?for 4 The recipe says “Serves 4–6”, which isn't one clear number, so the amounts stay as written\./);
  assert.equal(meals[3], "Leftovers");
  assert.equal(await page.$eval(".meal-plan .mp-what a", (a) => decodeURIComponent(a.hash)), "#/food/Recipes/Lemon bowls.md");
});
await check("the list adds exact amounts, keeps other words apart and takes off what's at home", async () => {
  assert.deepEqual(await list(page), ["2 tins chickpeas, rinsed", "3 leeks | check this: amount not scaled", "5 × lemon", "⅔ cup olive oil", "1 onion | check this: amount not scaled | see also onion, chopped", "2 × onion, chopped | see also onion", "200 g rice | 200 g at home", "2 cups rolled oats | 1 cup at home", "1 l stock | check this: amount not scaled"]);
  assert.deepEqual((await all(page, ".mp-raw .mp-name")), ["A pinch of cinnamon", "1–2 potatoes", "2 x 400 g tins beans", "A pinch of cinnamon"]);
  assert.equal((await all(page, ".mp-raw .mp-check")).length, 4);
  assert.match(await page.$eval(".meal-plan", (e) => e.innerText), /isn't a check for allergies/);
});
await check("a line opens to its sum, with the recipes' names, and stays open when the note is drawn again", async () => {
  await page.evaluate(() => [...document.querySelectorAll(".mp-item summary")].find((s) => s.innerText.includes("oats")).click());
  await until(page, () => document.querySelector(".mp-item[open]"));
  const lines = await all(page, ".mp-item[open] .mp-sum li");
  assert.match(lines[0], /^Tue · Oat jars: “1 cup rolled oats” ×2 = 2 cups$/);
  assert.match(lines[1], /^Thu · Oat jars: “1 cup rolled oats”$/);
  assert.deepEqual([lines[2], lines[4]], ["Together: 3 cups", "To buy: 2 cups"]);
  await shot(page, "desktop-light");
  await press(page, "remove-3");
  await until(page, () => ![...document.querySelectorAll(".mp-what")].some((e) => e.innerText.includes("Leek")));
  assert.equal((await all(page, ".mp-item[open]")).length, 1);
});
await check("each recipe shows once, with its review state, its preferences part and how often it's planned", async () => {
  const rows = await all(page, ".mp-recipes > li");
  assert.equal(rows.length, 2);
  assert.match(rows[0], /Lemon bowls Needs review Makes two bowls/);
  assert.match(rows[1], /Oat jars Review: reviewed 2 jars Planned 2 times, so it's counted 2 times\. No “Check against Preferences” part\./);
  await page.evaluate(() => document.querySelector(".mp-prefs summary").click());
  assert.match((await all(page, ".mp-prefs"))[0], /Nobody here likes coriander/);
});
await close(page);

await check("a meal is added, changed and removed with the keyboard alone; only those lines change", async () => {
  page = await open();
  await page.focus('.meal-plan [data-mp="add-4"]');
  await page.keyboard.press("Enter");
  await until(page, () => document.activeElement?.dataset.mp?.startsWith("name-"));
  await page.keyboard.type("Oat jars");
  assert.match(await page.$eval(".mp-form [role=status]", (e) => e.textContent), /^Links to Recipes\/Oat jars\.md\.$/);
  await page.keyboard.press("Tab");
  assert.equal(await focus(page), "how");
  await page.keyboard.press("ArrowDown");
  await until(page, () => !document.querySelector('[data-mp^="number-"]').closest("label").hidden);
  await page.keyboard.press("Tab");
  await page.keyboard.press("End"); await page.keyboard.press("Backspace"); await page.keyboard.type("6");
  await shot(page, "form-desktop-light");
  await page.keyboard.press("Enter");
  await until(page, () => !document.querySelector(".mp-form"));
  assert.equal(await focus(page), "add-4");
  await press(page, "change-3");
  await until(page, () => document.activeElement?.dataset.mp?.startsWith("name-"));
  await page.keyboard.press("Escape");
  await until(page, () => !document.querySelector(".mp-form") && document.activeElement?.dataset.mp === "change-3");
  await page.keyboard.press("Enter");
  await type(page, "how", "times");
  await type(page, "number", "1 1/2");
  await submit(page);
  await until(page, () => !document.querySelector(".mp-form"));
  assert.equal(await focus(page), "change-3");
  await page.focus('.meal-plan [data-mp="remove-4"]');
  await page.keyboard.press("Enter");
  await until(page, () => !document.querySelector(".meal-plan").innerText.includes("Leftovers"));
  assert.equal(await focus(page), "add-2");
  assert.equal(await save(page), PLAN.replace("soup]] for 4", "soup]] x1½").replace("Wed: Leftovers\n", "").replace("Thu: Breakfast: [[Oat jars]]\n", "Thu: Breakfast: [[Oat jars]]\nFri: [[Oat jars]] for 6 jars\n"));
  await close(page);
  reset();
});
await check("wrong input is said and kept; plain words are a meal too", async () => {
  page = await open();
  await press(page, "add-6");
  await submit(page);
  await until(page, () => /Write a recipe's name/.test(document.querySelector(".mp-form [role=alert]").textContent));
  await type(page, "name", "Pizza out");
  await type(page, "how", "for");
  await type(page, "number", "many");
  await submit(page);
  await until(page, () => /one number up to 1000/.test(document.querySelector(".mp-form [role=alert]").textContent));
  assert.equal(await page.$eval('[data-mp^="name-"]', (e) => e.value), "Pizza out");
  await type(page, "how", "");
  await submit(page);
  await until(page, () => [...document.querySelectorAll(".mp-what")].some((e) => e.innerText === "Pizza out"));
  await close(page);
});
await check("another week keeps the meals, and the pantry isn't used for a week too far from its date", async () => {
  page = await open();
  await press(page, "forward");
  await press(page, "forward");
  await until(page, () => /Not taken|nothing is taken off/.test(document.querySelector(".mp-pantry").textContent));
  assert.equal((await list(page)).filter((x) => x.includes("at home")).length, 0);
  await type(page, "week", "2026-12-10");
  await until(page, () => [...document.querySelectorAll(".mp-item")].some((e) => e.innerText.includes("at home")));
  await close(page);
});
await check("what's at home is corrected and marked as checked in the block's own lines", async () => {
  page = await open();
  await page.evaluate(() => document.querySelector(".mp-pantry summary").click());
  await press(page, "have-6");
  await until(page, () => document.querySelectorAll(".mp-have li").length === 1);
  await type(page, "home-field", "some rice");
  await submit(page, ".mp-add-home");
  await until(page, () => /one clear amount/.test(document.querySelector(".mp-pantry [role=alert]")?.textContent));
  await type(page, "home-field", "300 g Rice");
  await submit(page, ".mp-add-home");
  await until(page, () => document.querySelectorAll(".mp-have li").length === 2);
  await press(page, "checked");
  await until(page, () => !document.querySelector('[data-mp="checked"]'));
  await shot(page, "pantry-desktop-light", ".mp-pantry");
  assert((await list(page)).includes("400 g rice | at home"));
  assert.equal(await save(page), PLAN.replace("have: 1 cup rolled oats\nhave: 0.2 kg rice\nchecked: 2026-12-06", "have: 0.2 kg rice\nhave: 300 g Rice\nchecked: 2026-12-08"));
  await close(page);
});
reset();
await check("the list is written only after the tick, under the block, and a second one leaves the first as it is", async () => {
  page = await open();
  assert.equal(await page.$eval(".mp-write button", (b) => b.disabled), true);
  await press(page, "tick");
  await submit(page, ".mp-write");
  await until(page, () => document.querySelectorAll(".preview input.task").length === 14);
  assert.equal(await page.$eval('[data-mp="tick"]', (e) => e.checked), false);
  const once = await save(page);
  const block = PLAN.slice(0, PLAN.indexOf("```\n\nText after.") + 4);
  assert(once.startsWith(`${block}\n**Shopping list, 2026-12-07 to 2026-12-13**\n\n- [ ] 2 tins chickpeas, rinsed\n`), once);
  assert(once.endsWith("so the amounts stay as written.\n\nText after.\n"), once);
  assert(once.includes("- [ ] 200 g rice (400 g needed, 200 g at home)\n"));
  assert.match(await page.$eval(".mp-write .mp-hint", (e) => e.innerText), /It stays as it is: the new one goes above it/);
  await page.evaluate(() => document.querySelector(".preview input.task").click());
  await press(page, "tick");
  await submit(page, ".mp-write");
  await until(page, () => document.querySelectorAll(".preview input.task").length === 28);
  const twice = await save(page);
  assert(twice.endsWith(once.slice(block.length).replace("- [ ] 2 tins", "- [x] 2 tins")), "the first list, with its tick, is whole");
  await page.evaluate(() => document.querySelector(".mp-write").scrollIntoView());
  await page.screenshot({ path: `${OUT}/written-desktop-light.png` });
  await close(page);
  reset();
});
await check("a tick doesn't last when the list changes", async () => {
  page = await open();
  await press(page, "tick");
  await until(page, () => !document.querySelector(".mp-write button").disabled);
  await press(page, "remove-3");
  await until(page, () => document.querySelector(".mp-write button").disabled && !document.querySelector('[data-mp="tick"]').checked);
  await close(page);
});
await check("what's typed in the form stays when the note is drawn again, and so does the keyboard's place", async () => {
  page = await open();
  await press(page, "add-5");
  await page.keyboard.type("Lem");
  await page.evaluate(() => { const box = document.querySelector(".mp-form"); box.dataset.old = "1"; dispatchEvent(new Event("online")); });
  await page.evaluate(() => document.querySelector(".mp-item summary").click());
  await press(page, "tick");
  await until(page, () => document.querySelector('.mp-form:not([data-old]) [data-mp^="name-"]')?.value === "Lem");
  assert.equal(await focus(page), "tick");
  await close(page);
});
await check("wrong lines, a lost recipe and one that can't be read are named; HTML in a recipe stays letters", async () => {
  lost.add("Recipes/Slow stew.md");
  page = await open("Odd.md");
  assert.equal((await all(page, ".mp-wrong li")).length, 2);
  const text = await page.$eval(".meal-plan", (e) => e.innerText);
  assert.match(text, /No note is called “Old pie”/);
  assert.match(text, /“for a few” isn't understood/);
  assert.match(text, /Old pie: Its ingredients aren't in this list\.[\s\S]*Slow stew: Its ingredients aren't in this list\./);
  assert(text.includes('<script>window.hacked=1</script> salt'));
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.equal(await page.$(".meal-plan :is(img, script, b)"), null);
  assert((await page.$eval(".preview", (e) => e.innerText)).includes("Text after."));
  await shot(page, "odd-desktop-light");
  lost.clear();
  await page.evaluate(() => [...document.querySelectorAll(".mp-warn button")][0].click());
  await until(page, () => [...document.querySelectorAll(".mp-item")].some((e) => e.innerText.includes("1 kg carrots")));
  await close(page);
});
await check("an empty block shows this week and takes a first meal; one inside a list is only read", async () => {
  page = await open("Empty.md");
  assert.match(await page.$eval(".mp-title", (e) => e.textContent), /7.*13/);
  assert.equal(await page.$(".mp-write"), null);
  await shot(page, "empty-desktop-light");
  await press(page, "add-1");
  await type(page, "name", "oat jars");
  await submit(page);
  await until(page, () => document.querySelectorAll(".mp-item").length === 2);
  assert.equal(await save(page), "# Empty\n\n```meal-plan\nweek: 2026-12-07\nTue: [[Oat jars]]\n```\n");
  await close(page);
  page = await open("Listed.md");
  assert.match(await page.$eval(".meal-plan", (e) => e.innerText), /put its block directly in the note/);
  assert.equal(await page.$(".meal-plan .icon-btn"), null);
  await close(page);
  reset();
});
await check("a note with Windows line ends changes in its one line", async () => {
  page = await open("Windows.md");
  await press(page, "remove-1");
  await until(page, () => !document.querySelector(".mp-what"));
  assert.equal((await save(page)).replace(/\r\n/g, "\n"), "# Windows\n\n```meal-plan\nweek: 2026-12-07\n```\n\nText after.\n");
  await close(page);
  reset();
});
await check("a vault that can only be read shows the plan and the list, without controls", async () => {
  push = false;
  page = await open();
  await until(page, () => !document.querySelector(".meal-plan form"));
  assert.equal(await page.$(".meal-plan :is(button:not(.fold), input, select)"), null);
  assert.equal((await list(page)).length, 9);
  await close(page);
  push = true;
});
await check("on paper every line is open and no control is left", async () => {
  page = await open();
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await page.emulateMediaType("print");
  const paper = await page.evaluate(() => { const p = document.querySelector("#print-note .meal-plan"); return { text: p.innerText, closed: p.querySelectorAll("details:not([open])").length, controls: p.querySelectorAll("button, input, form, select").length }; });
  assert.deepEqual([paper.closed, paper.controls], [0, 0]);
  assert.match(paper.text, /Together: 3 cups/);
  await page.screenshot({ path: `${OUT}/print.png`, fullPage: true });
  await close(page);
});
await check("the PDF is saved", async () => {
  page = await open();
  for (const f of fs.readdirSync(OUT)) if (f.endsWith(".pdf")) fs.rmSync(`${OUT}/${f}`);
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", browserContextId: page.browserContext().id, downloadPath: fs.realpathSync(OUT) });
  await page.evaluate(() => document.querySelector("#export-note-btn").click());
  await page.waitForSelector("#note-copy-format");
  await page.select("#note-copy-format", "pdf");
  await page.click("dialog[open] .btn.primary");
  const done = () => fs.readdirSync(OUT).find((f) => f.endsWith(".pdf"));
  for (let i = 0; !done() && i < 400; i++) await new Promise((r) => setTimeout(r, 50));
  assert(done(), await page.evaluate(() => document.querySelector("dialog[open] [role=status]")?.textContent ?? "no file"));
  await close(page);
});
/** A real tap in the middle of a control that stands low on the screen, where the feedback card is, right after typing. */
async function tapLow(page, selector) {
  const el = await page.waitForSelector(selector);
  const spot = await el.evaluate((e) => {
    const main = document.querySelector("#main"), bottom = e.getBoundingClientRect().bottom;
    main.scrollTop += bottom - (innerHeight - 40);
    const r = e.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, low: innerHeight - r.bottom };
  });
  assert(spot.low < 120, `the control is low on the screen (${spot.low})`);
  await page.touchscreen.tap(spot.x, spot.y);
}
const card = (page) => page.$eval(".suggestion-box", (e) => { const s = getComputedStyle(e); return s.display !== "none" && s.opacity !== "0"; });
for (const width of [390, 320]) await check(`phone, ${width} px: Add works with a real tap low on the screen, straight from typing`, async () => {
  page = await open("Home.md", { width, height: 700, phone: true });
  await press(page, "add-6");
  await page.keyboard.type("Oat jars");
  assert.equal(await card(page), false);
  await tapLow(page, ".mp-form [type=submit]");
  await until(page, () => !document.querySelector(".mp-form"));
  assert.match((await all(page, ".mp-day"))[6], /Oat jars/);
  await until(page, () => { document.querySelector(".mp-pantry").open = true; return document.querySelector(".mp-pantry")?.open; });
  await until(page, () => { const el = document.querySelector('[data-mp="home-field"]'); el.focus(); return document.activeElement === el; });
  await page.keyboard.type("2 lemons");
  await tapLow(page, ".mp-add-home [type=submit]");
  await until(page, () => document.querySelector(".mp-have")?.innerText.includes("2 lemons"));
  await page.evaluate(() => document.activeElement.blur());
  assert.equal(await card(page), false, "the card is away while the block's buttons are there");
  await close(page);
});
await check("a half-typed meal stays, on its own meal, while others are removed, changed and added", async () => {
  page = await open();
  await press(page, "change-4");
  await page.waitForSelector(".mp-form");
  await type(page, "name", "Leftovers and");
  await press(page, "remove-1");
  await until(page, () => !document.querySelector(".mp-days").innerText.includes("Lemon bowls"));
  const typed = () => page.$$eval(".mp-form input[list]", (els) => els.map((e) => [e.value, e.closest(".mp-day").innerText.slice(0, 3)]));
  assert.deepEqual(await typed(), [["Leftovers and", "Wed"]]);
  await press(page, "change-1");
  await until(page, () => document.querySelectorAll(".mp-form").length === 2);
  await page.evaluate(() => [...document.querySelectorAll(".mp-form")][0].querySelector("input[list]").focus());
  await type(page, "name", "Toast");
  await type(page, "how", "");
  await submit(page);
  await until(page, () => document.querySelectorAll(".mp-form").length === 1);
  assert.deepEqual(await typed(), [["Leftovers and", "Wed"]]);
  await submit(page);
  await until(page, () => !document.querySelector(".mp-form"));
  assert.match(await save(page), /Tue: Breakfast: Toast\nTue: \[\[Leek soup\]\] for 4\nWed: Leftovers and\nThu:/);
  await close(page);
  reset();
});
await check("a mistyped recipe is offered by its name, the last choice is remembered, and the caret stands at the end", async () => {
  page = await open();
  await press(page, "add-6");
  await page.keyboard.type("Lemn bowl");
  await until(page, () => /^Did you mean Lemon bowls\?$/.test(document.querySelector('[data-mp^="near-"]')?.textContent));
  await press(page, "near");
  await until(page, () => document.activeElement.value === "Lemon bowls" && document.activeElement.selectionStart === 11);
  await type(page, "how", "times");
  await type(page, "number", "3");
  await submit(page);
  await until(page, () => !document.querySelector(".mp-form"));
  await press(page, "add-5");
  assert.deepEqual(await page.evaluate(() => [document.querySelector(".mp-form select").value, document.querySelector('[data-mp^="number-"]').value]), ["times", "3"]);
  await page.keyboard.press("Escape");
  await press(page, "change-1");
  await until(page, () => document.activeElement.value === "Lemon bowls" && document.activeElement.selectionStart === 11);
  await close(page);
});
await check("changing a line with words that aren't understood loses none of them", async () => {
  docs["Home.md"] = "# A\n\n```meal-plan\nweek: 2026-12-07\nMon: Dinner: [[Oat jars]] and [[Lemon bowls]] for 4\n```\n";
  page = await open();
  await press(page, "change-1");
  await until(page, () => document.activeElement.value === "[[Oat jars]] and [[Lemon bowls]] for 4");
  await submit(page);
  await until(page, () => !document.querySelector(".mp-form"));
  await press(page, "change-1");
  await type(page, "on", "2");
  await submit(page);
  await until(page, () => !document.querySelector(".mp-form"));
  assert.match(await save(page), /Wed: Dinner: \[\[Oat jars\]\] and \[\[Lemon bowls\]\] for 4\n/);
  await close(page);
  reset();
});
await check("another week says that the meals were kept; they can be cleared, and brought back", async () => {
  page = await open();
  await press(page, "forward");
  await until(page, () => /^Your 5 meals were kept\./.test(document.querySelector(".mp-notice")?.innerText));
  await shot(page, "kept-desktop-light");
  await press(page, "clear");
  await until(page, () => !document.querySelector(".mp-what") && document.activeElement.dataset.mp === "undo");
  await press(page, "undo");
  await until(page, () => document.querySelectorAll(".mp-what").length === 5 && !document.querySelector(".mp-notice"));
  assert.equal(await save(page), PLAN.replace("2026-12-07", "2026-12-14"));
  await close(page);
  reset();
});
await check("a folded plan says its week and how many meals it has", async () => {
  page = await open("Fold.md");
  assert.equal(await page.$eval(".mp-folded", (e) => e.getClientRects().length), 0);
  await page.evaluate(() => document.querySelector(".meal-plan > .fold").click());
  await until(page, () => document.querySelector(".meal-plan").classList.contains("folded"));
  assert.match(await page.$eval(".meal-plan", (e) => e.innerText), /7.*13.* · 2 meals/);
  assert.equal(await page.$eval(".meal-plan .mp-days", (e) => e.getClientRects().length), 0);
  await shot(page, "folded-desktop-light");
  await close(page);
});
await check("two plans in one note stay apart; one in a callout, and a locked note, are only read", async () => {
  page = await open("Two.md");
  assert.equal((await all(page, ".mp-title")).filter((x) => /Meals/.test(x)).length, 2);
  await page.evaluate(() => document.querySelector('.meal-plan[data-n="1"] [data-mp="add-1"]').click());
  await until(page, () => document.activeElement.closest('.meal-plan[data-n="1"]') && document.activeElement.dataset.mp.startsWith("name-"));
  await page.keyboard.type("Soup out");
  await page.keyboard.press("Enter");
  await until(page, () => document.querySelector('.meal-plan[data-n="1"]').innerText.includes("Soup out"));
  assert.equal(await page.evaluate(() => document.activeElement.closest(".meal-plan").dataset.n), "1");
  await page.evaluate(() => document.querySelector('.meal-plan[data-n="0"] [data-mp="remove-1"]').click());
  await until(page, () => !document.querySelector('.meal-plan[data-n="0"] .mp-what'));
  assert.equal(await save(page), "# Two\n\n```meal-plan\nweek: 2026-12-07\n```\n\n```meal-plan\nweek: 2026-12-14\nMon: [[Lemon bowls]]\nTue: Soup out\n```\n\nText after.\n");
  await close(page);
  for (const note of ["Callout.md", "Locked.md"]) {
    page = await open(note);
    assert.equal((await list(page)).length, 2, note);
    assert.equal(await page.$(".meal-plan :is(.icon-btn, form)"), null, note);
    await close(page);
  }
  reset();
});
/** The whole job, each step by `use`: a tap, or keys alone. */
async function wholeJob(page, use, choose, write) {
  await use(at("add-5"));
  await until(page, () => document.activeElement?.dataset.mp?.startsWith("name-"));
  await page.keyboard.type("Oat jars");
  await choose(at("how"), "of", "This many jars");
  await write(at("number"), "4");
  await use(".mp-form [type=submit]");
  await until(page, () => !document.querySelector(".mp-form") && [...document.querySelectorAll(".mp-day")][5].innerText.includes("for 4 jars"));
  await use(at("change-6"));
  await page.waitForSelector(".mp-form");
  await choose(at("on"), "6", "Sunday");
  await use(".mp-form [type=submit]");
  await until(page, () => !document.querySelector(".mp-form") && [...document.querySelectorAll(".mp-day")][6].innerText.includes("for 4 jars"));
  await use(at("remove-6"));
  await until(page, () => ![...document.querySelectorAll(".mp-day")][6].innerText.includes("Oat jars"));
  await use(".mp-pantry summary");
  await until(page, () => document.querySelector(".mp-pantry").open);
  await write(at("home-field"), "1 lemon");
  await use(".mp-add-home [type=submit]");
  await until(page, () => document.querySelector(".mp-have").innerText.includes("1 lemon"));
  await use(at("checked"));
  await until(page, () => !document.querySelector('[data-mp="checked"]'));
  await use(at("tick"));
  await until(page, () => !document.querySelector(".mp-write button").disabled);
  await use(".mp-write [type=submit]");
  await until(page, () => document.querySelectorAll(".preview input.task").length > 5);
  await use(".preview input.task");
  await until(page, () => document.querySelector(".preview input.task").checked);
  const text = await save(page);
  assert(text.includes("have: 1 lemon\nchecked: 2026-12-08\n") && !/^S(at|un):/m.test(text) && /^- \[x\] /m.test(text), text);
}
await check("the whole job with taps, at 320 px", async () => {
  page = await open("Home.md", { width: 320, height: 640, phone: true });
  const use = async (selector) => { const el = await page.waitForSelector(selector); await el.evaluate((e) => e.scrollIntoView({ block: "center" })); await el.tap(); assert.deepEqual(await fits(page), []); };
  await wholeJob(page, use, async (selector, value) => { await page.waitForSelector(`${selector} option[value="${value}"]`); await page.select(selector, value); }, async (selector, text) => { await use(selector); await page.$eval(selector, (e) => e.select()); await page.keyboard.type(text); });
  await close(page);
  reset();
});
await check("the whole job with the keyboard alone", async () => {
  page = await open("Home.md", { width: 1000 });
  /** Tab, onwards or back, until the control has the keyboard. */
  const go = async (selector) => {
    const back = await page.evaluate((s) => { const el = document.querySelector(s); return !!(document.activeElement.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) && document.activeElement !== document.body; }, selector);
    for (let i = 0; i < 200; i++) {
      if (await page.evaluate((s) => document.activeElement === document.querySelector(s), selector)) return assert(await page.evaluate(() => document.activeElement.matches(":focus-visible")), `${selector} shows its focus`);
      if (back) await page.keyboard.down("Shift");
      await page.keyboard.press("Tab");
      if (back) await page.keyboard.up("Shift");
    }
    throw Error(`${selector} isn't reached with Tab`);
  };
  const use = async (selector) => { await go(selector); await page.keyboard.press(/tick|input\.task/.test(selector) ? "Space" : "Enter"); };
  await wholeJob(page, use, async (selector, value, name) => { await page.waitForSelector(`${selector} option[value="${value}"]`); await go(selector); await page.keyboard.type(name.slice(0, 11)); assert.equal(await page.$eval(selector, (e) => e.value), value); },
    async (selector, text) => { await go(selector); await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control"); await page.keyboard.type(text); });
  await close(page);
  reset();
});
for (const [scheme, width] of [["light", 390], ["dark", 390], ["light", 320], ["dark", 320]]) await check(`phone, ${scheme}, ${width} px: it fits, and what is pressed is big enough`, async () => {
  page = await open("Home.md", { scheme, width, height: 844, phone: true });
  await page.evaluate(() => { document.querySelector(".mp-pantry summary").click(); document.querySelector(".mp-item summary").click(); });
  const add = await page.waitForSelector('.meal-plan [data-mp="add-3"]');
  await add.evaluate((e) => e.scrollIntoView({ block: "center" }));
  await add.tap();
  await until(page, () => document.querySelector('.mp-form [data-mp^="name-"]'));
  await type(page, "how", "for");
  assert.deepEqual(await fits(page), []);
  const small = await page.$$eval(".meal-plan :is(button:not(.fold), input:not([type=checkbox]), select, summary, .mp-write label)", (els) => els.filter((e) => e.getClientRects().length).map((e) => [e.dataset.mp ?? e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([name, r]) => `${name} ${r.width} x ${r.height}`));
  assert.deepEqual(small, []);
  assert.equal(await page.$eval(".mp-cook", (e) => e.open), false, "the recipes start closed on a phone");
  assert.match(await page.$eval(".mp-cook summary", (e) => e.innerText), /^Recipes \(3\), 1 needs review, 1 with preferences to check$/);
  await shot(page, `phone-${width}-${scheme}`);
  await close(page);
});
await check("dark, on a computer; every control has a name", async () => {
  page = await open("Home.md", { scheme: "dark" });
  await shot(page, "desktop-dark");
  const names = await page.$$eval(".meal-plan :is(button, input, select)", (els) => els.filter((e) => !(e.getAttribute("aria-label") || e.textContent.trim() || e.labels?.length)).length);
  assert.equal(names, 0);
  await close(page);
});
await check("the starter vault's plan and the guide's example draw as they are", async () => {
  const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  Object.assign(docs, { "Meals.md": read("examples/personal-notes/Notes/This week's meals.md"), "Markdown and blocks.md": read("example-vault/How To/Markdown and blocks.md"),
    "Recipes/Lemon chickpea bowls.md": read("examples/personal-notes/Recipes/Lemon chickpea bowls.md"), "Recipes/Apple oat jars.md": read("examples/personal-notes/Recipes/Apple oat jars.md") });
  page = await open("Meals.md");
  assert.deepEqual((await list(page)).slice(0, 3), ["2 × apple", "4 handfuls baby spinach", "2 tins chickpeas, rinsed and drained"]);
  await shot(page, "starter-desktop-light");
  await close(page);
  page = await open("Markdown and blocks.md");
  assert.deepEqual(await list(page), ["4 tbsp olive oil", "2 × onion, chopped", "1 kg tomatoes"]);
  await shot(page, "guide-desktop-light");
  await close(page);
  reset();
});
await browser.close();
console.log(`${passed} passed, ${errors.length} failed`);
if (errors.length) { console.log(errors.join("\n")); process.exit(1); }
