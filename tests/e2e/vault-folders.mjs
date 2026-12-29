// Folders for the list of vaults (Settings › Vaults › Vault folders): made, renamed and removed, with the keyboard, on a
// computer and a phone, and in a second tab. The vaults and their notes stay as they are. Made-up vaults in this browser.
// Usage: BASE=http://127.0.0.1:<port>/ node vault-folders.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const errors = [], browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const holds = async (check) => {
  for (const end = Date.now() + 10000; ; await new Promise((r) => setTimeout(r, 50))) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw e; }
  }
};
const open = async () => {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 900 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.stack));
  page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) errors.push("Unexpected request to GitHub"); });
  return page;
};
/** The list as it reads: vaults on their own, and [folder, its vaults]. */
const list = (page) => page.$eval("#repo-select", (s) => [...s.children].map((e) => {
  const name = (o) => o.textContent.replace(" · on this device", "");
  return e.matches("optgroup") ? [e.label, ...[...e.children].map(name)] : name(e);
}));
const reads = (page, want) => holds(async () => assert.deepEqual(await list(page), want));
const settings = async (page) => { await page.goto("about:blank"); await page.goto(BASE + "#/settings?tab=vaults", { waitUntil: "networkidle0" }); await page.waitForSelector(".vault-folders"); };
const press = async (page, name, within = ".vault-folders") => {
  const b = await page.waitForFunction((n, w) => [...document.querySelectorAll(`${w} button`)].find((x) => (x.getAttribute("aria-label") || x.innerText).trim() === n), {}, name, within);
  await b.focus();
  await page.keyboard.press("Enter");
};
const typeName = async (page, name) => {
  await page.waitForFunction(() => document.activeElement?.matches("dialog[open] input"));
  await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control");
  await page.keyboard.type(name);
  await page.keyboard.press("Enter");
};
const closed = (page) => page.waitForFunction(() => !document.querySelector("dialog[open]"));
const put = (page, id, folder) => page.select(`.vault-place [data-at="vault ${id}"]`, folder ? `/${folder}` : "/");
const kept = (page) => page.evaluate(async () => {
  const { LocalSource } = await import("./src/local.js");
  const src = new LocalSource(), repos = JSON.parse(localStorage.getItem("commonplace:repos"));
  return { repos: localStorage.getItem("commonplace:repos"), notes: await Promise.all(repos.map(async (r) => Promise.all((await src.tree(r)).tree.map(async (f) => [f.path, (await src.readText(r, f.path)).text])))) };
});
try {
  const page = await open();
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    const repos = [["garden", "Garden"], ["work", "Work notes"], ["team", "Team"], ["recipes", "Recipes, soups and everything else we cook at home"]].map(([id, label]) => (
      { id, label, local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false }));
    for (const r of repos) await new LocalSource().create(r, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode(`# ${r.label}\n`) }] });
    localStorage.setItem("commonplace:repos", JSON.stringify(repos));
  });
  await settings(page);
  const before = await kept(page), COOK = "Recipes, soups and everything else we cook at home";
  await reads(page, ["Garden", "Work notes", "Team", COOK]);
  assert.equal(await page.$eval(".vault-places", (e) => e.hidden), true, "no folder yet: nothing to choose");

  // Made with the keyboard; a name that can't be is said, and the dialog stays.
  await press(page, "Add a folder");
  await typeName(page, " ");
  await page.waitForFunction(() => /Type a name/.test(document.querySelector("dialog[open] .modal-problem").textContent));
  await typeName(page, "Jobs");
  await closed(page);
  await press(page, "Add a folder");
  await typeName(page, "jobs");
  await page.waitForFunction(() => /already/.test(document.querySelector("dialog[open] .modal-problem").textContent));
  await typeName(page, "At home");
  await closed(page);
  await reads(page, ["Garden", "Work notes", "Team", COOK]); // empty folders show in Settings only
  await put(page, "work", "Jobs");
  await put(page, "team", "Jobs");
  await page.focus('.vault-place [data-at="vault recipes"]');
  await page.keyboard.press("ArrowDown"); // Jobs
  await page.keyboard.press("ArrowDown"); // At home: the second key goes on from the first
  await holds(async () => assert.equal(await page.evaluate(() => document.activeElement.dataset.at), "vault recipes", "the focus stays on the choice"));
  await reads(page, ["Garden", ["Jobs", "Work notes", "Team"], ["At home", COOK]]);
  console.log("PASS folders are made and filled with the keyboard, and the list shows them");

  for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) for (const scheme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.$eval(".vault-folders", (e) => e.scrollIntoView({ block: "center" }));
    await new Promise((r) => setTimeout(r, 400));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".vault-folders *")].every((e) => e.getBoundingClientRect().right <= innerWidth)), `${name} fits`);
    await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
  }
  await page.setViewport({ width: 1280, height: 900 });
  await settings(page);
  await reads(page, ["Garden", ["Jobs", "Work notes", "Team"], ["At home", COOK]]);
  await page.select("#repo-select", "team");
  await page.waitForFunction(() => /Team/.test(document.querySelector("#main h1")?.textContent) && document.querySelector("#repo-select").value === "team");
  console.log("PASS they stay after a reload, a vault in a folder opens, and the card fits a phone, light and dark");

  // A second tab: what one changes shows in the other, in its list and its Settings.
  const other = await open();
  await settings(other);
  await page.bringToFront();
  await settings(page);
  await press(page, "Rename Jobs");
  await typeName(page, "Office");
  await closed(page);
  await holds(async () => assert.equal(await page.evaluate(() => document.activeElement.dataset.at), "rename Office"));
  await reads(page, ["Garden", ["Office", "Work notes", "Team"], ["At home", COOK]]);
  await reads(other, ["Garden", ["Office", "Work notes", "Team"], ["At home", COOK]]);
  await holds(async () => assert.match(await other.$eval(".vault-folders", (e) => e.innerText), /Office · 2 vaults/));
  // Saving the form of the repos keeps the folders.
  await press(page, "Save repos", "main");
  await page.waitForFunction(() => /Repos saved/.test(document.querySelector("#toast").textContent));
  await reads(page, ["Garden", ["Office", "Work notes", "Team"], ["At home", COOK]]);
  console.log("PASS a new name shows in another tab too, and Save repos keeps the folders");

  await press(page, "Remove Office");
  await page.waitForSelector("dialog[open]");
  assert.match(await page.$eval("dialog[open]", (d) => d.innerText), /Work notes and Team stay in the list, without a folder\. No vault or note is removed\./);
  await press(page, "Cancel", "dialog[open]");
  await closed(page);
  await reads(page, ["Garden", ["Office", "Work notes", "Team"], ["At home", COOK]]);
  await press(page, "Remove Office");
  await press(page, "Remove the folder", "dialog[open]");
  await closed(page);
  await reads(page, ["Garden", "Work notes", "Team", ["At home", COOK]]);
  await put(page, "recipes", "");
  await reads(page, ["Garden", "Work notes", "Team", COOK]);
  // A vault added while Settings is open shows here; one removed is forgotten, also by a new one with its id.
  await put(page, "recipes", "At home");
  await page.evaluate(() => { document.querySelector('.repo-card[data-id="recipes"]').open = true; });
  const removeIt = await page.waitForFunction(() => [...document.querySelectorAll('.repo-card[data-id="recipes"] button')].find((b) => /Remove this vault/.test(b.textContent)));
  await removeIt.click();
  await press(page, "Remove", "dialog[open]");
  await reads(page, ["Garden", "Work notes", "Team"]);
  await reads(other, ["Garden", "Work notes", "Team"]);
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:vaultFolders"))), { folders: ["At home"], of: {} });
  await other.bringToFront();
  await other.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    const repos = JSON.parse(localStorage.getItem("commonplace:repos")), r = { ...repos[0], id: "recipes", label: "Recipes, soups and everything else we cook at home" };
    await new LocalSource().create(r, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode(`# ${r.label}\n`) }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([...repos, r]));
  });
  await page.bringToFront();
  await reads(page, ["Garden", "Work notes", "Team", COOK]);
  await holds(async () => assert.equal(await page.$eval('.vault-place [data-at="vault recipes"]', (e) => e.value), "/"));
  await press(page, "Remove At home"); // empty: nothing to ask
  await holds(async () => assert.equal(await page.$eval(".vault-places", (e) => e.hidden), true));
  const after = await kept(page);
  assert.equal(after.notes.flat().length, 4);
  assert.deepEqual(after.notes, before.notes, "every note is the same");
  assert.deepEqual(JSON.parse(after.repos).map((r) => [r.id, r.label, r.local, r.home]), JSON.parse(before.repos).map((r) => [r.id, r.label, r.local, r.home]));
  assert.deepEqual(errors, []);
  console.log("PASS removing a folder asks first and keeps its vaults and every note");
} finally { await browser.close(); }
