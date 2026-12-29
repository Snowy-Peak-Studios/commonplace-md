// Folders that would lead out of a vault (a `.` or `..` part): from its shared settings, typed in Settings or Task fields, or
// in an invite link. None is used, and the app says why. Fictional notes, no token; GitHub is never reached.
// Usage: BASE=http://127.0.0.1:<port>/ node safe-folders.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const BAD = "../../other/contents/Tasks";
const errors = [], browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const shows = (sel, words) => page.waitForFunction((s, w) => document.querySelector(s)?.innerText.includes(w), { timeout: 10000 }, sel, words);
const press = (sel, words) => page.$$eval(sel, (all, w) => all.find((b) => b.innerText.trim() === w).click(), words);
try {
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    errors.push("Remote request: " + r.url());
    return r.abort();
  });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (bad) => {
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "garden", label: "Garden", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Board.md", inbox: "", notes: "Notes", vault: true };
    const files = { "Board.md": "# Board\n\n```board\n```\n", ".commonplace.json": JSON.stringify({ tasks: { folder: bad } }) };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    const old = { ...repo, id: "old", label: "Old", notes: "../Else", refused: ["../../shared/contents"] }; // as kept from shared settings, and from before
    await new LocalSource().create(old, { seed: [{ path: "Board.md", bytes: new TextEncoder().encode("# Old\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo, old]));
    history.replaceState(null, "", "#/garden/Board.md");
  }, BAD);
  await page.reload({ waitUntil: "networkidle0" });

  await page.waitForSelector(".task-board .scene-state button");
  await page.click(".task-board .scene-state button");
  await shows("dialog[open]", "New tasks go in Tasks/.");
  await press("dialog[open] button", "Cancel");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  console.log("PASS a new task goes in the usual folder, not where the shared settings lead");

  await page.goto(BASE + "#/settings?fields=garden", { waitUntil: "networkidle0" });
  await shows("dialog[open]", `${BAD} isn't used`);
  await page.click("dialog[open] .task-on input");
  await shows("dialog[open] .refused-folder", "Save to correct it."); // it stays when a field changes
  await page.screenshot({ path: `${OUT}/task-fields.png` });
  const folder = "dialog[open] input[aria-label='Tasks folder']";
  assert.equal(await page.$eval(folder, (e) => e.value), "Tasks");
  await page.$eval(folder, (e) => { e.value = "../Jobs"; e.dispatchEvent(new Event("input", { bubbles: true })); });
  await press("dialog[open] button", "Save to the repo");
  await shows("dialog[open]", "../Jobs can't be a folder here");
  await press("dialog[open] button", "Cancel");
  await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  console.log("PASS Task fields says why a folder isn't used, and doesn't save one");

  await page.goto(BASE + "#/settings", { waitUntil: "networkidle0" });
  await page.waitForSelector("details.repo-card [name=notes]");
  await page.$eval("details.repo-card [name=notes]", (e) => { e.value = "Notes/../../x"; });
  assert.equal(await page.$eval("details.repo-card[data-id=old] .refused-folder", (e) => e.textContent), "../../shared/contents and ../Else aren't used: a path with .. in it can lead out of the vault. Correct it below, then press Save repos.");
  assert.equal(await page.$("details.repo-card[data-id=garden] .refused-folder"), null);
  assert.deepEqual(await page.$$eval("details.repo-card", (all) => all.map((d) => d.open)), [false, true], "the card with something to correct is open");
  const [said, plain] = await page.$eval("details.repo-card[data-id=old]", (e) => [e.querySelector(".refused-folder"), e.querySelector(".local-about")].map((x) => getComputedStyle(x).color));
  assert.notEqual(said, plain, "it stands out");
  await page.$eval("details.repo-card[data-id=old] .refused-folder", (e) => e.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: `${OUT}/card.png` });
  await page.$$eval("button", (all) => all.find((b) => b.innerText.trim() === "Save repos").click());
  await shows("#toast", "Notes/../../x isn't used");
  assert.equal(await page.evaluate(() => document.activeElement.name), "notes", "the field to correct is in focus");
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:repos"))[0].notes), "Notes");
  await page.screenshot({ path: `${OUT}/settings.png` });
  await page.$eval("details.repo-card [name=notes]", (e) => { e.value = "./v1..2/Notes/"; });
  await page.$eval("details.repo-card[data-id=old] [name=notes]", (e) => { e.value = "Notes"; });

  await page.$$eval("button", (all) => all.find((b) => b.innerText.trim() === "Save repos").click());
  await page.waitForFunction(() => JSON.parse(localStorage.getItem("commonplace:repos"))[0].notes === "v1..2/Notes");
  assert.equal(await page.evaluate(() => "refused" in JSON.parse(localStorage.getItem("commonplace:repos"))[1]), false, "saved, so there's nothing to say any more");
  console.log("PASS Settings says why and keeps the old folder; a name that only has dots in it is fine");

  for (const link of ["owner=ann&repo=..", "owner=ann&repo=shared&notes=..%2F..%2Fother"]) {
    await page.goto(BASE + "#/join?" + link, { waitUntil: "networkidle0" });
    await shows("#main", "This invite link is broken");
  }
  console.log("PASS an invite link that leads elsewhere is refused");
  assert.deepEqual(errors, []);
} catch (e) { await page.screenshot({ path: `${OUT}/failure.png` }); throw e; } finally { await browser.close(); }
