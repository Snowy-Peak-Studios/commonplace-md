// The search in the file list: the part of the line around the found word shows, and the words are marked, in page text,
// page names, folders and task IDs. A vault in the browser's own storage; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node search-results.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const FILLER = "We talked about the weather, the food and the way there, and then about many other small things. ";
const FILES = {
  "Home.md": "# Home\n\nA short note to start.\n",
  "Notes/Meeting.md": `# Meeting\n\n${FILLER.repeat(3)}The key of the lantern hangs behind the door. ${FILLER.repeat(3)}\n`,
  "Notes/Two words.md": "# Two words\n\nA lantern.\n\nA door.\n\nThe Lantern by the DOOR is new.\n",
  "Notes/Code.md": "# Code\n\nWrite <b>lantern</b> & <img src=x onerror=\"window.bad=1\"> here.\n",
  "Lantern list/Things to buy.md": "# Things\n\nOil.\n",
  "Notes/A lantern for the porch.md": "# Porch\n",
  "Tasks/Clean the shed.md": "---\nid: T-12\nstatus: To Do\n---\n\n# Clean the shed\n",
  ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks" } }),
};
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!/^(data|blob):/.test(r.url()) && new URL(r.url()).origin !== new URL(BASE).origin) errors.push("Remote request: " + r.url()); });
  await page.setViewport({ width: 1280, height: 850 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (files) => {
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "search", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "Notes", vault: true };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/search/Home.md");
  }, FILES);
  await page.reload({ waitUntil: "networkidle0" });

  /** Types a search and waits until the pages' text was searched too. */
  const search = async (q) => {
    await page.evaluate(() => { const i = document.querySelector("#filter"); i.focus(); i.select(); });
    await page.keyboard.press("Backspace");
    await page.waitForSelector("#tree details");
    await page.keyboard.type(q);
    await page.waitForFunction(() => { const s = document.querySelector(".search-progress"); return s && !/Searching/.test(s.textContent); });
  };
  /** A result: its line, and what is marked in its name and in its line. */
  const result = (path) => page.$eval(`#tree a.file[data-path="${path}"]`, (a) => {
    const marks = (el) => [...(el?.querySelectorAll("mark") ?? [])].map((m) => m.textContent), name = a.querySelector(".name").cloneNode(true), small = name.querySelector("small");
    small?.remove();
    return { name: name.textContent, inName: marks(name), line: small?.textContent ?? "", inLine: marks(small) };
  });

  await search("lantern");
  const far = await result("Notes/Meeting.md");
  assert.match(far.line, /^….*The key of the lantern hangs behind the door\./);
  assert.deepEqual(far.inLine, ["lantern"]);
  assert.deepEqual(await result("Notes/A lantern for the porch.md"), { name: "A lantern for the porch", inName: ["lantern"], line: "Notes", inLine: [] });
  assert.deepEqual(await result("Lantern list/Things to buy.md"), { name: "Things to buy", inName: [], line: "Lantern list", inLine: ["Lantern"] });
  const code = await result("Notes/Code.md");
  assert.equal(code.line, "Write <b>lantern</b> & <img src=x onerror=\"window.bad=1\"> here.", "a page's own code shows as text");
  assert.equal(await page.evaluate(() => window.bad ?? document.querySelectorAll("#tree img, #tree b").length), 0);
  console.log("PASS the part of the line around the found word shows, with the word marked, also in names and folders");

  await search("DOOR lantern");
  const two = await result("Notes/Two words.md");
  assert.deepEqual([two.line, two.inLine], ["The Lantern by the DOOR is new.", ["Lantern", "DOOR"]]);
  assert.deepEqual((await result("Notes/Meeting.md")).inLine, ["lantern", "door"]);
  await search("t-1");
  await page.waitForSelector("#tree .task-id mark");
  assert.deepEqual(await page.$eval("#tree .task-id", (e) => [e.textContent, e.querySelector("mark").textContent]), ["T-12 ", "T-1"]);
  await search("(");
  assert.equal(await page.$eval(".search-progress", (e) => e.innerText.replace(/\s+/g, " ").trim()), "Nothing found. Try another word.");
  await page.evaluate(() => { const i = document.querySelector("#filter"); i.focus(); i.select(); });
  await page.keyboard.press("Backspace");
  await page.waitForSelector("#tree details");
  assert.equal(await page.$("#side mark"), null, "nothing is marked once the search is empty");
  console.log("PASS several words, a task's ID and signs; the marks go with the search");

  // The marked word can be seen in its row, stands out in both themes, and the row opens the page.
  for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 375]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height: 850, isMobile: width < 600, hasTouch: width < 600 });
    await page.evaluate(() => { location.hash = "#/search/Home.md"; });
    await page.reload({ waitUntil: "networkidle0" });
    if (width < 600 && !(await page.evaluate(() => document.body.classList.contains("side-open")))) await page.locator("#menu-btn").click();
    await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().left >= 0);
    await search("lantern");
    const seen = await page.$eval('#tree a.file[data-path="Notes/Meeting.md"] small', (small) => {
      const row = small.getBoundingClientRect(), mark = small.querySelector("mark"), m = mark.getBoundingClientRect(), s = getComputedStyle(mark);
      return { inside: m.top >= row.top - 1 && m.bottom <= row.bottom + 1 && m.left >= row.left && m.right <= row.right + 1, lined: s.textDecorationLine, differs: s.color !== getComputedStyle(small).color };
    });
    assert.deepEqual(seen, { inside: true, lined: "underline", differs: true }, `${name} ${scheme}`);
    assert.equal(await page.evaluate(() => { const t = document.querySelector("#tree"); return t.scrollWidth > t.clientWidth; }), false, "nothing is wider than the list");
    await page.screenshot({ path: `${OUT}/search-${name}-${scheme}.png` });
    const row = '#tree a.file[data-path="Notes/Meeting.md"]';
    if (width < 600) await (await page.$(row)).tap();
    else { await page.evaluate((row) => document.querySelector(row).focus(), row); await page.keyboard.press("Enter"); }
    await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent === "Meeting");
  }
  console.log("PASS desktop and phone, light and dark: the marked word is in view, and a result opens by keyboard and touch");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
