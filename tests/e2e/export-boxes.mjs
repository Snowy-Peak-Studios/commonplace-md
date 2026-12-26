// The boxes of a page in its PDF: an export waits for each box that loads by itself and for the reviews' small
// pictures, also far down the page; a box or a picture that never comes, or fails, is named and holds nothing up; the
// browser's own print says what isn't there yet. A made-up vault in the browser; nothing remote is contacted.
// Usage: BASE=http://127.0.0.1:<port>/ node export-boxes.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [], remote = [], failed = [];
const check = (name, test) => { try { test(); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 14).join(" ").slice(0, 700)}`); return; } console.log(`PASS ${name}`); };
const fence = "```", block = (name, body = "") => `${fence}${name}\n${body}${body ? "\n" : ""}${fence}\n\n`;
const REVIEWS = 8, today = new Date().toISOString().slice(0, 10);
const MARKER = ".commonplace.json", day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const docs = { "Home.md": "# Home\n", [MARKER]: JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true }, sprint: { on: true }, part_of: { on: true }, blocked_by: { on: true } } } }) };
for (let i = 1; i <= REVIEWS; i++) {
  docs[`Tasks/Review ${i}.md`] = `---\nid: T-${i}\nparent: "[[Home]]"\nstatus: Testing\nassignee: Ann Example\nreviewer: Ann Example\npriority: High\narea: Setup\ntype: Task\ndue: ${today}\nwork_time: 5\n---\n# Review ${i}\n\n${block("description", "Words.")}${block("assets", "src/one.js")}${block("review", `where:\n- The first page\nscreenshot:\n- ![[shot-${i}.svg]]\nchanged:\n- CHANGE NUMBER ${i}\ntest:\n- Look at it`)}`;
  docs[`Tasks/shot-${i}.svg`] = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="hsl(${i * 40},60%,60%)"/><text x="20" y="60" font-size="30">Shot ${i}</text></svg>`;
}
docs["Tasks/Free.md"] = `---\nid: T-20\nparent: "[[Home]]"\nstatus: To Do\nassignee: ""\npriority: High\narea: Setup\ntype: Task\ndue: ${today}\n---\n# Free\n\n${block("description", "FREE TASK.")}`;
docs["Tasks/Busy.md"] = `---\nid: T-21\nparent: "[[Home]]"\nstatus: In Progress\nassignee: Ann Example\npriority: High\narea: Setup\ntype: Task\n---\n# Busy\n\n${block("description", "Words.")}${block("assets", "src/one.js")}`;
docs["Tasks/Child.md"] = `---\nid: T-22\nstatus: To Do\npart_of: "[[Parent]]"\nsprint: "[[Sprint 1]]"\n---\n# Child\n\n${block("description", "Words.")}`;
docs["Tasks/Parent.md"] = `---\nid: T-23\nstatus: To Do\nblocked_by: "[[Free]]"\n---\n# Parent\n\n${block("subtasks")}${block("relations")}END OF TASK\n`;
docs["Sprints/Sprint 1.md"] = `---\nstart: ${day(-3)}\nend: ${day(6)}\n---\n# Sprint 1\n\n${block("sprint")}END OF SPRINT\n`;
docs["Board.md"] = "# Board\n\n" + block("board");
docs["Inbox.md"] = "# Inbox\n\n" + "A line of words.\n\n".repeat(60) + block("needs-attention", "show: reviews\nowner: Ann Example");
docs["All.md"] = "# All\n\n" + block("needs-attention", "show: reviews, questions, mentions, assignments\nowner: Ann Example\nlogin: ann-example") + block("top-tasks", "range: 3\nowner: Ann Example") + block("ready-tasks")
  + block("date-reminders") + block("occupied") + block("board") + block("calendar") + block("ai-work-time") + block("subpages") + block("subtasks", "task: T-21") + block("delivery-plan")
  + block("base", "filters: 'file.inFolder(\"Tasks\")'\nviews:\n  - type: table\n    name: Tasks\n    order:\n      - file.name\n      - status") + "<span data-waits>WORDS IN A NOTE</span> <b data-later=\"x\">MORE WORDS</b>\n\nEND OF ALL\n";

const context = await browser.createBrowserContext(), page = await context.newPage();
page.setDefaultTimeout(30000);
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => {
  const u = new URL(r.url());
  if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
  remote.push(r.url()); return r.abort();
});
await page.setViewport({ width: 1280, height: 800 });
// Reads of the vault as slow, stuck or failing as a check asks: window.reading(kind) gives ms, "never" or "fail".
await page.evaluateOnNewDocument(() => {
  window.reading = () => JSON.parse(localStorage.getItem("test:reading") || "{}");
  import("/src/local.js").then(({ LocalSource }) => {
    for (const name of ["readText", "readBlob", "readBlobText"]) {
      const real = LocalSource.prototype[name];
      LocalSource.prototype[name] = async function (...a) {
        let how = window.reading()[name === "readBlob" ? "pictures" : "notes"];
        if (name === "readText" && a[1] === ".commonplace.json") how = window.reading().setup;
        else if (name === "readText" && (window.reading().setup || typeof how === "string" && (!/Tasks\//.test(a[1]) || decodeURIComponent(location.hash).endsWith(a[1])))) how = 0; // the open page itself is read
        if (how === "never") return new Promise(() => {});
        if (how === "fail") throw Error("made to fail");
        if (how) await new Promise((r) => setTimeout(r, how));
        return real.apply(this, a);
      };
    }
  });
  new MutationObserver(() => {
    const copy = document.querySelector("#print-note");
    if (!copy || window.copied) return;
    window.copied = "waiting";
    const look = () => { if (!copy.isConnected) return; if (!copy.matches(".pdf-copy")) return setTimeout(look, 10); window.copied = { text: copy.innerText, pictures: [...copy.querySelectorAll(".review-pictures img")].map((i) => i.naturalWidth > 0) }; };
    look();
  }).observe(document, { childList: true, subtree: true });
});
await page.goto(BASE, { waitUntil: "networkidle0" });
await page.evaluate(async (list) => {
  localStorage.clear();
  const { LocalSource } = await import("./src/local.js"), repo = { id: "boxes", label: "Boxes", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: true };
  await new LocalSource().create(repo, { seed: list.map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
  localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
}, Object.entries(docs));

const cdp = await browser.target().createCDPSession();
/** Opens a note afresh (nothing read before), with reads as asked, and exports it at once. Returns the copy's text and the time. */
async function exported(note, reading, label) {
  await page.evaluate((note, reading) => {
    localStorage.setItem("test:reading", JSON.stringify(reading));
    for (const k of Object.keys(localStorage)) if (/^commonplace:(baseProps|taskState|base)/.test(k)) localStorage.removeItem(k);
    history.replaceState(null, "", `#/boxes/${note}`);
  }, note, reading);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".preview h1");
  const waiting = await page.evaluate(() => (document.querySelector(".preview").innerText.match(/(Looking|Loading|Reading)[^\n]*…/g) || []).length);
  console.log(`  ${label}: ${waiting} boxes still loading when the export starts`);
  return finish(reading, label);
}
async function finish(reading, label) {
  const dir = path.resolve(OUT, label); fs.mkdirSync(dir, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (f.endsWith(".pdf")) fs.rmSync(path.join(dir, f));
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", browserContextId: context.id, downloadPath: dir });
  await page.evaluate((r) => { localStorage.setItem("test:reading", JSON.stringify(r)); window.copied = null; }, reading);
  const start = Date.now();
  await page.evaluate(() => document.querySelector("#export-note-btn").click());
  await page.waitForSelector("#note-copy-format"); await page.select("#note-copy-format", "pdf"); await page.click("dialog[open] .btn.primary");
  await page.waitForFunction(() => window.copied?.text != null || /not saved/.test(document.querySelector("dialog[open] [role=status]")?.textContent), { timeout: 40000 });
  const ms = Date.now() - start, got = await page.evaluate(() => window.copied) ?? { text: "", pictures: [] };
  await page.waitForFunction(() => { const d = document.querySelector("dialog[open]"); return !d || /not saved/.test(d.querySelector("[role=status]")?.textContent); }, { timeout: 40000 });
  const said = await page.evaluate(() => document.querySelector("dialog[open] [role=status]")?.textContent ?? "");
  await page.evaluate(() => { localStorage.removeItem("test:reading"); document.querySelector("dialog[open]")?.close(); });
  const saved = () => fs.readdirSync(dir).find((f) => f.endsWith(".pdf"));
  for (const end = Date.now() + 5000; Date.now() < end && !saved();) await new Promise((r) => setTimeout(r, 50));
  check(`${label}: a PDF is saved`, () => { assert.ok(saved(), said); assert.equal(fs.readFileSync(path.join(dir, saved())).subarray(0, 5).toString(), "%PDF-"); });
  return { ...got, ms, said };
}
const WAITING = /(Looking|Loading|Reading|Checking)[^\n]*…|Not loaded/;
const changes = Array.from({ length: REVIEWS }, (_, i) => `CHANGE NUMBER ${i + 1}`);

const inbox = await exported("Inbox.md", { notes: 300, pictures: 300 }, "inbox");
check(`an inbox's PDF holds its reviews, with their pictures from far down the page (${inbox.ms} ms)`, () => {
  assert.doesNotMatch(inbox.text, WAITING); for (const c of changes) assert.ok(inbox.text.includes(c), c);
  assert.deepEqual(inbox.pictures, Array(REVIEWS).fill(true));
});
const all = await exported("All.md", { notes: 700 }, "all");
check(`every box that loads by itself is in the PDF (${all.ms} ms)`, () => {
  assert.doesNotMatch(all.text, WAITING); assert.ok(all.text.includes("END OF ALL")); assert.ok(all.ms < 12000, "a note's own HTML can't make an export wait");
  for (const part of ["WORDS IN A NOTE", "MORE WORDS", "For review", "Tasks for today", "Ready tasks", "Free", "Busy"]) assert.ok(all.text.includes(part), part);
});
const task = await exported("Tasks/Parent.md", { notes: 900 }, "task");
check(`a task's own subtasks and relations are in its PDF (${task.ms} ms)`, () => { assert.doesNotMatch(task.text, WAITING); assert.match(task.text, /Subtasks[\s\S]*Child/i); assert.match(task.text, /Blocked by[\s\S]*Free/i); });
const sprint = await exported("Sprints/Sprint 1.md", { notes: 900 }, "sprint");
check(`a sprint page's own box is in its PDF (${sprint.ms} ms)`, () => { assert.doesNotMatch(sprint.text, WAITING); assert.match(sprint.text, /Child[\s\S]*END OF SPRINT/); });
const board = await exported("Board.md", { setup: 900 }, "board");
check(`a board waits for the vault's task fields (${board.ms} ms)`, () => { assert.doesNotMatch(board.text, WAITING); assert.match(board.text, /To Do[\s\S]*Free/i); });
const pictures = await exported("Inbox.md", { pictures: "never" }, "pictures-never");
check(`a picture that never comes doesn't stop the export (${pictures.ms} ms)`, () => {
  assert.equal(pictures.said, ""); assert.ok(pictures.text.includes("CHANGE NUMBER 8")); assert.match(pictures.text, /Picture not loaded: shot-8\.svg/); assert.ok(pictures.ms < 20000);
});
const broken = await exported("Inbox.md", { pictures: "fail" }, "pictures-fail");
check(`a picture that can't be read says so, at once (${broken.ms} ms)`, () => { assert.match(broken.text, /Couldn't load shot-8\.svg/); assert.ok(broken.ms < 8000); });

// Boxes that can't load: every task's text is stuck, or fails, from the start.
const never = await exported("Inbox.md", { notes: "never" }, "boxes-never");
check(`a box that never loads doesn't stop the export, and says so (${never.ms} ms)`, () => { assert.equal(never.said, ""); assert.match(never.text, /For review[\s\S]*Not loaded yet\./); assert.doesNotMatch(never.text, /Looking…/); assert.ok(never.ms < 20000); });
const fails = await exported("Inbox.md", { notes: "fail" }, "boxes-fail");
check(`a box that can't load shows its message, at once (${fails.ms} ms)`, () => { assert.equal(fails.said, ""); assert.doesNotMatch(fails.text, WAITING); assert.match(fails.text, /For review[\s\S]*(couldn't be read|Nothing waits)/); assert.ok(fails.ms < 8000); });

const gone = await exported("Tasks/Parent.md", { notes: "never" }, "task-never");
check(`a task's box that never comes is named (${gone.ms} ms)`, () => { assert.match(gone.text, /Subtasks: not loaded yet\./); assert.match(gone.text, /Relations: not loaded yet\./); });

// The browser's own print takes the page as it is now: it can't wait, so it says what isn't there.
await page.evaluate(() => { history.replaceState(null, "", "#/boxes/Inbox.md"); }); await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".attention-review");
const print = await page.evaluate(() => { window.copied = "off"; dispatchEvent(new Event("beforeprint")); const c = document.querySelector("#print-note"), out = { text: c.textContent, pictures: c.querySelectorAll(".review-pictures img").length }; dispatchEvent(new Event("afterprint")); return out; });
check("the browser's own print names the pictures that aren't there yet", () => { assert.ok(print.text.includes("CHANGE NUMBER 8")); assert.equal(print.pictures + (print.text.match(/Picture not loaded/g) || []).length, REVIEWS); });
await page.evaluate(() => document.querySelector(".attention").scrollIntoView()); await page.screenshot({ path: `${OUT}/inbox-page.png` });
check("no page errors, nothing remote", () => { assert.deepEqual(errors.filter((e) => !/made to fail/.test(e)), []); assert.deepEqual(remote, []); });
await browser.close();
if (failed.length) { console.log(`${failed.length} failed`); process.exitCode = 1; }
