// A block that fails leaves a short message in its place, and the rest of the note is drawn. The blocks are broken here
// on purpose, in their code as it loads. A fictional vault kept in the browser: nothing goes to GitHub.
// Usage: BASE=http://127.0.0.1:<port>/ node block-fails.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const BROKEN = {
  // One of its blocks fails, after it has taken the block's place or before.
  "src/blocks/page-lists.js": ["const kind = el.dataset.kind;", 'const kind = el.dataset.kind; if (/depth: 5/.test(el.textContent)) throw Error("a broken contents list"); if (/depth: 4/.test(el.textContent)) { el.replaceWith(h("div", { class: "half-drawn" })); throw Error("broken halfway"); }'],
  // The whole kind fails, before its first block.
  "src/blocks/occupied.js": ['const blocks = root.querySelectorAll(".occupied-block");', 'const blocks = root.querySelectorAll(".occupied-block"); if (blocks.length) throw Error("no assets today");'],
  "src/app.js": [["function taskForm(f, setup) {", 'function taskForm(f, setup) { if (/Broken form/.test(f.text)) throw Error("a broken form");'],
    // These fail after their notes are read, when the page is already drawn.
    ["const reviewPaths = new Set(reviews.map((t) => t.path));", 'throw Error("broken rows");'],
    ["    allAreas = found;\n", '    throw Error("broken tasks");\n'],
    ["const suggested = commentReply(", 'if (window.breakComments) throw Error("a broken field"); const suggested = commentReply(']],
};
const NOTE = `# Garden

\`\`\`toc
\`\`\`

## Beds

\`\`\`toc
depth: 5
\`\`\`

Tomatoes go here.

\`\`\`toc
depth: 4
\`\`\`

## Tools

\`\`\`occupied
\`\`\`

![[Plants.base]]

- [ ] Clean the spade

Last line.
`;
const errors = [], logged = [], broken = new Set();
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") logged.push(...m.args().map((x) => x.remoteObject().description ?? "")); });
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === "https://api.github.com") { errors.push("Unexpected request to GitHub"); return r.abort(); }
    const file = Object.keys(BROKEN).find((f) => u.origin === new URL(BASE).origin && u.pathname.endsWith("/" + f));
    if (!file) return r.continue();
    let code = await (await fetch(r.url())).text();
    for (const [from, to] of Array.isArray(BROKEN[file][0]) ? BROKEN[file] : [BROKEN[file]]) {
      if (code.split(from).length !== 2) errors.push(`${file} has changed: the test can't break it any more`);
      code = code.replace(from, () => to);
    }
    broken.add(file);
    return r.respond({ status: 200, contentType: "text/javascript", body: code });
  });
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate(async (note) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "garden", label: "Garden", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "" };
    const files = { "Later.md": "# Later\n\n```needs-attention\nowner: Sam\nshow: questions\n```\n\n```top-tasks\n```\n\n- [ ] Water them\n\nThe end.\n\n```comments\n- Sam: hello\n```\n",
      "Home.md": note, "Plants.base": "views:\n  - type: table\n    name: Plants\n    order:\n      - file.name\n", "Tasks/Weed.md": "---\nid: G-1\nstatus: To Do\n---\n\n# Weed the beds\n\nBroken form.\n",
      ".commonplace.json": JSON.stringify({ label: "Garden", tasks: { folder: "Tasks" } }) };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/garden/Home.md");
  }, NOTE);
  await page.reload({ waitUntil: "load" });
  const failures = () => page.$$eval(".preview .draw-failed", (all) => all.map((e) => e.innerText.replace(/\s+/g, " ").trim()));
  await page.waitForFunction(() => document.querySelectorAll(".preview .draw-failed").length === 3);
  assert.equal(broken.size, 3);
  assert.deepEqual(await failures(), ["This toc block couldn't be shown. a broken contents list", "This toc block couldn't be shown. broken halfway",
    "This occupied block couldn't be shown. no assets today"]);
  const shown = await page.$eval(".preview", (e) => e.innerText);
  for (const text of ["Beds", "Tomatoes go here.", "Tools", "Clean the spade", "Last line."]) assert(shown.includes(text), `${text} shows`);
  assert.deepEqual(await page.$$eval(".preview .draw-failed", (all) => all.map((e) => [e.previousElementSibling, e.nextElementSibling].map((x) => x.matches(".base-view") ? "the base" : x.textContent.trim().split("\n")[0]))),
    [["Beds", "Tomatoes go here."], ["Tomatoes go here.", "Tools"], ["Tools", "the base"]], "each message is in its block's place");
  assert(await page.$(".preview .note-body > .base-view"), "an embedded base takes its paragraph's place");
  assert(await page.$eval(".preview", (e) => [...e.querySelectorAll("a")].some((a) => a.textContent.trim() === "Tools")), "the first contents list is drawn");
  assert(logged.some((t) => /broken contents list/.test(t)), "the error is in the console too");
  console.log("PASS a block that fails shows a short message, and the rest of the note is there");

  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) for (const theme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    assert(await page.evaluate(() => [...document.querySelectorAll(".draw-failed")].every((e) => e.scrollWidth <= e.clientWidth)), "the message fits");
    await page.screenshot({ path: `${OUT}/block-fails-${view}-${theme}.png` });
  }
  // By touch, on a phone: ticked and unticked with a finger.
  await page.setViewport({ width: 390, height: 844, hasTouch: true });
  await page.waitForFunction(() => document.querySelectorAll(".preview .draw-failed").length === 3);
  for (const on of [true, false]) {
    await page.evaluate(() => new Promise((r) => setTimeout(r, 400)));
    await page.tap(".preview input.task");
    await page.waitForFunction((want) => document.querySelector(".preview input.task").checked === want, {}, on);
    assert.equal((await failures()).length, 3);
  }
  await page.setViewport({ width: 1280, height: 800 });
  await page.waitForFunction(() => document.querySelectorAll(".preview .draw-failed").length === 3);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 400))); // the new width draws the note again

  // Editing goes on: a text typed by the keyboard shows in the page, and a checkbox can be ticked.
  await page.click(".preview input.task");
  await page.waitForFunction(() => document.querySelector(".preview input.task").checked && !document.querySelector("#save-btn").disabled);
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await page.waitForSelector(".editor-pane .cm-content");
  await page.click(".editor-pane .cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
  await page.keyboard.type("Typed after it.");
  await page.waitForFunction(() => /Typed after it/.test(document.querySelector(".preview").innerText));
  assert.equal((await failures()).length, 3);
  await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
  await page.waitForFunction(() => /Saved/.test(document.querySelector("#toast").textContent));
  console.log("PASS the note can still be edited and saved");

  // Blocks that fail once their notes are read, and a comment field with a text in it.
  await page.evaluate(() => { location.hash = "#/garden/Later.md"; });
  await page.waitForFunction(() => document.querySelectorAll(".preview .draw-failed").length === 2 && /The end/.test(document.querySelector(".preview").innerText));
  assert.deepEqual((await failures()).sort(), ["This needs-attention block couldn't be shown. broken rows", "This top-tasks block couldn't be shown. broken tasks"]);
  await page.click(".comment-input .cm-content");
  await page.keyboard.type("Half a comment");
  const redraw = async (broken) => {
    await page.evaluate((on) => { window.breakComments = on; }, broken);
    await page.click(".preview input.task"); // draws the note again
    await page.waitForFunction((on) => /This comment field couldn't be shown/.test(document.querySelector(".preview").innerText) === on, {}, broken);
  };
  await redraw(true);
  assert(await page.$eval(".preview", (e) => /hello/.test(e.innerText)), "the comments still show");
  await redraw(false);
  assert(await page.$eval(".comment-input", (e) => /Half a comment/.test(e.textContent)), "the typed comment is back");
  await page.click(".comment-input .cm-content"); // emptied, so leaving the note asks nothing
  await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control"); await page.keyboard.press("Backspace");
  console.log("PASS a block that fails after loading says so, and a typed comment survives");

  await page.evaluate(() => { location.hash = "#/garden/Tasks/Weed.md"; });
  await page.waitForFunction(() => /Weed the beds/.test(document.querySelector(".preview")?.innerText ?? "") && document.querySelector(".preview .draw-failed"));
  assert.deepEqual(await failures(), ["This task's form couldn't be shown. a broken form"]);
  assert(await page.evaluate(() => [...document.querySelectorAll(".preview .props .prop-key")].some((e) => e.textContent === "status")), "Properties lists the fields instead");
  console.log("PASS a task whose form fails still opens, with its fields in Properties");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
