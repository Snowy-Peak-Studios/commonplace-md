// Something slow that finishes after another page was opened must not replace that page: a note that still loads, or a
// slow button in Settings or on the first page. Vaults in the browser's own storage and a made-up token; GitHub's
// answers come from this file, and any other request is refused.
// Usage: BASE=http://127.0.0.1:<port>/ node late-pages.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
let held = null; // while it's a list, GitHub's answers wait in it
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width: 1280, height: 800, hasTouch: true });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected request to " + u.origin); return r.abort(); }
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers });
    const answer = () => r.respond({ status: 200, headers, contentType: "application/json", body: JSON.stringify(u.pathname === "/user" ? { login: "example-person" } : []) });
    if (held) held.push(answer); else answer();
  });
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const VAULTS = [["one", "First"], ["two", "Second"]].map(([id, label]) => ({ id, label, local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "Notes", vault: true }));
  /** A fresh start, then the app's own local vaults with their slow steps under this check's control. */
  const start = async (vaults, hash) => {
    await page.goto(BASE + "?" + Math.random(), { waitUntil: "load" });
    await page.evaluate(async (vaults, hash) => {
      localStorage.clear();
      const { LocalSource } = await import("./src/local.js");
      for (const v of vaults) {
        const src = new LocalSource();
        try { await src.remove(v); } catch { /* not there yet */ }
        await src.create(v, { seed: ["Home.md", "Slow.md"].map((path) => ({ path, bytes: new TextEncoder().encode(`# ${v.label} ${path}\n\nText.\n`) })) });
      }
      if (vaults.length) localStorage.setItem("commonplace:repos", JSON.stringify(vaults));
      history.replaceState(null, "", hash);
    }, vaults, hash);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#main .doc, #main .settings-page, #main .welcome");
    await page.evaluate(async () => {
      const { LocalSource } = await import("./src/local.js");
      window.hold = (name) => {
        const own = LocalSource.prototype[name];
        window.waiting = 0;
        const gate = new Promise((ok, no) => { window.release = ok; window.fail = () => no(new Error("It broke late.")); });
        LocalSource.prototype[name] = async function (...args) { window.waiting++; await gate; return own.apply(this, args); };
        window.unhold = () => { LocalSource.prototype[name] = own; };
      };
    });
  };
  const go = (hash) => page.evaluate((hash) => { location.hash = hash; }, hash);
  const waiting = () => page.waitForFunction(() => window.waiting > 0);
  const finish = async (how = "release") => { await page.evaluate((how) => window[how](), how); await pause(300); await page.evaluate(() => window.unhold()); };
  const heading = () => page.$eval("#main h1", (e) => e.textContent.trim());
  const ends = () => page.evaluate(() => ({ title: document.title, settings: !!document.querySelector(".settings-page"), help: !!document.querySelector(".help-page"), note: !!document.querySelector("#main .doc") }));
  const press = (label, where = "#main") => page.evaluate((label, where) => {
    const b = [...document.querySelectorAll(`${where} button`)].find((b) => b.textContent.trim() === label);
    if (!b) throw Error("No button " + label);
    b.click();
  }, label, where);
  const until = async (what, fn) => { for (let i = 0; i < 80; i++) { if (await fn()) return; await pause(100); } throw Error("Not in time: " + what); };
  const letGo = async () => { const all = held; held = null; for (const f of all) f(); await pause(400); };

  // A note that still loads, one that fails late, and a file list that still loads.
  for (const [to, sel] of [["#/settings", ".settings-page"], ["#/help", ".help-page"]]) for (const how of ["release", "fail"]) {
    await start(VAULTS, "#/one/Home.md");
    await page.evaluate(() => window.hold("readText"));
    await go("#/one/Slow.md");
    await waiting();
    await go(to);
    await page.waitForSelector(sel);
    await finish(how);
    const now = await ends();
    assert.ok(await page.$(sel) && !now.note, `${to} stays after a note's ${how}: ${JSON.stringify(now)}`);
    assert.match(now.title, to === "#/help" ? /^Help/ : /^Settings/);
    await go("#/one/Slow.md");
    await page.waitForSelector("#main .doc");
    assert.match(await heading(), /First Slow/);
  }
  for (const how of ["release", "fail"]) {
    await start(VAULTS, "#/one/Home.md");
    await page.evaluate(() => window.hold("tree"));
    await go("#/two/Home.md");
    await waiting();
    await go("#/settings");
    await page.waitForSelector(".settings-page");
    await finish(how);
    assert.ok((await ends()).settings, `Settings stays after a file list's ${how}`);
    assert.doesNotMatch(await page.$eval("#tree", (e) => e.textContent), /Loading the files/, "the file list doesn't say it still loads");
  }
  console.log("PASS a note, a failed note or a file list that finishes late leaves Settings and Help alone");

  // Saving a token, slowly: the note opened meanwhile stays and works, with its unsaved text.
  await start(VAULTS, "#/settings?tab=github");
  await page.type("[aria-label='Main token']", "example-token");
  held = [];
  await press("Save token");
  await until("the token is checked", () => held.length);
  await go("#/one/Slow.md");
  await page.waitForSelector("#main .doc");
  await page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
  await page.waitForSelector(".cm-content");
  await page.click(".cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
  await page.keyboard.type("Typed meanwhile.");
  await letGo();
  let now = await ends();
  assert.ok(now.note && !now.settings, JSON.stringify(now));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:token"))), "example-token", "the token is saved all the same");
  await page.click("#save-btn");
  await page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });
  await page.evaluate(() => document.querySelectorAll("#mode button")[0].click());
  assert.match(await page.$eval("#main .doc", (e) => e.innerText), /Typed meanwhile\./);
  assert.match(await page.$eval("#tree", (e) => e.textContent), /Slow/, "the file list is still there");
  await go("#/one/Home.md");
  await page.waitForFunction(() => document.querySelector("#main h1")?.textContent.includes("First Home"));
  // Staying on Settings still shows the result, and so does coming back to it.
  await go("#/settings?tab=github");
  await page.waitForFunction(() => document.querySelector(".settings-page")?.textContent.includes("Connected as example-person."));
  await page.$eval("[aria-label='Main token']", (e) => { e.value = "another-token"; });
  held = [];
  await press("Save token");
  await until("the token is checked", () => held.length);
  await page.evaluate(() => { document.querySelector(".settings-page").dataset.old = "1"; });
  await letGo();
  assert.ok(await page.$(".settings-page:not([data-old])"), "Settings is drawn again when it's still open");
  // Looking for vaults, slowly, with Help opened meanwhile.
  await go("#/settings?tab=vaults");
  await page.waitForSelector(".settings-page");
  held = [];
  await press("Look for vaults");
  await until("GitHub is asked", () => held.length);
  await go("#/help");
  await page.waitForSelector(".help-page");
  await letGo();
  assert.ok((await ends()).help);
  // The same with Save token: Help keeps a file list that works.
  await go("#/settings?tab=github");
  await page.waitForSelector(".settings-page");
  held = [];
  await press("Save token");
  await until("the token is checked", () => held.length);
  await go("#/help");
  await page.waitForSelector(".help-page");
  await letGo();
  assert.ok((await ends()).help);
  await page.waitForFunction(() => document.querySelector("#tree").textContent.includes("Slow"));
  await page.evaluate(() => document.querySelector("#new-btn").click());
  await page.waitForSelector("dialog[open]");
  await page.keyboard.press("Escape");
  console.log("PASS a slow Save token or Look for vaults doesn't bring Settings back, and the note opened meanwhile still works");

  // Removing a vault, slowly: another vault's note stays; the removed vault's own page makes room for the next vault.
  // The next vault's list may be loaded already.
  for (const [open, title, before] of [["#/two/Slow.md", /Second Slow/], ["#/one/Slow.md", /Second Home/], ["#/one/Slow.md", /Second Home/, "#/two/Slow.md"]]) {
    await start(VAULTS, before ?? "#/settings");
    if (before) await go("#/settings");
    await page.waitForSelector(".settings-page");
    await page.evaluate(() => window.hold("remove"));
    await page.evaluate(() => { const c = [...document.querySelectorAll("details.repo-card")].find((c) => c.dataset.id === "one"); c.open = true; [...c.querySelectorAll("button")].find((b) => /^Remove/.test(b.textContent.trim())).click(); });
    await page.waitForSelector("dialog[open]");
    await press("Remove", "dialog[open]");
    await waiting();
    await go(open);
    await page.waitForSelector("#main .doc");
    await finish();
    await page.waitForFunction((source) => new RegExp(source).test(document.querySelector("#main h1")?.textContent ?? ""), {}, title.source);
    assert.ok(!(await ends()).settings);
    assert.equal(await page.$$eval("#repo-select option", (o) => o.length), 1);
    assert.match(await page.$eval("#tree", (e) => e.textContent), /Home.*Slow/s, "the file list shows");
  }
  console.log("PASS a vault removed slowly leaves the page opened meanwhile, or moves on from its own");

  // Unsaved text in the vault that's being removed: it isn't removed.
  await start(VAULTS, "#/one/Slow.md");
  await page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
  await go("#/settings");
  await page.waitForSelector(".settings-page");
  await page.evaluate(() => { const c = [...document.querySelectorAll("details.repo-card")].find((c) => c.dataset.id === "one"); c.open = true; [...c.querySelectorAll("button")].find((b) => /^Remove/.test(b.textContent.trim())).click(); });
  await page.waitForSelector("dialog[open]");
  await go("#/one/Slow.md");
  await page.waitForSelector("#main .cm-content");
  await page.evaluate(async () => {
    const { EditorView } = await import("./vendor/vendor.js");
    EditorView.findFromDOM(document.querySelector("#main .cm-editor")).dispatch({ changes: { from: 0, insert: "Not saved. " } });
  });
  await press("Remove", "dialog[open]");
  await page.waitForFunction(() => /Not removed: Slow has unsaved changes/.test(document.querySelector("#toast").textContent));
  assert.equal(await page.$$eval("#repo-select option", (o) => o.length), 2);
  assert.match(await page.$eval("#main .cm-content", (e) => e.innerText), /Not saved\./);
  await page.click("#save-btn");
  await page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });

  // An invite link, then Back while its repo is checked: the note comes back and stays.
  await start(VAULTS, "#/one/Home.md");
  await page.evaluate(() => localStorage.setItem("commonplace:token", JSON.stringify("example-token")));
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#main .doc");
  await go("#/one/Slow.md");
  await page.waitForFunction(() => document.querySelector("#main h1")?.textContent.includes("First Slow"));
  held = [];
  await go("#/join?owner=example-owner&repo=example-notes&branch=main&label=Shared");
  await until("the invite is checked", () => held.length);
  await page.evaluate(() => history.back());
  await page.waitForFunction(() => document.querySelector("#main h1")?.textContent.includes("First Slow"));
  await letGo();
  assert.match(await heading(), /First Slow/);
  assert.match(await page.evaluate(() => location.hash), /one\/Slow\.md/);
  assert.equal(await page.$$eval("#repo-select option", (o) => o.length), 3, "the invited repo is in the list all the same");
  console.log("PASS unsaved text stops its vault's removal, and a slow invite leaves the page opened since alone");

  // The first page: Help opened while the token is checked stays; Back then goes on.
  await start([], "#/");
  await page.waitForSelector(".welcome");
  await press("Connect GitHub");
  await page.type("#welcome-github input", "example-token");
  held = [];
  await press("Connect");
  await until("the token is checked", () => held.length);
  await go("#/help");
  await page.waitForSelector(".help-page");
  await letGo();
  assert.ok((await ends()).help, "Help stays");
  await start([], "#/");
  await press("Connect GitHub");
  await page.type("#welcome-github input", "example-token");
  await press("Connect");
  await page.waitForSelector(".settings-page");
  console.log("PASS connecting on the first page goes on by itself, unless another page was opened");

  for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 390]]) {
    await page.setViewport({ width, height: 800, hasTouch: true });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await start(VAULTS, "#/one/Home.md");
    await page.evaluate(() => window.hold("readText"));
    await go("#/one/Slow.md");
    await waiting();
    await go("#/settings");
    await page.waitForSelector(".settings-page");
    await finish();
    assert.ok((await ends()).settings);
    await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
  }
  console.log("PASS desktop and phone, light and dark");
} finally { await browser.close(); }
assert.deepEqual(errors, []);
