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

  // A save made offline waits in the copy: dropping or moving the copy names it and asks first.
  online = false;
  const pending = () => later.evaluate(async () => {
    const { idb } = await import("./src/local.js");
    return Object.keys((await idb("meta", "readonly", (s) => s.get("bases:mirror:copy")))?.pending ?? {});
  });
  await later.goto(BASE + "#/copy/Bread.md");
  await later.waitForFunction(() => /Version 3/.test(document.querySelector(".preview")?.innerText ?? "") && document.querySelector("#mode button")?.offsetParent);
  await later.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await later.waitForSelector(".editor-pane .cm-content");
  await later.click(".editor-pane .cm-content");
  await later.keyboard.type("Offline words. ");
  await later.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  await later.click("#save-btn");
  await later.waitForFunction(() => /Waiting to upload/.test(document.querySelector("#title").textContent));
  assert.deepEqual(await pending(), ["Bread.md"]);

  // A folder of the browser's own private file system stands in for the one the person picks.
  // For every load: changing touch reloads the page.
  await later.evaluateOnNewDocument(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Picked", { create: true }); });
  /** Opens Settings and presses the button with this text, by a key or a tap. */
  const press = async (text, tap = false) => {
    await later.evaluate(() => { location.hash = "#/"; });
    await later.evaluate(() => { location.hash = "#/settings"; });
    const button = await later.waitForFunction((text) => {
      if (location.hash !== "#/settings") location.hash = "#/settings"; // the way to Home can finish later than ours
      const b = [...document.querySelectorAll("main button")].find((x) => x.textContent.trim() === text);
      for (let up = b?.parentElement; up; up = up.parentElement) if (up.tagName === "DETAILS") up.open = true;
      return b;
    }, {}, text);
    const tab = await later.evaluate((b) => { // the tab of Settings that holds it
      const tabs = [...document.querySelectorAll(".settings-tab")];
      for (const t of tabs) { if (b.offsetParent) break; t.click(); }
      return !!b.offsetParent;
    }, button);
    assert(tab, `${text} can be reached`);
    await button.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
    if (tap) await button.tap(); else { await button.focus(); await later.keyboard.press("Enter"); }
  };
  const asked = async () => {
    await later.waitForSelector("dialog[open]");
    await later.$eval("dialog[open]", (d) => Promise.allSettled(d.getAnimations({ subtree: true }).map((a) => a.finished)));
    return later.$eval("dialog[open]", (d) => ({ text: d.innerText, focus: document.activeElement.textContent.trim(), fits: d.getBoundingClientRect().left >= 0 && d.getBoundingClientRect().right <= innerWidth }));
  };
  const gone = () => later.waitForFunction(() => !document.querySelector("dialog[open]"));
  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
    await later.setViewport({ width, height, hasTouch: true });
    for (const theme of ["light", "dark"]) {
      await later.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
      await press("Drop the copy", view === "phone");
      const q = await asked();
      assert.match(q.text, /Bread/); assert.match(q.text, /Eggs/); assert.match(q.text, /can't be brought back/);
      assert.equal(q.focus, "Cancel"); assert(q.fits, `the question fits a ${view}`);
      await later.screenshot({ path: `${OUT}/device-copy-drop-${view}-${theme}.png` });
      if (view === "phone") await (await later.$("dialog[open] .modal-foot .btn")).tap(); else await later.keyboard.press("Escape");
      await gone();
      assert.match((await kept(later))["Bread.md"], /Offline words/);
      assert.deepEqual(await pending(), ["Bread.md"]);
    }
  }
  await later.setViewport({ width: 1280, height: 800, hasTouch: true });
  await press("Keep it in a folder");
  assert.match((await asked()).text, /Move the copy to Picked[^]*Bread/);
  await later.keyboard.press("Enter"); // Cancel has the focus
  await gone();
  assert.match((await kept(later))["Bread.md"], /Offline words/);
  assert.deepEqual(await pending(), ["Bread.md"]);
  console.log("PASS dropping or moving a copy names the save that waits; Cancel keeps it");

  await press("Drop the copy");
  await asked();
  await later.evaluate(() => document.querySelector("dialog[open] .btn.danger").click());
  await later.waitForFunction(() => /nothing kept yet/.test(document.querySelector("main").textContent));
  assert.deepEqual(await kept(later), {}); assert.deepEqual(await pending(), []);
  // With nothing waiting there's no question.
  await press("Keep it in a folder");
  await later.waitForFunction(() => /Kept in the folder Picked/.test(document.querySelector("main").textContent));
  assert.equal(await later.$("dialog[open]"), null);

  // From a folder: its files stay, the app only stops uploading them. The same folder picked again asks nothing.
  const waits = (paths) => later.evaluate(async (paths) => {
    const { idb } = await import("./src/local.js"), key = "bases:mirror:copy";
    const record = (await idb("meta", "readonly", (s) => s.get(key))) ?? { bases: {} };
    record.pending = Object.fromEntries(paths.map((p) => [p, { base: null, sha: "0".repeat(40), at: 1, message: "Edit", state: "" }]));
    await idb("meta", "readwrite", (s) => s.put(record, key));
  }, paths);
  await waits(["Bread.md"]);
  await later.reload({ waitUntil: "load" });
  await press("Pick another folder");
  await later.waitForFunction(() => /The copy is kept in Picked now/.test(document.querySelector("#toast").textContent));
  assert.equal(await later.$("dialog[open]"), null);
  assert.deepEqual(await pending(), ["Bread.md"], "the same folder keeps what waits");
  await press("Keep it in this browser instead");
  const leave = (await asked()).text;
  assert.match(leave, /1 note has a save that isn't on GitHub yet\. Its file stays in Picked/); assert.doesNotMatch(leave, /deleted/);
  await later.keyboard.press("Enter");
  await gone();
  assert.deepEqual(await pending(), ["Bread.md"]);
  await later.evaluate(() => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle("Other", { create: true }); });
  await press("Pick another folder");
  assert.match((await asked()).text, /Move the copy to Other[^]*Its file stays in Picked/);
  await later.screenshot({ path: `${OUT}/device-copy-other-folder.png` });
  await later.evaluate(() => document.querySelector("dialog[open] .btn.danger").click());
  await later.waitForFunction(() => /Kept in the folder Other/.test(document.querySelector("main").textContent));
  assert.deepEqual(await pending(), []);
  console.log("PASS leaving a folder says its files stay; the same folder picked again keeps what waits");
  console.log("PASS once agreed the copy is dropped, and with nothing waiting nothing is asked");

  // Opened again, the browser wants an OK for the folder first. "Allow the folder" keeps all that's typed in the open note.
  docs["Talk.md"] = "# Talk\n\nSee [[Extra]].\n\n```new-tasks\nowner: Ann Example\n- An old idea\n```\n\n```comments\n```\n";
  online = true;
  await later.evaluateOnNewDocument(() => {
    if (!window.FileSystemHandle) return; // the blank page between two opens
    let allowed = false; window.__allowed = () => allowed; window.__refuse = false;
    FileSystemHandle.prototype.queryPermission = async () => (allowed ? "granted" : "prompt");
    FileSystemHandle.prototype.requestPermission = async () => { allowed = !window.__refuse; return allowed ? "granted" : "denied"; };
  });
  const allowFolder = () => later.evaluate(() => [...document.querySelectorAll("#local-note button")].find((b) => b.textContent.trim() === "Allow the folder").click());
  const barShows = () => later.waitForFunction(() => /Allow the folder/.test(document.querySelector("#local-note").textContent) && !document.querySelector("#local-note").hidden);
  /** After Allow the folder: no bar, the vault's files (`Extra.md` is only in the folder) and the header's buttons. */
  const allowedView = async (when) => {
    await later.waitForFunction(() => document.querySelector("#local-note").hidden, { timeout: 10000 }).catch(() => assert.fail(`the bar goes away ${when}`));
    await later.waitForSelector('#tree a.file[data-path="Extra.md"]', { timeout: 10000 }).catch(() => assert.fail(`the folder's files show ${when}`));
    assert(await later.$('#tree a.file[data-path="Home.md"]'), `GitHub's files show ${when}`);
    assert.equal(await later.$eval("#reload-btn", (b) => b.hidden), false, `Reload stays ${when}`);
  };
  await later.evaluate(async () => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Other", { create: true });
    const out = await (await dir.getFileHandle("Extra.md", { create: true })).createWritable();
    await out.write("# Extra\n"); await out.close();
  });
  await later.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await later.goto(BASE + "#/copy/Talk.md");
  await later.reload({ waitUntil: "load" });
  await later.waitForSelector(".newtasks-add textarea");
  await later.waitForSelector(".comment-add .cm-content");
  await later.waitForFunction(() => /Allow the folder/.test(document.querySelector("#local-note").textContent));
  await later.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await later.waitForSelector(".editor-pane .cm-content");
  await later.click(".editor-pane .cm-line");
  await later.keyboard.type("Unsaved words. ");
  await later.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Read").click());
  await later.waitForFunction(() => /Unsaved words/.test(document.querySelector(".preview").innerText));
  await later.click(".newtasks-add textarea"); await later.keyboard.type("An idea in the box");
  await later.click(".comment-add .cm-content"); await later.keyboard.type("A comment not posted");
  const typed = () => later.evaluate(() => ({ unsaved: /Unsaved words/.test(document.querySelector(".preview")?.innerText ?? "") && !document.querySelector("#save-btn").disabled,
    idea: document.querySelector(".newtasks-add textarea")?.value, comment: document.querySelector(".comment-add .cm-content")?.innerText.trim(), asked: !!document.querySelector("dialog[open]") }));
  const all = { unsaved: true, idea: "An idea in the box", comment: "A comment not posted", asked: false };
  assert.deepEqual(await typed(), all);
  const extraLink = () => later.$eval(".preview", (e) => [...e.querySelectorAll("a")].some((a) => a.textContent === "Extra" && /Extra\.md/.test(a.getAttribute("href") ?? "")));
  assert.equal(await extraLink(), false, "the folder's own note isn't known yet");
  await later.evaluate(() => { window.__refuse = true; });
  await allowFolder();
  await later.waitForFunction(() => /didn't allow the folder/.test(document.querySelector("#toast").textContent));
  await barShows();
  assert.deepEqual(await typed(), all, "after the browser refused");
  await later.evaluate(() => { window.__refuse = false; });
  await allowFolder();
  await allowedView("with a note open");
  await later.waitForFunction(() => document.querySelector(".preview a[href*='Extra.md']")).catch(() => assert.fail("the note's link to the folder's note works"));
  await new Promise((r) => setTimeout(r, 1500)); // time for the copy's download to draw things again
  await later.screenshot({ path: `${OUT}/device-copy-allowed.png` });
  assert(await later.evaluate(() => window.__allowed()), "the browser was asked for the folder");
  assert.deepEqual(await typed(), all, "after Allow the folder");
  console.log("PASS Allow the folder keeps unsaved changes, an idea in the box and a comment that isn't posted");

  // With nothing typed, a file that differs in the folder is shown, as when the note is opened; one being typed in stays.
  const changeInFolder = (text) => later.evaluate(async (text) => {
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle("Other");
    const out = await (await dir.getFileHandle("Cheese.md", { create: true })).createWritable();
    await out.write(text); await out.close();
  }, text);
  later.on("dialog", (d) => d.accept()); // the browser's own question about unsaved changes
  const openAgain = async (hash, ready) => {
    await later.goto("about:blank");
    await later.goto(BASE + hash);
    await later.waitForFunction(ready, { timeout: 20000 });
    await barShows();
  };
  const cheese = () => /Version 3/.test(document.querySelector(".preview")?.innerText ?? "");
  await changeInFolder("# Cheese\n\nFrom the folder\n");
  await openAgain("#/copy/Cheese.md", cheese);
  await allowFolder();
  await allowedView("with an unchanged note open");
  await later.waitForFunction(() => /From the folder/.test(document.querySelector(".preview")?.innerText ?? "") && /Not on GitHub/.test(document.querySelector("#title").textContent));
  await openAgain("#/copy/Cheese.md", cheese);
  await later.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await later.waitForSelector(".editor-pane .cm-content");
  await later.click(".editor-pane .cm-content");
  await later.keyboard.press("End");
  await later.evaluate(() => { document.querySelector(".editor-pane .cm-content").__same = true; }); // the button below takes no focus: click() only
  await allowFolder();
  await allowedView("while someone writes");
  await later.keyboard.type("Still here");
  await new Promise((r) => setTimeout(r, 1000));
  assert.deepEqual(await later.$eval(".editor-pane .cm-content", (e) => [!!e.__same, /Still here/.test(e.innerText), /Version 3/.test(e.innerText)]), [true, true, true], "the note being written stays");
  await later.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Read").click());
  console.log("PASS after Allow the folder the bar goes, and a file that differs in the folder never replaces a note being written");

  // With no note open.
  await openAgain("#/find?vault=copy", () => /Not rated/.test(document.querySelector("#main").textContent));
  await allowFolder();
  await allowedView("on the Find page");
  await openAgain("#/copy/Extra.md", () => /No such file/.test(document.querySelector("#main").textContent));
  await allowFolder();
  await allowedView("on a page only the folder has");
  await later.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Extra");
  console.log("PASS Allow the folder works with no note open too");

  // In Settings, what's typed in its fields stays too.
  await openAgain("#/copy/Cheese.md", () => /From the folder|Version 3/.test(document.querySelector(".preview")?.innerText ?? ""));
  await later.evaluate(() => { location.hash = "#/settings"; });
  await later.waitForSelector('#main input[type="password"]');
  await barShows();
  await later.$eval('#main input[type="password"]', (e) => { e.value = "typed, not saved"; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await allowFolder();
  await allowedView("in Settings");
  assert.equal(await later.$eval('#main input[type="password"]', (e) => e.value), "typed, not saved", "a field in Settings keeps its text");
  console.log("PASS Allow the folder in Settings keeps what's typed there");
  assert.deepEqual(errors, []); assert.deepEqual(writes, []);
} finally { await browser.close(); }
