// A save from a box in the page leaves the page still: nothing jumps, no list goes back to "Looking…", folds stay.
// Fictional GitHub fixtures: every request is intercepted, including all saves, and answered a little late.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const LATE = 120;
const hash = (data) => createHash("sha1").update(`blob ${Buffer.byteLength(data)}\0`).update(data).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const words = (n) => Array.from({ length: n }, (_, i) => `Line ${i + 1} of the text around the boxes, long enough to take its place on the page.\n`).join("\n");
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="180"><rect width="300" height="180" fill="#4a7"/></svg>';
const block = (name, text) => `\`\`\`${name}\n${text}\n\`\`\`\n`;
const task = (n, fields = "", body = "") => `---\nid: X-${n}\nstatus: To Do\nassignee: ""\narea: Code\npriority: Medium\n${fields}---\n# Task ${n}\n\n${body}`;

async function fixture(start) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setBypassServiceWorker(true);
  await page.setViewport({ width: 1280, height: 800 });
  const docs = {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { prop: "status", values: ["To Do", "In Progress", "Testing", "Done"] }, sprint: { on: false } } } }),
    "Inbox.md": ["---\nowner: Ann Example\ngithub: ann-example\n---\n# Inbox\n", "- [ ] Water the plants\n", words(6),
      "## Waiting\n", block("needs-attention", "show: reviews, mentions\nowner: Ann Example\nlogin: ann-example\nreview-statuses: Testing"),
      "## Picture\n", "![[Art/Hill.svg]]\n", "## Today\n", block("top-tasks", "range: 8\nowner: Ann Example"), "## Part\n", "![[Notes/Part]]\n",
      "## Table\n", "![[All.base]]\n", "## After\n", words(3), "> [!note]- A closed note\n> Its words.\n", "## Talk\n", block("comments", "- **bo** · 2026-01-02 10:00 UTC\n\n    Hello."), words(14)].join("\n"),
    "Notes/Part.md": "# Part\n\n![[Art/Hill.svg]]\n\n" + words(5),
    "Notes/Talk.md": "# Talk\n\n" + [1, 2, 3].map((n) => `Mention ${n}: @ann-example look here.\n`).join("\n"),
    "All.base": "filters:\n  and:\n    - file.inFolder(\"Tasks\")\nviews:\n  - type: table\n    name: All\n    order:\n      - file.name\n      - status\n      - priority\n",
    "Art/Hill.svg": picture,
  };
  for (let n = 1; n <= 9; n++) docs[`Tasks/Task ${n}.md`] = n > 6 ? task(n).replace("To Do", "Testing").replace("priority", "reviewer: Ann Example\npriority")
    : task(n, n === 1 ? "part_of: \"[[Task 9]]\"\n" : "", n === 1 ? `${words(4)}\n![[Art/Hill.svg]]\n\n## Table\n\n![[All.base]]\n\n${words(10)}` : "");
  const writes = [], errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || u.protocol === "data:" || u.protocol === "blob:") return await r.continue();
      if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote request"); return await r.abort(); }
      if (r.method() === "OPTIONS") return await r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version,If-None-Match" } });
      await new Promise((done) => setTimeout(done, LATE));
      if (r.method() === "PUT") {
        const body = JSON.parse(r.postData()), path = decodeURIComponent(u.pathname.split("/contents/")[1]);
        if (body.sha !== hash(docs[path])) return await r.respond(json({ message: "Changed" }, 409));
        docs[path] = Buffer.from(body.content, "base64").toString("utf8");
        writes.push(path);
        return await r.respond(json({ content: { sha: hash(docs[path]) }, commit: { sha: `saved${writes.length}` } }));
      }
      if (u.pathname === "/graphql") {
        const { query } = JSON.parse(r.postData());
        if (query.includes("defaultBranchRef")) return await r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
        const repository = {};
        for (const m of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find((t) => hash(t) === m[2]);
          repository[m[1]] = text == null ? null : { text };
        }
        return await r.respond(json({ data: { repository } }));
      }
      if (u.pathname === "/user") return await r.respond(json({ login: "ann-example" }));
      if (u.pathname === "/user/repos") return await r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return await r.respond(json({ permissions: { push: true } }));
      if (u.pathname.includes("/commits/")) return await r.respond({ status: 200, contentType: "text/plain", headers: { "Access-Control-Allow-Origin": "*" }, body: "main" });
      if (u.pathname.includes("/git/trees/")) return await r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      const blob = u.pathname.match(/\/git\/blobs\/([a-f0-9]+)/)?.[1];
      const text = blob ? Object.values(docs).find((t) => hash(t) === blob) : docs[decodeURIComponent(u.pathname.split("/contents/")[1] ?? "")];
      if (text == null) return await r.respond(json({}, 404));
      if (/raw/.test(r.headers().accept || "")) return await r.respond({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, body: text });
      return await r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await (await page.createCDPSession()).send("Emulation.setFocusEmulationEnabled", { enabled: true }); // several pages at a time
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate((path) => {
    localStorage.clear();
    const repo = { id: "calm", label: "Calm", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Notes", vault: true };
    const set = (k, v) => localStorage.setItem(`commonplace:${k}`, JSON.stringify(v));
    set("repos", [repo]); set("token", "fixture-token"); set("user", { login: "ann-example" }); set("discovery", { at: Date.now() });
    history.replaceState(null, "", `#/calm/${path}`);
  }, encodeURI(start));
  await page.reload({ waitUntil: "networkidle0" });
  await settled(page);
  return { page, context, docs, writes, errors };
}

const WAITS = '.preview :is([data-waits], .sk, [data-later], img:not([src], .cm-editor img))';
/** What still loads in the page, or null when all is there. */
const loadingNow = (waits) => {
  const some = [...document.querySelectorAll(waits), ...[...document.querySelectorAll(".preview img:not(.cm-editor img)")].filter((i) => !i.complete)].map((x) => x.outerHTML.slice(0, 160));
  return document.querySelector(".preview .base-scroll") && !some.length ? null : some;
};
async function settled(page) {
  for (const end = Date.now() + 8000; ;) {
    const some = await page.evaluate(loadingNow, WAITS);
    if (!some) return;
    if (Date.now() > end) throw Error(`Still loading: ${some.join(" ")}`);
    await new Promise((done) => setTimeout(done, 50));
  }
}

/** Puts `heading` near the top, then notes at every frame where the headings are, what shows as loading and which boxes are there. */
const watch = (page, heading) => page.evaluate((heading, waits) => {
  const main = document.querySelector("#main"), heads = () => [...document.querySelectorAll(".preview .note-body > h2")];
  const at = (el) => Math.round(el.getBoundingClientRect().top);
  if (heading) main.scrollTop += at(heads().find((x) => x.textContent.includes(heading))) - 160;
  const seen = (el) => el.checkVisibility({ visibilityProperty: true });
  const run = { on: true, frames: 0, moved: 0, loading: new Set(), scroll: 0, blank: 0 };
  const first = heads().map(at), top = main.scrollTop;
  const frame = () => {
    if (!run.on) return;
    run.frames++;
    const now = heads().filter((x) => !x.closest("[inert]")).map(at);
    run.moved = Math.max(run.moved, ...now.map((y, i) => Math.abs(y - first[i])));
    run.scroll = Math.max(run.scroll, Math.abs(main.scrollTop - top));
    for (const el of document.querySelectorAll(waits)) if (seen(el)) run.loading.add(el.textContent.trim().slice(0, 40) || el.className || el.tagName);
    if (![...document.querySelectorAll('.preview img[alt]')].some((i) => seen(i) && i.complete && i.naturalWidth)) run.blank++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.calm = run;
}, heading, WAITS);
const result = async (page) => {
  await new Promise((done) => setTimeout(done, 900)); // the lists that load after the save
  await settled(page);
  return page.evaluate(() => { const run = window.calm; run.on = false; return { ...run, loading: [...run.loading] }; });
};
const still = (run, what) => {
  console.log(`     ${what}: ${run.frames} frames, moved ${run.moved}px, scrolled ${run.scroll}px, loading ${JSON.stringify(run.loading)}, picture gone in ${run.blank}`);
  assert.deepEqual(run.loading, [], `${what}: nothing goes back to loading`);
  assert(run.moved <= 2, `${what}: the page moved ${run.moved}px`);
  assert(run.scroll <= 2, `${what}: the page scrolled ${run.scroll}px`);
  assert.equal(run.blank, 0, `${what}: the picture went away`);
};
const failures = [];
const checks = [];
const check = (name, run) => checks.push((async () => { try { await run(); console.log(`PASS ${name}`); } catch (e) { failures.push(name); console.log(`FAIL ${name}: ${e.message}`); } })());

check("a chip changed in Tasks for today leaves the page still", async () => {
  const f = await fixture("Inbox.md"), { page } = f;
  await page.screenshot({ path: `${OUT}/inbox.png`, fullPage: true });
  await watch(page, "Today");
  await page.select('.suggest select[aria-label^="Priority of Task 3"]', "High");
  await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Task 3"));
  still(await result(page), "chip");
  assert.match(f.docs["Tasks/Task 3.md"], /priority: High/);
  assert.equal(await page.$eval('.suggest select[aria-label^="Priority of Task 3"]', (e) => e.value), "High", "what changed shows");
  assert.equal(await page.$$eval(".suggest", (x) => x.length), 1, "one box stays");
  assert.deepEqual(f.errors, []); await f.context.close();
});

check("folds opened in the page stay open after a save, and the base keeps its rows", async () => {
  const f = await fixture("Inbox.md"), { page } = f;
  await page.evaluate(() => { document.querySelector(".attention-seen-btn").click(); });
  await page.waitForFunction(() => document.querySelector(".attention-seen"));
  await new Promise((done) => setTimeout(done, 900)); await settled(page);
  await page.evaluate(() => { document.querySelector(".attention-seen details").open = true; document.querySelector(".preview details.callout").open = true; document.querySelector(".preview > details.props").open = true; });
  await watch(page, "Table");
  await page.select('.suggest select[aria-label^="Priority of Task 4"]', "Low");
  await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Task 4"));
  still(await result(page), "folds");
  const open = () => page.evaluate(() => [".attention-seen details", ".preview details.callout", ".preview > details.props"].map((s) => document.querySelector(s).open));
  assert.deepEqual(await open(), [true, true, true]);
  // Twice more, one right after the other: the second redraw comes while the first still loads.
  await watch(page, "Table");
  await page.evaluate(() => { document.querySelector(".preview details.callout").open = false; });
  await watch(page, "Table");
  for (const n of [2, 5]) { await page.select(`.suggest select[aria-label^="Priority of Task ${n}"]`, "Low"); await new Promise((done) => setTimeout(done, 150)); }
  await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Task 5"));
  still(await result(page), "two saves");
  assert.deepEqual(await open(), [true, false, true]);
  assert.equal(await page.$$eval("[data-stand-in], .waits-behind", (x) => x.length), 0, "no old box is left");
  assert.match(await page.$eval(".base-view", (e) => e.innerText), /Low/, "the table has the new value");
  assert.deepEqual(f.errors, []); await f.context.close();
});

check("a comment posted in the page leaves the boxes above it still", async () => {
  const f = await fixture("Inbox.md"), { page } = f;
  await watch(page, "Table");
  await page.click(".comment-add .cm-content"); await page.keyboard.type("A reply.");
  const top = await page.$eval("#main", (m) => m.scrollTop);
  await page.evaluate(() => { const r = window.calm; r.on = false; });
  await new Promise((done) => setTimeout(done, 60));
  await watch(page, "Table");
  await page.evaluate(() => document.querySelector(".comment-add button[type=submit]").click());
  await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Saved"));
  const run = await result(page);
  assert.deepEqual(run.loading, []); assert.equal(run.blank, 0); assert(run.scroll <= 2, `scrolled ${run.scroll}px from ${top}`);
  assert.match(f.docs["Inbox.md"], /A reply\./); assert.match(await page.$eval('[data-section="comments"]', (e) => e.innerText), /A reply\./);
  assert.deepEqual(f.errors, []); await f.context.close();
});

check("a task's field changed on its page leaves the page still, with the focus on the field", async () => {
  const f = await fixture("Tasks/Task 1.md"), { page } = f;
  await page.focus("#tf-priority");
  await watch(page, ""); await page.select("#tf-priority", "High");
  await page.waitForFunction(() => /Priority/i.test(document.querySelector("#toast")?.textContent || ""));
  still(await result(page), "field");
  assert.match(f.docs["Tasks/Task 1.md"], /priority: High/);
  assert.equal(await page.evaluate(() => document.activeElement?.id), "tf-priority");
  assert.deepEqual(f.errors, []); await f.context.close();
});

await Promise.all(checks);
await browser.close();
if (failures.length) { console.log(`${failures.length} failed`); process.exit(1); }
