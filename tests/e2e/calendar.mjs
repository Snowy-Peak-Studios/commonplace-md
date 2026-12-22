// The ```calendar block, on fictional notes dated around a fixed day; every GitHub request is answered here and
// nothing may be written. Usage: BASE=http://127.0.0.1:<port>/ node calendar.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const NOW = "2026-12-12T10:00:00"; // a Saturday, on the page's own clock
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const cors = { "Access-Control-Allow-Origin": "*" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
const note = (props, title = "Note") => `---\n${Object.entries(props).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n# ${title}\n`;
const docs = {
  "Home.md": "# Plan\n\n```calendar\nview: month\n```\n\nText after.\n",
  "Wrong.md": "# Wrong\n\n```calendar\nview: year\n```\n",
  "Trips.md": "# Trips\n\n```calendar\nview: week\nfolder: notes\n```\n\n```calendar\nfolder: Nowhere\n```\n",
  "Tasks/Send the draft.md": note({ id: "T-6", status: "To Do", due: "2026-12-10" }),
  "Tasks/Fix the form.md": note({ id: "T-4", status: "Done", due: "2026-12-10" }),
  "Tasks/Write the long summary of everything we decided in the autumn.md": note({ id: "T-8", status: "In Progress", due: "2026-12-18" }),
  "Tasks/Undated.md": note({ id: "T-7", status: "To Do" }),
  "Notes/Team trip.md": note({ start: "2026-12-10", end: "2026-12-15" }),
  "Notes/Dentist.md": note({ date: "2026-12-10 14:30" }),
  "Notes/Book club.md": note({ date: "2026-12-10 19:00" }),
  "Notes/New year.md": note({ date: "2027-01-01" }),
};
const errors = [], writes = [];
let passed = 0;
const check = async (name, fn) => { try { await fn(); passed++; console.log("PASS " + name); } catch (e) { errors.push(`${name}: ${e.message}`); console.log("FAIL " + name + "\n" + e.message); } };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });

async function open(scheme = "light", size = { width: 1280, height: 900 }) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport(size);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.evaluateOnNewDocument((now) => {
    const Real = Date;
    let shift = new Real(now).getTime() - Real.now();
    window.moveClock = (ms) => { shift += ms; };
    window.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); } static now() { return Real.now() + shift; } };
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
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = Object.values(docs).find((t) => hash(t) === oid); repository[name] = text == null ? null : { text, isBinary: false }; }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() !== "GET") { writes.push(`${r.method()} ${u.pathname}`); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    if (u.pathname.includes("/contents/")) { const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])]; return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) })); }
    return r.respond(json({}, 404));
  });
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "plan", label: "Plan", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", inbox: "Home.md", notes: "Notes", vault: false };
    for (const [key, value] of [["repos", [repo]], ["token", "fixture-token"], ["user", { login: "example-user" }]]) localStorage.setItem("commonplace:" + key, JSON.stringify(value));
  });
  await page.goto(BASE + "#/plan/Home.md");
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".calendar .cal-week");
  return page;
}
const title = (page) => page.$eval(".cal-title", (e) => e.textContent);
const press = (page, id) => page.click(`.calendar [data-cal="${id}"]`);
const focus = (page) => page.evaluate(() => document.activeElement?.dataset?.cal ?? document.activeElement?.tagName);
const listed = (page) => page.$$eval(".cal-list li a", (a) => a.map((x) => x.textContent));
/** Which day of the week row a bar begins and ends on, from where it is on the screen. */
const barDays = (page, name) => page.evaluate((name) => [...document.querySelectorAll(".cal-bar")].filter((b) => b.textContent.includes(name)).map((b) => {
  const box = b.getBoundingClientRect(), under = (x) => [...b.parentElement.querySelectorAll(".cal-cell")].find((c) => { const r = c.getBoundingClientRect(); return r.left <= x && x <= r.right; })?.querySelector(".cal-day").dataset.day;
  return [under(box.left + 4), under(box.right - 4)];
}), name);
const fits = (page) => page.evaluate(() => { const c = document.querySelector(".calendar"), r = c.getBoundingClientRect(); return r.right <= innerWidth + 1 && [...c.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= r.right + 1); });

const page = await open();
await check("the month shows a task due December 10 on December 10, and no undated task", async () => {
  assert.equal(await title(page), await page.evaluate(() => new Date(Date.UTC(2026, 11, 12)).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" })));
  assert.deepEqual(await barDays(page, "T-6"), [["2026-12-10", "2026-12-10"]]);
  assert.equal(await page.$$eval(".calendar", (c) => c.some((x) => x.textContent.includes("Undated"))), false);
  assert.equal(await page.$eval(".cal-now .cal-day", (b) => b.dataset.day), "2026-12-12");
});
await check("a start and an end date show as one bar in each week", async () => assert.deepEqual(await barDays(page, "Team trip"), [["2026-12-10", "2026-12-13"], ["2026-12-14", "2026-12-15"]]));
await check("a late task and a done one are marked, for the eye and for screen readers", async () => {
  const bar = (id) => page.evaluate((id) => { const b = [...document.querySelectorAll(".cal-bar")].find((x) => x.textContent.includes(id)); return [b.querySelector(".cal-mark")?.textContent ?? "", b.getAttribute("aria-label")]; }, id);
  const [late, said] = await bar("T-6"), [done] = await bar("T-4"), [open] = await bar("T-8");
  assert.deepEqual([late, done, open], ["!", "✓", ""]);
  assert.match(said, /T-6 Send the draft · due · To Do, late · .*10/);
});
await check("a full day counts the rest, and opens with everything on it", async () => {
  assert.equal(await page.$eval('[data-cal="more-2026-12-10"]', (b) => b.getAttribute("aria-label").split(" ")[0]), "2");
  await page.screenshot({ path: `${OUT}/calendar-month-desktop-light.png` });
  await press(page, "more-2026-12-10");
  assert.equal((await listed(page)).length, 5);
  assert.equal(await focus(page), "view-day");
  await page.screenshot({ path: `${OUT}/calendar-day-desktop-light.png` });
});
await check("Back, Forward, Today and the views", async () => {
  await press(page, "forward");
  assert.deepEqual(await listed(page), ["Team trip"]);
  assert.equal(await focus(page), "forward");
  await press(page, "today");
  await press(page, "view-week");
  assert.equal(await page.$$eval(".cal-by-week .cal-list", (x) => x.length), 7);
  await page.screenshot({ path: `${OUT}/calendar-week-desktop-light.png` });
  await press(page, "back");
  assert.match(await page.$eval(".cal-empty", (e) => e.textContent), /No dates in this week/);
  await press(page, "today");
  await press(page, "view-month");
  assert.equal(await page.$eval(".cal-now .cal-day", (b) => b.dataset.day), "2026-12-12");
  assert.equal(await page.$$eval(".calendar > .fold", (b) => b.length), 1, "the note's fold arrow is still there");
  await page.click(".calendar > .fold");
  assert.equal(await page.$eval(".cal-head", (e) => e.getBoundingClientRect().height), 0);
  await page.click(".calendar > .fold");
});
await check("the keyboard moves over days and months, and opens a day", async () => {
  await page.focus('[data-cal="day-2026-12-12"]');
  for (const key of ["ArrowUp", "ArrowLeft", "ArrowDown"]) await page.keyboard.press(key);
  assert.equal(await focus(page), "day-2026-12-11");
  await page.keyboard.press("PageDown");
  assert.equal(await focus(page), "day-2027-01-11");
  await page.keyboard.press("PageUp");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Enter");
  assert.equal((await listed(page)).length, 5);
  await page.focus(".cal-list li a");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("Notes/Team%20trip.md"));
});
await check("coming back keeps the day that was open", async () => {
  await page.goBack();
  await page.waitForSelector(".cal-by-day");
  assert.equal((await listed(page)).length, 5);
});
await check("Today is still today after midnight, with the note left open", async () => {
  await page.evaluate(() => window.moveClock(24 * 3600 * 1000));
  await press(page, "today");
  await press(page, "view-month");
  assert.equal(await page.$eval(".cal-now .cal-day", (b) => b.dataset.day), "2026-12-13");
  assert.equal(await page.$eval('.cal-day[tabindex="0"]', (b) => b.dataset.day), "2026-12-13");
});
await check("a folder keeps the rest out, and a wrong option says so", async () => {
  await page.goto(BASE + "#/plan/Trips.md");
  await page.waitForSelector(".cal-by-week li");
  assert.equal((await listed(page)).some((x) => x.includes("T-")), false);
  assert.match(await page.$eval(".calendar-block", (e) => e.textContent), /No notes in the folder Nowhere/);
  await page.goto(BASE + "#/plan/Wrong.md");
  await page.waitForSelector(".calendar-block .bad");
  assert.match(await page.$eval(".calendar-block .bad", (e) => e.textContent), /day, week or month/);
});
for (const [name, scheme, size] of [["desktop-dark", "dark", { width: 1280, height: 900 }], ["phone-light", "light", { width: 375, height: 740, hasTouch: true, isMobile: true }], ["phone-dark", "dark", { width: 375, height: 740, hasTouch: true, isMobile: true }]]) await check(`it fits and works: ${name}`, async () => {
  const p = await open(scheme, size);
  if (size.width < 600) { await p.keyboard.press("Escape"); await new Promise((done) => setTimeout(done, 400)); }
  for (const view of ["month", "week", "day"]) {
    await p.$eval(`[data-cal="view-${view}"]`, (b) => b.click());
    await p.evaluate(() => document.querySelector(".calendar").scrollIntoView({ block: "center" }));
    assert.equal(await fits(p), true, `${view} stays inside its box`);
    await p.screenshot({ path: `${OUT}/calendar-${view}-${name}.png` });
  }
  if (size.width < 600) {
    await p.$eval('[data-cal="view-month"]', (b) => b.click());
    const at = await p.evaluate(() => { const c = document.querySelector('[data-day="2026-12-10"]').closest(".cal-cell"); c.scrollIntoView({ block: "center" }); const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.6]; });
    await p.touchscreen.tap(...at);
    await p.waitForSelector(".cal-by-day");
    assert.equal((await listed(p)).length, 5, "a tap on the bars opens that day");
  }
  await p.browserContext().close();
});
await check("nothing was written", async () => assert.deepEqual(writes, []));
await browser.close();
console.log(`${passed} passed, ${errors.length} failed`);
if (errors.length) { console.log(errors.join("\n")); process.exit(1); }
