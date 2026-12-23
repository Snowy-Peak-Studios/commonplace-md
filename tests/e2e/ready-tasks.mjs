// The ```ready-tasks block: what can start now, what waits and for what, by keyboard, on a phone and with GitHub out of
// reach. Fictional notes: every GitHub request is answered here and nothing may be written.
// Usage: BASE=http://127.0.0.1:<port>/ node ready-tasks.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const cors = { "Access-Control-Allow-Origin": "*" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
const task = (id, props = {}, criterion = "It works") => `---\n${Object.entries({ id, status: "To Do", ...props }).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n# Task\n\n- [ ] ${criterion}\n`;
const setup = (blocked_by) => JSON.stringify({ label: "Plan", tasks: { fields: { blocked_by } } });
const docs = {
  ".commonplace.json": setup({ on: true, prop: "needs" }),
  "Home.md": "# Plan\n\n```ready-tasks\n```\n\nText after.\n",
  "Tasks/Write the guide.md": task("T-1", { priority: "Low" }),
  "Tasks/Fix the button.md": task("T-2", { priority: "High" }),
  "Tasks/Pick a colour.md": task("T-3", { priority: "High" }, "Decide which colour"),
  "Tasks/Send the guide to everyone who asked for it in the autumn.md": task("T-4", { needs: '["[[Write the guide]]", "[[Draw the pictures]]"]' }),
  "Tasks/Print it.md": task("T-5", { needs: '["[[Write the guide]]"]' }),
  "Tasks/Draw the pictures.md": task("T-6", { status: "In Progress", assignee: "Ann Example" }),
  "Tasks/Old one.md": task("T-7", { status: "Done" }),
  "Tasks/Tidy up.md": task("T-8", { needs: '["[[Old one]]", "[[Lost page]]"]' }),
  "Tasks/Chicken.md": task("T-9", { needs: '["[[Egg]]"]' }),
  "Tasks/Egg.md": task("T-10", { needs: '["[[Chicken]]"]' }),
};
const errors = [], writes = [];
let down = false; // GitHub can't be reached
let lost = new Set(), asked = 0; // notes GitHub gives no answer for, and how often a text was asked for
let passed = 0;
const check = async (name, fn) => { try { await fn(); passed++; console.log("PASS " + name); } catch (e) { errors.push(`${name}: ${e.message}`); console.log("FAIL " + name + "\n" + e.message); } };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });

async function open(scheme = "light", size = { width: 1280, height: 900 }, wait = ".rt-part") {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setViewport(size);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote origin " + u.origin); return r.abort(); }
    if (down) return r.abort("internetdisconnected");
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
    if (u.pathname === "/graphql") {
      const query = JSON.parse(r.postData()).query, repository = {};
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = Object.values(docs).find((t) => hash(t) === oid); asked++; repository[name] = text == null || lost.has(text) ? null : { text, isBinary: false }; }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() !== "GET") { writes.push(`${r.method()} ${u.pathname}`); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/git/blobs/")) return r.respond(json({}, 502));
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
  await page.waitForSelector(wait);
  return page;
}
const part = (page, name) => page.$$eval(`.ready-tasks [aria-label="${name}"] > li`, (all) => all.map((li) => li.innerText.replace(/\s+/g, " ").trim()));
const fits = (page) => page.evaluate(() => { const c = document.querySelector(".ready-tasks"), r = c.getBoundingClientRect(); return r.right <= innerWidth + 1 && [...c.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= r.right + 1); });

const page = await open();
await check("what can start: the one that unblocks the most first, by the vault's own Blocked by", async () => {
  assert.deepEqual(await part(page, "Can start now"), ["T-1Write the guide Low Unblocks 2: T-5Print it, T-4Send the guide to everyone who asked for it in the autumn",
    "T-2Fix the button High", "T-8Tidy up Blocked by “Lost page”: no such task"]);
  assert.match(await page.$eval(".rt-note", (e) => e.textContent), /^1 free task left out: it needs a decision first/);
});
await check("what waits, for what, and who has that", async () => {
  const waiting = await part(page, "Waiting");
  assert.equal(waiting.length, 4);
  assert(waiting.includes("T-5Print it Waits for T-1Write the guide (To Do)"), waiting.join(" | "));
  assert(waiting.some((x) => x.includes("T-6Draw the pictures (In Progress, Ann Example)")), waiting.join(" | "));
});
await check("two tasks that block each other are named, and the note is drawn to its end", async () => {
  assert.match(await page.$eval(".rt-circle", (e) => e.textContent), /block each other.*T-10Egg, T-9Chicken/);
  assert((await page.$eval(".preview", (e) => e.innerText)).includes("Text after."));
  await page.screenshot({ path: `${OUT}/ready-tasks-desktop-light.png` });
});
await check("the block folds, and the keyboard opens a task", async () => {
  await page.click(".ready-tasks > .fold");
  assert.equal(await page.$eval(".rt-part", (e) => e.getBoundingClientRect().height), 0);
  await page.click(".ready-tasks > .fold");
  await page.focus('.ready-tasks [aria-label="Can start now"] li a');
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "T-5Print it");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("Tasks/Print%20it.md"));
});
await check("it shows again with GitHub out of reach", async () => {
  down = true;
  await page.goto(BASE + "#/plan/Home.md");
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".rt-part");
  assert.equal((await part(page, "Can start now")).length, 3);
  assert.equal((await part(page, "Waiting")).length, 4);
  assert.match(await page.$eval(".rt-note", (e) => e.textContent), /^1 free task left out/);
  down = false;
});
for (const [name, scheme, size] of [["desktop-dark", "dark", { width: 1280, height: 900 }], ["phone-light", "light", { width: 375, height: 740, hasTouch: true, isMobile: true }], ["phone-dark", "dark", { width: 375, height: 740, hasTouch: true, isMobile: true }]]) await check(`${name}: it stays inside the page`, async () => {
  const p = await open(scheme, size);
  if (size.width < 600) { await p.keyboard.press("Escape"); await new Promise((done) => setTimeout(done, 400)); }
  assert.equal(await fits(p), true);
  await p.screenshot({ path: `${OUT}/ready-tasks-${name}.png` });
  if (size.width < 600) {
    await p.$eval('.ready-tasks [aria-label="Can start now"] li a', (a) => a.scrollIntoView({ block: "center" }));
    await p.tap('.ready-tasks [aria-label="Can start now"] li a');
    await p.waitForFunction(() => location.hash.includes("Write%20the%20guide.md"));
  }
  await p.browserContext().close();
});
await check("tasks that can't be read aren't offered, hold up the ones that name them, and aren't asked for again and again", async () => {
  lost = new Set([docs["Tasks/Fix the button.md"], docs["Tasks/Draw the pictures.md"], docs["Tasks/Old one.md"]]);
  const p = await open();
  await p.waitForFunction(() => /couldn’t be read just now/.test(document.querySelector(".ready-tasks").textContent));
  assert.deepEqual((await part(p, "Can start now")).map((x) => x.slice(0, 3)), ["T-1"]);
  const waiting = await part(p, "Waiting");
  assert(waiting.some((x) => /^T-8.*Waits for Old one \(not read\)/.test(x)), waiting.join(" | "));
  assert.match(await p.$eval(".rt-note", (e) => e.textContent), /^3 tasks couldn’t be read just now, so they aren’t listed/);
  const before = asked;
  for (let i = 0; i < 5; i++) { await p.evaluate((i) => { location.hash = i % 2 ? "#/plan/Home.md" : "#/plan/Tasks/Print%20it.md"; }, i); await new Promise((done) => setTimeout(done, 200)); }
  assert(asked - before <= 3, `${asked - before} more texts asked for`);
  // One read before, changed on GitHub and lost then: its older fields say it's free, but it may be taken by now.
  lost = new Set();
  await p.goto(BASE + "#/plan/Home.md");
  await p.reload({ waitUntil: "networkidle0" });
  await p.waitForFunction(() => document.querySelectorAll('.ready-tasks [aria-label="Can start now"] > li').length === 3);
  const was = docs["Tasks/Fix the button.md"];
  docs["Tasks/Fix the button.md"] = task("T-2", { assignee: "Ann Example" });
  lost = new Set([docs["Tasks/Fix the button.md"]]);
  await p.reload({ waitUntil: "networkidle0" });
  await p.waitForFunction(() => /1 task couldn’t be read/.test(document.querySelector(".ready-tasks")?.textContent));
  assert.deepEqual((await part(p, "Can start now")).map((x) => x.slice(0, 3)), ["T-1", "T-8"]);
  docs["Tasks/Fix the button.md"] = was;
  lost = new Set();
  await p.browserContext().close();
});
await check("a long list folds its end away", async () => {
  for (let i = 20; i < 40; i++) docs[`Tasks/More ${i}.md`] = task(`T-${i}`);
  const p = await open();
  assert.equal((await part(p, "Can start now")).length, 23);
  const rest = await p.$eval(".rt-rest", (d) => [d.open, d.querySelector("summary").textContent]);
  assert.deepEqual(rest, [false, "13 more"]);
  await p.browserContext().close();
});
await check("without the Blocked by field it says so in one line, with the way to turn it on", async () => {
  docs[".commonplace.json"] = setup({ on: false });
  const p = await open("light", undefined, ".ready-tasks .rt-none");
  assert.equal(await p.$eval(".ready-tasks .rt-none", (e) => e.innerText.trim()), "This view needs the Blocked by field. Set up task fields to turn it on.");
  await p.browserContext().close();
});
await check("nothing was written", async () => assert.deepEqual(writes, []));
await browser.close();
console.log(`${passed} passed, ${errors.length} failed`);
if (errors.length) { console.log(errors.join("\n")); process.exit(1); }
