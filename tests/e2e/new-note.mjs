// A new note or subtask opens ready to type in, with the cursor under its title. Local vaults only, no remote requests.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8842/";
const OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept()); // the browser's own question when a page with unsaved text is left
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });

const setup = async (extra = {}, files = {}, start = "Home.md") => {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (extra, files, start) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "new" + Math.random().toString(36).slice(2, 8), label: "New notes", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "Notes", vault: false, ...extra };
    const all = start ? { "Home.md": "# Home\n\nOne line.\n", "Other.md": "# Other\n\nText.\n", ...files } : files;
    await new LocalSource().create(repo, { seed: Object.entries(all).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    location.hash = `#/${repo.id}/${start}`;
  }, extra, files, start);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(start ? ".preview h1" : "#main .btn.primary");
};
const text = () => page.$eval(".cm-content", async (node) => {
  const { EditorView } = await import(new URL("vendor/vendor.js", location.href).href);
  return EditorView.findFromDOM(node.closest(".cm-editor")).state.doc.toString();
});
const opened = (name) => page.waitForFunction((name) => decodeURIComponent(location.hash).endsWith(`/${name}.md`)
  && document.querySelector(".cm-content")?.textContent.includes(name), { timeout: 8000 }, name);
const ready = () => page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"), { timeout: 5000 });
const create = async (name, how = "Enter", button = "#side-new") => {
  await page.evaluate((button) => document.querySelector(button).click(), button);
  await page.waitForSelector("dialog.modal[open] input");
  await page.type("dialog.modal[open] input", name);
  if (how === "tap") await page.tap("dialog.modal[open] .btn.primary"); else await page.keyboard.press("Enter");
  await opened(name);
};

try {
  for (const scheme of ["light", "dark"]) for (const [size, width, height, how] of [["desktop", 1440, 900, "Enter"], ["phone", 390, 844, "tap"]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height, hasTouch: size === "phone", isMobile: size === "phone" });
    await setup();
    await create("Plain idea", how); await ready();
    await page.keyboard.type("Typed at once.");
    assert.equal(await text(), "# Plain idea\n\nTyped at once.");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await new Promise((r) => setTimeout(r, 400)); // the theme's colours fade in
    await page.screenshot({ path: `${OUT}/new-note-${size}-${scheme}.png` });
    console.log(`PASS ${size} ${scheme}: a new note takes typing under its title at once`);
  }
  await page.setViewport({ width: 1440, height: 900 });

  // From a template: with text under the title, and one that ends on its title.
  await setup({ template: "Templates/Note.md" }, { "Templates/Note.md": "---\nparent: Home\n---\n\n# {{title}}\n\nText from the template.\n" });
  await create("From a template"); await ready();
  await page.keyboard.type("Mine.");
  assert.equal(await text(), "---\nparent: Home\n---\n\n# From a template\n\nMine.\n\nText from the template.\n");
  await setup({ template: "Templates/Note.md" }, { "Templates/Note.md": "# {{title}}" });
  await create("Short template"); await ready();
  await page.keyboard.type("Mine.");
  assert.equal(await text(), "# Short template\nMine.");
  console.log("PASS a note from a template takes typing under its title, and keeps the template's text");

  // Opening a note that was there already leaves the focus alone, in Edit mode too.
  await page.evaluate(() => { location.hash = `#/${location.hash.split("/")[1]}/Other.md`; });
  await page.waitForFunction(() => document.querySelector("dialog.modal[open]") || document.querySelector(".cm-content")?.textContent.includes("Other"));
  await page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] button")].find((b) => /draft/i.test(b.textContent))?.click());
  await page.waitForFunction(() => document.querySelector(".cm-content")?.textContent.includes("Other"));
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))));
  console.log("PASS opening another note doesn't take the focus");

  // The new note opens slowly, and the person types in the filter meanwhile: they stay there.
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), read = LocalSource.prototype.readText;
    LocalSource.prototype.readText = async function (...args) { if (/Slow one/.test(args[1])) await new Promise((done) => { window.letGo = done; }); return read.apply(this, args); };
  });
  await page.evaluate(() => document.querySelector("#side-new").click());
  await page.waitForSelector("dialog.modal[open] input");
  await page.type("dialog.modal[open] input", "Slow one"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => window.letGo);
  await page.focus("#filter"); await page.evaluate(() => window.letGo());
  await opened("Slow one");
  await page.keyboard.type("oth");
  assert.equal(await page.$eval("#filter", (i) => i.value), "oth");
  assert.equal(await text(), "# Slow one\n");
  console.log("PASS typing in another box while the new note opens stays there");

  // Staying on a changed note drops the plan to type in the new one: opened later, it opens like any other.
  await setup();
  await create("First"); await ready();
  await page.keyboard.type("Not saved.");
  await page.evaluate(() => document.querySelector("#side-new").click());
  await page.waitForSelector("dialog.modal[open] input");
  await page.type("dialog.modal[open] input", "Second"); await page.keyboard.press("Enter");
  const leave = async (label) => {
    await page.waitForFunction((label) => { const b = [...document.querySelectorAll("dialog.modal[open] button")].find((b) => b.textContent.trim() === label); b?.click(); return !!b; }, {}, label);
    await page.waitForFunction(() => !document.querySelector("dialog.modal[open]"));
  };
  await leave("Stay");
  await page.waitForFunction(() => decodeURIComponent(location.hash).endsWith("/First.md"));
  await page.evaluate(() => { location.hash = location.hash.replace(/[^/]*$/, "Second.md"); });
  await leave("Discard"); await opened("Second");
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(!(await page.evaluate(() => document.activeElement?.classList.contains("cm-content"))));
  console.log("PASS after Stay, the new note opens later without taking the focus");

  // Making the note whose address is already open, saying there's no such file, opens it.
  await page.evaluate(() => { location.hash = location.hash.replace(/[^/]*$/, "Gone.md"); });
  await page.waitForFunction(() => /No such file/.test(document.querySelector("#main").textContent));
  await create("Gone"); await ready();
  await page.keyboard.type("Here now.");
  assert.equal(await text(), "# Gone\n\nHere now.");
  console.log("PASS making the missing note whose address is open shows it");

  // An empty vault has a New note button of its own.
  await setup({ home: "" }, {}, "");
  assert.equal(await page.$eval("#main .btn.primary", (b) => b.textContent.trim()), "New note");
  await create("Very first", "Enter", "#main .btn.primary"); await ready();
  await page.keyboard.type("Hello.");
  assert.equal(await text(), "# Very first\n\nHello.");
  console.log("PASS the New note button of an empty vault makes a note to type in");

  // A task, and its subtask: under the title too, above the task's own boxes.
  await setup({ notes: "Tasks" }, {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true }, part_of: { on: true } } } }),
    "Tasks/Big job.md": "---\nid: X-1\nstatus: To Do\n---\n# Big job\n\n```subtasks\n```\n",
  });
  await create("Small job"); await ready();
  await page.keyboard.type("Why.");
  assert.match(await text(), /\n# Small job\nWhy\.\n```subtasks\n/);
  await page.evaluate(() => { location.hash = location.hash.replace(/[^/]*$/, "Big%20job.md"); });
  await page.waitForSelector("dialog.modal[open]");
  await page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] button")].find((b) => /draft/i.test(b.textContent)).click());
  await page.waitForFunction(() => { // in one step: the page may be drawn again in between
    const add = [...document.querySelectorAll(".preview button")].find((b) => /Add subtask/.test(b.textContent));
    add?.click();
    return !!add;
  });
  await page.waitForSelector("dialog.modal[open] input");
  await page.type("dialog.modal[open] input", "Part one"); await page.keyboard.press("Enter");
  await opened("Part one"); await ready();
  await page.keyboard.type("Why.");
  assert.match(await text(), /\n# Part one\nWhy\.\n```subtasks\n/);
  console.log("PASS a new task and a new subtask take typing under their title");

  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
