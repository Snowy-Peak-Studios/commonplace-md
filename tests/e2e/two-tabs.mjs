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

  // Its name changes in the other tab while text is typed here: the text stays, also when only the address's heading changes.
  const change = (page, fields) => page.evaluate((fields) => {
    const list = JSON.parse(localStorage.getItem("commonplace:repos"));
    Object.assign(list.find((r) => r.id === "notes"), fields);
    localStorage.setItem("commonplace:repos", JSON.stringify(list));
  }, fields);
  const typed = () => a.$eval(".cm-content", (e) => e.innerText.includes("typed here"));
  await a.bringToFront();
  await a.evaluate(() => [...document.querySelectorAll("#mode button")][1].click());
  await a.waitForSelector(".cm-content");
  await a.click(".cm-content");
  await a.keyboard.type("typed here ");
  await change(b, { label: "Renamed" });
  await shows(a, ["Renamed", "Cooking"]);
  await a.evaluate(() => { location.hash = "#/notes/Home.md?h=Home"; });
  await a.evaluate(() => new Promise((r) => setTimeout(r, 500)));
  assert(await typed(), "the typed text is still in the editor");
  assert(!(await a.$("dialog[open]")));
  // Another place for its files: the app asks before the note closes, and Stay keeps the text.
  await change(b, { folder: "Wiki" });
  await a.evaluate(() => { location.hash = "#/notes/Home.md?h=Some"; });
  await (await button(a, "Stay", "dialog[open]")).click();
  await a.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert(await typed(), "Stay keeps the typed text");
  await change(b, { folder: "" });
  await a.keyboard.down("Control"); await a.keyboard.press("s"); await a.keyboard.up("Control");
  await a.waitForFunction(() => /Saved/.test(document.querySelector("#toast").textContent));
  console.log("PASS text typed in a note stays while the other tab changes its vault");

  // A vault whose folder changed is read again, also after a visit to another vault.
  const cooking = await a.evaluate(() => JSON.parse(localStorage.getItem("commonplace:repos")).find((r) => r.label === "Cooking").id);
  const files = () => a.$$eval("#tree a.file", (all) => all.map((x) => x.textContent.trim()));
  await a.evaluate(() => { location.hash = "#/notes/Home.md"; });
  await a.waitForFunction(() => document.querySelector("#repo-select").value === "notes");
  await change(b, { folder: "Elsewhere" });
  await a.evaluate((id) => { location.hash = `#/${id}`; }, cooking);
  await a.waitForFunction((id) => document.querySelector("#repo-select").value === id, {}, cooking);
  await a.evaluate(() => { location.hash = "#/notes"; });
  await a.waitForFunction(() => document.querySelector("#repo-select").value === "notes");
  await a.evaluate(() => new Promise((r) => setTimeout(r, 500)));
  assert.deepEqual(await files(), [], "the folder's own files, not the list from before");
  await change(b, { folder: "" });
  console.log("PASS a vault whose folder changed in the other tab is read again");

  // A repo removed in one tab stays on the list of repos not to add again, whatever an older form saves.
  await b.evaluate(() => localStorage.setItem("commonplace:repos", JSON.stringify([...JSON.parse(localStorage.getItem("commonplace:repos")),
    { id: "wiki", label: "Wiki", owner: "someone", repo: "wiki", branch: "main", folder: "", home: "README.md" }])));
  await shows(a, ["Renamed", "Cooking", "Wiki"]);
  await b.reload({ waitUntil: "networkidle0" });
  await settings(a);
  await settings(b);
  await (await (await card(b, "Wiki")).$(".btn.danger")).click();
  await (await button(b, "Save repos")).click();
  await b.waitForFunction(() => /Repos saved/.test(document.querySelector("#toast").textContent)); // it looks for kept notes first
  await a.bringToFront(); // a tab behind another draws nothing, so waiting there never ends
  await shows(a, ["Renamed", "Cooking"]);
  await rename(a, "Renamed", "Notes");
  assert.deepEqual(await stored(a), ["Notes", "Cooking"]);
  assert.deepEqual(await a.evaluate(() => JSON.parse(localStorage.getItem("commonplace:discovery")).removed), ["someone/wiki"]);
  console.log("PASS a repo removed in one tab isn't found again because of the other's form");

  // While one tab is still making a vault's files, the other's vault with the same name gets an id of its own.
  await b.evaluate(() => new Promise((held) => { navigator.locks.request("commonplace:vault:local-twin", () => { held(); return new Promise((r) => { window.letGo = r; }); }); }));
  await add(a, "Twin");
  await b.evaluate(() => window.letGo());
  await add(b, "Twin");
  const twins = await b.evaluate(() => JSON.parse(localStorage.getItem("commonplace:repos")).filter((r) => r.label === "Twin").map((r) => r.id));
  assert.deepEqual(twins, ["local-twin-2", "local-twin"]);
  console.log("PASS two vaults made with one name keep an id each");

  // The last vaults go away in the other tab while text is typed here: the app says so, and asks before the note closes.
  await a.bringToFront();
  await a.evaluate(() => { location.hash = "#/notes/Home.md"; });
  await a.waitForSelector(".cm-content");
  await a.click(".cm-content");
  await a.keyboard.type("not saved ");
  await b.evaluate(() => localStorage.setItem("commonplace:repos", "[]"));
  await a.waitForFunction(() => /was removed in another tab. Copy the text/.test(document.querySelector("#toast").textContent));
  await a.evaluate(() => { location.hash = "#/notes/Home.md?h=Home"; });
  await (await button(a, "Stay", "dialog[open]")).click();
  await a.waitForFunction(() => !document.querySelector("dialog[open]"));
  assert(await a.$eval(".cm-content", (e) => e.innerText.includes("not saved")), "the typed text is still in the editor");
  console.log("PASS text typed in a vault removed in the other tab isn't lost");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
