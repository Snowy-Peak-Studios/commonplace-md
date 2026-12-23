// The list of vaults with the app open in two tabs: what one tab adds, renames or removes shows in the other and survives
// its saves, also of a Settings form drawn before. Vaults kept in this browser only: nothing goes to GitHub.
// Usage: BASE=http://127.0.0.1:<port>/ node two-tabs.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const open = async () => {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) errors.push("Unexpected request to GitHub"); });
  return page;
};
const labels = (page) => page.$$eval("#repo-select option", (all) => all.map((o) => o.textContent.replace(" · on this device", "")));
const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:repos")).map((r) => r.label));
const shows = (page, want) => page.waitForFunction((want) => JSON.stringify([...document.querySelectorAll("#repo-select option")].map((o) => o.textContent.replace(" · on this device", ""))) === want, {}, JSON.stringify(want));
const button = (page, text, within = "main") => page.waitForFunction((text, within) => [...document.querySelectorAll(`${within} button`)].find((b) => b.textContent.trim() === text && b.offsetParent), {}, text, within);
const settings = async (page) => {
  await page.bringToFront();
  await page.evaluate(() => { location.hash = "#/settings?tab=vaults"; });
  await page.waitForSelector(".settings-page .repo-card");
};
const card = (page, label) => page.waitForFunction((label) => {
  const c = [...document.querySelectorAll("details.repo-card")].find((x) => x.querySelector("[name=label]").value === label);
  if (c) c.open = true;
  return c;
}, {}, label);
/** Changes a vault's name in the Settings form that is on the page, and saves the form. */
const rename = async (page, from, to) => {
  const input = await (await card(page, from)).$("[name=label]");
  await input.click({ clickCount: 3 });
  await page.keyboard.type(to);
  await (await button(page, "Save repos")).click();
  await page.waitForFunction(() => /Repos saved/.test(document.querySelector("#toast").textContent));
};
/** Adds a vault kept in this browser, with the app's own dialog. */
const add = async (page, name) => {
  await settings(page);
  await (await button(page, "Add a vault on this device")).click();
  await page.waitForSelector("dialog[open]");
  await page.evaluate((name) => {
    const dlg = document.querySelector("dialog[open]");
    const radio = [...dlg.querySelectorAll("input[type=radio]")].find((r) => /in this browser/i.test(r.closest("label")?.textContent ?? ""));
    radio?.click();
    const input = dlg.querySelector("input[type=text], input.input:not([type=radio])");
    input.value = name;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, name);
  await page.evaluate(() => document.querySelector("dialog[open] .modal-foot .btn.primary").click());
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
};
try {
  const a = await open();
  await a.goto(BASE, { waitUntil: "networkidle0" });
  await a.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "notes", label: "Notes", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "" };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode("# Home\n\nSome text.\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/notes/Home.md");
  });
  await a.reload({ waitUntil: "networkidle0" });
  await a.waitForSelector(".preview h1");
  const b = await open();
  await b.goto(BASE + "#/notes/Home.md", { waitUntil: "networkidle0" });
  await b.waitForSelector(".preview h1");

  await settings(a); // its form knows one vault
  await add(b, "Recipes");
  assert.deepEqual(await stored(b), ["Notes", "Recipes"]);
  await shows(a, ["Notes", "Recipes"]);
  console.log("PASS a vault added in one tab shows in the other");

  await a.bringToFront();
  await rename(a, "Notes", "My notes");
  assert.deepEqual(await stored(a), ["My notes", "Recipes"]);
  await shows(b, ["My notes", "Recipes"]);
  await card(a, "Recipes"); // the form is drawn again with both
  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) for (const theme of ["light", "dark"]) {
    await a.setViewport({ width, height });
    await a.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await a.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    await a.screenshot({ path: `${OUT}/two-tabs-${view}-${theme}.png` });
  }
  await a.setViewport({ width: 1280, height: 800 });
  console.log("PASS a Settings form drawn before keeps the vault the other tab added");

  // Added in both, one after the other, while the first one's form is old.
  await settings(b);
  await add(a, "Diary");
  await b.bringToFront();
  await rename(b, "Recipes", "Cooking");
  assert.deepEqual(await stored(b), ["My notes", "Cooking", "Diary"]);
  await shows(a, ["My notes", "Cooking", "Diary"]);
  console.log("PASS both tabs' changes to different vaults stay");

  // Removed in one tab: the other's old form doesn't bring it back.
  await settings(a);
  await settings(b);
  await (await (await card(b, "Diary")).$(".btn.danger")).click();
  await (await button(b, "Remove", "dialog[open]")).click();
  await shows(b, ["My notes", "Cooking"]);
  await shows(a, ["My notes", "Cooking"]);
  await a.bringToFront();
  await rename(a, "My notes", "Notes");
  assert.deepEqual(await stored(a), ["Notes", "Cooking"]);
  console.log("PASS a vault removed in one tab isn't brought back by the other");

  // The note that was open all along still opens and shows.
  await a.evaluate(() => { location.hash = "#/notes/Home.md"; });
  await a.waitForFunction(() => /Some text/.test(document.querySelector(".preview")?.innerText ?? ""));
  assert.deepEqual(await labels(a), ["Notes", "Cooking"]);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
