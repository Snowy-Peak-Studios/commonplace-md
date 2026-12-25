// Two people press Claim on the same task. A fictional GitHub: every save is inspected, nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { noteProps } from "../../src/bases.js";
import { setProps } from "../../src/vault.js";
const BASE = process.env.BASE || "http://127.0.0.1:8846/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
const TASK = "Tasks/Paint the door.md";

/** The app on an inbox with two free tasks (`sprints`: both in the next sprint, with none left in the current one). Without `copy`, the browser keeps nothing, so every read is GitHub's. */
async function fixture(copy, { sprints = false } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setBypassServiceWorker(true);
  await page.setViewport({ width: 1280, height: 900 });
  if (!copy) await page.evaluateOnNewDocument(() => Object.defineProperty(window, "indexedDB", { value: undefined }));
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const task = (id) => `---\nid: ${id}\nstatus: To Do\ntype: Task\nassignee: ""\npriority: Medium\narea: ${id === "X-1" ? "House" : "Garden"}\n${sprints ? 'sprint: "[[Sprint 2]]"\n' : ""}---\n# ${id}\n\nA saved body.\n`;
  const docs = {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", ...(sprints ? { fields: { status: { on: true }, type: { on: true }, assignee: { on: true }, priority: { on: true }, sprint: { on: true } } } : {}) } }),
    [TASK]: task("X-1"), "Tasks/Free.md": task("X-2"),
    "Board.md": "# Board\n\n```board\ncolumns: To Do, In Progress\n```\n",
    "Inbox.md": "---\nowner: Example User\n---\n# Inbox\n```top-tasks\nowner: Example User\nsprint: " + (sprints ? "current-then-next" : "off") + "\nrange: 5\n```\n",
    ...(sprints ? { "Sprints/Sprint 1.md": `---\nstart: ${day(-2)}\nend: ${day(5)}\n---\n# Sprint 1\n`, "Sprints/Sprint 2.md": `---\nstart: ${day(7)}\nend: ${day(14)}\n---\n# Sprint 2\n` } : {}),
  };
  const f = { context, page, docs, saves: [], refused: 0, reads: 0, errors: [], unexpected: [], offline: false, beforeSave: null };
  page.on("pageerror", (e) => f.errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    try {
      const u = new URL(r.url()), at = () => decodeURIComponent(u.pathname.split("/contents/")[1]);
      if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
      if (u.origin !== "https://api.github.com") { f.unexpected.push(r.url()); return r.abort(); }
      if (f.offline) return r.abort();
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
      if (r.method() === "PUT") {
        await f.beforeSave?.();
        const path = at(), body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64").toString("utf8");
        if (docs[path] == null || body.sha !== hash(docs[path])) { f.refused++; return r.respond(json({ message: `${path} does not match ${body.sha}` }, 409)); }
        docs[path] = text;
        f.saves.push({ path, text });
        return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "saved" + f.saves.length } }));
      }
      if (u.pathname === "/graphql") {
        const q = JSON.parse(r.postData()).query, repository = {};
        if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
        for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find((t) => hash(t) === m[2]);
          repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: CORS, body: hash(JSON.stringify(docs)) });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      if (u.pathname.includes("/git/blobs/")) {
        const text = Object.values(docs).find((t) => u.pathname.endsWith(hash(t)));
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
      }
      if (u.pathname.includes("/contents/")) {
        const text = docs[at()];
        if (at() === TASK) { f.reads++; if (f.failRead?.()) return r.abort(); }
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
      }
      return r.respond(json({}, 404));
    } catch (e) { f.errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    const put = (k, v) => localStorage.setItem("commonplace:" + k, JSON.stringify(v));
    put("repos", [{ id: "race", label: "Race", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Tasks", vault: false }]);
    put("token", "fixture-token"); put("user", { login: "example-user" }); put("discovery", { at: Date.now() });
    history.replaceState(null, "", "#/race/Inbox.md");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => document.querySelectorAll(".suggest-row").length === 2);
  /** Someone else's change on GitHub, which the app hasn't seen. */
  f.other = (path, change) => { docs[path] = change(docs[path]); };
  f.taken = (by) => (text) => setProps(text, [["status", "In Progress"], ["assignee", by]]);
  f.claim = async (id = "X-1") => {
    await page.waitForFunction((id) => [...document.querySelectorAll(".suggest-row")].some((r) => r.textContent.includes(id) && [...r.querySelectorAll("button")].some((b) => b.textContent === "Claim")), { timeout: 8000 }, id);
    await page.evaluate(() => { document.querySelector("#toast").textContent = ""; });
    await page.evaluate((id) => [...document.querySelectorAll(".suggest-row")].find((r) => r.textContent.includes(id)).querySelectorAll("button").forEach((b) => { if (b.textContent === "Claim") b.click(); }), id);
    await page.waitForSelector("dialog.modal[open] .btn.primary");
    await page.focus("dialog.modal[open] .btn.primary");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => /^(Claimed|Not claimed)|already taken|no longer available/.test(document.querySelector("#toast").textContent), { timeout: 15000 });
    await page.waitForFunction(() => !document.querySelector("dialog.modal"));
    return page.$eval("#toast", (e) => e.textContent);
  };
  /** The box once it's drawn again: each task's ID, and whether it offers Claim. */
  f.rows = () => page.$$eval(".suggest-row", (rows) => rows.map((r) => ({ id: r.querySelector(".muted")?.textContent.trim(), free: [...r.querySelectorAll("button")].some((b) => b.textContent === "Claim") })));
  f.gone = (id) => page.waitForFunction((id) => document.querySelectorAll(".suggest-row").length && ![...document.querySelectorAll(".suggest-row")].some((r) => r.textContent.includes(id)), { timeout: 8000 }, id);
  f.end = async () => { assert.deepEqual(f.errors, []); assert.deepEqual(f.unexpected, []); await context.close(); };
  return f;
}

try {
  for (const copy of [true, false]) {
    const where = copy ? "with a copy on the device" : "without a copy";
    // Taken since the box was drawn: the first Claim says by whom, and the box lets go of the task.
    let f = await fixture(copy);
    f.other(TASK, f.taken("Bo Example (Helper)"));
    let said = await f.claim();
    assert.equal(said, "Paint the door is already taken by Bo Example (Helper).");
    await f.gone("X-1");
    assert.deepEqual(await f.rows(), [{ id: "X-2", free: true }]);
    assert.equal(f.saves.length, 0);
    if (copy) for (const scheme of ["light", "dark"]) for (const [name, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
      await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await f.page.setViewport({ width, height });
      if (width < 600 && await f.page.$eval("body", (e) => e.classList.contains("side-open"))) await f.page.click("#side-close");
      if (width < 600) await f.page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1);
      assert.equal(await f.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await f.page.evaluate(() => document.querySelector("#toast").classList.add("show")); // it may have gone by now
      await new Promise((r) => setTimeout(r, 500)); // the colours and the message fade in
      await f.page.screenshot({ path: `${OUT}/taken-${name}-${scheme}.png` });
    }
    await f.end();
    console.log(`PASS ${where}: Claim on a task someone took says who has it, the first time, and the box drops it`);

    // Taken while the claim is on its way: GitHub refuses the save, and the app looks who has it.
    f = await fixture(copy);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, f.taken("Bo Example")); };
    said = await f.claim();
    assert.equal(said, "Paint the door is already taken by Bo Example.");
    assert.deepEqual([f.refused, f.saves.length], [1, 0]);
    assert.equal(noteProps(f.docs[TASK]).assignee, "Bo Example", "the other claim stands");
    await f.gone("X-1");
    await f.end();
    console.log(`PASS ${where}: a claim that loses by a moment says who won, and changes nothing`);

    // Only the text changed meanwhile: the claim goes on that version, and the other edit stays.
    f = await fixture(copy);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, (t) => t + "\nAdded by someone else.\n"); };
    said = await f.claim();
    assert.equal(said, "Claimed Paint the door");
    assert.deepEqual([f.refused, f.saves.length], [1, 1]);
    assert.equal(noteProps(f.docs[TASK]).assignee, "Example User");
    assert.match(f.docs[TASK], /A saved body\.\n\nAdded by someone else\.\n$/);
    await f.end();
    console.log(`PASS ${where}: a task that is still free is claimed on its newest version, with the other edit kept`);

    // It keeps changing: the app gives up, in plain words, and the next Claim works.
    f = await fixture(copy);
    let n = 0;
    f.beforeSave = () => f.other(TASK, (t) => t + `\nEdit ${++n}.\n`);
    said = await f.claim();
    assert.match(said, /^Not claimed: Paint the door keeps changing/);
    assert.equal(f.refused, 3, "it doesn't try for ever");
    assert.equal(f.saves.length, 0);
    f.beforeSave = null;
    assert.equal(await f.claim(), "Claimed Paint the door");
    assert.match(f.docs[TASK], new RegExp(`Edit ${n}\\.\n$`));
    await f.end();
    console.log(`PASS ${where}: a task that keeps changing isn't claimed, and the next Claim works without a reload`);
  }

  // The task also has a change that waits on this device, from before or during the claim: a refused claim never drops it.
  for (const [when, by] of [["before", "Bo Example"], ["before", ""], ["during", ""]]) {
    const f = await fixture(true);
    const changeHere = async () => {
      f.offline = true;
      await f.page.select('.suggest-row select[aria-label="Priority of Paint the door"]', "High");
      await f.page.waitForFunction(() => document.querySelector("#toast").textContent.includes("priority is now High"));
      f.offline = false;
    };
    let theirs;
    const changeThere = () => { f.other(TASK, by ? f.taken(by) : (t) => t + "\nAdded by someone else.\n"); theirs = f.docs[TASK]; };
    if (when === "before") { await changeHere(); changeThere(); }
    else f.beforeSave = async () => { f.beforeSave = null; await changeHere(); changeThere(); };
    assert.equal(await f.claim(), by ? "Paint the door is already taken by Bo Example."
      : "Not claimed: Paint the door changed on this device and on GitHub. Open it to compare the two versions first.");
    assert.equal(f.docs[TASK], theirs);
    assert.equal(f.saves.length, 0);
    // The note opens with the version kept here, still marked as not on GitHub.
    await f.page.evaluate(() => { location.hash = "#/race/Tasks/Paint the door.md"; });
    await f.page.waitForFunction(() => document.querySelector("#tf-priority")?.value === "High", { timeout: 8000 });
    await f.page.waitForFunction(() => /Waiting to upload|Changed on GitHub too/.test(document.querySelector("#main, main")?.textContent + document.body.textContent), { timeout: 8000 });
    assert.equal(f.docs[TASK], theirs, "opening it uploads nothing over the other version");
    await f.end();
  }
  console.log("PASS a claim refused while the task also changed on this device keeps that change, on the device and in the note");

  // From the next sprint: the move into the current one goes with the second try too.
  {
    const f = await fixture(true, { sprints: true });
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, (t) => t + "\nAdded by someone else.\n"); };
    assert.equal(await f.claim(), "Claimed Paint the door");
    const props = noteProps(f.docs[TASK]);
    assert.deepEqual([props.status, props.assignee, props.sprint, f.refused, f.saves.length], ["In Progress", "Example User", "[[Sprint 1]]", 1, 1]);
    assert.match(f.docs[TASK], /Added by someone else\.\n$/);
    await f.end();
    console.log("PASS a claim from the next sprint moves the task into the current one on its newest version");
  }

  // Deleted on GitHub meanwhile.
  {
    const f = await fixture(true);
    f.beforeSave = () => { delete f.docs[TASK]; };
    assert.equal(await f.claim(), "Not claimed: Paint the door wasn't found on GitHub: it was moved or deleted, or your token can't open it.");
    assert.deepEqual([f.docs[TASK], f.saves.length], [undefined, 0]);
    await f.end();
    console.log("PASS a claim on a task that was deleted says so, and doesn't bring it back");
  }

  // A vault on this device: an agent changes the file between the app's read and its save.
  for (const by of ["Bo Example", ""]) {
    const f = await fixture(true);
    await f.page.evaluate(async (docs) => {
      const { LocalSource } = await import("./src/local.js");
      const repo = { id: "here", label: "Here", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Tasks", vault: false };
      await new LocalSource().create(repo, { seed: Object.entries(docs).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
      history.replaceState(null, "", "#/here/Inbox.md");
    }, f.docs);
    await f.page.reload({ waitUntil: "networkidle0" });
    await f.page.evaluate(async (path, by) => {
      const { LocalSource } = await import("./src/local.js"), { setProps } = await import("./src/vault.js");
      const proto = LocalSource.prototype, write = proto.writeText;
      let first = true;
      proto.writeText = async function (r, p, ...rest) {
        if (first && p === path) {
          first = false;
          const now = await this.readText(r, p);
          await write.call(this, r, p, by ? setProps(now.text, [["status", "In Progress"], ["assignee", by]]) : now.text + "\nAdded by an agent.\n", now.sha);
        }
        return write.call(this, r, p, ...rest);
      };
    }, TASK, by);
    assert.equal(await f.claim(), by ? "Paint the door is already taken by Bo Example." : "Claimed Paint the door");
    const text = await f.page.evaluate(async (path) => {
      const { LocalSource } = await import("./src/local.js");
      return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], path)).text;
    }, TASK);
    assert.equal(noteProps(text).assignee, by || "Example User");
    if (!by) assert.match(text, /Added by an agent\.\n$/);
    await f.end();
  }
  console.log("PASS a vault on this device: the same when the file changed between the read and the save");

  // The box's other buttons and lists: someone changes the task just before the save, which GitHub refuses.
  const say = async (f, press) => {
    await f.page.evaluate(() => { document.querySelector("#toast").textContent = ""; });
    await press();
    await f.page.waitForFunction(() => document.querySelector("#toast").textContent, { timeout: 15000 });
    return f.page.$eval("#toast", (e) => e.textContent);
  };
  const press = (f, label) => f.page.evaluate((label) => [...document.querySelectorAll(".suggest-row")].find((r) => r.textContent.includes("X-1")).querySelectorAll("button").forEach((b) => { if (label === "Unclaim" ? b.matches(".unclaim") : b.textContent === label) b.click(); }), label);
  const pick = (f, value = "High") => f.page.select('.suggest-row select[aria-label="Priority of Paint the door"]', value);
  const priority = (f) => f.page.$eval('.suggest-row select[aria-label="Priority of Paint the door"]', (e) => e.value);
  const MEANWHILE = "Not changed: Paint the door changed on GitHub meanwhile. You see its newest state now; try again if you still want to.";
  // The other change took the task out of the box, so the message says who has it.
  const NOW_BO = "Not changed: Paint the door changed on GitHub meanwhile, so this no longer fits. Its status is In Progress, assigned to Bo Example.";
  for (const copy of [true, false]) {
    let f = await fixture(copy);
    const lower = (t) => setProps(t, [["priority", "Low"]]) + "\nAdded by someone else.\n";
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, lower); };
    assert.equal(await say(f, () => pick(f)), MEANWHILE);
    await f.page.waitForFunction(() => document.querySelector('.suggest-row select[aria-label="Priority of Paint the door"]')?.value === "Low", { timeout: 8000 });
    assert.deepEqual([f.refused, f.saves.length], [1, 0]);
    if (copy) { await f.page.evaluate(() => document.querySelector("#toast").classList.add("show")); await new Promise((r) => setTimeout(r, 500)); await f.page.screenshot({ path: `${OUT}/changed-meanwhile.png` }); }
    // The next try goes on the newest version, with their text kept.
    assert.match(await say(f, () => pick(f)), /priority is now High/);
    assert.equal(noteProps(f.docs[TASK]).priority, "High"); assert.match(f.docs[TASK], /Added by someone else\.\n$/);
    await f.end();

    f = await fixture(copy);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, f.taken("Bo Example")); };
    assert.equal(await say(f, () => press(f, "Not now")), NOW_BO);
    await f.gone("X-1");
    assert.equal(noteProps(f.docs[TASK]).assignee, "Bo Example"); assert.equal(f.saves.length, 0);
    await f.end();

    // Someone takes the task while a priority is picked: its row goes, so the message says who has it.
    f = await fixture(copy);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, f.taken("Bo Example")); };
    assert.equal(await say(f, () => pick(f)), "Not changed: Paint the door changed on GitHub meanwhile. Its status is In Progress, assigned to Bo Example. Try again if you still want to.");
    await f.gone("X-1");
    assert.deepEqual([noteProps(f.docs[TASK]).priority, f.saves.length], ["Medium", 0]);
    await f.end();

    // The area list.
    f = await fixture(copy);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, lower); };
    assert.equal(await say(f, () => f.page.select('.suggest-row select[aria-label="Area of Paint the door"]', "Garden")), MEANWHILE);
    assert.deepEqual([noteProps(f.docs[TASK]).area, noteProps(f.docs[TASK]).priority, f.saves.length], ["House", "Low", 0]);
    await f.end();

    // Resume, from the list of paused tasks: only the text changed, then someone else resumed it and took it.
    f = await fixture(copy);
    assert.match(await say(f, () => press(f, "Not now")), /paused/);
    const resume = async () => {
      const there = () => [...document.querySelectorAll(".suggest button")].some((b) => b.textContent === "Resume" && !b.disabled);
      await f.page.waitForFunction(there, { timeout: 8000 });
      return say(f, () => f.page.evaluate(() => [...document.querySelectorAll(".suggest button")].find((b) => b.textContent === "Resume").click()));
    };
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, (t) => t + "\nAdded by someone else.\n"); };
    assert.equal(await resume(), MEANWHILE);
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, f.taken("Bo Example")); };
    assert.equal(await resume(), NOW_BO);
    assert.match(f.docs[TASK], /Added by someone else\.\n$/);
    assert.deepEqual([noteProps(f.docs[TASK]).assignee, f.saves.length], ["Bo Example", 1]);
    await f.end();

    // A board's Edit card isn't drawn again: it takes the newest values itself, so the next try works.
    f = await fixture(copy);
    await f.page.evaluate(() => { location.hash = "#/race/Board.md"; });
    await f.page.waitForSelector('[aria-label^="Edit card X-1"]', { timeout: 15000 });
    await f.page.$eval('[aria-label^="Edit card X-1"]', (b) => b.click());
    await f.page.waitForSelector("#board-edit-priority");
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, (t) => setProps(t, [["priority", "Low"], ["assignee", "Cy Example"]])); };
    assert.equal(await say(f, () => f.page.select("#board-edit-priority", "High")), "Not changed: Paint the door changed on GitHub meanwhile. Its status is To Do, assigned to Cy Example. Try again if you still want to.");
    await f.page.waitForSelector("#board-edit-priority:enabled");
    assert.deepEqual(await f.page.evaluate(() => ["priority", "assignee"].map((k) => document.querySelector(`#board-edit-${k}`)?.value)), ["Low", "Cy Example"]);
    assert.match(await say(f, () => f.page.select("#board-edit-priority", "High")), /priority is now High/);
    assert.deepEqual([noteProps(f.docs[TASK]).priority, noteProps(f.docs[TASK]).assignee, f.saves.length], ["High", "Cy Example", 1]);
    await f.end();

    // Unclaim, after someone else took it over.
    f = await fixture(copy);
    await f.claim();
    await f.page.waitForSelector(".suggest-row .unclaim");
    f.beforeSave = () => { f.beforeSave = null; f.other(TASK, f.taken("Bo Example")); };
    assert.equal(await say(f, async () => { await press(f, "Unclaim"); await f.page.waitForSelector("dialog.modal[open] .btn.primary"); await f.page.focus("dialog.modal[open] .btn.primary"); await f.page.keyboard.press("Enter"); }), NOW_BO);
    assert.deepEqual([noteProps(f.docs[TASK]).assignee, f.saves.length], ["Bo Example", 1]);
    await f.end();

    // Deleted meanwhile: said, and not brought back.
    f = await fixture(copy);
    f.beforeSave = () => { delete f.docs[TASK]; };
    assert.equal(await say(f, () => pick(f)), "Not changed: Paint the door wasn't found on GitHub: it was moved or deleted, or your token can't open it.");
    assert.equal(f.docs[TASK], undefined); await f.end();

    // GitHub can't be read after it refused: nothing is said to be the newest state. (With a copy, the save waits there instead.)
    if (copy) continue;
    f = await fixture(copy);
    f.beforeSave = () => { f.other(TASK, lower); let n = 0; f.failRead = () => ++n > 1; }; // the first read after a refusal looks for a save of ours
    assert.match(await say(f, () => pick(f)), /^Not changed: Paint the door changed on GitHub meanwhile\. Reload to see its newest state\.$/);
    assert.equal(f.saves.length, 0); await f.end();
  }
  console.log("PASS the lists, Not now, Unclaim, Resume and Edit card say that the task changed meanwhile, show its newest state and overwrite nothing");

  // A change that waits on this device stays.
  {
    const f = await fixture(true);
    f.offline = true; assert.match(await say(f, () => pick(f)), /priority is now High/); f.offline = false;
    f.other(TASK, (t) => t + "\nAdded by someone else.\n");
    const theirs = f.docs[TASK];
    assert.equal(await say(f, () => pick(f, "Low")), "Not changed: Paint the door changed on this device and on GitHub. Open it to compare the two versions first.");
    assert.equal(f.docs[TASK], theirs); assert.equal(f.saves.length, 0); assert.equal(await priority(f), "High", "the box shows the version kept here");
    await f.page.evaluate(() => { location.hash = "#/race/Tasks/Paint the door.md"; });
    await f.page.waitForFunction(() => document.querySelector("#tf-priority")?.value === "High", { timeout: 8000 });
    assert.equal(f.docs[TASK], theirs, "opening it uploads nothing over the other version");
    await f.end();
  }
  console.log("PASS the same with a change that waits on this device: it's kept, and the message says where to compare");

  // Offline, a claim waits on the device, as before.
  const f = await fixture(true);
  f.offline = true;
  assert.equal(await f.claim(), "Claimed Paint the door");
  await f.page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some((r) => r.textContent.includes("X-1") && r.querySelector(".claimed")));
  assert.equal(f.saves.length, 0);
  await f.end();
  console.log("PASS offline, a claim still waits on the device");
} finally { await browser.close(); }
