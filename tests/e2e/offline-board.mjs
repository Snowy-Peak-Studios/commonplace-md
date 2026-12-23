// Tasks changed and made with no connection, on a board: each keeps its fields, before and after it is opened, and once
// the app is loaded again. A fictional vault; every GitHub request is answered here.
// Usage: BASE=http://127.0.0.1:<port>/ node offline-board.mjs <screenshot folder>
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
const task = (id, name, status) => `---\nid: G-${id}\nstatus: ${status}\n---\n\n# ${name}\n`;
const BOARD = "# Garden board\n\n```board\ncolumns: To Do, In Progress, Done\n```\n";
let docs = { "Home.md": "# Home\n\nStart here.\n", "Board.md": BOARD, "Tasks/Weed.md": task(1, "Weed", "To Do"), "Tasks/Water.md": task(2, "Water", "In Progress"), "Tasks/Plant.md": task(3, "Plant", "Done") }, online = true, missing = "", slow = "";
const errors = [], writes = [], reads = [];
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
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
        const found = Object.entries(docs).find(([, text]) => hash(text) === oid);
        repository[name] = !found || found[0] === missing || found[0] === slow ? null : { text: found[1], isBinary: false };
      }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() === "PUT") {
      const path = decodeURIComponent(u.pathname.split("/contents/")[1]), body = JSON.parse(r.postData());
      if ((docs[path] == null ? undefined : hash(docs[path])) !== body.sha) { writes.push("refused"); return r.respond(json({ message: "sha does not match" }, 409)); }
      docs[path] = Buffer.from(body.content, "base64").toString();
      writes.push("saved");
      return r.respond(json({ content: { sha: hash(docs[path]) }, commit: { sha: "c", parents: [{ sha: "head" }] } }));
    }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const path = blob ? Object.keys(docs).find((p) => hash(docs[p]) === blob) : decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    const text = docs[path];
    if (blob) reads.push(path);
    if (path === slow) await new Promise((r) => setTimeout(r, 6000)); // asked for, and refused in the end
    if (path === missing || path === slow) return r.respond(json({ message: "Server Error" }, 502));
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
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
  const cards = () => page.$$eval(".preview .board-column", (all) => Object.fromEntries(all.map((c) => [c.dataset.status, [...c.querySelectorAll(".board-card")].map((x) => x.dataset.path.slice(6, -3)).sort()])));
  const board = async (want, what) => {
    await go("Board.md", "Garden board");
    let got = null;
    for (const end = Date.now() + 6000; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
      got = await cards();
      if (JSON.stringify(got) === JSON.stringify(want)) break;
    }
    assert.deepEqual(got, want, what);
  };
  const kept = () => page.evaluate(async () => { const { BrowserFiles } = await import("./src/local.js"); return (await new BrowserFiles("mirror:garden").list()).length; });
  const reload = async () => { await page.goto("about:blank"); await page.goto(BASE + "#/garden/Home.md"); await page.waitForSelector("#tree a.file", { timeout: 20000 }); };
  /** Opens a task and changes its status in the text, as a person does in Edit; saves it. */
  const change = async (name, from, to, uploads = false) => {
    await go(`Tasks/${name}.md`, name);
    await page.waitForFunction(() => document.querySelector("#mode button")?.offsetParent);
    await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
    await page.waitForSelector(".editor-pane .cm-content");
    await page.evaluate(async ({ from, to }) => {
      const { EditorView } = await import("./vendor/vendor.js");
      const v = EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor")), at = v.state.doc.toString().indexOf(`status: ${from}`);
      v.dispatch({ changes: { from: at + 8, to: at + 8 + from.length, insert: to }, userEvent: "input.test" });
    }, { from, to });
    await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
    await page.click("#save-btn");
    await page.waitForFunction((up) => !document.querySelector("#save-btn.busy") && /Waiting to upload/.test(document.querySelector("#title").textContent) !== up && (!up || document.querySelector("#save-btn").disabled), {}, uploads);
    await new Promise((r) => setTimeout(r, 200));
    await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Read").click());
  };
  await reload();
  for (const end = Date.now() + 15000; await kept() < 5 && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
  assert.equal(await kept(), 5, "the copy is on the device");

  // The board is first opened with no connection: every task is read from the copy.
  online = false;
  await reload();
  await board({ "To Do": ["Weed"], "In Progress": ["Water"], Done: ["Plant"] }, "first opened offline");
  await change("Weed", "To Do", "In Progress");
  await board({ "To Do": [], "In Progress": ["Water", "Weed"], Done: ["Plant"] }, "a task changed offline");
  await go("Tasks/Weed.md", "Weed");
  await board({ "To Do": [], "In Progress": ["Water", "Weed"], Done: ["Plant"] }, "opened after that");
  await go("Tasks/Water.md", "Water");
  await page.click("#side-new");
  await page.waitForSelector("dialog[open] input");
  await page.type("dialog[open] input", "Rake");
  await page.click("dialog[open] .btn.primary");
  await page.waitForFunction(() => !document.querySelector("dialog[open]") && /Rake/.test(document.querySelector("#title").textContent));
  await page.waitForSelector(".editor-pane .cm-content", { timeout: 5000 }).catch(() => {});
  await page.evaluate(async (t) => { const { EditorView } = await import("./vendor/vendor.js"); const v = EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor")); v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t }, userEvent: "input.test" }); }, task(4, "Rake", "Done"));
  await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  await page.click("#save-btn");
  await page.waitForFunction(() => !document.querySelector("#save-btn.busy") && /Waiting to upload/.test(document.querySelector("#title").textContent) && !document.querySelector("#title .dot, #title .dirty"));
    await new Promise((r) => setTimeout(r, 200));
  const all = { "To Do": [], "In Progress": ["Water", "Weed"], Done: ["Plant", "Rake"] };
  await board(all, "a task made offline");
  await go("Tasks/Rake.md", "Rake");
  await board(all, "the new task opened");
  await reload();
  await board(all, "loaded again offline");
  for (const name of ["Weed", "Rake", "Plant"]) await go(`Tasks/${name}.md`, name);
  await board(all, "each opened after the reload");
  await page.screenshot({ path: `${OUT}/offline-board.png` });
  await change("Weed", "In Progress", "To Do");
  await board({ ...all, "To Do": ["Weed"], "In Progress": ["Water"] }, "changed twice, back to GitHub's text");
  await go("Tasks/Weed.md", "Weed");
  await board({ ...all, "To Do": ["Weed"], "In Progress": ["Water"] }, "and opened");
  online = true;
  await reload();
  await board({ ...all, "To Do": ["Weed"], "In Progress": ["Water"] }, "online again");
  await go("Tasks/Rake.md", "Rake");
  await board({ ...all, "To Do": ["Weed"], "In Progress": ["Water"] }, "online, opened");
  console.log("PASS tasks changed and made offline keep their columns, before and after they are opened, and online again");

  // A task GitHub can't give for a moment: one it never read, and one with fields known from before.
  const unread = () => page.$eval(".preview", (e) => e.querySelector(".board-unread")?.textContent ?? "");
  const now = { ...all, "To Do": ["Weed"], "In Progress": ["Water"] };
  docs["Tasks/Prune.md"] = task(5, "Prune", "In Progress"); missing = "Tasks/Prune.md";
  await reload();
  await board(now, "one new task can't be read");
  assert.match(await unread(), /^1 note couldn't be read just now/);
  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) for (const theme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${OUT}/offline-board-${view}-${theme}.png` });
  }
  await page.setViewport({ width: 1280, height: 800 });
  missing = "";
  await go("Tasks/Prune.md", "Prune");
  await board({ ...now, "In Progress": ["Prune", "Water"] }, "opened once it can be read, it is on the board at once");
  assert.equal(await unread(), "");
  docs["Tasks/Edge.md"] = task(6, "Edge", "Done"); missing = "Tasks/Edge.md";
  await reload();
  await board({ ...now, "In Progress": ["Prune", "Water"] }, "another one can't be read");
  missing = "";
  await go("Home.md", "Home");
  await new Promise((r) => setTimeout(r, 5500));
  await board({ ...now, "In Progress": ["Prune", "Water"], Done: ["Edge", "Plant", "Rake"] }, "the board reads it again by itself later");
  docs["Tasks/Water.md"] = task(2, "Water", "Done"); missing = "Tasks/Water.md";
  await page.click("#reload-btn");
  await page.waitForFunction(() => /1 note couldn't be read/.test(document.querySelector(".board-unread")?.textContent ?? ""));
  await board({ ...now, "In Progress": ["Prune", "Water"], Done: ["Edge", "Plant", "Rake"] }, "a changed task that can't be read keeps its last known column");
  missing = "";
  await go("Tasks/Water.md", "Water");
  await board({ ...now, "In Progress": ["Prune"], Done: ["Edge", "Plant", "Rake", "Water"] }, "and moves once it was read");
  console.log("PASS a task that can't be read for a moment is named, and comes back");

  // Two that can't be read, one of them slow to say so: the other shows as soon as it was opened, and nothing asks in a loop.
  docs["Tasks/Hoe.md"] = task(7, "Hoe", "To Do"); docs["Tasks/Lawn.md"] = task(8, "Lawn", "To Do"); missing = "Tasks/Hoe.md"; slow = "Tasks/Lawn.md";
  const two = { "To Do": ["Weed"], "In Progress": ["Prune"], Done: ["Edge", "Plant", "Rake", "Water"] };
  await reload();
  await go("Board.md", "Garden board");
  await page.waitForFunction(() => /2 notes couldn't be read/.test(document.querySelector(".board-unread")?.textContent ?? ""), { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 5200));
  await go("Home.md", "Home"); await go("Board.md", "Garden board"); // it asks for both again, and Lawn takes its time
  missing = ""; reads.length = 0;
  await go("Tasks/Hoe.md", "Hoe");
  await board({ ...two, "To Do": ["Hoe", "Weed"] }, "the opened one doesn't wait for the slow one");
  assert.match(await unread(), /^1 note/);
  await new Promise((r) => setTimeout(r, 7000));
  assert.ok(reads.length <= 3, `few requests: ${reads}`);
  // A change saved while the slow one is asked for again shows at once too.
  await change("Hoe", "To Do", "Done", true);
  const saved = Date.now();
  await board({ ...two, Done: ["Edge", "Hoe", "Plant", "Rake", "Water"] }, "a saved change doesn't wait for the slow one");
  assert.ok(Date.now() - saved < 4000, `the board has it at once: ${Date.now() - saved} ms`);
  await change("Hoe", "Done", "To Do", true);
  slow = "";
  await page.click("#reload-btn");
  await board({ ...two, "To Do": ["Hoe", "Lawn", "Weed"] }, "Reload reads the slow one");
  assert.equal(await unread(), "");
  console.log("PASS an opened task shows at once while another is still slow, with few requests");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
