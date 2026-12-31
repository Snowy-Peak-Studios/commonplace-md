// A GitHub vault whose .commonplace.json names a folder ("Wiki"), with the Folder setting on this device empty: its tasks
// are at Wiki/Tasks/, and are drawn as tasks, not with their blocks left as code. A fictional vault; every request is answered here.
// Usage: BASE=http://127.0.0.1:<port>/ node task-folder.mjs <screenshot folder>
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
const docs = {
  "Wiki/Board.md": "# Board\n\n```board\ncolumns: Someday\n```\n",
  "Wiki/Home.md": "# Home\n",
  "Wiki/Tasks/Weed.md": "---\nid: T-1\nstatus: To Do\n---\n\n# Weed\n\n```subtasks\n```\n\n```relations\n```\n\n```assets\nWiki/Home.md\n```\n",
  "Wiki/Tasks/Pull.md": "---\nid: T-2\nstatus: To Do\npart_of: \"[[Weed]]\"\n---\n\n# Pull\n",
};
let marker = JSON.stringify({ label: "Garden", folder: "Wiki", tasks: { folder: "Tasks", fields: { sprint: { on: true, folder: "Sprints" } } } }), online = true;
const failing = false;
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
    if (r.method() === "PUT") {
      const path = decodeURIComponent(u.pathname.split("/contents/")[1]), text = Buffer.from(JSON.parse(r.postData()).content, "base64").toString();
      writes.push(path);
      if (path === ".commonplace.json") marker = text;
      return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "c2", parents: [{ sha: "head" }] } }));
    }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    if (u.pathname.endsWith(`/git/blobs/${hash(marker)}`)) return r.respond(/raw/.test(r.headers().accept ?? "") ? { status: 200, contentType: "application/octet-stream", headers: cors, body: marker } : json({ content: Buffer.from(marker).toString("base64"), encoding: "base64", sha: hash(marker) }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const path = blob ? Object.keys(docs).find((p) => hash(docs[p]) === blob) : decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    const text = docs[path];
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
const drawn = async (page, what) => {
  await page.waitForFunction(() => document.querySelector(".preview .subtasks")?.textContent.includes("Pull") && document.querySelector(".task-form"))
    .catch(async () => assert.fail(`${what}: left as code: ${await page.$$eval(".preview .app-block", (els) => els.map((e) => e.dataset.block).join(", "))}`));
  assert.equal(await page.$$eval(".preview .app-block", (els) => els.length), 0, `${what}: no block is left as code`);
  assert(await page.$(".preview .assets"), `${what}: the assets box`);
  console.log(`PASS ${what}`);
};
try {
  for (const folder of ["Wiki", ""]) {
    const page = await open(), said = folder ? "Folder set" : "Folder empty", at = `#/garden/${folder ? "" : "Wiki/"}Tasks/Weed.md`;
    online = true;
    await page.goto(BASE, { waitUntil: "load" });
    await page.evaluate((folder) => {
      localStorage.clear();
      const repo = { id: "garden", label: "Garden", owner: "example-owner", repo: "example-notes", branch: "main", folder, home: "", inbox: "", notes: "", vault: false };
      for (const [key, value] of Object.entries({ repos: [repo], token: "fixture-token", user: { login: "example-user" }, discovery: { at: Date.now() } })) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
    }, folder);
    const load = async (hash) => { await page.goto("about:blank"); await page.goto(BASE + hash); };
    await load(at);
    await drawn(page, `${said}: a task has its boxes`);
    if (!folder) {
      for (const [name, width, scheme] of [["desktop-dark", 1280, "dark"], ["phone-light", 390, "light"]]) {
        await page.setViewport({ width, height: 900 });
        await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
        await new Promise((r) => setTimeout(r, 200));
        await page.screenshot({ path: `${OUT}/${name}.png` });
      }
      await page.setViewport({ width: 1280, height: 800 });
      await page.evaluate(() => { location.hash = "#/settings?fields=garden"; });
      await page.waitForSelector("[aria-label='Tasks folder']");
      assert.equal(await page.$eval("[aria-label='Tasks folder']", (e) => e.value), "Tasks", "the form shows the marker's own path");
      await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Save to the repo").click());
      await page.waitForFunction(() => document.body.textContent.includes("Task fields saved"));
      const saved = JSON.parse(marker);
      assert.deepEqual([saved.folder, saved.tasks.folder, saved.tasks.fields.sprint.folder, "vault_folder" in saved.tasks], ["Wiki", "Tasks", "Sprints", false]);
      await page.evaluate((h) => { location.hash = h; }, at);
      await drawn(page, `${said}: after Task fields is saved, whose file keeps its own paths`);
    }
    if (!folder) { // a marker that names the folder and has no task fields: a new task goes beside the others
      const before = marker;
      marker = JSON.stringify({ label: "Garden", folder: "Wiki" });
      await load(at);
      await drawn(page, `${said}: a marker with no task fields`);
      await page.evaluate(() => { location.hash = "#/garden/Wiki/Board.md"; });
      await page.waitForFunction(() => [...document.querySelectorAll(".preview button")].some((b) => b.textContent.trim() === "Add task"));
      await page.evaluate(() => [...document.querySelectorAll(".preview button")].find((b) => b.textContent.trim() === "Add task").click());
      await page.waitForFunction(() => document.body.textContent.includes("New tasks go in Wiki/Tasks/."));
      await page.keyboard.press("Escape");
      marker = before;
      await load(at);
      await drawn(page, `${said}: its task fields again`);
    }
    online = false;
    await load(at);
    await drawn(page, `${said}: with no connection`);
    await page.close();
  }
  assert.deepEqual(writes, [".commonplace.json"]);
  assert.deepEqual(errors, []);
  console.log("PASS no page errors, and nothing else was written");
} finally {
  await browser.close();
}
