// What stops a setup dialog is said beside its buttons, however far the dialog is scrolled. A made-up vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8842/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (/^(https?|wss?):/.test(r.url()) && new URL(r.url()).origin !== new URL(BASE).origin) { remote.push(r.url()); return r.abort(); } return r.continue(); });
const press = (text, within = "body") => page.evaluate((text, within) => [...document.querySelectorAll(`${within} button`)].find((b) => b.textContent.trim() === text).click(), text, within);
/** Where the message is: whether it can be seen whole, sits between the text and the buttons, and is the only one. */
const said = (text) => page.evaluate((text) => {
  const dlg = document.querySelector("dialog.modal[open]");
  const all = [...dlg.querySelectorAll("*")].filter((e) => !e.children.length && e.textContent.includes(text));
  const at = all[0]?.getBoundingClientRect(), box = dlg.getBoundingClientRect(), buttons = dlg.querySelector(".modal-foot .btn").getBoundingClientRect();
  if (!at) return { count: 0 };
  const seen = (x, y) => all[0].contains(document.elementFromPoint(x, y));
  return { count: all.length, visible: at.height > 0 && at.top >= box.top && at.bottom <= innerHeight && seen(at.left + 24, at.top + at.height / 2) && seen(at.left + 24, at.bottom - 12),
    near: buttons.top - at.bottom >= 0 && buttons.top - at.bottom < 30, alert: Boolean(all[0].closest('[role="alert"]')),
    red: getComputedStyle(all[0]).color === getComputedStyle(Object.assign(document.body.appendChild(document.createElement("i")), { style: "color: var(--danger)" })).color,
    scrolled: dlg.querySelector(".modal-body").scrollTop, wide: dlg.scrollWidth > dlg.clientWidth || document.documentElement.scrollWidth > innerWidth };
}, text);
const GOOD = { count: 1, visible: true, near: true, alert: true, red: true, scrolled: 0, wide: false };
const shows = async (text) => {
  await page.waitForFunction((text) => document.querySelector("dialog.modal[open]").textContent.includes(text), { timeout: 5000 }, text);
  assert.deepEqual(await said(text), GOOD, text);
};
const quiet = () => page.$eval("dialog.modal[open] [role=alert]", (e) => [e.textContent, e.offsetHeight]);
const change = (label, value) => page.evaluate((label, value) => {
  const input = document.querySelector(`dialog.modal[open] [aria-label="${label}"]`) ?? [...document.querySelectorAll("dialog.modal[open] label.field")].find((l) => l.firstChild.textContent === label).querySelector("input");
  input.value = value; input.dispatchEvent(new Event("input", { bubbles: true }));
}, label, value);

const source = (label, on) => page.evaluate((label, on) => {
  const box = [...document.querySelectorAll("dialog.modal[open] .overview-source-choice")].find((e) => e.textContent.startsWith(label)).querySelector("input[type=checkbox]");
  if (box.checked !== on) box.click();
  if (on) { const person = box.closest(".overview-source-choice").querySelector(".overview-source-fields input"); person.value = "Example User"; person.dispatchEvent(new Event("input", { bubbles: true })); }
}, label, on);

const DIALOGS = [
  { name: "add-vault", open: "Add a vault on this device", ok: "Add vault", async check() {
    await shows("Pick a location first");
    // Its next answer takes the message away.
    await page.evaluate(() => document.querySelector('dialog.modal[open] input[name="local-start"][value="copy"]').click());
    assert.deepEqual(await quiet(), ["", 0], "an answer clears it");
    await page.evaluate(() => { document.querySelector('dialog.modal[open] input[name="local-keep"][value="browser"]').click(); document.querySelector("dialog.modal[open] .modal-body").scrollTop = 0; });
    await press("Add vault", "dialog.modal[open]");
    await shows("Choose the .zip to restore first.");
  } },
  { name: "overview", open: "Set up inbox overview", ok: "Save and open overview", async before() {
    await source("Second", true); await source("Setup", false);
    await change("Dashboard note", "Dashboard");
  }, async check() {
    await shows("The dashboard note needs an .md name.");
    // Another try with another fault: only the newest message is there.
    await change("Dashboard note", "Overview.md");
    assert.deepEqual(await quiet(), ["", 0], "a changed answer clears it");
    await page.evaluate(() => { const s = [...document.querySelectorAll("dialog.modal[open] label.field")].find((l) => l.textContent.startsWith("Private dashboard vault")).querySelector("select"); s.value = "second"; s.dispatchEvent(new Event("change", { bubbles: true })); });
    await press("Save and open overview", "dialog.modal[open]");
    await shows("Keep the private dashboard separate from its source vaults.");
    assert.ok(!(await quiet())[0].includes(".md name"));
  } },
  { name: "task-fields", open: "Task fields", ok: "Save to the repo", async before() {
    assert.match(await page.$eval("dialog.modal[open] .modal-body > p", (p) => p.textContent), /^Setup has no task setup yet/, "a vault on this device is named");
    await press("Add a field", "dialog.modal[open]");
    await change("Field name", "");
    await page.$eval("dialog.modal[open] .modal-body", (b) => { b.scrollTop = 0; });
  }, async check() { 
    await shows("Every field of your own needs a name.");
    await change("Field name", "Client");
    assert.deepEqual(await quiet(), ["", 0], "a changed answer clears it");
    await change("Field name", "");
    await press("Save to the repo", "dialog.modal[open]");
    await shows("Every field of your own needs a name.");
    await press("Add a field", "dialog.modal[open]");
    assert.deepEqual(await quiet(), ["", 0], "so does another field");
    await page.$eval("dialog.modal[open] .modal-body", (b) => { b.scrollTop = 0; });
    await press("Save to the repo", "dialog.modal[open]");
    await shows("Every field of your own needs a name.");
  } },
];

/** While it works the line is grey and a plain status, and a touched field leaves it; when that fails it turns red. */
async function busy() {
  await press("Add a vault on this device");
  await page.waitForSelector("dialog.modal[open]");
  await page.evaluate(() => {
    document.querySelector('dialog.modal[open] input[name="local-keep"][value="browser"]').click();
    document.querySelector('dialog.modal[open] input[name="local-start"][value="example"]').click();
    window.realFetch = window.fetch;
    const waiting = [];
    window.fetch = () => new Promise((_, fail) => { waiting.push(fail); window.failFetch = () => waiting.forEach((no) => no(new Error("No connection."))); });
  });
  await press("Add vault", "dialog.modal[open]");
  await page.waitForFunction(() => window.failFetch);
  await change("Name", "Another name");
  const line = () => page.$eval("dialog.modal[open] .modal-problem", (e) => [e.textContent, e.getAttribute("role"), e.classList.contains("bad")]);
  assert.deepEqual(await line(), ["Getting the example notes…", "status", false]);
  await page.evaluate(() => window.failFetch());
  await page.waitForFunction(() => document.querySelector("dialog.modal[open] .modal-problem.bad"));
  const [text, role] = await line();
  assert.ok(text && text !== "Getting the example notes…" && role === "alert", text);
  await page.evaluate(() => { window.fetch = window.realFetch; });
  await page.keyboard.press("Escape");
  console.log("PASS progress is a grey status that stays while a field is touched, and a failure turns it into a red alert");
}

try {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repos = ["Setup", "Second", "Third"].map((label) => ({ id: label.toLowerCase(), label, local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", inbox: "Inbox.md", vault: false }));
    for (const repo of repos) await new LocalSource().create(repo, { seed: [["Home.md", "# Home\n"], ["Inbox.md", "---\nowner: Example User\n---\n# Inbox\n"]].map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify(repos));
    history.replaceState(null, "", "#/setup/Home.md");
  });
  for (const [size, width, height] of [["desktop", 1280, 720], ["phone", 390, 700]]) for (const d of DIALOGS) {
    await page.setViewport({ width, height });
    await page.evaluate(() => { location.hash = "#/setup/Home.md"; });
    await page.reload({ waitUntil: "networkidle0" });
    await page.evaluate(() => { location.hash = "#/settings"; });
    await page.waitForFunction((text) => [...document.querySelectorAll("button")].some((b) => b.textContent.trim() === text), {}, d.open);
    await press(d.open);
    await page.waitForSelector("dialog.modal[open]");
    assert.deepEqual(await quiet(), ["", 0], "nothing is said at first, and it takes no room");
    await d.before?.();
    assert.ok(await page.$eval("dialog.modal[open] .modal-body", (b) => b.scrollHeight > b.clientHeight), `${d.name} is longer than the window, or this proves nothing`);
    // The button by keyboard on a computer, by touch on a phone.
    const ok = await page.evaluateHandle((text) => [...document.querySelectorAll("dialog.modal[open] .modal-foot button")].find((b) => b.textContent.trim() === text), d.ok);
    if (width < 600) await ok.tap(); else { await ok.focus(); await page.keyboard.press("Enter"); }
    await d.check();
    for (const scheme of ["light", "dark"]) {
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await new Promise((r) => setTimeout(r, 300)); // the colours fade in
      await page.screenshot({ path: `${OUT}/${d.name}-${size}-${scheme}.png` });
    }
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog.modal"));
    console.log(`PASS ${size}, ${d.open}: what's wrong is said beside the buttons, without scrolling`);
  }
  await busy();
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
