// The More menu closes with Escape, and every dialog has a name for screen readers. A made-up vault in the browser; nothing remote is contacted.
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
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
const open = () => page.$eval("#more", (m) => m.open);
const focused = (sel) => page.evaluate((sel) => document.activeElement === document.querySelector(sel), sel);
/** The open dialogs' names, as the browser tells them to a screen reader. */
const names = async () => {
  const found = [], look = (n) => { if (n.role === "dialog") found.push(n.name ?? ""); n.children?.forEach(look); };
  look(await page.accessibility.snapshot({ interestingOnly: false }));
  return found;
};
const dialog = async () => { await page.waitForSelector("dialog.modal[open] h2"); return page.$$eval("dialog.modal[open] > .modal-body > h2:first-child", (all) => all.at(-1).textContent); };
const gone = () => page.waitForFunction(() => !document.querySelector("dialog.modal"));

try {
  await page.setViewport({ width: 1280, height: 860 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "menu", label: "Menu", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode("# Home\n\nSome text.\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/menu/Home.md");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview h1");

  for (const [name, width, height] of [["desktop", 1280, 860], ["phone", 390, 844]]) {
    await page.setViewport({ width, height });
    if (width < 600 && await page.$eval("body", (b) => b.classList.contains("side-open"))) await page.click("#side-close");
    if (width < 600) await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1);
    // By keyboard, from inside the menu: the focus goes back to More, not to a hidden button.
    await page.focus("#more summary"); await page.keyboard.press("Enter");
    assert.equal(await open(), true);
    await page.keyboard.press("Tab");
    assert.ok(await page.evaluate(() => document.activeElement.closest("#more .menu")), "Tab goes into the menu");
    for (const scheme of ["light", "dark"]) {
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await new Promise((r) => setTimeout(r, 300)); // the colours fade in
      await page.screenshot({ path: `${OUT}/menu-${name}-${scheme}.png` });
    }
    await page.keyboard.press("Escape");
    assert.equal(await open(), false, "Escape closes More");
    assert.ok(await focused("#more summary"), "the focus is back on More");
    // By mouse or touch, with the focus still on More; a second Escape does nothing.
    if (width < 600) await page.tap("#more summary"); else await page.click("#more summary");
    assert.equal(await open(), true);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    assert.equal(await open(), false);
    assert.ok(await focused("#more summary"), "and the focus stays on it");
    console.log(`PASS ${name}: Escape closes More, by keyboard and ${width < 600 ? "touch" : "mouse"}, and the focus stays on it`);
  }

  // On a phone the file list is under the menu: one Escape closes one thing.
  await page.evaluate(() => { document.body.classList.add("side-open"); document.querySelector("#more").open = true; });
  await page.keyboard.press("Escape");
  assert.deepEqual([await open(), await page.$eval("body", (b) => b.classList.contains("side-open"))], [false, true]);
  await page.keyboard.press("Escape");
  assert.equal(await page.$eval("body", (b) => b.classList.contains("side-open")), false);
  console.log("PASS the first Escape closes More, the next one the file list");

  await page.setViewport({ width: 1280, height: 860 });
  const seen = [];
  const named = async (how) => {
    await how();
    const title = await dialog();
    assert.deepEqual(await names(), [title], "the dialog's name is its title");
    seen.push(title);
    await page.keyboard.press("Escape"); await gone();
  };
  const fromMore = (id) => async () => { await page.click("#more summary"); await page.click(id); };
  for (const id of ["#new-btn", "#export-note-btn"]) {
    await named(fromMore(id));
    assert.ok(await focused("#more summary"), "after a dialog from the menu, the focus is on More");
  }
  await page.click("#mode button:nth-child(2)"); await page.waitForSelector(".cm-content");
  await named(() => page.click("#insert-btn"));
  // Escape in the editor's search closes the search, and only then the menu.
  await page.click(".cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("f"); await page.keyboard.up("Control");
  await page.waitForSelector(".cm-search input");
  await page.evaluate(() => { document.querySelector("#more").open = true; document.querySelector(".cm-search input").focus(); });
  await page.keyboard.press("Escape");
  assert.deepEqual([await open(), await page.$(".cm-search")], [true, null], "one Escape closes the search only");
  await page.keyboard.press("Escape");
  assert.equal(await open(), false);
  // Leaving a changed note asks: a confirmation has a name too, and a new dialog doesn't take an old one's.
  await page.click(".cm-content"); await page.keyboard.type("Changed. ");
  await named(() => page.evaluate(() => document.querySelector("#settings-btn").click()));
  // Over an open menu, one Escape closes the dialog only.
  await page.evaluate(() => { document.querySelector("#insert-btn").click(); document.querySelector("#more").open = true; });
  await dialog(); await page.keyboard.press("Escape"); await gone();
  assert.equal(await open(), true); await page.$eval("#more", (m) => { m.open = false; });
  assert.equal(new Set(seen).size, 4, seen.join(", "));
  // They all come from one function, so a dialog can't miss its name.
  const src = new URL("../../src/", import.meta.url);
  const makers = fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith(".js") && !/vendor/.test(f))
    .flatMap((f) => fs.readFileSync(new URL(f.replaceAll("\\", "/"), src), "utf8").match(/\.showModal\(/g) ?? []);
  assert.equal(makers.length, 1, "one place opens dialogs");
  console.log("PASS after a dialog from More the focus is back on it, and Escape in the editor's search leaves the menu open");
  console.log(`PASS each dialog's name for screen readers is its title: ${seen.join("; ")}`);
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
