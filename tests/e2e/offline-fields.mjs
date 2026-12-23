// A vault with task fields of its own, loaded again with no connection or while GitHub fails to give its settings: the
// fields stay as they were, and newer ones are taken when GitHub answers. A fictional vault; every request is answered here.
// Usage: BASE=http://127.0.0.1:<port>/ node offline-fields.mjs <screenshot folder>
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
const task = (id, name, status) => `---\nid: G-${id}\nstage: ${status}\nbed: North\n---\n\n# ${name}\n`;
const BOARD = "# Garden board\n\n```board\ncolumns: Seed, Grown\n```\n";
const docs = { "Home.md": "# Home\n\nStart here.\n", "Board.md": BOARD, "Jobs/Weed.md": task(1, "Weed", "Seed"), "Jobs/Water.md": task(2, "Water", "Grown") };
const settings = (label) => JSON.stringify({ tasks: { folder: "Jobs", fields: { status: { prop: "stage", values: ["Seed", "Grown"] } }, custom: [{ name: label, prop: "bed", kind: "text" }] } });
let marker = settings("Garden bed"), online = true, failing = false;
const errors = [], writes = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const context = await browser.createBrowserContext();

async function open() {
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote origin " + u.origin); return r.abort(); }
    if (!online) return r.abort("internetdisconnected");
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
    if (u.pathname === "/graphql") {
      const query = JSON.parse(r.postData()).query, repository = {};
      if (query.includes("defaultBranchRef")) return r.respond(failing ? json({ message: "Server Error" }, 502) : json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: marker, oid: hash(marker) } } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
        const found = Object.entries(docs).find(([, text]) => hash(text) === oid);
        repository[name] = !found ? null : { text: found[1], isBinary: false };
      }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() === "PUT") { writes.push(u.pathname); return r.respond(json({ message: "no" }, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const path = blob ? Object.keys(docs).find((p) => hash(docs[p]) === blob) : decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    const text = docs[path];
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
/** Waits until this control has been the same one for half a second: the page draws it again while it still loads. */
const steady = (page, selector) => page.waitForFunction((selector) => {
  const now = document.querySelector(selector), last = window.lastControl;
  if (now && last?.control === now) return performance.now() - last.since > 500;
  window.lastControl = { control: now, since: performance.now() };
  return false;
}, { polling: 50 }, selector);
try {
  let page = await open();
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "garden", label: "Garden", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", inbox: "", notes: "", vault: false };
    for (const [key, value] of Object.entries({ repos: [repo], token: "fixture-token", user: { login: "example-user" }, discovery: { at: Date.now() } })) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
  });
  const go = async (path, text) => {
    await page.evaluate((p) => { location.hash = `#/garden/${p}`; }, path);
    await page.waitForFunction((t) => [...document.querySelectorAll(".preview h1")].some((e) => e.textContent.trim().endsWith(t)), { timeout: 15000 }, text);
  };
  const cards = () => page.$$eval(".preview .board-column", (all) => Object.fromEntries(all.map((c) => [c.dataset.status, [...c.querySelectorAll(".board-card")].map((x) => x.dataset.path.slice(5)).sort()])));
  const kept = () => page.evaluate(async () => { const { BrowserFiles } = await import("./src/local.js"); return (await new BrowserFiles("mirror:garden").list()).length; });
  const reload = async () => { await page.goto("about:blank"); await page.goto(BASE + "#/garden/Home.md"); await page.waitForSelector("#tree a.file", { timeout: 20000 }); };
  const card = (path) => page.waitForFunction((p) => document.querySelector(`.board-card[data-path="${p}"]`), {}, path);
  /** What the task's page shows: the form's fields, and the choices for its status. */
  const form = async (label) => {
    await go("Jobs/Weed.md", "Weed");
    await page.waitForFunction((l) => document.querySelector(".task-form")?.innerText.toLowerCase().includes(l), { timeout: 8000 }, label.toLowerCase());
  };
  const right = async (label, what) => {
    await form(label);
    await go("Board.md", "Garden board");
    await card("Jobs/Weed.md");
    assert.deepEqual(await cards(), { Seed: ["Weed.md"], Grown: ["Water.md"] }, what);
  };
  await reload();
  await right("Garden bed", "online");
  for (const end = Date.now() + 15000; await kept() < 4 && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));

  online = false;
  await reload();
  await right("Garden bed", "loaded again offline");
  await form("Garden bed");
  for (const [size, width] of [["desktop", 1280], ["phone", 390]]) for (const scheme of ["light", "dark"]) {
    await page.setViewport({ width, height: 800 });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await new Promise((r) => setTimeout(r, 400)); // the buttons fade to the new colours
    await page.screenshot({ path: `${OUT}/offline-fields-${size}-${scheme}.png` });
  }
  await page.setViewport({ width: 1280, height: 800 });
  console.log("PASS a vault's own task fields stay right when the app loads with no connection");

  // Back online, with a field renamed on GitHub meanwhile: taken without a reload, on the page that is open.
  // Someone is typing in a field just then: it isn't taken away, and the half of a word isn't saved.
  // The field is taken while GitHub is still out of reach: once it answers, the form may be drawn again at any time.
  await steady(page, '.task-form input[placeholder="Who"]');
  const who = await page.$('.task-form input[placeholder="Who"]');
  await who.click();
  marker = settings("Raised bed"); online = true;
  await page.keyboard.type("Pa");
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await new Promise((r) => setTimeout(r, 1500));
  assert.deepEqual(await who.evaluate((e) => [e.isConnected, e.value, document.activeElement === e]), [true, "Pa", true], "the field stays while someone types");
  assert.deepEqual(writes, [], "nothing half-typed is saved");
  // Pressing a button next: the form stays until the click is through.
  await page.keyboard.press("Backspace"); await page.keyboard.press("Backspace");
  const box = await page.$eval(".properties summary, details summary", (e) => { e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x + 20, y: b.y + b.height / 2 }; });
  await page.mouse.move(box.x, box.y); await page.mouse.down();
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await who.evaluate((e) => e.isConnected), true, "nothing is drawn again while the button is down");
  await page.mouse.up();
  await page.waitForFunction(() => document.querySelector(".task-form")?.innerText.toLowerCase().includes("raised bed"));
  console.log("PASS newer fields are taken when the connection is back");

  failing = true;
  await reload();
  await right("Raised bed", "GitHub fails to give the settings");
  console.log("PASS they stay right when only the settings can't be read");

  // A vault removed from the list takes its fields along.
  const stored = () => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("commonplace:taskFields"))));
  assert.deepEqual(await stored(), ["example-owner/example-notes"]);
  const other = await context.newPage();
  await other.goto(BASE + "tests/e2e/README.md"); // another tab removes it from the list
  await other.evaluate(() => localStorage.setItem("commonplace:repos", "[]"));
  await page.waitForFunction(() => localStorage.getItem("commonplace:taskFields") === "{}", { timeout: 5000 });
  console.log("PASS a removed vault's fields go from the device");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
