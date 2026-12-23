// Changing one property of a note keeps all the others, however they are written. A vault in the browser's own
// storage; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node properties.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const TASK = `---
id: X-1
"status": To Do
priority : Medium
tags: [
  first,

  second
]
related:
  - "[[Two]]"

  - "[[Three]]"
about: |
  Some words.

  status: only words
size: 3
---
# One

\`\`\`relations
\`\`\`

Text.
`;
const small = (id) => `---\nid: ${id}\nstatus: To Do\n---\n# ${id}\n`;
const FILES = { "Home.md": "# Home\n", "Tasks/One.md": TASK, "Tasks/Two.md": small("X-2"), "Tasks/Three.md": small("X-3"),
  ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true }, priority: { on: true }, related: { on: true } } } }) };
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width: 1280, height: 900, hasTouch: true });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    errors.push("Unexpected remote request to " + u.origin);
    return r.abort();
  });
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate(async (files) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "props", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "Notes", vault: false };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/props/Tasks/One.md");
  }, FILES);
  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#tf-status");
  /** The saved task: its properties as the app reads them, and its text after them. */
  const saved = () => page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), { yamlLoad } = await import("./vendor/vendor.js"), { splitFrontMatter } = await import("./src/vault.js");
    const { text } = await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], "Tasks/One.md");
    const fm = splitFrontMatter(text);
    let props; try { props = yamlLoad(fm.raw); } catch (e) { props = { broken: e.message }; }
    return { props, body: text.slice(fm.length) };
  });
  const until = async (what, test) => { let now; for (let i = 0; i < 60; i++) { now = await saved(); if (now.props.broken || test(now.props)) return now; await new Promise((r) => setTimeout(r, 100)); } throw Error(`Not in time: ${what} ${JSON.stringify(now)}`); };
  const whole = async (want) => {
    const now = await saved();
    assert.deepEqual(now, { props: want, body: TASK.slice(TASK.indexOf("# One")) });
    assert.equal(await page.$(".props-raw"), null, "the properties show as a box, not as raw text");
    assert.ok(await page.$("#tf-status"), "the task's fields are still there");
  };
  const want = (await saved()).props;
  assert.deepEqual(want, { id: "X-1", status: "To Do", priority: "Medium", tags: ["first", "second"], related: ["[[Two]]", "[[Three]]"], about: "Some words.\n\nstatus: only words\n", size: 3 });

  await page.select("#tf-status", "In Progress");
  await until("the status", (p) => p.status === "In Progress");
  want.status = "In Progress";
  await whole(want);
  await page.focus("#tf-priority");
  await page.keyboard.press("H");
  await page.keyboard.press("Tab");
  await until("the priority", (p) => p.priority === "High");
  want.priority = "High";
  await whole(want);
  console.log("PASS a new status and priority keep every other property, with the name in quotes and a space before the colon");

  await page.waitForSelector(".relations .rel-group button");
  await page.tap(".relations .rel-group button");
  if (await page.$("dialog[open]")) await page.evaluate(() => [...document.querySelectorAll("dialog[open] button")].at(-1).click());
  const { props } = await until("the relation", (p) => p.related?.length === 1);
  want.related = props.related;
  assert.match(want.related[0], /^\[\[(Two|Three)\]\]$/);
  await whole(want);
  console.log("PASS a relation removed from a list with an empty line in it keeps every other property");

  await page.reload({ waitUntil: "load" });
  await page.waitForSelector("#tf-status");
  assert.equal(await page.$eval("#tf-status", (e) => e.value), "In Progress");
  for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 390]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height: 900, hasTouch: true });
    await new Promise((r) => setTimeout(r, 250));
    await whole(want);
    await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
  }
  console.log("PASS after a reload, on desktop and phone, light and dark");
} finally { await browser.close(); }
assert.deepEqual(errors, []);
