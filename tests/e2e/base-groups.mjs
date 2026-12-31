// A table's group headings show their values as its cells do: a wikilink is a link that opens its note, and plain
// values and (empty) stay plain. A fictional vault kept in the browser: nothing goes to GitHub.
// Usage: BASE=http://127.0.0.1:<port>/ node base-groups.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const task = (epic, status) => `---\nstatus: ${status}\n${epic ? `part_of: ${JSON.stringify(epic)}\n` : ""}---\n\nA task.\n`;
const FILES = {
  "Home.md": "# Home\n\n![[Beds.base]]\n",
  "Beds.base": ["By epic", "By status"].map((name, i) => `${i ? "" : "filters: 'file.inFolder(\"Tasks\")'\nviews:\n"}  - type: table\n    name: ${name}\n    groupBy:\n      property: ${i ? "status" : "part_of"}\n    order: [file.name, part_of]\n`).join(""),
  "Epics/Spring beds.md": "# Spring beds\n",
  "Epics/Greenhouse.md": "# Greenhouse\n",
  "Tasks/Weed.md": task("[[Spring beds]]", "To Do"),
  "Tasks/Sow.md": task("[[Spring beds]]", "Done"),
  "Tasks/Glass.md": task("[[Greenhouse|The greenhouse]]", "To Do"),
  "Tasks/Trap.md": task("<img src=x onerror=\"window.ranIt = 1\">Shed", "To Do"),
  "Tasks/Rest.md": task("", "Done"),
};
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) errors.push("Unexpected request to GitHub"); });
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate(async (files) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "garden", label: "Garden", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "" };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/garden/Home.md");
  }, FILES);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector(".base-group-label");
  const headings = () => page.$$eval(".base-group-label", (all) => all.map((e) => [e.firstChild.textContent, e.querySelector("a.wikilink")?.dataset.path ?? null, e.lastChild.textContent]));

  const byEpic = await headings();
  assert.deepEqual(byEpic.filter(([, path]) => path).sort(), [["Spring beds", "Epics/Spring beds.md", "2"], ["The greenhouse", "Epics/Greenhouse.md", "1"]]);
  assert.deepEqual(byEpic.filter(([, path]) => !path).map(([, , n]) => n), ["1", "1"], "the plain value and (empty)");
  assert(byEpic.some(([text]) => text === "(empty)"));
  assert(!byEpic.some(([text]) => text.includes("[[")), "no raw brackets");
  assert.equal(await page.evaluate(() => window.ranIt), undefined, "a value's HTML runs nothing");
  console.log("PASS a group's heading is a link when its value is one");

  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) for (const theme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    await page.screenshot({ path: `${OUT}/base-groups-${view}-${theme}.png` });
  }
  await page.setViewport({ width: 1280, height: 800 });
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));

  await page.evaluate(() => [...document.querySelectorAll(".base-tab")].find((b) => b.textContent === "By status").click());
  await page.waitForFunction(() => document.querySelector(".base-group-label")?.firstChild.textContent === "Done");
  assert.deepEqual(await headings(), [["Done", null, "2"], ["To Do", null, "3"]]);
  console.log("PASS plain headings stay as they were");

  await page.evaluate(() => [...document.querySelectorAll(".base-tab")].find((b) => b.textContent === "By epic").click());
  await page.waitForSelector('.base-group-label a[data-path="Epics/Spring beds.md"]');
  await page.click('.base-group-label a[data-path="Epics/Spring beds.md"]');
  await page.waitForFunction(() => document.querySelector(".note-body h1")?.textContent.trim() === "Spring beds");
  assert.deepEqual(errors, []);
  console.log("PASS a press on the heading opens the note, with no page errors and no request to GitHub");
} finally {
  await browser.close();
}
