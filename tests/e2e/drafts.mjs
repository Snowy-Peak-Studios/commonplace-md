// Drafts stay until Restore, Discard or a save, and the note says so when the browser has no room for one. A vault in
// the browser's own storage; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node drafts.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { isDeepStrictEqual } from "node:util";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const FILES = { "Note.md": "# Note\n\nSaved line.\n", "Other.md": "# Other\n" }, KEY = "commonplace:draft:drafts:Note.md";
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(30000);
  await page.setViewport({ width: 1280, height: 800, hasTouch: true });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept()); // the browser's own question on leaving with unsaved text
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    errors.push("Unexpected remote request to " + u.origin);
    return r.abort();
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (files) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "drafts", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Other.md", notes: "Notes", vault: true };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/drafts/Other.md");
  }, FILES);
  await page.reload({ waitUntil: "networkidle0" });

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const read = () => page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], "Note.md")).text;
  });
  /** The texts stored as drafts of the note, newest first. */
  const stored = () => page.evaluate(async (key) => { const { readDrafts } = await import("./src/store.js"); return readDrafts(JSON.parse(localStorage.getItem(key))).map((d) => d.text); }, KEY);
  const banners = () => page.$$eval(".banner.draft", (els) => els.length);
  const go = (path) => page.evaluate((path) => { location.hash = "#/drafts/" + path; }, path);
  const shown = (path) => page.waitForFunction((name) => document.title.replace("• ", "").startsWith(name), {}, path.replace(".md", ""));
  const open = async (path) => { await go(path); await shown(path); await pause(100); };
  const edit = () => page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
  const type = async (text) => {
    await edit();
    await page.waitForSelector(".editor-pane .cm-content");
    await page.click(".editor-pane .cm-content");
    await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
    await page.keyboard.type(text);
    await pause(600); // a draft is kept 400 ms after a change
  };
  /** Presses a button by its text. Found again when the page draws it anew before the press reaches it. */
  const press = async (where, label, how = "click") => {
    const find = ([where, label]) => [...document.querySelectorAll(`${where} button`)].find((b) => b.textContent.trim() === label);
    for (let left = 5; ; left--) {
      const button = await page.waitForFunction(find, { timeout: 10000 }, [where, label]).catch((cause) => { throw Error(`No button ${label} in ${where}`, { cause }); });
      try {
        if (how !== "Enter") return await button[how]();
        if (await button.evaluate((b) => { b.focus(); return document.activeElement === b; })) return await page.keyboard.press("Enter");
        throw Error("The button is detached, or can't take the focus");
      } catch (e) { if (!left || !/detached|not clickable/.test(e.message)) throw e; }
    }
  };
  /** Waits for a value to turn into the expected one: on a busy computer it comes later than any fixed wait. Not for a value that must stay as it is. */
  const becomes = async (read, want, why) => {
    for (const end = Date.now() + 10000; ; await pause(50)) {
      const now = await read();
      if (isDeepStrictEqual(now, want) || Date.now() > end) return assert.deepEqual(now, want, why);
    }
  };
  const answer = async (label) => { await page.waitForSelector("dialog[open]"); await press("dialog[open]", label); await page.waitForFunction(() => !document.querySelector("dialog[open]")); };
  const saved = () => page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });
  const FIRST = FILES["Note.md"] + "First idea.", SECOND = FILES["Note.md"] + "Second idea.";

  // Kept as a draft, then only looked at: in Read, in Edit, and after a reload.
  await open("Note.md");
  await type("First idea.");
  await go("Other.md");
  await answer("Keep as a draft");
  await shown("Other.md");
  await becomes(stored, [FIRST]);
  for (let i = 0; i < 2; i++) {
    await open("Note.md");
    await becomes(banners, 1, "the draft is offered");
    if (i) { await edit(); await pause(600); }
    await open("Other.md");
    assert.deepEqual(await stored(), [FIRST], "looking at the note keeps its draft");
  }
  await open("Note.md");
  await page.reload({ waitUntil: "networkidle0" });
  await becomes(banners, 1);
  assert.deepEqual(await stored(), [FIRST]);
  console.log("PASS a draft stays after looking at the note in Read and Edit, leaving, and reloading");

  // Something new typed before answering: both are kept, a save keeps the old one, and Restore swaps them.
  await type("Second idea.");
  await becomes(stored, [SECOND, FIRST]);
  await page.reload({ waitUntil: "networkidle0" });
  await becomes(banners, 2);
  await page.screenshot({ path: `${OUT}/two-drafts.png` });
  await press(".banner.draft:nth-child(1)", "Restore them", "Enter");
  await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  assert.deepEqual(await stored(), [SECOND, FIRST], "one is in the note, the other still waits");
  await becomes(banners, 1);
  await press(".banner.draft", "Restore them", "tap");
  await pause(100);
  await becomes(stored, [FIRST, SECOND], "restoring over unsaved text keeps that text");
  await page.click("#save-btn");
  await saved();
  await becomes(read, FIRST);
  await becomes(stored, [SECOND], "a save clears its own draft only");
  await open("Other.md"); await open("Note.md");
  await becomes(banners, 1);
  console.log("PASS new text is kept beside an older draft; Restore swaps them; a save keeps the one not answered");

  // Discard asks, and only then removes it.
  await press(".banner.draft", "Discard", "tap");
  await answer("Discard");
  await pause(100);
  await becomes(banners, 0);
  await becomes(stored, []);
  await open("Other.md"); await open("Note.md");
  await becomes(banners, 0);
  // Discard on leaving gives up the new text, not a draft that waits.
  await page.evaluate(([key, text]) => localStorage.setItem(key, JSON.stringify({ text, sha: "gone", at: 1700000000000 })), [KEY, SECOND]);
  await open("Other.md"); await open("Note.md");
  await type(" More.");
  await go("Other.md");
  await answer("Discard");
  await shown("Other.md");
  await becomes(stored, [SECOND]);
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  console.log("PASS Discard removes the draft it names, and nothing else");

  // The same note in two tabs: neither loses the other's draft, and one answered in one tab doesn't come back.
  const WAITS = FILES["Note.md"] + "It waits.", own = (list, end) => list.filter((t) => t.endsWith(end)).length;
  await page.evaluate(([key, text]) => localStorage.setItem(key, JSON.stringify({ text, sha: "gone", at: 1700000000000 })), [KEY, WAITS]);
  await open("Note.md");
  const two = await browser.newPage();
  two.setDefaultTimeout(30000);
  two.on("pageerror", (e) => errors.push(e.message));
  two.on("dialog", (d) => d.accept());
  await two.setBypassServiceWorker(true);
  await two.goto(BASE + "#/drafts/Note.md", { waitUntil: "networkidle0" });
  const offered = () => two.$$eval(".banner.draft", (els) => els.length);
  await becomes(offered, 1);
  const typeIn = async (tab, text) => {
    await tab.bringToFront();
    await tab.evaluate(() => document.querySelectorAll("#mode button")[1].click());
    await tab.waitForSelector(".editor-pane .cm-content");
    await tab.click(".editor-pane .cm-content");
    await tab.keyboard.down("Control"); await tab.keyboard.press("End"); await tab.keyboard.up("Control");
    await tab.keyboard.type(text);
    await pause(700);
  };
  await typeIn(two, "From two.");
  await typeIn(page, "From one.");
  const kept = (...ends) => async () => { const now = await stored(); return [now.length, ...ends.map((end) => own(now, end))]; };
  await becomes(kept("From one.", "From two.", "It waits."), [3, 1, 1, 1]);
  await press(".banner.draft", "Discard");
  await answer("Discard");
  await pause(100);
  await go("Other.md");
  await answer("Discard");
  await shown("Other.md");
  assert.equal(own(await stored(), "From two."), 1, "one tab's discard leaves the other tab's draft");
  await typeIn(two, " More from two.");
  await becomes(kept("It waits.", "More from two."), [1, 0, 1], "a draft discarded in one tab doesn't come back from the other");
  await becomes(offered, 0, "nor is it still offered there");
  // Everything stored is thrown away elsewhere: leaving with Keep as a draft stores the open text again.
  await two.evaluate((key) => localStorage.removeItem(key), KEY);
  await two.evaluate(() => { location.hash = "#/drafts/Other.md"; });
  await two.waitForSelector("dialog[open]");
  await two.evaluate(() => [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent.trim() === "Keep as a draft").click());
  await two.waitForFunction(() => document.title.startsWith("Other"));
  assert.equal(own(await stored(), "More from two."), 1);
  await two.close();
  await page.bringToFront();
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  console.log("PASS two tabs keep each other's drafts, and an answered one stays answered");

  // The file changed after the draft: only the older text says so, also after swapping, and saving combines both.
  await open("Note.md");
  await type("Mine.");
  await go("Other.md");
  await answer("Keep as a draft");
  await shown("Other.md");
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), src = new LocalSource(), repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    const at = await src.readText(repo, "Note.md");
    await src.writeText(repo, "Note.md", at.text.replace("# Note", "# Note, changed elsewhere"), at.sha, "Edit");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await open("Note.md");
  const warns = () => page.$$eval(".banner.draft", (els) => els.map((e) => /has changed/.test(e.textContent)));
  await becomes(warns, [true]);
  await type("Newer.");
  await press(".banner.draft", "Restore them");
  await pause(200);
  await becomes(warns, [false], "the text typed on the current version has no such warning");
  // Swapped back, undo doesn't bring the older text into the current version.
  await pause(700); // the editor joins quick changes into one undo step
  await press(".banner.draft", "Restore them");
  await pause(700);
  await becomes(warns, [true]);
  const text = () => page.$eval(".editor-pane .cm-content", (e) => e.innerText);
  assert.match(await text(), /Newer\./);
  await page.click(".editor-pane .cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control");
  await pause(100);
  assert.match(await text(), /Newer\./);
  assert.doesNotMatch(await text(), /Mine\./);
  await press(".banner.draft", "Restore them");
  await pause(200);
  await press(".banner.draft", "Discard");
  await answer("Discard");
  await pause(100);
  await page.click("#save-btn");
  await page.waitForSelector("dialog[open] .merge-host");
  assert.match(await page.$eval("dialog[open]", (e) => e.textContent), /This file changed on .* since you opened it/);
  await answer("Decide later");
  assert.match(await read(), /changed elsewhere/, "nothing is written over");
  assert.equal(own(await stored(), "Mine."), 1, "and the draft stays");
  await page.click("#save-btn");
  await page.waitForSelector("dialog[open] .merge-host");
  await answer("Save my version");
  await saved();
  assert.match(await read(), /Mine\.$/);
  await becomes(stored, []);
  console.log("PASS a draft from before a change says so, and saving it shows both versions first");

  // No room: the note says so, Keep as a draft doesn't leave, and room again keeps it.
  await open("Note.md");
  await page.evaluate(() => {
    let size = 4 << 20, n = 0;
    while (size) { try { localStorage.setItem("fill" + n, "x".repeat(size)); n++; } catch { size >>= 1; } }
  });
  await type(" No room for this.");
  await page.waitForSelector(".banners [role=alert]");
  assert.deepEqual(await stored(), []);
  assert.match(await page.$eval(".banners [role=alert]", (e) => e.textContent), /no room to keep your unsaved changes/);
  for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 390]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height: 800, hasTouch: true });
    await pause(250);
    const fits = await page.$eval(".banners [role=alert]", (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth; });
    assert.ok(fits, `the message fits: ${name} ${scheme}`);
    await page.screenshot({ path: `${OUT}/no-room-${name}-${scheme}.png` });
  }
  await page.setViewport({ width: 1280, height: 800, hasTouch: true });
  await go("Other.md");
  await answer("Keep as a draft");
  await pause(200);
  assert.match(await page.title(), /Note/);
  assert.match(await page.$eval(".editor-pane .cm-content", (e) => e.innerText), /No room for this\./);
  assert.match(await page.evaluate(() => location.hash), /Note\.md$/);
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fill")).forEach((k) => localStorage.removeItem(k)));
  await type(" Now there is.");
  await becomes(async () => (await stored()).length, 1);
  await becomes(() => page.$$eval(".banners [role=alert]", (els) => els.length), 0, "the message goes once there is room");
  await page.click("#save-btn");
  await saved();
  await becomes(stored, []);
  assert.match(await read(), /Now there is\.$/);
  console.log("PASS with no room the note says so and isn't left; the draft is kept once there is room, and a save clears it");
} finally { await browser.close(); }
assert.deepEqual(errors, []);
