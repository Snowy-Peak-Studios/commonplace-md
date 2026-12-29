// The small scenes where there is nothing to show: an inbox with nothing waiting, a board with no tasks, a search with
// no results and no connection; and the one above Settings. Fictional notes, no token; GitHub is never reached.
// Usage: BASE=http://127.0.0.1:<port>/ node empty-scenes.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const FILES = {
  "Home.md": "# Garden\n\nWelcome.\n",
  "Inbox.md": "# Inbox\n\n```needs-attention\nshow: questions, mentions\nowner: Ann Example\nlogin: ann-example\n```\n",
  "Board.md": "# Board\n\n```board\ncolumns: To Do, In Progress, Done\n```\n",
  "Lanes.md": "# Lanes\n\n```board\ncolumns: To Do, Done\nswimlanes: assignee\nlimits: To Do 3\n```\n",
};
const errors = [], browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const flat = (s) => s.replace(/\s+/g, " ").trim();
const box = (sel) => page.$eval(sel, (e) => {
  const s = getComputedStyle(e), r = e.getBoundingClientRect();
  return { w: r.width, h: r.height, image: s.backgroundImage, size: s.backgroundSize, sharp: s.imageRendering, moves: s.animationName, hidden: e.getAttribute("aria-hidden"), shown: s.display !== "none",
    fits: r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth };
});
/** Tries a check again until it holds: the page draws a note again when more of it is in. */
const holds = async (check) => {
  for (const end = Date.now() + 10000; ; await new Promise((r) => setTimeout(r, 50))) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw e; }
  }
};
const go = async (hash, sel) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 15000 }); };
const openSide = async (phone) => {
  if (!phone) return;
  await page.keyboard.down("Control"); await page.keyboard.press("k"); await page.keyboard.up("Control");
  await page.waitForFunction(() => document.body.classList.contains("side-open") && document.querySelector("#side").getBoundingClientRect().left >= -1);
};
try {
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") errors.push("Remote request: " + r.url());
    return r.abort("internetdisconnected");
  });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (files) => {
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "garden", label: "Garden", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", inbox: "Inbox.md", notes: "Notes", vault: true };
    const far = { id: "far", label: "Far", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", notes: "", vault: false };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    const shed = { ...repo, id: "shed", label: "Shed", home: "Later.md", inbox: "", template: "Template.md" };
    await new LocalSource().create(shed, { seed: Object.entries({
      ".commonplace.json": JSON.stringify({ tasks: { folder: "Jobs", fields: { status: { prop: "stage", values: ["To Do", "Testing", "Done"] }, type: { on: true } } } }),
      "Template.md": "---\nstage:\n---\n\n# {{title}}\n",
      "Later.md": "# Later\n\n```board\ncolumns: Testing, Done\n```\n",
      "Mine.md": "# Mine\n\n```needs-attention\nshow: assignments\nowner: Ann Example\n```\n",
      "Jobs/Mend the roof.md": "---\nstage: To Do\ntype: Epic\n---\n\n# Mend the roof\n",
      "Old/Tasks/Sweep.md": "# Sweep\n",
      "Finished.md": "# Finished\n\n```board\ncolumns: Done\n```\n",
      "Bugs.md": "# Bugs\n\n```board\ntype: Bug\n```\n",
    }).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo, far, shed]));
    localStorage.setItem("commonplace:token", JSON.stringify("fixture-token"));
    history.replaceState(null, "", "#/garden/Home.md");
  }, FILES);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#tree .file");

  const SCREENS = [
    ["inbox", "#/garden/Inbox.md", ".attention-done .scene-cat", ".attention-done", "All done. Nothing needs you right now.", [216, 144]],
    ["board", "#/garden/Board.md", ".task-board .scene-mug", ".task-board .scene-state", "Nothing on the board. Take a break, or add the first task. Add task", [132, 126]],
    ["lanes", "#/garden/Lanes.md", ".task-board .scene-mug", ".task-board .scene-state", "Nothing on the board. Take a break, or add the first task. Add task", [132, 126]],
    ["settings", "#/settings?tab=look", ".settings-head .scene-workbench", ".settings-title", "Settings Make Commonplace yours.", [288, 120]],
    ["offline", "#/far/Home.md", ".scene-page .scene-cabin-snow", ".scene-page .scene-title", "You're offline.", [192, 144]],
  ];
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 375, 812], ["small", 320, 640]]) {
      await page.setViewport({ width, height });
      for (const [what, hash, art, words, said, [w, h]] of SCREENS) {
        await go(hash, art);
        await holds(async () => {
          const b = await box(art);
          assert.deepEqual([b.w, b.h, b.sharp, b.moves, b.hidden, b.fits], [w, h, "pixelated", "scene", "true", true], `${what} ${name}: ${JSON.stringify(b)}`);
          assert.match(b.image, /icons\/art\/[\w-]+\.png/);
          assert.equal(flat(await page.$eval(words, (e) => e.innerText)), said);
        });
        await page.screenshot({ path: `${OUT}/${what}-${name}-${scheme}.png` });
      }
      await go("#/garden/Home.md", ".preview h1");
      await openSide(width < 800);
      await page.evaluate(() => { const i = document.querySelector("#filter"); i.value = "zebra"; i.dispatchEvent(new Event("input", { bubbles: true })); });
      await page.waitForSelector("#tree .scene-lantern");
      await holds(async () => {
        const lantern = await box("#tree .scene-lantern");
        assert.deepEqual([lantern.w, lantern.h, lantern.moves], [132, 138, "scene"]);
        assert.equal(flat(await page.$eval("#tree", (e) => e.innerText)), "Nothing found. Try another word.", "nothing else is left in the list");
      });
      assert.equal(await page.$eval("#tree .search-progress", (e) => e.getAttribute("role")), "status", "a screen reader hears it");
      await new Promise((r) => setTimeout(r, 350));
      await page.screenshot({ path: `${OUT}/search-${name}-${scheme}.png` });
      await page.evaluate(() => { const i = document.querySelector("#filter"); i.value = ""; i.dispatchEvent(new Event("input", { bubbles: true })); document.body.classList.remove("side-open"); });
      await page.waitForFunction((phone) => !phone || document.querySelector("#side").getBoundingClientRect().right <= 1, {}, width < 800);
      await page.waitForFunction(() => !document.querySelector("#tree .scene"));
      console.log(`PASS ${name} ${scheme}: every scene is sharp, moves and fits, beside its words`);
    }
  }

  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }, { name: "prefers-reduced-motion", value: "reduce" }]);
  await page.setViewport({ width: 1280, height: 900 });
  await go("#/garden/Inbox.md", ".scene-cat");
  await holds(async () => assert.equal((await box(".scene-cat")).moves, "none"));
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  console.log("PASS a device that asks for less motion gets a still picture");

  await go("#/settings?tab=look", ".art-scenes-pick");
  await page.click(".art-scenes-pick button[data-value=hide]");
  assert.equal((await box(".settings-head .scene")).shown, false, "at once");
  await page.reload({ waitUntil: "networkidle0" });
  for (const [what, hash, art, words, said] of SCREENS) {
    await go(hash, words);
    await holds(async () => {
      assert.equal(await page.$eval(art, (e) => getComputedStyle(e).display), "none", what);
      assert.equal(flat(await page.$eval(words, (e) => e.innerText)), said, what + " keeps its words");
    });
    await page.screenshot({ path: `${OUT}/hidden-${what}.png` });
  }
  await go("#/settings?tab=look", ".art-scenes-pick");
  await page.click(".art-scenes-pick button[data-value=show]");
  assert.equal((await box(".settings-head .scene")).shown, true);
  console.log("PASS Hide leaves the words and stays after a reload; Show brings the scenes back");

  // No connection: Try again stays on the page; a vault on the device still opens.
  await go("#/far/Home.md", ".scene-page");
  assert.match(await page.$eval(".scene-why", (e) => e.textContent), /^Couldn't open example-owner\/example-notes: /);
  await page.click(".scene-page button");
  await page.waitForSelector(".scene-page .scene-cabin-snow");
  console.log("PASS with no connection it says so and why, with a way to try again");

  // Add task: by keyboard, into the tasks folder, and then the board has its columns.
  await go("#/garden/Board.md", ".scene-mug");
  await page.focus(".task-board .scene-state button");
  await page.keyboard.press("Enter");
  await page.waitForSelector("dialog[open] input");
  assert.match(await page.$eval("dialog[open]", (e) => e.innerText), /Add task[\s\S]*New tasks go in Tasks\//);
  await page.keyboard.type("Water the plants");
  await page.screenshot({ path: `${OUT}/add-task.png` });
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => decodeURIComponent(location.hash) === "#/garden/Tasks/Water the plants.md");
  await go("#/garden/Board.md", ".board-card");
  assert.equal(await page.$$eval(".task-board .scene", (e) => e.length), 0);
  assert.equal(await page.$$eval(".board-column", (e) => e.length), 3);
  await go("#/garden/Lanes.md", ".board-lane .board-card");
  console.log("PASS Add task makes the first task in the tasks folder, and the board shows its columns again");

  // A vault with its own task fields and a template whose status is blank: the task starts in a column the board has.
  await go("#/shed/Later.md", ".scene-mug");
  await page.click(".task-board .scene-state button");
  await page.waitForSelector("dialog[open] input");
  await page.keyboard.type("Paint the door");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => decodeURIComponent(location.hash) === "#/shed/Jobs/Paint the door.md");
  await go("#/shed/Later.md", ".board-card");
  await holds(async () => assert.equal(await page.$$eval('.board-column[data-status="Testing"] .board-card', (e) => e.length), 1));
  await go("#/shed/Bugs.md", ".scene-mug");
  await holds(async () => assert.equal(flat(await page.$eval(".task-board .scene-state", (e) => e.innerText)), "Nothing on the board. Take a break."));
  console.log("PASS a new task starts in one of the board's own columns; a board that filters its tasks offers no button");

  // Notes in another folder called Tasks aren't this vault's tasks: the box doesn't look at them, so it doesn't miss them.
  await go("#/shed/Mine.md", ".attention-done .scene-cat");
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".attention-done .scene-cat");
  // A note that can't be read: the box says so instead of "All done", and an empty board keeps its columns.
  await go("#/shed/Finished.md", ".scene-mug");
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), repo = JSON.parse(localStorage.getItem("commonplace:repos")).find((r) => r.id === "shed");
    await new LocalSource().writeText(repo, "Jobs/Broken.md", "---\nstage: Testing\n---\n", null, "Add");
    for (const name of ["readText", "readBlobText"]) {
      const real = LocalSource.prototype[name];
      LocalSource.prototype[name] = async function (r, what, ...rest) {
        const found = await real.call(this, r, what, ...rest);
        if ((found.text ?? found) === "---\nstage: Testing\n---\n") throw new Error("made to fail");
        return found;
      };
    }
    document.querySelector("#reload-btn").click();
  });
  await page.waitForSelector(".task-board .board-unread");
  await holds(async () => assert.deepEqual([await page.$(".task-board .scene"), await page.$$eval(".board-column", (e) => e.length)], [null, 1]));
  await go("#/shed/Mine.md", ".attention-list");
  await holds(async () => assert.match(await page.$eval(".attention-list", (e) => e.innerText), /^1 note couldn't be read just now/));
  assert.equal(await page.$(".attention .scene"), null);
  console.log("PASS a box counts only the notes it looks through, and says when one can't be read; so does an empty board");

  // The browser's storage fails: a vault on this device isn't "offline", and nothing says its notes are safe.
  const broken = await browser.newPage();
  await broken.setBypassServiceWorker(true);
  await broken.evaluateOnNewDocument(() => { IDBFactory.prototype.open = () => { throw new DOMException("No room", "QuotaExceededError"); }; });
  await broken.goto(BASE + "#/garden/Home.md", { waitUntil: "networkidle0" });
  await broken.waitForFunction(() => /storage is blocked or full/.test(document.querySelector("#main").innerText));
  assert.doesNotMatch(await broken.$eval("#main", (e) => e.innerText), /offline|safe here/);
  assert.equal(await broken.$(".scene-cabin-snow"), null);
  await broken.close();
  console.log("PASS a vault on this device whose storage fails says so, not that it's offline");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
