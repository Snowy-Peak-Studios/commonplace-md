// With the keyboard: Tab passes over the file list while it's hidden, and "Skip to the note" jumps over it while it shows. A made-up vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8848/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
/** Where the focus is: its place, its name, and whether it can be seen. */
const at = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { place: e.closest("#side") ? "files" : e.closest("#main") ? "note" : e.closest(".bar") ? "bar" : e.id || e.tagName, name: e.getAttribute("aria-label") || e.textContent.trim(), seen: r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight }; });
const tab = async (back = false) => { if (back) await page.keyboard.down("Shift"); await page.keyboard.press("Tab"); if (back) await page.keyboard.up("Shift"); return at(); };
const fresh = async (width, height, scheme = "light") => {
  await page.setViewport({ width, height, hasTouch: width < 600 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.evaluate(() => { location.hash = "#/skip/Home.md"; localStorage.removeItem("commonplace:sideClosed"); });
  await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".preview h1");
};
const sideOpen = () => page.$eval("body", (b) => b.classList.contains("side-open"));
const settle = () => new Promise((r) => setTimeout(r, 350)); // the list slides
try {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  assert.equal(await page.$eval("#skip-btn", (e) => e.getClientRects().length), 0, "with no vault yet there's nothing to skip");
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "skip", label: "Skip", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    const seed = [["Home.md", "# Home\n\nSee [[Other]].\n\n" + "Text.\n\n".repeat(80)], ["Other.md", "# Other\n"], ["A/One.md", "# One\n"]];
    await new LocalSource().create(repo, { seed: seed.map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  });

  for (const [name, width, height] of [["narrow", 820, 800], ["phone", 390, 844]]) for (const scheme of ["light", "dark"]) {
    await fresh(width, height, scheme);
    assert.equal((await tab()).name, "Skip to the note");
    await settle(); await page.screenshot({ path: `${OUT}/skip-${name}-${scheme}.png` });
    // From there straight to the bar: every stop can be seen, none is in the hidden list.
    const stops = []; for (let i = 0; i < 40 && stops.at(-1)?.place !== "note"; i++) stops.push(await tab());
    assert.deepEqual(stops.filter((s) => s.place === "files" || !s.seen), []); assert.deepEqual([stops[0].place, stops[0].name], ["bar", "Show or hide the files"]); assert.equal(stops.at(-1).place, "note");
    // Opened with the keyboard, the focus goes into it; closed with Escape or its button, back to the button that opened it.
    for (const close of ["Escape", "Enter"]) {
      await page.focus("#menu-btn"); await page.keyboard.press("Enter"); await settle();
      assert.equal(await sideOpen(), true); assert.deepEqual([(await at()).place, (await at()).name], ["files", "Close the files"]);
      assert.equal((await tab()).place, "files"); await tab(true);
      await page.keyboard.press(close); assert.equal(await sideOpen(), false); assert.equal(await page.evaluate(() => document.activeElement.id), "menu-btn");
      await settle(); assert.equal(await page.$eval("#side", (e) => getComputedStyle(e).visibility), "hidden");
    }
    // Over the open list, Escape closes a dialog only, and the focus is back in the list.
    await page.focus("#menu-btn"); await page.keyboard.press("Enter"); await settle();
    await page.evaluate(() => { const list = document.querySelector("#tree"), row = list.querySelector('a.file[data-path="Other.md"]'), data = new DataTransfer(); for (const [el, type] of [[row, "dragstart"], [list.querySelector('[data-folder="A"] summary'), "dragover"], [list.querySelector('[data-folder="A"] summary'), "drop"]]) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data })); });
    await page.waitForSelector("dialog.modal[open]"); await page.keyboard.press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog.modal"));
    await settle(); assert.equal(await sideOpen(), true); assert.equal((await at()).place, "files"); await page.keyboard.press("Escape"); assert.equal(await sideOpen(), false);
    // Ctrl+K still opens it with the search ready.
    await page.keyboard.down("Control"); await page.keyboard.press("k"); await page.keyboard.up("Control");
    assert.equal(await page.evaluate(() => document.activeElement.id), "filter"); await page.keyboard.type("Other"); assert.equal(await page.$eval("#filter", (e) => e.value), "Other");
    await page.waitForSelector('#tree a.file[data-path="Other.md"]'); await settle(); if (width < 600) await page.tap('#tree a.file[data-path="Other.md"]'); else await page.click('#tree a.file[data-path="Other.md"]');
    await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.includes("Other")); await settle(); assert.equal(await sideOpen(), false);
  }
  console.log("PASS on a narrow window and a phone Tab never goes into the hidden file list, and opening and closing it keeps the focus in sight");

  for (const scheme of ["light", "dark"]) {
    await fresh(1280, 800, scheme);
    assert.equal((await tab()).name, "Skip to the note"); assert.equal((await at()).seen, true);
    await settle(); await page.screenshot({ path: `${OUT}/skip-desktop-${scheme}.png` });
    await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "main"); assert.equal(await page.evaluate(() => location.hash), "#/skip/Home.md", "the address stays the note's");
    await page.$eval("#main", (m) => m.dispatchEvent(new FocusEvent("blur"))); assert.equal(await page.evaluate(() => document.activeElement.id), "main", "another window and back keeps the focus");
    await page.keyboard.press("PageDown"); await page.waitForFunction(() => document.querySelector("#main").scrollTop > 50); // its keys scroll the note
    assert.equal((await tab()).place, "note"); assert.equal(await page.$eval("#main", (m) => m.hasAttribute("tabindex")), false);
    assert.equal(await page.$eval("#skip-btn", (e) => e.getBoundingClientRect().bottom <= 0), true, "it hides again");
  }
  // In Edit it goes to the text itself; without it, the list is still there to walk through.
  await fresh(1280, 800); await page.click("#mode button:nth-child(2)"); await page.waitForSelector(".cm-content");
  await page.focus("#skip-btn"); await page.keyboard.press("Enter"); assert.equal(await page.evaluate(() => document.activeElement.className.includes("cm-content")), true);
  await page.click("#mode button:nth-child(1)"); await page.focus("#skip-btn"); assert.equal((await tab()).place, "files");
  // Hidden on a computer, the list isn't walked through either.
  await page.click("#menu-btn"); await page.focus("#skip-btn"); assert.equal((await tab()).place, "bar"); await page.click("#menu-btn");
  // A window made narrow while the list has the focus.
  await page.focus("#filter"); await page.setViewport({ width: 820, height: 800 }); await settle(); assert.notEqual((await at()).place, "files");
  console.log("PASS Skip to the note jumps over the file list to the note, or to its text in Edit, and the list stays reachable on a computer");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
