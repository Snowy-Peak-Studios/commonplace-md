// Fictional GitHub fixtures: every request is intercepted, including all saves.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8781/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = text => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const task = (status = "Testing", reviewer = "Ann Example", key = "status") => `---\nid: X-1\n${key}: ${status}\nreviewer: ${reviewer}\nassignee: Original Worker\nsprint: "[[Sprint 1]]"\ncustom: keep this\n---\n# Review task\n\n\`\`\`review\nchanged:\n- Clearer example.\ntest:\n- Read the example.\n\`\`\`\n`;
async function fixture({ readOnly = false, custom = false } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage(); await page.setBypassServiceWorker(true);
  const key = custom ? "stage" : "status", reviewState = custom ? "Verify" : "Testing", finished = custom ? "Shipped" : "Done";
  const docs = {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { prop: key, values: ["Open", reviewState, finished] }, sprint: { on: true } } } }),
    "Inbox.md": `---\nowner: Ann Example\ngithub: ann-example\n---\n# Inbox\n\n\`\`\`needs-attention\nshow: reviews\nowner: Ann Example\nlogin: ann-example\nreview-statuses: ${reviewState}\n\`\`\`\n`,
    "Tasks/Review.md": task(reviewState, "Ann Example", key),
  };
  const writes = [], errors = [], requests = [];
  let conflict = false;
  page.on("pageerror", e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async r => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || u.protocol === "data:" || u.protocol === "blob:") return r.continue();
      if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote request"); return r.abort(); }
      requests.push([r.method(), u.pathname]);
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
      if (r.method() === "PUT") {
        const body = JSON.parse(r.postData());
        const path = decodeURIComponent(u.pathname.split("/contents/")[1]);
        writes.push({ path, body, text: Buffer.from(body.content, "base64").toString("utf8") });
        if (conflict || readOnly || body.sha !== hash(docs[path])) return r.respond(json({ message: "Changed" }, 409));
        docs[path] = writes.at(-1).text;
        return r.respond(json({ content: { sha: hash(docs[path]) }, commit: { sha: "saved" + writes.length } }));
      }
      const b = r.postData() ? JSON.parse(r.postData()) : {};
      if (u.pathname === "/graphql") {
        if (b.query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
        const repository = {};
        for (const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find(t => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (r.method() !== "GET") { errors.push("Unexpected write"); return r.respond(json({}, 403)); }
      if (u.pathname === "/user") return r.respond(json({ login: "ann-example" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: !readOnly } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", body: "main" });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      if (u.pathname.includes("/contents/")) {
        const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])];
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
      }
      return r.respond(json({}, 404));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "reviews", label: "Review fixture", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Tasks", vault: false };
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:token", JSON.stringify("fixture-token"));
    localStorage.setItem("commonplace:user", JSON.stringify({ login: "ann-example" }));
    localStorage.setItem("commonplace:discovery", JSON.stringify({ at: Date.now() }));
    history.replaceState(null, "", "#/reviews/Inbox.md");
  });
  await page.reload({ waitUntil: "networkidle0" });
  try { await page.waitForSelector(".attention-review", {timeout:10000}); } catch(e) {console.log(await page.evaluate(()=>document.body.innerText));console.log(errors);await page.screenshot({path:OUT+"/fixture-failure.png"});throw e;}
  const confirm = async () => {
    await page.click(".review-done"); await page.waitForSelector("dialog[open] .btn.primary");
    assert.match(await page.$eval("dialog[open]", e => e.textContent), /Mark X-1 as Done\?/);
    await page.click("dialog[open] .btn.primary");
  };
  return { page, context, docs, writes, errors, requests, key, finished, confirm, conflict: () => { conflict = true; } };
}
try {
  let f = await fixture();
  const before = f.docs["Tasks/Review.md"];
  assert.equal(await f.page.$$eval(".attention-review a.btn", xs => xs.length), 0);
  assert.equal(await f.page.$eval(".attention-review .suggest-name", e => e.getAttribute("href")), "#/reviews/Tasks/Review.md");
  await f.page.click(".review-done"); await f.page.waitForSelector("dialog[open]");
  await f.page.evaluate(() => [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent === "Cancel").click());
  assert.equal(f.writes.length, 0); assert.equal(f.docs["Tasks/Review.md"], before);
  console.log("PASS cancelling confirmation saves nothing and the task name remains its link");
  for (const scheme of ["light", "dark"]) {
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
      await f.page.setViewport({ width, height });
      if (width < 600) { if (await f.page.$eval("body", e => e.classList.contains("side-open"))) await f.page.click("#side-close"); await f.page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1); }
      await f.page.screenshot({ path: `${OUT}/${name}-${scheme}.png`, fullPage: true });
      assert(await f.page.$eval(".review-done", e => e.getBoundingClientRect().right <= innerWidth));
    }
  }
  await f.page.focus(".review-done"); await f.page.keyboard.press("Enter"); await f.page.waitForSelector("dialog[open] .btn.primary"); await f.page.click("dialog[open] .btn.primary");
  await f.page.waitForFunction(() => !document.querySelector(".attention-review"));
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].text, before.replace("status: Testing", "status: Done")); assert.deepEqual(f.errors, []);
  console.log("PASS keyboard completion saves exactly one status change, preserves fields and removes the row; desktop/phone light/dark fit"); await f.context.close();
  f = await fixture({ custom: true }); await f.confirm(); await f.page.waitForFunction(() => !document.querySelector(".attention-review")); assert.match(f.docs["Tasks/Review.md"], /^stage: Shipped$/m); assert.equal(f.writes.length, 1); assert.deepEqual(f.errors, []);
  console.log("PASS custom status property and finished state are honoured"); await f.context.close();
  for (const change of [text => text.replace("status: Testing", "status: In Progress"), text => text.replace("reviewer: Ann Example", "reviewer: Other"), text => text + "Newer body.\n"]) {
    f = await fixture(); f.docs["Tasks/Review.md"] = change(f.docs["Tasks/Review.md"]); await f.confirm(); await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("changed since")); assert.equal(f.writes.length, 0); assert(await f.page.$(".attention-review")); assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS stale status, reviewer and body changes are refused without saving or removing the row");
  f = await fixture(); f.conflict(); await f.confirm(); await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("changed before")); assert.equal(f.writes.length, 1); assert.match(f.docs["Tasks/Review.md"], /status: Testing/); assert(await f.page.$(".attention-review")); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS concurrent-save conflict preserves the review row and original task");
  f = await fixture({ readOnly: true }); assert.equal(await f.page.$(".review-done"), null); assert.equal(f.writes.length, 0); assert(await f.page.$(".attention-review .suggest-name")); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS read-only review keeps its task link and has no write action");
  // Vaults on this device: the file list has stand-in ids there, not the texts' own, so each vault is opened fresh from its files.
  for (const kind of ["folder", "browser"]) for (const change of [null, "body", "status"]) {
    const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [], offsite = [];
    await page.setBypassServiceWorker(true);
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) offsite.push(r.url()); });
    await page.goto(BASE, { waitUntil: "networkidle0" });
    const inbox = "# Inbox\n\n```needs-attention\nshow: reviews\nowner: Ann Example\nlogin: ann-example\n```\n";
    await page.evaluate(async (kind, docs) => {
      const { keepFolder, FolderFiles, BrowserFiles } = await import("./src/local.js");
      const repo = { id: "here", label: "On this device", local: kind, owner: "", repo: "", branch: "", folder: "", home: "Inbox.md", inbox: "Inbox.md", inboxes: "", notes: "Tasks", vault: false };
      let files = new BrowserFiles(repo.id);
      if (kind === "folder") {
        const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle("vault", { create: true });
        await keepFolder(repo.id, handle); files = new FolderFiles(handle);
      }
      for (const [path, text] of Object.entries(docs)) await files.write(path, new TextEncoder().encode(text));
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
      history.replaceState(null, "", "#/here/Inbox.md");
    }, kind, { "Inbox.md": inbox, "Tasks/Review.md": before });
    const onDisk = (text = null) => page.evaluate(async (kind, text) => {
      const { FolderFiles, BrowserFiles } = await import("./src/local.js");
      const files = kind === "folder" ? new FolderFiles(await (await navigator.storage.getDirectory()).getDirectoryHandle("vault")) : new BrowserFiles("here");
      if (text !== null) await files.write("Tasks/Review.md", new TextEncoder().encode(text));
      return new TextDecoder().decode(await files.read("Tasks/Review.md"));
    }, kind, text);
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".attention-review .review-done", { timeout: 10000 });
    const changed = change === "body" ? before + "Newer body.\n" : before.replace("status: Testing", "status: In Progress");
    if (change) await onDisk(changed);
    await page.click(".review-done"); await page.waitForSelector("dialog[open] .btn.primary"); await page.click("dialog[open] .btn.primary");
    await page.waitForFunction(() => /changed since|marked as Done|Not changed/.test(document.querySelector("#toast")?.textContent || ""));
    const said = await page.$eval("#toast", e => e.textContent);
    if (change) {
      assert.match(said, /changed since/); assert.equal(await onDisk(), changed); assert(await page.$(".attention-review"));
    } else {
      assert.match(said, /marked as Done/, kind); assert.equal(await onDisk(), before.replace("status: Testing", "status: Done"));
      await page.waitForFunction(() => !document.querySelector(".attention-review"));
    }
    assert.deepEqual(errors, []); assert.deepEqual(offsite, []); await context.close();
    if (change === "status") console.log(`PASS a vault on this device (${kind}): Mark as Done saves only the status, and refuses a task changed since`);
  }
} finally { await browser.close(); }
