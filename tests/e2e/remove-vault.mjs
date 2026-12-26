// Removing a vault, or disconnecting, offers to delete its notes from this browser too; on fictional vaults, with every
// GitHub request answered here. Usage: BASE=http://127.0.0.1:<port>/ node remove-vault.mjs <screenshot folder>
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
const docs = { "Home.md": "# Home\n\nWelcome\n", "Bread.md": "# Bread\n\nRye\n" };
const vault = (id, label) => ({ id, label, owner: "example-owner", repo: id, branch: "main", folder: "", home: "Home.md", inbox: "", notes: "", vault: false });
const errors = [], writes = [];
let hold = null; // while set, the list of a vault's files waits for it
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
let page;

/** A new browser with two vaults, Shopping and Garden, both opened, so both have a copy here. */
async function start() {
  const context = await browser.createBrowserContext();
  page = await tab(context);
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate((repos) => {
    localStorage.clear();
    for (const [key, value] of Object.entries({ repos, token: "fixture-token", user: { login: "example-user" }, discovery: { at: Date.now() } })) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
  }, [vault("shopping", "Shopping"), vault("garden", "Garden")]);
  for (const id of ["shopping", "garden"]) {
    await page.goto(BASE + `#/${id}/Home.md`);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".preview h1", { timeout: 20000 });
    await until(async () => (await kept(id)).length === 2, `${id} has its copy`);
  }
  await page.evaluate(() => { // what the app keeps from a vault's notes, a draft, and an art choice of someone called garden
    for (const id of ["shopping", "garden"]) {
      localStorage.setItem(`commonplace:mentions5:${id}`, '{"x":["Words of a note"]}');
      localStorage.setItem(`commonplace:folds:${id}:Home.md`, '["Welcome"]');
      localStorage.setItem(`commonplace:draft:${id}:Bread.md`, '{"text":"# Bread, a draft","sha":"x","at":1}');
    }
    localStorage.setItem("commonplace:art:garden", '"none"');
    localStorage.setItem("commonplace:openFolders", '["Private folder"]');
  });
}
/** A tab whose every GitHub request is answered here. */
async function tab(context) {
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote origin " + u.origin); return r.abort(); }
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version,If-None-Match" } });
    if (u.pathname === "/graphql") {
      const query = JSON.parse(r.postData()).query, repository = {};
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
        const text = Object.values(docs).find((t) => hash(t) === oid);
        repository[name] = text ? { text, isBinary: false } : null;
      }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() !== "GET") { writes.push(`${r.method()} ${u.pathname}`); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/") && hold) { hold.asked = true; await hold.wait; }
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const text = blob ? Object.values(docs).find((t) => hash(t) === blob) : docs[decodeURIComponent(u.pathname.split("/contents/")[1] ?? "")];
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
async function until(test, what) {
  for (const end = Date.now() + 15000; Date.now() < end;) { if (await test()) return; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(what);
}
/** The files of a vault's copy in this browser. */
const kept = (id) => page.evaluate(async (id) => {
  const { BrowserFiles } = await import("./src/local.js");
  return (await new BrowserFiles(`mirror:${id}`).list()).map((f) => f.path).sort();
}, id);
/** Every other trace of a vault: its records and the values kept from its notes, without its drafts. */
const traces = (id) => page.evaluate(async (id) => {
  const { idb } = await import("./src/local.js");
  const meta = [];
  for (const k of (await idb("meta", "readonly", (s) => s.getAllKeys())).filter((k) => k.endsWith(`mirror:${id}`))) {
    // Looking at an empty copy makes an empty index of it again.
    if (Object.keys(await idb("meta", "readonly", (s) => s.get(k)) ?? {}).length) meta.push(k);
  }
  return [...meta, ...Object.keys(localStorage).filter((k) => k.split(":")[2] === id && !/^commonplace:(draft|art):/.test(k)),
    ...JSON.parse(localStorage.getItem("commonplace:recent") ?? "[]").filter((x) => x.repo === id).map((x) => x.path)];
}, id);
const draft = (id) => page.evaluate((id) => !!localStorage.getItem(`commonplace:draft:${id}:Bread.md`), id);
const listed = () => page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:repos")).map((r) => r.id));
const settings = async () => {
  await page.evaluate(() => { location.hash = "#/settings"; });
  await page.waitForSelector(".settings-page");
};
/** Presses a button of Settings, by a key or a tap; `card` is the vault whose card has it. */
async function press(text, { card = "", tap = false } = {}) {
  const button = await page.waitForFunction((text, card) => {
    const from = card ? document.querySelector(`details.repo-card[data-id="${card}"]`) : document.querySelector(".settings-page");
    const b = [...from?.querySelectorAll("button") ?? []].find((x) => x.textContent.trim() === text);
    for (let up = b?.parentElement; up; up = up.parentElement) if (up.tagName === "DETAILS") up.open = true;
    for (const t of document.querySelectorAll(".settings-tab")) { if (!b || b.offsetParent) break; t.click(); }
    return b?.offsetParent && !b.disabled ? b : null;
  }, {}, text, card);
  await button.evaluate((b) => b.scrollIntoView({ block: "center", behavior: "instant" }));
  if (tap) await button.tap(); else { await button.focus(); await page.keyboard.press("Enter"); }
}
async function asked() {
  await page.waitForSelector("dialog[open]:not(.busy)");
  await page.$eval("dialog[open]:not(.busy)", (d) => Promise.allSettled(d.getAnimations({ subtree: true }).map((a) => a.finished)));
  return page.$eval("dialog[open]:not(.busy)", (d) => {
    const box = d.getBoundingClientRect(), buttons = [...d.querySelectorAll(".modal-foot .btn")];
    return { text: d.innerText, buttons: buttons.map((b) => b.textContent.trim()), focus: document.activeElement.textContent.trim(),
      fits: [d, ...buttons].every((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.right <= box.right; }) };
  });
}
async function answer(text, tap = false) {
  const button = (await page.evaluateHandle((text) => [...document.querySelectorAll("dialog[open]:not(.busy) .modal-foot .btn")].find((b) => b.textContent.trim() === text), text)).asElement();
  assert(button, `the question has ${text}`);
  const dlg = await page.$("dialog[open]:not(.busy)");
  if (tap) await button.tap(); else { await button.focus(); await page.keyboard.press("Enter"); }
  await page.waitForFunction((d) => !d.isConnected, {}, dlg);
}
const copies = () => page.$$eval(".copies li", (all) => all.map((li) => li.textContent));

try {
  await start();
  await settings();
  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) {
    await page.setViewport({ width, height, hasTouch: view === "phone" });
    for (const theme of ["light", "dark"]) {
      const tap = view === "phone";
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
      await page.waitForSelector(".settings-page");
      await press("Remove this repo", { card: "shopping", tap });
      await press("Save repos", { tap });
      const q = await asked();
      assert.match(q.text, /Remove Shopping\?/);
      assert.deepEqual(q.buttons, ["Cancel", "Remove, keep notes", "Remove and delete notes"]);
      assert.equal(q.focus, "Cancel"); assert(q.fits, `the question fits a ${view}`);
      await page.screenshot({ path: `${OUT}/remove-vault-${view}-${theme}.png` });
      if (tap) await answer("Cancel", true); else await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.querySelector("dialog[open]"));
      assert.deepEqual(await listed(), ["shopping", "garden"]);
      assert.equal((await kept("shopping")).length, 2);
      await page.reload({ waitUntil: "load" });
      await press("Disconnect", { tap });
      const d = await asked();
      assert.match(d.text, /The notes of Shopping and Garden are kept in this browser too/);
      assert.equal(d.focus, "Cancel"); assert(d.fits, `disconnecting fits a ${view}`);
      await page.screenshot({ path: `${OUT}/disconnect-${view}-${theme}.png` });
      await answer("Cancel", tap);
      assert.equal(await page.evaluate(() => localStorage.getItem("commonplace:token")), '"fixture-token"');
    }
  }
  console.log("PASS both questions fit desktop and phone, light and dark, by keyboard and touch; Cancel changes nothing");

  await page.setViewport({ width: 1280, height: 800 });
  await page.reload({ waitUntil: "load" });
  await press("Remove this repo", { card: "shopping" });
  await press("Save repos");
  await asked();
  await answer("Remove and delete notes");
  await until(async () => (await listed()).join() === "garden", "Shopping is off the list");
  assert.deepEqual(await kept("shopping"), []);
  assert.deepEqual(await traces("shopping"), []);
  assert(await draft("shopping"), "an unsaved draft stays");
  assert.equal(await page.evaluate(() => localStorage.getItem("commonplace:openFolders")), null);
  assert.equal((await kept("garden")).length, 2); assert((await traces("garden")).length >= 3, "the other vault keeps its own");
  console.log("PASS a removed vault's notes are deleted from this browser, and nothing of another vault");

  // Kept, the notes can be found and deleted later.
  await press("Remove this repo", { card: "garden" });
  await press("Save repos");
  await asked();
  await answer("Remove, keep notes");
  await until(async () => (await listed()).length === 0, "Garden is off the list");
  assert.equal((await kept("garden")).length, 2);
  await page.waitForFunction(() => /garden · removed from the list, still in this browser, 2 files/.test([...document.querySelectorAll(".copies")].map((e) => e.textContent).join(" ")));
  // A note changed here only is named first.
  await page.evaluate(async () => {
    const { BrowserFiles } = await import("./src/local.js");
    await new BrowserFiles("mirror:garden").write("Bread.md", new TextEncoder().encode("# Bread\n\nOnly here\n"));
  });
  await page.reload({ waitUntil: "load" });
  await press("Delete the notes");
  const q = await asked();
  assert.match(q.text, /1 note has a save that isn't on GitHub yet[^]*Bread[^]*add the vault again/);
  await page.screenshot({ path: `${OUT}/leftover-unsent.png` });
  await answer("Cancel");
  assert.equal((await kept("garden")).length, 2);
  await press("Delete the notes");
  await asked();
  await answer("Go on and lose it");
  await until(async () => (await kept("garden")).length === 0, "Garden's notes are deleted");
  assert.deepEqual(await traces("garden"), []);
  assert.equal(await page.evaluate(() => localStorage.getItem("commonplace:art:garden")), '"none"', "an art choice isn't a vault's");
  await page.waitForFunction(() => !/garden/.test([...document.querySelectorAll(".copies")].map((e) => e.textContent).join(" ")));
  console.log("PASS notes kept after removing a vault are listed in Settings, and deleted from there");

  // Disconnecting: a save that waits is named before anything is deleted.
  await start();
  await page.evaluate(async () => {
    const { BrowserFiles } = await import("./src/local.js");
    await new BrowserFiles("mirror:garden").write("Bread.md", new TextEncoder().encode("# Bread\n\nOnly here\n"));
  });
  await settings();
  await press("Disconnect");
  await asked();
  await answer("Disconnect and delete notes");
  await page.waitForFunction(() => /Delete Garden's notes/.test(document.querySelector("dialog[open]:not(.busy)")?.innerText ?? ""));
  await answer("Cancel");
  assert.equal((await kept("shopping")).length, 2, "Cancel keeps every vault's notes");
  assert.equal(await page.evaluate(() => localStorage.getItem("commonplace:token")), '"fixture-token"');
  await press("Disconnect");
  await asked();
  await answer("Disconnect and delete notes");
  await page.waitForFunction(() => /Delete Garden's notes/.test(document.querySelector("dialog[open]:not(.busy)")?.innerText ?? ""));
  await answer("Go on and lose it");
  await until(() => page.evaluate(() => localStorage.getItem("commonplace:token") === null), "the token is removed");
  await new Promise((r) => setTimeout(r, 1500)); // nothing may come back by itself
  for (const id of ["shopping", "garden"]) { assert.deepEqual(await kept(id), []); assert.deepEqual(await traces(id), []); assert(await draft(id)); }
  assert.deepEqual(await copies().catch(() => []), []);
  console.log("PASS disconnecting deletes the notes when asked, after naming a save that isn't on GitHub");

  await start();
  await settings();
  await press("Disconnect");
  await asked();
  await answer("Disconnect, keep notes");
  await until(() => page.evaluate(() => localStorage.getItem("commonplace:token") === null), "the token is removed");
  assert.equal((await kept("shopping")).length, 2);
  console.log("PASS disconnecting can keep the notes, as before");

  // Disconnecting counts the notes of a vault removed earlier. A browser that refuses to delete says so.
  await start();
  await settings();
  await press("Remove this repo", { card: "garden" });
  await press("Save repos");
  await asked();
  await answer("Remove, keep notes");
  await until(async () => (await listed()).join() === "shopping", "Garden is off the list");
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function () { throw new DOMException("No", "UnknownError"); };
    window.allowDelete = () => { IDBObjectStore.prototype.delete = real; };
  });
  await press("Disconnect");
  assert.match((await asked()).text, /The notes of Shopping and garden are kept/);
  await answer("Disconnect and delete notes");
  await page.waitForFunction(() => /storage refused/.test(document.querySelector("#toast").textContent) && !document.querySelector("dialog[open]"));
  assert.equal(await page.evaluate(() => localStorage.getItem("commonplace:token")), '"fixture-token"', "still connected");
  assert.equal((await kept("shopping")).length, 2);
  await page.evaluate(() => window.allowDelete());
  await press("Disconnect");
  await asked();
  await answer("Disconnect and delete notes");
  await until(() => page.evaluate(() => localStorage.getItem("commonplace:token") === null), "the token is removed");
  for (const id of ["shopping", "garden"]) assert.deepEqual(await kept(id), []);
  console.log("PASS disconnecting also deletes notes left from a removed vault; a refused deletion says so and changes nothing");

  // A vault still loading, here and in another tab, doesn't bring its notes back.
  await start();
  const other = await tab(page.browserContext());
  await other.goto(BASE + "#/shopping/Home.md");
  await other.waitForSelector(".preview h1", { timeout: 20000 });
  let let_go; hold = { wait: new Promise((done) => { let_go = done; }) };
  await page.bringToFront();
  await page.evaluate(() => { localStorage.setItem("commonplace:lastRepo", '"shopping"'); location.hash = "#/settings"; });
  await page.reload({ waitUntil: "load" });
  await until(() => hold.asked, "Settings loads the last vault's list");
  hold.asked = false;
  other.reload().catch(() => {});
  await until(() => hold.asked, "the other tab loads it too");
  await press("Remove this repo", { card: "shopping" });
  await press("Save repos");
  await asked();
  await answer("Remove and delete notes");
  await until(async () => (await listed()).join() === "garden", "Shopping is off the list");
  hold = null; let_go();
  await new Promise((r) => setTimeout(r, 2500));
  assert.deepEqual(await kept("shopping"), [], "the notes don't come back");
  assert.deepEqual((await traces("shopping")).filter((k) => /mirror:/.test(k)), []);
  console.log("PASS a vault still loading, also in another tab, doesn't bring its notes back");

  // Added again, the vault is kept again.
  await page.evaluate((r) => localStorage.setItem("commonplace:repos", JSON.stringify([r])), vault("shopping", "Shopping"));
  await page.goto(BASE + "#/shopping/Home.md");
  await page.reload({ waitUntil: "load" });
  await until(async () => (await kept("shopping")).length === 2, "added again, it has a copy again");
  console.log("PASS a vault added again is kept again");

  // Another tab stops keeping the notes too, and keeps them again after a refused deletion, or once connected there.
  await start();
  const second = await tab(page.browserContext());
  await second.goto(BASE + "#/shopping/Home.md");
  await second.waitForSelector(".preview h1", { timeout: 20000 });
  const refuse = () => page.evaluate(() => {
    const real = IDBObjectStore.prototype.delete;
    IDBObjectStore.prototype.delete = function () { throw new DOMException("No", "UnknownError"); };
    window.allowDelete = () => { IDBObjectStore.prototype.delete = real; };
  });
  await page.bringToFront();
  await settings();
  await refuse();
  await press("Disconnect");
  await asked();
  await answer("Disconnect and delete notes");
  await page.waitForFunction(() => /storage refused/.test(document.querySelector("#toast").textContent) && !document.querySelector("dialog[open]"));
  await page.evaluate(() => window.allowDelete());
  await second.bringToFront();
  await second.evaluate(() => { location.hash = "#/shopping/Bread.md"; });
  await second.waitForFunction(() => /Rye/.test(document.querySelector(".preview")?.innerText ?? ""));
  assert.equal((await kept("shopping")).length, 2, "nothing was deleted");
  await page.bringToFront();
  await press("Disconnect");
  await asked();
  await answer("Disconnect and delete notes");
  await until(() => page.evaluate(() => localStorage.getItem("commonplace:token") === null), "the token is removed");
  assert.deepEqual(await kept("shopping"), []);
  await second.bringToFront();
  await second.evaluate(() => { location.hash = "#/"; });
  const github = await second.waitForSelector('[data-choice="github"]', { visible: true });
  await github.click();
  const field = await second.waitForSelector('#welcome-github input[type="password"]', { visible: true });
  await field.type("fixture-token");
  await second.keyboard.press("Enter");
  await second.waitForFunction(() => localStorage.getItem("commonplace:token") === '"fixture-token"');
  await second.evaluate(() => { location.hash = "#/shopping/Home.md"; });
  await until(async () => (await kept("shopping")).length === 2, "connected again in that tab, the vault has a copy again, with no reload");
  console.log("PASS another tab keeps the notes again after a refused deletion, and once connected there");
  assert.deepEqual(errors, []); assert.deepEqual(writes, []);
} finally { await browser.close(); }
