// The agent's last update on a task in progress: on the task and its board card, from the note's last commit and its
// history; marked after three hours without one. A made-up GitHub (reads only) and a vault on the device.
//   node agent-sign.mjs <screenshot directory>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const task = (id, status, assignee, history) => `---\nid: ${id}\nstatus: ${status}\nassignee: ${assignee}\n---\n\n# ${id} A task\n\n\`\`\`description\nThe text.\n\`\`\`\n\n\`\`\`task-history\n${history}\n\`\`\`\n`;
const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
const docs = {
  ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true, values: ["To Do", "In Progress", "Paused", "Done"] }, assignee: { on: true } } } }),
  "Home.md": "# Home\n\n```board\ncolumns: To Do, In Progress, Paused, Done\n```\n",
  "Tasks/Busy.md": task("T-1", "In Progress", "Ada (Claude)", "- 2026-01-01: Wrote the **first part** of [the page](../Home.md), with a long line that says what comes after it and goes on for quite a while."),
  "Tasks/Quiet.md": task("T-2", "In Progress", "Ada (Codex)", "- 2026-01-01: Started <img src=x onerror=alert(1)> on it."),
  "Tasks/Person.md": task("T-3", "In Progress", "Ada", "- 2026-01-01: By hand."),
  "Tasks/Paused.md": task("T-4", "Paused", "Ada (Claude)", "- 2026-01-01: Put aside."),
  "Tasks/Finished.md": task("T-5", "Done", "Ada (Claude)", "- 2026-01-01: Finished."),
  "Tasks/Free.md": task("T-6", "To Do", "\"\"", "- 2026-01-01: Made."),
};
const COMMITTED = { "Tasks/Busy.md": ago(0.5), "Tasks/Quiet.md": ago(5.2) };
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage(), errors = [], writes = [], offsite = [];
  let local = false, asked = 0, noDates = false, head = "main";
  await page.setBypassServiceWorker(true);
  await page.setViewport({ width: 1280, height: 900 });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com" || local) { offsite.push(r.url()); return r.abort(); }
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
    if (u.pathname === "/graphql") {
      const { query } = JSON.parse(r.postData());
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
      if (noDates && query.includes("history(first: 1")) return r.respond(json({ errors: [{ message: "try later" }] }));
      const target = {}, repository = {};
      for (const [, key, path] of query.matchAll(/(h\d+): history\(first: 1, path: "([^"]+)"\)/g)) { asked++; target[key] = { nodes: [{ committedDate: COMMITTED[path] ?? ago(1) }] }; }
      for (const [, key, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = Object.values(docs).find((t) => hash(t) === oid); repository[key] = text == null ? null : { text }; }
      return r.respond(json({ data: { repository: { ...repository, ref: { target } } } }));
    }
    if (r.method() !== "GET") { writes.push(r.url()); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.endsWith("/commits")) return r.respond(json([]));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: { "Access-Control-Allow-Origin": "*" }, body: head });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    if (u.pathname.includes("/contents/")) { const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])]; return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) })); }
    return r.respond(json({}, 404));
  });
  const start = async (here) => {
    local = here;
    await page.goto(BASE + "#/help", { waitUntil: "networkidle0" });
    await page.evaluate(async (here, docs) => {
      localStorage.clear();
      const repo = { id: "made-up", label: "Made-up vault", owner: here ? "" : "example-owner", repo: here ? "" : "example-notes", branch: here ? "" : "main", folder: "", home: "Home.md", notes: "", vault: false, ...(here ? { local: "browser" } : {}) };
      if (here) {
        const { LocalSource } = await import(new URL("src/local.js", location.href));
        await new LocalSource().create(repo, { seed: Object.entries(docs).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
      } else {
        localStorage.setItem("commonplace:token", JSON.stringify("fixture-token"));
        localStorage.setItem("commonplace:user", JSON.stringify({ login: "example-user" }));
        localStorage.setItem("commonplace:discovery", JSON.stringify({ at: Date.now() }));
      }
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    }, here, docs);
  };
  const open = async (path) => {
    await page.evaluate((p) => { location.hash = "#/made-up/" + p; }, path);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector(path === "Home.md" ? ".board-card" : ".task-title, .preview h1");
  };
  const sign = async (path) => { await page.waitForSelector(`.board-card[data-path="${path}"] .agent-step`); return page.$eval(`.board-card[data-path="${path}"] .agent-sign`, (e) => ({ text: e.textContent, quiet: e.classList.contains("quiet") })); };
  const pass = (text) => console.log("PASS " + text);

  await start(false);
  await open("Home.md");
  assert.deepEqual(await sign("Tasks/Quiet.md"), { text: "Check this: last update 5 h ago · Started  on it.", quiet: true });
  const busy = await sign("Tasks/Busy.md");
  assert.match(busy.text, /^last update 30 min ago · Wrote the first part of the page, with/); assert.equal(busy.quiet, false);
  assert.equal(await page.$$eval(".agent-sign", (e) => e.length), 2, "only an agent's task in progress");
  assert.equal(asked, 2, "only their dates are asked for");
  assert.equal(await page.$(".agent-sign img"), null);
  pass("the board shows each agent's last update and step, and marks the quiet one");
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 375, 812]]) {
      await page.setViewport({ width, height });
      for (const path of ["Home.md", "Tasks/Quiet.md"]) {
        await open(path);
        await page.waitForSelector(".agent-sign:not([hidden])");
        assert(await page.$$eval(".agent-sign", (els) => els.every((e) => e.scrollWidth <= e.clientWidth + 1)));
        if (path === "Home.md") await page.$eval('.board-card[data-path="Tasks/Quiet.md"]', (e) => e.scrollIntoView({ block: "center", inline: "center" }));
        else await page.$eval(".agent-sign", (e) => e.scrollIntoView({ block: "center" }));
        if (path !== "Home.md") assert.match(await page.$eval(".agent-sign", (e) => e.textContent), /^Check this: last update 5 h ago/);
        await page.screenshot({ path: `${OUT}/${path.includes("Quiet") ? "task" : "board"}-${name}-${scheme}.png` });
      }
    }
  }
  await page.setViewport({ width: 1280, height: 900 });
  await open("Tasks/Quiet.md");
  assert.match(await page.$eval(".agent-when", (e) => e.textContent), /^last update 5 h ago \(.*\d.*\)$/);
  await open("Tasks/Person.md");
  assert.equal(await page.$(".agent-sign"), null);
  pass("the task shows it too, in four layouts; a person's task doesn't");
  await open("Tasks/Busy.md");
  await page.waitForSelector(".agent-sign:not([hidden])");
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 4 * 3600000; document.querySelector(".agent-sign").drawSign(); });
  assert.match(await page.$eval(".agent-sign.quiet", (e) => e.textContent), /^Check this: last update 4 h ago/);
  assert.equal(await page.$eval('select[data-prop="status"], .task-form select', (e) => !!e), true);
  assert(await page.$eval("#save-btn", (b) => b.disabled), "the note doesn't change");
  pass("time goes on without a reload, and the task itself stays as it is");

  await start(false);
  await open("Home.md");
  await sign("Tasks/Quiet.md");
  docs["Tasks/Free.md"] = task("T-6", "In Progress", "Ada (Claude)", "- 2026-01-01: Claimed.");
  head = "second";
  await page.click("#reload-btn");
  assert.match((await sign("Tasks/Free.md")).text, /^last update 1 h ago/);
  assert.match((await sign("Tasks/Quiet.md")).text, /^Check this: last update 5 h ago/);
  pass("a claim that comes in while the board is open shows its last update too");

  noDates = true;
  await start(false);
  await open("Home.md");
  assert.deepEqual(await sign("Tasks/Quiet.md"), { text: "last update on 2026-01-01 \u00b7 Started  on it.", quiet: false });
  noDates = false;
  await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 60000; for (const line of document.querySelectorAll(".agent-sign")) line.drawSign(); });
  await page.waitForSelector('.board-card[data-path="Tasks/Quiet.md"] .agent-sign.quiet');
  pass("without GitHub's dates nothing is marked, and they are asked for again later");

  await start(true);
  await open("Home.md");
  assert.deepEqual(await sign("Tasks/Quiet.md"), { text: "Check this: last update on 2026-01-01 · Started  on it.", quiet: true });
  pass("a vault on the device uses the dates in the history, with no request");
  assert.deepEqual(errors, []); assert.deepEqual(writes, []); assert.deepEqual(offsite, []);
  pass("nothing was saved or sent elsewhere");
} finally { await browser.close(); }
