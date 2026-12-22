// The copy on this device when the app closes part of the way through a download, on a fictional vault; every GitHub
// request is answered here. Usage: BASE=http://127.0.0.1:<port>/ node device-copy.mjs <screenshot folder>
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
const NAMES = ["Home", "Apples", "Bread", "Cheese", "Dates", "Eggs"];
const STUCK = "Dates.md"; // the note the app is still waiting for when it closes
const version = (n) => Object.fromEntries(NAMES.map((name) => [`${name}.md`, `# ${name}\n\nVersion ${n}\n`]));
let docs = version(1), online = true, stuck = true;
const errors = [], writes = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const context = await browser.createBrowserContext();

async function open() {
  const page = await context.newPage();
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
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
        const found = Object.entries(docs).find(([, text]) => hash(text) === oid);
        repository[name] = !found || (stuck && found[0] === STUCK) ? null : { text: found[1], isBinary: false };
      }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() !== "GET") { writes.push(`${r.method()} ${u.pathname}`); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const path = blob ? Object.keys(docs).find((p) => hash(docs[p]) === blob) : decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    if (stuck && path === STUCK) return; // no answer: the download stops here until the app closes
    const text = docs[path];
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
/** The copy's notes as the browser keeps them: { path: text }. */
const kept = (page) => page.evaluate(async () => {
  const { BrowserFiles } = await import("./src/local.js");
  const files = new BrowserFiles("mirror:copy"), out = {};
  for (const f of await files.list()) out[f.path] = new TextDecoder().decode(await f.bytes());
  return out;
});
const keptCount = async (page, n, version) => {
  for (const end = Date.now() + 15000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    const now = Object.values(await kept(page)).filter((text) => text.includes(`Version ${version}`)).length;
    if (now === n) return true;
  }
  return false;
};
const marks = (page) => page.evaluate(() => [...document.querySelectorAll('.badge, #tree [title], #tree [aria-label]')]
  .filter((e) => /not on github/i.test([e.textContent, e.title, e.getAttribute("aria-label")].join(" "))).length);
const vault = async (page) => {
  await page.goto(BASE + "#/copy/Home.md");
  await page.waitForSelector(".preview h1", { timeout: 20000 });
  await page.waitForSelector("#tree a.file", { timeout: 20000 });
};
try {
  const first = await open();
  await first.goto(BASE, { waitUntil: "load" });
  await first.evaluate(() => {
    localStorage.clear();
    const repo = { id: "copy", label: "Shopping notes", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", inbox: "", notes: "", vault: false };
    for (const [key, value] of Object.entries({ repos: [repo], token: "fixture-token", user: { login: "example-user" }, discovery: { at: Date.now() } })) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
  });
  await first.goto(BASE + "#/copy/Home.md");
  await first.reload({ waitUntil: "load" });
  await first.waitForSelector(".preview h1", { timeout: 20000 });
  assert(await keptCount(first, 4, 1), "part of the notes arrived before the app closes: " + JSON.stringify(await kept(first)));
  await first.close();
  console.log("PASS the app closes with part of the notes downloaded");

  online = false;
  const offline = await open();
  await vault(offline);
  assert.equal(await marks(offline), 0, "offline, no downloaded note is marked Not on GitHub");
  await offline.screenshot({ path: `${OUT}/device-copy-offline.png` });
  await offline.close();
  console.log("PASS opened offline, the notes that arrived aren't marked Not on GitHub");

  online = true; stuck = false; docs = version(2);
  const later = await open();
  await vault(later);
  assert(await keptCount(later, NAMES.length, 2), "every note is brought up to date: " + JSON.stringify(await kept(later)));
  assert.equal(await marks(later), 0, "online again, nothing is marked Not on GitHub");
  assert.match(await later.$eval(".preview", (e) => e.innerText), /Version 2/);
  await later.screenshot({ path: `${OUT}/device-copy-later.png` });
  console.log("PASS opened after GitHub moved on, every note is GitHub's newest version");

  // A note really changed on this device still shows, and is never overwritten.
  await later.evaluate(async () => {
    const { BrowserFiles } = await import("./src/local.js");
    await new BrowserFiles("mirror:copy").write("Eggs.md", new TextEncoder().encode("# Eggs\n\nEdited here\n"));
  });
  docs = version(3);
  await later.reload({ waitUntil: "load" });
  await later.waitForSelector("#tree a.file");
  assert(await keptCount(later, NAMES.length - 1, 3));
  assert.match((await kept(later))["Eggs.md"], /Edited here/);
  await later.goto(BASE + "#/copy/Eggs.md");
  await later.waitForFunction(() => /Edited here/.test(document.querySelector(".preview")?.innerText ?? ""), { timeout: 15000 });
  assert(await marks(later) > 0, "a real change here is marked Not on GitHub");
  console.log("PASS a note changed on this device is still marked and never overwritten");
  assert.deepEqual(errors, []); assert.deepEqual(writes, []);
} finally { await browser.close(); }
