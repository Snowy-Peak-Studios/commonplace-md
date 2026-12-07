// Settings in tabs: one panel at a time; tabs switch by click, by keyboard and on a phone; an address names a tab; a
// change that redraws the page stays on its tab. Local vaults only: nothing goes to GitHub.
// Usage: BASE=http://127.0.0.1:<port>/ node settings-tabs.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const OUT = process.argv[2];
if (!OUT) throw Error("Pass a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--no-first-run", "--no-default-browser-check"] });
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
const errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) remote.push(r.url()); });
const pass = (name) => console.log("PASS " + name);
// Which tab is chosen and which panels show.
const state = () => page.evaluate(() => ({
  tabs: [...document.querySelectorAll('.settings-tabs [role=tab]')].map((t) => t.textContent.trim()),
  selected: document.querySelector('.settings-tabs [aria-selected=true]')?.textContent.trim(),
  shown: [...document.querySelectorAll(".settings-panel")].filter((p) => !p.hidden).map((p) => p.id),
  focused: document.activeElement?.textContent.trim(),
  tabbable: [...document.querySelectorAll('.settings-tabs [role=tab]')].filter((t) => t.tabIndex === 0).length,
}));
const tab = (label) => page.evaluateHandle((label) => [...document.querySelectorAll(".settings-tabs [role=tab]")].find((t) => t.textContent.trim() === label), label);
try {
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("commonplace:repos", JSON.stringify([{ id: "tabs-test", label: "Tabs test", local: "browser", owner: "", repo: "", branch: "", home: "", inbox: "Inbox.md", inboxes: "", notes: "Notes", template: "" }]));
  });
  await page.goto(BASE + "#/settings", { waitUntil: "networkidle0" });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".settings-tabs");

  let s = await state();
  assert.deepEqual(s.tabs, ["Vaults", "Look", "GitHub", "This device", "About"]);
  assert.equal(s.selected, "Vaults");
  assert.deepEqual(s.shown, ["settings-panel-vaults"]);
  assert.equal(s.tabbable, 1, "only the chosen tab is in the Tab order");
  assert(await page.$eval("#settings-panel-vaults", (p) => !!p.querySelector(".repo-card")), "Vaults holds the repos");
  await page.screenshot({ path: `${OUT}/vaults.png` });
  pass("Settings opens on Vaults, one panel at a time");

  await (await tab("Look")).click();
  s = await state();
  assert.equal(s.selected, "Look");
  assert.deepEqual(s.shown, ["settings-panel-look"]);
  assert(await page.$eval("#settings-panel-look", (p) => !!p.querySelector(".line-length-range") && p.textContent.includes("Note width") && p.textContent.includes("Fonts")), "Look holds width, line length and fonts");
  assert(await page.$eval("#settings-panel-device", (p) => !p.textContent.includes("Note width") && !!p.querySelector(".overview-setting")), "This device keeps the rest");
  pass("a click shows that tab's panel: Look holds note width, line length and fonts");

  await page.focus(".settings-tabs [aria-selected=true]");
  await page.keyboard.press("ArrowRight");
  s = await state();
  assert.equal(s.selected, "GitHub");
  assert.equal(s.focused, "GitHub");
  assert.deepEqual(s.shown, ["settings-panel-github"]);
  await page.keyboard.press("End");
  assert.equal((await state()).selected, "About");
  await page.keyboard.press("ArrowRight");
  assert.equal((await state()).selected, "Vaults", "round the end");
  await page.keyboard.press("ArrowLeft");
  assert.equal((await state()).selected, "About");
  await page.keyboard.press("Home");
  assert.equal((await state()).selected, "Vaults");
  pass("Left, Right, Home and End move between the tabs and show them");

  await page.goto(BASE + "#/settings?tab=device", { waitUntil: "networkidle0" });
  s = await state();
  assert.equal(s.selected, "This device");
  assert.deepEqual(s.shown, ["settings-panel-device"]);
  pass("#/settings?tab=device opens This device");

  // Discarding the drafts redraws the whole page: it stays on This device, not back on Vaults.
  await page.evaluate(() => localStorage.setItem("commonplace:draft:tabs-test:Notes/A.md", JSON.stringify({ text: "x" })));
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#settings-panel-device");
  await page.evaluate(() => [...document.querySelectorAll("#settings-panel-device .btn")].find((b) => b.textContent.includes("Discard all drafts")).click());
  await page.waitForSelector("dialog.modal[open]");
  await page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] .btn")].find((b) => b.textContent === "Discard all").click());
  await page.waitForFunction(() => document.querySelector("#settings-panel-device")?.textContent.includes("No unsaved drafts"));
  s = await state();
  assert.equal(s.selected, "This device");
  assert.deepEqual(s.shown, ["settings-panel-device"]);
  pass("a change that redraws Settings keeps its tab");

  for (const [name, scheme] of [["phone-light", "light"], ["phone-dark", "dark"]]) {
    await page.setViewport({ width: 375, height: 760, isMobile: true, hasTouch: true });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.goto(BASE + "#/settings?tab=about", { waitUntil: "networkidle0" });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ": no sideways scroll on the page");
    await (await tab("This device")).tap();
    s = await state();
    assert.equal(s.selected, "This device", name + ": a tap switches tabs");
    assert(await page.$eval('.settings-tabs [aria-selected=true]', (t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), name + ": the chosen tab is in view");
    await page.screenshot({ path: `${OUT}/${name}.png` });
  }
  pass("on a phone the tab row scrolls sideways, a tap switches, and the page doesn't");

  assert.deepEqual(errors, [], "no page errors");
  assert.deepEqual(remote, [], "no GitHub requests");
  pass("no page errors and no GitHub requests");
} finally {
  await browser.close();
}
