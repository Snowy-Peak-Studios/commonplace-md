// The ```recipe-suggestions block: the order the cooking dates give, why each recipe is there, saving, correcting and
// undoing, by mouse, touch and keyboard, on made-up recipes. Every GitHub request is answered here; what Save sends is
// compared as a whole. Usage: BASE=http://127.0.0.1:<port>/ node recipe-suggestions.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const NOW = "2026-12-29T10:00:00"; // the page's own clock
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
const cors = { "Access-Control-Allow-Origin": "*" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
const recipe = (title, items, { front = "", after = "" } = {}) => `${front ? `---\n${front}\n---\n` : ""}# ${title}\n\nServes 2.\n\n## Ingredients\n\n${items.map((x) => `- ${x}`).join("\n")}\n\n## Method\n\n1. Cook.\n${after}`;
const block = (...lines) => `\`\`\`recipe-suggestions\n${lines.join("\n")}\n\`\`\`\n`;
const HOME = `# What to cook\n\nText before.\n\n${block("from: Recipes", "avoid: peanuts, celery", "cooked: 2026-12-01 [[Lemon bowls]]", "cooked: 2026-11-20 [[Oat jars]] for the trip", "cooked: 2026-12-10 [[Bean stew]]", "cooked: 2026-12-10 [[Apple cake]]", "cooked: 2026-12-20 [[Oat jars]]")}\nText after.\n`;
const docs = {
  "Home.md": HOME,
  "Begin.md": `# Begin\n\n${block("cooked: 2026-12-01 [[Lemon bowls]]")}`,
  "Plain.md": `# Plain\n\n${block("from: Recipes", "cooked: 2026-12-01 [[Lemon bowls]]")}`,
  "Everything.md": `# Everything\n\n${block("from: /", "cooked: 2026-12-01 [[Lemon bowls]]")}`,
  "Typo.md": `# Typo\n\n${block("from: Recipe")}`,
  "Odd.md": `# Odd\n\n${block("from: Recipes", "Mon: [[Oat jars]]", "cooked: 2026-02-30 [[Oat jars]]", "cooked: 2027-01-05 [[Oat jars]]", "cooked: 2026-12-01 [[Lemn bowls]]", "cooked: 2026-12-02 Bean stew", "cooked: 2026-12-03 [[Hostile]]", "cooked: 2026-12-03 [[Hostile]]", "cooked: 2026-12-04 [[Home]]", "have: rice", "checked: 2026-12-01", "not now: 2026-12-28 [[Gone]]")}\nText after.\n`,
  "Two.md": `# Two\n\n${block("from: Recipes", "cooked: 2026-12-01 [[Oat jars]]")}\n${block("from: Recipes", "cooked: 2026-12-02 [[Bean stew]]")}\nText after.\n`,
  "Listed.md": "# Listed\n\n- A point\n\n  ```recipe-suggestions\n  from: Recipes\n  cooked: 2026-12-01 [[Oat jars]]\n  ```\n",
  "Callout.md": "# Callout\n\n> [!note] Food\n> ```recipe-suggestions\n> from: Recipes\n> cooked: 2026-12-01 [[Oat jars]]\n> ```\n\nText after.\n",
  "Locked.md": Buffer.from("# Locked\n\nA café.\n\n```recipe-suggestions\nfrom: Recipes\ncooked: 2026-12-01 [[Oat jars]]\n```\n", "latin1"), // not saved as UTF-8, so it's only read
  "Windows.md": "# Windows\r\n\r\n```recipe-suggestions\r\nfrom: Recipes\r\ncooked: 2026-12-01 [[Oat jars]]\r\n```\r\n\r\nText after.\r\n",
  "Recipes/Lemon bowls.md": recipe("Lemon bowls", ["1 tin of chickpeas, rinsed", "1 lemon", "200 g rice", "1 onion, chopped", "2 tbsp olive oil", "A pinch of salt"], { front: "review: needs-review", after: "\n## Check against Preferences\n\n- Nobody here likes coriander, so leave it out\n- Sesame: check the tin's label\n" }),
  "Recipes/Oat jars.md": recipe("Oat jars", ["1 cup rolled oats", "1 apple"], { front: "review: reviewed" }),
  "Recipes/Bean stew.md": recipe("Bean stew", ["2 tins beans", "1 lemon", "1 l stock"]),
  "Recipes/Apple cake.md": recipe("Apple cake", ["3 apples", "200 g flour", "2 eggs"]),
  "Recipes/Leek soup.md": recipe("Leek soup", ["3 leeks", "1 l stock"]),
  "Recipes/Rice salad.md": recipe("Rice salad", ["200 g rice", "1 lemon", "1 cucumber"]),
  "Recipes/Noodles.md": recipe("Noodles", ["200 g noodles", "2 tbsp peanut butter", "1 lime"]),
  "Recipes/Tomato soup.md": recipe("Tomato soup", ["500 g tomatoes"], { after: "\nServe it with celery salt.\n" }),
  "Recipes/Pie.md": "# Pie\n\n## Ingredients\n\n- 1 egg\n\nSome butter and flour.\n",
  "Recipes/Hostile.md": recipe("Hostile", ["2 <img src=x onerror=\"window.hacked=1\"> plums", "<script>window.hacked=1</script> salt", "[a link](https://example.com/x) of **sugar**"], { front: "review: \"<b onclick='window.hacked=1'>x</b>\"", after: "\n## Check against Preferences\n\n<b onclick=\"window.hacked=1\">bold</b>\n" }),
};
const first = { ...docs };
const errors = [];
let saved = [], lost = new Set(), push = true, gate = null, passed = 0;
const check = async (name, fn) => { try { await fn(); passed++; console.log("PASS " + name); } catch (e) { reset(); errors.push(`${name}: ${e.message}`); await page?.screenshot({ path: `${OUT}/failure-${errors.length}.png` }).catch(() => {}); console.log("FAIL " + name + "\n" + e.stack); } };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });

async function open(note = "Home.md", { scheme = "light", width = 1280, height = 1000, phone = false, wait = true } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((now) => {
    const Real = Date, shift = new Real(now).getTime() - Real.now();
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift + (window.passed ?? 0)); } static now() { return Real.now() + shift + (window.passed ?? 0); } };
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
      if (query.includes(hash(docs["Recipes/Oat jars.md"] ?? "")) && gate) await gate;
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
  await page.reload({ waitUntil: wait ? "networkidle0" : "domcontentloaded" });
  if (!wait) return page;
  await page.waitForFunction(() => document.querySelector(".recipe-suggestions") && !document.querySelector(".recipe-suggestions [data-waits]"));
  return page;
}
const close = (page) => page.browserContext().close();
const reset = () => { for (const key of Object.keys(docs)) delete docs[key]; Object.assign(docs, first); saved = []; };
const all = (page, selector) => page.$$eval(`.recipe-suggestions ${selector}`, (els) => els.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
/** Finds a control and uses it in one step: the note may be drawn again between two. */
const at = (id) => (/^(name|date|near)$/.test(id) ? `.recipe-suggestions [data-rs^="${id} "]` : `.recipe-suggestions [data-rs="${id}"]`); // a date's form has a number
const press = (page, id) => page.waitForFunction((at) => { const el = document.querySelector(at); if (!el || el.disabled) return false; el.focus(); el.click(); return true; }, {}, at(id));
const type = (page, id, text) => page.waitForFunction((at, text) => { const el = document.querySelector(at); if (!el) return false; el.focus(); el.value = text; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return true; }, {}, at(id), text);
const submit = (page, form = ".rs-form") => page.waitForFunction((form) => { const el = [...document.querySelectorAll(`.recipe-suggestions ${form} [type=submit]`)].find((e) => e.checkVisibility()); if (!el) return false; el.click(); return true; }, {}, form); // one in a closed part isn't it
const focus = (page) => page.evaluate(() => document.activeElement?.dataset?.rs?.replace(/^(name|date|near) \d+$/, "$1") ?? document.activeElement?.tagName);
const until = (page, fn, ...args) => page.waitForFunction(fn, { timeout: 8000 }, ...args);
/** The names of the suggestions shown in a group, by its heading. */
const names = (page, title) => page.evaluate((title) => { const part = [...document.querySelectorAll(".recipe-suggestions div.rs-part")].find((e) => e.querySelector(".rs-sub").innerText.startsWith(title)); return part ? [...part.querySelectorAll(".rs-card .rs-name a")].map((e) => e.innerText) : []; }, title);
const DATED = "Cooked before", UNKNOWN = "No cooking date";
/** Opens a part by its summary. */
const unfold = (page, id) => page.waitForFunction((at) => { const el = document.querySelector(at); if (!el) return false; if (!el.parentElement.open) el.click(); return el.parentElement.open; }, {}, at(id));
const text = (page, selector = "") => page.$eval(`.recipe-suggestions ${selector}`, (e) => e.innerText);
async function save(page) {
  const before = saved.length;
  await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
  for (let i = 0; saved.length === before && i < 100; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(saved.length, before + 1, "one save");
  return saved.at(-1).text;
}
/** A picture of the whole block, in a window tall enough for it. */
const shot = async (page, name, selector = ".recipe-suggestions") => {
  const size = page.viewport();
  await page.setViewport({ ...size, height: 3000 });
  await (await page.$(selector)).screenshot({ path: `${OUT}/${name}.png` });
  await page.setViewport(size);
};
const fits = (page) => page.evaluate(() => { const c = document.querySelector(".recipe-suggestions"), r = c.getBoundingClientRect(); return r.right <= innerWidth + 1 && document.documentElement.scrollWidth <= innerWidth && [...c.querySelectorAll("*")].filter((e) => !e.closest(".rs-said") && e.getClientRects().length && e.getBoundingClientRect().right > r.right + 1).map((e) => e.className || e.tagName); });

/** What changed in the note: the block's lines after an edit, the rest as it was. */
const with_ = (from, to) => { assert(HOME.includes(from), from); return HOME.replace(from, to); };

let page = await open();
await check("longest ago first, a tie by name, and each says when and why", async () => {
  assert.deepEqual(await names(page, DATED), ["Lemon bowls", "Apple cake", "Bean stew"]);
  assert.deepEqual(await names(page, UNKNOWN), ["Hostile", "Leek soup", "Rice salad"]);
  const cards = await all(page, ".rs-card");
  assert.match(cards[0], /^Lemon bowls Needs review Last cooked on .*2026, 28 days ago\. I cooked this Not now Ingredients \(6\) Check against Preferences$/);
  assert.match(cards[1], /Last cooked on .*, 19 days ago/);
  const said = await text(page);
  assert.match(said, /10 notes in Recipes\.\s+4 with a cooking date\s+3 without a date\s+2 left out\s+1 couldn't be checked/);
  assert.match(said, /longest ago comes first\. Cooked on the same day: by name\./);
  assert.match(said, /isn't a check for allergies or diets/);
  assert.match(said, /peanuts \(in 1\), celery \(in 1\)/);
  assert.doesNotMatch(said, /never/i);
  assert.equal(await page.$eval(".rs-card a", (a) => decodeURIComponent(a.hash)), "#/food/Recipes/Lemon bowls.md");
  await shot(page, "desktop-light");
});
await check("what is left out and what couldn't be checked say why, with the line", async () => {
  await unfold(page, "left");
  await unfold(page, "unchecked");
  const parts = await all(page, "details.rs-part[open] .rs-rows > li");
  assert.match(parts[0], /^Pie .*Some butter and flour/);
  assert.match(parts[1], /^Noodles Names “peanuts”, ?.*|^Noodles Names “peanuts”: .?2 tbsp peanut butter/);
  assert.match(parts[2], /^Tomato soup Names “celery” outside its ingredients: .?Serve it with celery salt/);
});
await check("more are shown on a press, which goes to the first new one; the parts stay open", async () => {
  assert.equal(await page.$eval('[data-rs="more dated"]', (e) => e.innerText), "Show 1 more recipe");
  await press(page, "more dated");
  await until(page, () => document.activeElement?.dataset.rs === "open Recipes/Oat jars.md");
  assert.deepEqual(await names(page, DATED), ["Lemon bowls", "Apple cake", "Bean stew", "Oat jars"]);
  assert.equal((await page.$$("details.rs-part[open]")).length, 2);
});
await close(page);

await check("“I cooked this” writes one line, only when its day is saved; a day to come is refused", async () => {
  page = await open();
  await press(page, "cook Recipes/Leek soup.md");
  await until(page, () => document.activeElement?.type === "date");
  assert.equal(await page.evaluate(() => document.activeElement.value), "2026-12-29");
  assert.equal(await page.evaluate(() => document.querySelector(".topbar .dirty, .crumbs .dirty, .dirty")), null, "nothing is written yet");
  await type(page, "day Recipes/Leek soup.md", "2026-12-30");
  await submit(page);
  await until(page, () => /still to come/.test(document.querySelector(".rs-form [role=alert]").textContent));
  await type(page, "day Recipes/Leek soup.md", "");
  await submit(page);
  await until(page, () => /Pick the day/.test(document.querySelector(".rs-form [role=alert]").textContent));
  await type(page, "day Recipes/Leek soup.md", "2026-12-28");
  await shot(page, "cooked-desktop-light");
  await submit(page);
  await until(page, () => /^Leek soup: cooked on /.test(document.querySelector(".rs-notice p")?.innerText) && document.activeElement.dataset.rs === "notice");
  assert.deepEqual(await names(page, UNKNOWN), ["Hostile", "Rice salad"]);
  assert.match(await text(page), /5 with a cooking date/);
  assert.equal(await save(page), with_("cooked: 2026-12-20 [[Oat jars]]\n", "cooked: 2026-12-20 [[Oat jars]]\ncooked: 2026-12-28 [[Leek soup]]\n"));
  await press(page, "undo");
  await until(page, () => !document.querySelector(".rs-notice"));
  assert.equal(await save(page), HOME);
  await close(page);
  reset();
});
await check("a day that is there already isn't written twice", async () => {
  page = await open();
  await press(page, "cook Recipes/Lemon bowls.md");
  await type(page, "day Recipes/Lemon bowls.md", "2026-12-01");
  await submit(page);
  await until(page, () => /in your cooking dates already/.test(document.querySelector(".rs-form [role=alert]").textContent));
  await close(page);
});
await check("“Not now” puts one away for 7 days, with Undo, and it can be brought back", async () => {
  page = await open();
  await press(page, "away Recipes/Lemon bowls.md");
  await until(page, () => /^Lemon bowls stays away until .*2027/.test(document.querySelector(".rs-notice p")?.innerText));
  assert.deepEqual(await names(page, DATED), ["Apple cake", "Bean stew", "Oat jars"]);
  assert.match(await text(page), /peanuts \(in 1\), celery \(in 1\)/, "drawn again, the counts stay");
  await shot(page, "away-desktop-light");
  assert.equal(await save(page), with_("[[Oat jars]]\n```", "[[Oat jars]]\nnot now: 2026-12-29 [[Lemon bowls]]\n```"));
  await press(page, "undo");
  await until(page, () => document.querySelector(".rs-card a").innerText === "Lemon bowls" && document.activeElement.innerText === "Lemon bowls");
  await press(page, "away Recipes/Bean stew.md");
  await unfold(page, "later");
  await press(page, "back Recipes/Bean stew.md");
  await until(page, () => !document.querySelector('[data-rs="later"]'));
  assert.equal(await save(page), HOME);
  await close(page);
  reset();
});
await check("what's at home changes the order and says how; emptied, it's gone", async () => {
  page = await open();
  await unfold(page, "home");
  await type(page, "home-field", "lemon, 200 g rice, flour");
  await submit(page);
  await until(page, () => /2 things you have: lemon, rice\. Also needs 4 others/.test(document.querySelector(".rs-card").innerText));
  assert.deepEqual(await names(page, DATED), ["Lemon bowls", "Apple cake", "Bean stew"]);
  assert.deepEqual((await names(page, UNKNOWN))[0], "Rice salad");
  assert.match(await text(page), /First what uses the most things you have at home/);
  await page.evaluate(() => document.querySelector('[data-rs="items Recipes/Lemon bowls.md"]').click());
  assert.deepEqual((await all(page, ".rs-card:first-child .rs-inside[open] li")).slice(0, 3), ["1 tin of chickpeas, rinsed", "1 lemon at home: lemon", "200 g rice at home: rice"]);
  await shot(page, "home-desktop-light");
  assert.equal(await save(page), with_("cooked: 2026-12-01", "have: lemon, 200 g rice, flour\nchecked: 2026-12-29\ncooked: 2026-12-01"));
  await type(page, "home-field", "flour");
  await submit(page);
  await until(page, () => document.querySelector(".rs-card a").innerText === "Apple cake");
  await type(page, "home-field", "");
  await submit(page);
  await until(page, () => document.querySelector(".rs-card a").innerText === "Lemon bowls");
  assert.equal(await save(page), HOME);
  await close(page);
  reset();
});
await check("a cooking date is corrected and removed in its own line, and the order follows", async () => {
  page = await open();
  assert.equal(await page.$eval('[data-rs="dates"]', (e) => e.innerText.trim() + e.parentElement.open), "Cooking dates (5)false");
  await unfold(page, "dates");
  assert.match((await all(page, ".rs-row"))[0], /2026 Oat jars$|Oat jars/);
  await press(page, "change 3");
  await until(page, () => document.activeElement?.type === "date" && document.activeElement.value === "2026-11-20");
  await type(page, "date", "2026-12-20");
  await submit(page);
  await until(page, () => /has that day already/.test(document.querySelector(".rs-form [role=alert]")?.textContent));
  await type(page, "date", "2026-11-21");
  await submit(page);
  await until(page, () => !document.querySelector(".rs-form [data-rs^=date]"));
  await press(page, "remove 6");
  await until(page, () => document.querySelector(".rs-card a").innerText === "Oat jars");
  assert.equal(await save(page), with_("2026-11-20", "2026-11-21").replace("cooked: 2026-12-20 [[Oat jars]]\n", ""));
  await press(page, "undo");
  await until(page, () => document.querySelector(".rs-card a").innerText === "Lemon bowls");
  await press(page, "add");
  await type(page, "name", "Leek soup");
  await submit(page);
  await until(page, () => document.querySelector('[data-rs="dates"]').innerText.includes("(6)"));
  assert.equal(await save(page), with_("2026-11-20", "2026-11-21").replace("[[Oat jars]]\n```", "[[Oat jars]]\ncooked: 2026-12-29 [[Leek soup]]\n```"));
  await close(page);
  reset();
});
await check("wrong lines and dates are named and not used, and can be mended; HTML in a recipe stays letters", async () => {
  page = await open("Odd.md");
  assert.deepEqual((await all(page, ".rs-wrong li")).length, 2);
  assert.match(await text(page), /4 cooking dates aren't used/);
  assert.match(await text(page), /You looked on .*28 days ago.*isn't used/);
  assert.deepEqual(await names(page, DATED), ["Hostile"]);
  await unfold(page, "dates");
  const rows = await all(page, ".rs-row");
  assert.match(rows[0], /2026-02-30.*isn't a day in the calendar/);
  assert.match(rows[1], /still to come/);
  assert.match(rows[2], /No note is called “Lemn bowls”/);
  assert.match(rows[3], /as a link/);
  assert(rows.some((x) => /Home Not in Recipes, so it isn't suggested/.test(x)), rows.join("\n"));
  assert(rows.some((x) => /counts once/.test(x)));
  await shot(page, "odd-desktop-light");
  await press(page, "change 4");
  await until(page, () => /Did you mean Lemon bowls\?/.test(document.querySelector('[data-rs^="near "]')?.textContent));
  await press(page, "near");
  await submit(page);
  await until(page, () => !document.querySelector('[data-rs^="date "]'));
  await press(page, "change 5");
  await submit(page);
  await until(page, () => !document.querySelector('[data-rs^="date "]'));
  await press(page, "change 2");
  assert.equal(await page.$eval('[data-rs^="date "]', (e) => e.value), "");
  await type(page, "date", "2026-02-28");
  await submit(page);
  await until(page, () => /1 cooking date isn't used/.test(document.querySelector(".recipe-suggestions").innerText));
  assert.equal(await save(page), first["Odd.md"].replace("Lemn", "Lemon").replace("2026-12-02 Bean stew", "2026-12-02 [[Bean stew]]").replace("2026-02-30", "2026-02-28"));
  await press(page, "more dated");
  await page.evaluate(() => document.querySelectorAll(".rs-inside summary").forEach((e) => e.click()));
  assert((await text(page)).includes("<script>window.hacked=1</script> salt"));
  assert.equal(await page.evaluate(() => window.hacked), undefined);
  assert.equal(await page.$(".recipe-suggestions :is(img, script, b, strong, a[href^=http])"), null);
  await close(page);
  reset();
});
await check("with no folder the block asks for one, and offers the one about recipes", async () => {
  page = await open("Begin.md");
  assert.equal(await page.$eval('[data-rs="folder"]', (e) => e.value), "Recipes");
  await shot(page, "begin-desktop-light");
  await submit(page);
  await until(page, () => document.querySelector(".rs-card a")?.innerText === "Lemon bowls");
  await until(page, () => document.activeElement?.dataset.rs === "title" && /^Looking in Recipes\. 10 notes, \d+ to suggest\.$/.test(document.querySelector(".rs-said").textContent));
  assert.equal(await save(page), `# Begin\n\n${block("from: Recipes", "cooked: 2026-12-01 [[Lemon bowls]]")}`);
  await close(page);
  page = await open("Typo.md");
  assert.match(await text(page), /There's no folder “Recipe” in this vault/);
  await submit(page);
  await until(page, () => document.querySelector(".rs-card"));
  assert.equal(await save(page), `# Typo\n\n${block("from: Recipes")}`);
  await close(page);
  reset();
});
await check("words to avoid are set on the page, near the top while there are none; the notice leads to the suggestions", async () => {
  page = await open("Plain.md");
  const order = () => page.evaluate(() => [...document.querySelectorAll(".recipe-suggestions .rs-part")].map((e) => e.querySelector("summary, .rs-sub").innerText.replace(/ \(.*/, "")));
  assert.equal((await order())[0], "Words to avoid: none yet");
  await unfold(page, "avoid");
  await shot(page, "avoid-desktop-light");
  await type(page, "avoid-field", "celery, lemons");
  await submit(page);
  await until(page, () => /noted/.test(document.querySelector(".rs-notice p")?.innerText) && document.activeElement.dataset.rs === "notice");
  assert(!(await names(page, DATED)).length && !(await names(page, UNKNOWN)).includes("Rice salad"));
  assert.match(await text(page), /celery \(in 1\), lemons \(in 3\)/);
  assert.notEqual((await order())[0], "Words to avoid");
  assert.match(await page.$eval('[data-rs="avoid"]', (e) => e.parentElement.innerText), /isn't a check for allergies/);
  assert.equal(await save(page), `# Plain\n\n${block("from: Recipes", "avoid: celery, lemons", "cooked: 2026-12-01 [[Lemon bowls]]")}`);
  await press(page, "see");
  await until(page, () => document.activeElement?.dataset.rs === "group unknown");
  await type(page, "avoid-field", "");
  await submit(page);
  await until(page, () => document.querySelector(".rs-card a").innerText === "Lemon bowls");
  assert.equal(await save(page), first["Plain.md"]);
  await close(page);
  reset();
});
await check("after a save the notice with Undo is in view, clear of the feedback card", async () => {
  page = await open("Home.md", { width: 1000, height: 600 });
  await unfold(page, "home");
  await type(page, "home-field", "lemon");
  await page.evaluate(() => { document.querySelector('[aria-label="At home now"] [type=submit]').scrollIntoView({ block: "end" }); });
  await submit(page, '[aria-label="At home now"]');
  await until(page, () => document.activeElement?.dataset.rs === "notice");
  const at = await page.evaluate(() => { const r = document.querySelector(".rs-notice").getBoundingClientRect(), c = document.querySelector(".suggestion-box").getBoundingClientRect(), m = document.querySelector("#main").getBoundingClientRect(); return { top: r.top - m.top, bottom: r.bottom, card: c.top }; });
  assert(at.top >= 0 && at.bottom <= at.card, JSON.stringify(at));
  await page.screenshot({ path: `${OUT}/notice-desktop-light.png` });
  await close(page);
  reset();
});
await check("the counts at the top go to their parts and open them", async () => {
  page = await open();
  for (const id of ["left", "unchecked", "group unknown"]) {
    await press(page, `count ${id}`);
    await until(page, (id) => document.activeElement?.dataset.rs === id && (document.activeElement.parentElement.open ?? true), id);
    assert(await page.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= 0 && r.bottom < innerHeight; }), id);
  }
  await close(page);
});
await check("what no recipe in a group has is said once above them, what some lack on their own row", async () => {
  page = await open("Plain.md");
  await press(page, "more unknown");
  const said = await page.evaluate(() => [...document.querySelectorAll("div.rs-part")].map((e) => [e.querySelector(".rs-hint").innerText, e.querySelectorAll(".rs-card").length, (e.innerText.match(/No review state/g) ?? []).length]));
  assert.doesNotMatch(await text(page), /has no cooking date for it/);
  assert(said[1][2] > 0 && said[1][2] < said[1][1], JSON.stringify(said));
  docs["Plain.md"] = `# Plain\n\n${block("from: Recipes", "avoid: salt, oats")}`;
  await close(page);
  page = await open("Plain.md");
  assert.match(await text(page), /None of them has a review state or a “Check against Preferences” part\./);
  assert.doesNotMatch(await text(page), /No review state|No “Check against/);
  await close(page);
  reset();
});
await check("“Not now” goes by the day of the press, also when the page was opened the day before", async () => {
  page = await open();
  await page.evaluate(() => { window.passed = 86400000; });
  await press(page, "away Recipes/Lemon bowls.md");
  await until(page, () => document.querySelector(".rs-notice"));
  assert.match(await save(page), /not now: 2026-12-30 \[\[Lemon bowls\]\]/);
  await close(page);
  reset();
});
await check("“from: /” looks in the whole vault, and counts the notes that are no recipes", async () => {
  page = await open("Everything.md");
  assert.match(await text(page), /\d+ notes in the whole vault\. \d+ of them have no list of ingredients, so they aren't taken as recipes\./);
  assert.deepEqual(await names(page, DATED), ["Lemon bowls"]);
  assert.doesNotMatch(await text(page), /Begin/);
  await close(page);
});
await check("many very long recipes are read while the page goes on answering, and only once", async () => {
  const long = `${"Stir it well and wait for a while. ".repeat(27)}\n\n`.repeat(195);
  for (let i = 0; i < 40; i++) docs[`Long/Dish ${i}.md`] = recipe(`Dish ${i}`, ["1 egg"], { after: `\n${long}` });
  docs["Long.md"] = `# Long\n\n${block("from: Long", "avoid: celery, peanuts")}`;
  page = await open("Long.md", { wait: false });
  await until(page, () => /Looking for recipes in Long…/.test(document.querySelector(".recipe-suggestions [data-waits]")?.textContent));
  await page.evaluate(() => { window.longest = 0; let last = performance.now(); setInterval(() => { longest = Math.max(longest, performance.now() - last); last = performance.now(); }, 5); });
  await page.waitForSelector(".rs-card", { timeout: 20000 });
  const longest = await page.evaluate(() => window.longest), again = await page.evaluate(() => { const start = performance.now(); document.querySelector('[data-rs^="away "]').click(); return performance.now() - start; });
  console.log(`  longest wait: ${Math.round(longest)} ms, a press after: ${Math.round(again)} ms`);
  assert(longest < 1000 && again < 500 && await page.$(".rs-notice"), `${longest} ${again}`);
  await close(page);
  reset();
});
await check("a recipe that can't be read says so, and is read on Try again", async () => {
  lost.add("Recipes/Lemon bowls.md");
  page = await open();
  await unfold(page, "unchecked");
  assert.match(await text(page), /Lemon bowls\s+This note couldn't be read/);
  lost.clear();
  await press(page, "retry");
  await until(page, () => document.querySelector(".rs-card a")?.innerText === "Lemon bowls");
  await close(page);
});
await check("what's typed stays, with the focus and the caret, when the note is drawn again and other buttons are pressed", async () => {
  page = await open();
  await unfold(page, "home");
  await press(page, "cook Recipes/Lemon bowls.md");
  await type(page, "day Recipes/Lemon bowls.md", "2026-12-25");
  await press(page, "home-field");
  await page.keyboard.type("lemon, rice");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  await page.evaluate(() => { document.querySelector(".rs-form").dataset.old = "1"; });
  await press(page, "more dated");
  await until(page, () => !document.querySelector(".rs-form[data-old]"));
  assert.deepEqual(await page.evaluate(() => [document.querySelector('[data-rs^="day "]').value, document.querySelector('[data-rs="home-field"]').value]), ["2026-12-25", "lemon, rice"]);
  await press(page, "away Recipes/Apple cake.md");
  await until(page, () => document.querySelector(".rs-notice"));
  assert.deepEqual(await page.evaluate(() => [document.querySelector('[data-rs^="day "]').value, document.querySelector('[data-rs="home-field"]').value]), ["2026-12-25", "lemon, rice"]);
  await close(page);
  reset();
});
await check("a day typed halfway stays while something else is pressed", async () => {
  page = await open();
  await press(page, "cook Recipes/Lemon bowls.md");
  await until(page, () => document.activeElement?.type === "date");
  await page.keyboard.press("Backspace"); // one part of the day is empty now, so the field has no value
  const half = () => page.$eval('[data-rs^="day "]', (e) => [e.value, e.validity.badInput]);
  assert.deepEqual(await half(), ["", true]);
  await press(page, "away Recipes/Apple cake.md");
  await until(page, () => document.querySelector(".rs-notice"));
  assert.deepEqual(await half(), ["", true]);
  await close(page);
});
await check("while recipes are looked for the block says so; words typed meanwhile stay, with the caret, when they come", async () => {
  let go;
  gate = new Promise((done) => { go = done; });
  page = await open("Home.md", { wait: false });
  await page.waitForSelector(".recipe-suggestions [data-waits]");
  assert.match(await text(page), /Looking for recipes in Recipes…/);
  assert.equal(await page.$(".rs-card"), null, "no order is shown before all are read");
  await unfold(page, "home");
  await press(page, "home-field");
  await page.keyboard.type("lemon, rice");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowLeft");
  gate = null;
  go();
  await page.waitForSelector(".rs-card");
  assert.deepEqual(await page.evaluate(() => { const a = document.activeElement; return [a.dataset.rs, a.value, a.selectionStart]; }), ["home-field", "lemon, rice", 7]);
  await close(page);
});
await check("an edit made in the note meanwhile isn't lost: the press says to look again", async () => {
  page = await open();
  await page.evaluate(() => { window.old = document.querySelector('[data-rs="away Recipes/Lemon bowls.md"]'); });
  await press(page, "away Recipes/Bean stew.md");
  await until(page, () => document.querySelector(".rs-notice"));
  await page.evaluate(() => window.old.click());
  await until(page, () => /changed meanwhile/.test(document.querySelector("#toast")?.textContent));
  assert.equal(await save(page), with_("[[Oat jars]]\n```", "[[Oat jars]]\nnot now: 2026-12-29 [[Bean stew]]\n```"));
  await close(page);
  reset();
});
await check("1,000 recipes and 2,000 dates: drawn and pressed without a wait", async () => {
  for (let i = 0; i < 1000; i++) docs[`Many/Dish ${i}.md`] = recipe(`Dish ${i}`, Array.from({ length: 10 }, (_, j) => `${j + 1} g thing ${j}`));
  docs["Big.md"] = `# Big\n\n${block("from: Many", "avoid: celery", ...Array.from({ length: 2000 }, (_, i) => `cooked: 2026-${String(1 + (i % 11)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")} [[Dish ${i % 990}]]`))}`;
  page = await open("Big.md");
  assert.match(await text(page), /1000 notes in Many\.\s+990 with a cooking date\s+10 without a date/);
  await unfold(page, "dates");
  assert.equal((await page.$$(".rs-row")).length, 50);
  assert.match(await text(page), /50 of 2000 shown/);
  const ms = await page.evaluate(() => { const start = performance.now(); document.querySelector('[data-rs="more dated"]').click(); return performance.now() - start; });
  const press1 = await page.evaluate(() => { const start = performance.now(); document.querySelector('[data-rs^="away "]').click(); return performance.now() - start; });
  console.log(`  more: ${Math.round(ms)} ms, not now: ${Math.round(press1)} ms`);
  assert(ms < 1000 && press1 < 2000, `${ms} ${press1}`);
  await close(page);
  reset();
});
await check("a note with Windows line ends changes in its one line", async () => {
  page = await open("Windows.md");
  await unfold(page, "dates");
  await press(page, "remove 1");
  await until(page, () => document.querySelector('[data-rs="dates"]').innerText.includes("(0)"));
  assert.equal((await save(page)).replace(/\r\n/g, "\n"), "# Windows\n\n```recipe-suggestions\nfrom: Recipes\n```\n\nText after.\n");
  await close(page);
  reset();
});
await check("two blocks in one note stay apart; one in a list, a callout or a locked note is only read", async () => {
  page = await open("Two.md");
  await page.evaluate(() => document.querySelector('.recipe-suggestions[data-n="1"] [data-rs^="away "]').click());
  await until(page, () => document.querySelector('.recipe-suggestions[data-n="1"] .rs-notice') && document.activeElement.closest(".recipe-suggestions").dataset.n === "1");
  assert.equal(await page.$('.recipe-suggestions[data-n="0"] .rs-notice'), null);
  assert.equal(await save(page), first["Two.md"].replace("[[Bean stew]]\n", "[[Bean stew]]\nnot now: 2026-12-29 [[Bean stew]]\n"));
  await close(page);
  for (const note of ["Listed.md", "Callout.md", "Locked.md"]) {
    page = await open(note);
    assert.deepEqual(await names(page, DATED), ["Oat jars"], note);
    assert.equal(await page.$(".recipe-suggestions :is(.rs-actions, .rs-form, input, .icon-btn)"), null, note);
    if (note !== "Locked.md") assert.match(await text(page), /put its block directly in the note/, note);
    await close(page);
  }
  reset();
});
await check("a vault that can only be read shows it all, without controls that write", async () => {
  push = false;
  page = await open();
  await until(page, () => !document.querySelector('.recipe-suggestions [data-rs^="cook "]'));
  assert.deepEqual(await names(page, DATED), ["Lemon bowls", "Apple cake", "Bean stew"]);
  await unfold(page, "dates");
  assert.equal(await page.$(".recipe-suggestions :is(input, select, .icon-btn, .rs-actions)"), null);
  await close(page);
  push = true;
});
await check("on paper every part is open and no control is left", async () => {
  page = await open("Odd.md");
  await page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  assert.deepEqual(await page.$$eval("#print-note .rs-cards .rs-name a", (els) => els.map((e) => e.innerText)).then((x) => x.sort()), ["Apple cake", "Bean stew", "Hostile", "Leek soup", "Lemon bowls", "Noodles", "Oat jars", "Pie", "Rice salad", "Tomato soup"], "those behind “Show more” too");
  await page.emulateMediaType("print");
  const paper = await page.evaluate(() => { const p = document.querySelector("#print-note .recipe-suggestions"); return { text: p.innerText, closed: p.querySelectorAll("details:not([open])").length, controls: p.querySelectorAll("button, input, form, select").length }; });
  assert.deepEqual([paper.closed, paper.controls], [0, 0]);
  assert.match(paper.text, /isn't a day in the calendar/);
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
const cardShows = (page) => page.$eval(".suggestion-box", (e) => getComputedStyle(e).display !== "none");
for (const width of [390, 320]) await check(`phone, ${width} px: the feedback card covers no button of the block, and is there on other notes`, async () => {
  page = await open("Home.md", { width, height: 640, phone: true });
  assert.equal(await cardShows(page), false);
  await tapLow(page, at("cook Recipes/Lemon bowls.md")); // the first tap on the page
  await page.waitForSelector(".rs-form");
  await shot(page, `cooked-phone-${width}`);
  await page.evaluate(() => { location.hash = "#/food/Recipes/Leek%20soup.md"; });
  await until(page, () => document.querySelector(".preview h1")?.innerText === "Leek soup" && getComputedStyle(document.querySelector(".suggestion-box")).display !== "none");
  await close(page);
});
for (const width of [390, 320]) await check(`phone, ${width} px: low buttons work with a real tap, also straight from typing`, async () => {
  page = await open("Home.md", { width, height: 700, phone: true });
  await press(page, "cook Recipes/Leek soup.md");
  await page.waitForSelector(".rs-form");
  await tapLow(page, ".rs-form [type=submit]");
  await until(page, () => /^Leek soup/.test(document.querySelector(".rs-notice p")?.innerText));
  await unfold(page, "home");
  await until(page, () => { const el = document.querySelector('[data-rs="home-field"]'); el.focus(); return document.activeElement === el; });
  await page.keyboard.type("lemon");
  await tapLow(page, '[data-rs="away Recipes/Rice salad.md"]');
  await until(page, () => /^Rice salad stays away/.test(document.querySelector(".rs-notice p")?.innerText));
  assert.equal(await page.$eval('[data-rs="home-field"]', (e) => e.value), "lemon");
  await press(page, "home-field");
  await tapLow(page, '[aria-label="At home now"] [type=submit]');
  await until(page, () => /1 thing you have: lemon/.test(document.querySelector(".rs-card").innerText));
  await unfold(page, "dates");
  await press(page, "change 5");
  await page.waitForSelector(at("name"));
  await tapLow(page, '[data-rs="remove 4"]');
  await until(page, () => /^Removed: /.test(document.querySelector(".rs-notice p")?.innerText) && document.querySelector('[data-rs^="name "]'));
  await close(page);
  reset();
});
/** The whole job, each step by `use`: a tap, or keys alone. */
async function wholeJob(page, use, write) {
  await use(at("cook Recipes/Lemon bowls.md"));
  await page.waitForSelector(".rs-form");
  await use(".rs-form [type=submit]");
  await until(page, () => /^Lemon bowls: cooked/.test(document.querySelector(".rs-notice p")?.innerText));
  await use(at("away Recipes/Apple cake.md"));
  await until(page, () => /^Apple cake stays/.test(document.querySelector(".rs-notice p")?.innerText));
  await use(at("undo"));
  await until(page, () => !document.querySelector(".rs-notice"));
  await use(at("more dated"));
  await use(at("home"));
  await until(page, () => document.querySelector('[data-rs="home"]').parentElement.open);
  await write(at("home-field"), "beans");
  await use('.rs-part [aria-label="At home now"] [type=submit]');
  await until(page, () => document.querySelector(".rs-card a").innerText === "Bean stew");
  await use(at("dates"));
  await until(page, () => document.querySelector('[data-rs="dates"]').parentElement.open);
  await use(at("remove 6"));
  await until(page, () => /^Removed: /.test(document.querySelector(".rs-notice p")?.innerText));
  await use(at("add"));
  await page.waitForSelector(at("name"));
  await write(at("name"), "Rice salad");
  await use('[aria-label="Add a cooking date"] [type=submit]');
  await until(page, () => /^Rice salad: cooked/.test(document.querySelector(".rs-notice p")?.innerText));
  const saved = await save(page);
  assert.equal(saved, with_("cooked: 2026-12-01", "have: beans\nchecked: 2026-12-29\ncooked: 2026-12-01").replace("cooked: 2026-12-10 [[Bean stew]]\n", "").replace("[[Oat jars]]\n```", "[[Oat jars]]\ncooked: 2026-12-29 [[Lemon bowls]]\ncooked: 2026-12-29 [[Rice salad]]\n```"));
}
for (const width of [390, 320]) await check(`the whole job with taps, at ${width} px`, async () => {
  page = await open("Home.md", { width, height: 640, phone: true });
  const use = async (selector) => { const el = await page.waitForSelector(selector); await el.evaluate((e) => e.scrollIntoView({ block: "center" })); await el.tap(); assert.deepEqual(await fits(page), []); };
  await wholeJob(page, use, async (selector, words) => { await use(selector); await page.$eval(selector, (e) => e.select()); await page.keyboard.type(words); });
  await close(page);
  reset();
});
await check("the whole job with the keyboard alone", async () => {
  page = await open("Home.md", { width: 1000 });
  /** Tab, onwards or back, until the control has the keyboard. */
  const go = async (selector) => {
    await page.waitForSelector(selector);
    const back = await page.evaluate((s) => { const el = document.querySelector(s); return !!(document.activeElement.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING) && document.activeElement !== document.body; }, selector);
    for (let i = 0; i < 200; i++) {
      if (await page.evaluate((s) => document.activeElement === document.querySelector(s), selector)) return assert(await page.evaluate(() => document.activeElement.matches(":focus-visible")), `${selector} shows its focus`);
      if (back) await page.keyboard.down("Shift");
      await page.keyboard.press("Tab");
      if (back) await page.keyboard.up("Shift");
    }
    throw Error(`${selector} isn't reached with Tab`);
  };
  await wholeJob(page, async (selector) => { await go(selector); await page.keyboard.press("Enter"); },
    async (selector, words) => { await go(selector); await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control"); await page.keyboard.type(words); });
  await press(page, "cook Recipes/Leek soup.md");
  await until(page, () => document.activeElement?.type === "date");
  await page.keyboard.press("Escape");
  await until(page, () => document.activeElement?.dataset.rs === "cook Recipes/Leek soup.md");
  await close(page);
  reset();
});
for (const [scheme, width] of [["light", 390], ["dark", 390], ["light", 320], ["dark", 320]]) await check(`phone, ${scheme}, ${width} px: it fits, and what is pressed is big enough`, async () => {
  page = await open("Odd.md", { scheme, width, height: 844, phone: true });
  await press(page, "cook Recipes/Hostile.md");
  for (const id of ["dates", "home"]) await unfold(page, id);
  await press(page, "change 4");
  await page.waitForSelector(at("near"));
  assert.deepEqual(await fits(page), []);
  const small = await page.$$eval(".recipe-suggestions :is(button:not(.fold), input, select, summary, .rs-name a)", (els) => els.filter((e) => e.getClientRects().length).map((e) => [e.dataset.rs ?? e.textContent, e.getBoundingClientRect()]).filter(([, r]) => r.height < 43.5 || r.width < 43.5).map(([name, r]) => `${name} ${r.width} x ${r.height}`));
  assert.deepEqual(small, []);
  await shot(page, `phone-${width}-${scheme}`);
  await close(page);
  page = await open("Home.md", { scheme, width, height: 844, phone: true });
  assert.deepEqual(await fits(page), []);
  await shot(page, `phone-home-${width}-${scheme}`);
  await close(page);
});
await check("dark, on a computer; every control has a name of its own; a folded block says what it is", async () => {
  page = await open("Home.md", { scheme: "dark" });
  for (const id of ["dates", "left", "unchecked", "home"]) await unfold(page, id);
  await shot(page, "desktop-dark");
  const all = await page.$$eval(".recipe-suggestions :is(button:not(.fold), input, select)", (els) => els.map((e) => e.getAttribute("aria-label") || e.labels?.[0]?.textContent.trim() || e.textContent.trim()));
  assert(all.every(Boolean));
  assert.equal(new Set(all).size, all.length, all.join("\n"));
  await page.evaluate(() => document.querySelector(".recipe-suggestions > .fold").click());
  await until(page, () => document.querySelector(".recipe-suggestions").classList.contains("folded"));
  assert.match(await text(page), /Recipe suggestions · 7 recipes/);
  await close(page);
});
await check("the starter vault's block and the guide's example draw as they are", async () => {
  const read = (path) => fs.readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
  for (const key of Object.keys(docs)) if (key.startsWith("Recipes/")) delete docs[key];
  docs["Cook.md"] = read("examples/personal-notes/Notes/What to cook.md");
  for (const name of ["Apple oat jars", "Baked sweet potatoes", "Lemon chickpea bowls", "Red lentil soup"]) docs[`Recipes/${name}.md`] = read(`examples/personal-notes/Recipes/${name}.md`);
  page = await open("Cook.md");
  assert.deepEqual([await names(page, DATED), await names(page, UNKNOWN)], [["Apple oat jars", "Red lentil soup", "Lemon chickpea bowls"], ["Baked sweet potatoes"]]);
  await shot(page, "starter-desktop-light");
  await close(page);
  for (const key of Object.keys(docs)) if (key.startsWith("Recipes/")) delete docs[key];
  docs["Markdown and blocks.md"] = read("example-vault/How To/Markdown and blocks.md");
  for (const name of ["Apple crumble", "Red lentil soup", "Tomato pasta"]) docs[`Recipes/${name}.md`] = read(`example-vault/Recipes/${name}.md`);
  page = await open("Markdown and blocks.md");
  assert.deepEqual([await names(page, DATED), await names(page, UNKNOWN)], [["Tomato pasta", "Red lentil soup"], ["Apple crumble"]]);
  await close(page);
  reset();
});
await browser.close();
console.log(`${passed} passed, ${errors.length} failed`);
if (errors.length) { console.log(errors.join("\n")); process.exit(1); }
