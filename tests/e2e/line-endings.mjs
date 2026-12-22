// Files with Windows line endings open as saved, in Read and in Edit, and only a real change counts as unsaved. A vault
// in the browser's own storage; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node line-endings.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const FILES = { "Note.md": "---\r\ntitle: Windows note\r\n---\r\n# Windows note\r\n\r\nFirst line.\r\n- [ ] A box\r\n", "Other.md": "# Other\n",
  "Boxed.md": "---\r\ntitle: Boxed\r\n---\r\n%% nav: pages %%\r\n[[Other]] | [[Note]] | [[Boxed]]\r\n[[Other]] | [[Note]] | [[Boxed]]\r\n%% /nav %%\r\nHello there.\r\n",
  "Plain.txt": "one\r\ntwo\r\n", "Table.csv": "Name,Count\r\nApples,2\r\n" };
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  await page.setViewport({ width: 1280, height: 800, hasTouch: true });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    errors.push("Unexpected remote request to " + u.origin);
    return r.abort();
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (files) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "crlf", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Other.md", notes: "Notes", vault: true };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/crlf/Other.md");
  }, FILES);
  await page.reload({ waitUntil: "networkidle0" });

  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const file = (path) => page.evaluate(async (path) => {
    const { LocalSource } = await import("./src/local.js");
    return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], path)).text;
  }, path);
  const open = async (path) => {
    await page.evaluate((path) => { location.hash = "#/crlf/" + encodeURIComponent(path); }, path);
    await page.waitForFunction((name) => document.title.includes(name), {}, path.replace(/\.(md|csv)$/, ""));
  };
  const mode = (name) => page.evaluate((n) => document.querySelectorAll("#mode button")[n].click(), name === "Edit" ? 1 : 0); // a table names them otherwise
  /** Nothing to save: the button, the title's dot, a stored draft (kept 400 ms after a change) and the question on leaving. */
  const clean = async (where) => {
    await pause(600);
    const now = await page.evaluate(() => {
      const leave = new Event("beforeunload", { cancelable: true });
      dispatchEvent(leave);
      return { save: document.querySelector("#save-btn").disabled, title: document.title, asks: leave.defaultPrevented,
        drafts: Object.keys(localStorage).filter((k) => k.startsWith("commonplace:draft:")).length, banner: document.body.innerText.includes("weren't saved") };
    });
    assert.ok(now.save && !now.title.startsWith("•") && !now.asks && !now.drafts && !now.banner, `${where}: ${JSON.stringify(now)}`);
  };

  for (const path of ["Note.md", "Table.csv", "Plain.txt"]) {
    await open(path);
    await clean(`${path} opened`);
    if (path !== "Plain.txt") for (const name of ["Edit", "Read", "Edit"]) { await mode(name); await clean(`${path} in ${name}`); }
    else await page.waitForSelector(".cm-content");
    assert.equal(await file(path), FILES[path], `${path} is untouched`);
    if (path !== "Plain.txt") await mode("Read");
  }
  console.log("PASS a note, a table and a text file with Windows line endings open without unsaved changes, in Read and Edit");

  // A draft left by the old false warning, with the editor's line endings, isn't offered.
  await open("Other.md");
  const key = await page.evaluate(async () => { const { LocalSource } = await import("./src/local.js"); return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], "Note.md")).sha; });
  await open("Note.md");
  await mode("Edit");
  await page.click(".editor-pane .cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
  await page.keyboard.type("x");
  await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  await pause(600);
  const draftKey = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("commonplace:draft:")));
  assert.ok(draftKey, "a real change is kept as a draft");
  await page.keyboard.press("Backspace");
  await clean("a change taken back");
  await page.evaluate(([k, text, sha]) => localStorage.setItem(k, JSON.stringify({ text, sha, at: Date.now() })), [draftKey, FILES["Note.md"].replaceAll("\r\n", "\n"), key]);
  await page.reload({ waitUntil: "networkidle0" });
  await clean("an old false draft");
  console.log("PASS a real change still counts, taking it back clears it, and an old false draft isn't offered");

  // Adding a picture as the first thing in Edit: the link goes where the cursor is, right after a navigation box.
  await open("Boxed.md");
  await mode("Edit");
  await page.waitForSelector(".editor-pane .cm-content");
  const box = await page.evaluate(async () => {
    const { EditorView } = await import("./vendor/vendor.js"), { findNavBlock } = await import("./src/vault.js");
    const view = EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor")), text = view.state.doc.toString();
    view.dispatch({ selection: { anchor: text.indexOf("Hello") + 5 } });
    return { nav: !!findNavBlock(text), dirty: !document.querySelector("#save-btn").disabled };
  });
  assert.deepEqual(box, { nav: true, dirty: false });
  fs.writeFileSync(`${OUT}/dot.png`, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"));
  await (await page.$("#image-input")).uploadFile(`${OUT}/dot.png`);
  await page.waitForFunction(() => /added|navigation box/.test(document.querySelector("#toast").textContent));
  await page.click("#save-btn");
  await page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });
  const boxed = await file("Boxed.md");
  assert.match(boxed, /%% \/nav %%\nHello\s*!\[\[[^\]]*dot[^\]]*\]\]/, boxed);
  assert.ok(boxed.startsWith(FILES["Boxed.md"].replaceAll("\r\n", "\n").split("Hello")[0]), "the properties and the box are as they were");
  await mode("Read");
  await open("Note.md");
  console.log("PASS a picture added first in Edit is linked at the cursor, right after a navigation box");

  // Real changes, by a tick in Read (touch) and by keyboard in Edit, still save, and another tool's edit is kept.
  await page.waitForSelector(".note-body input.task");
  await page.tap(".note-body input.task");
  await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  await page.tap("#save-btn");
  await page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });
  assert.match(await file("Note.md"), /First line\.\n- \[x\] A box\n/);
  await mode("Edit");
  await page.click(".editor-pane .cm-content");
  await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
  await page.keyboard.type("Typed.");
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), src = new LocalSource(), repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    const now = await src.readText(repo, "Note.md");
    await src.writeText(repo, "Note.md", now.text.replace("First line.", "First line, changed elsewhere."), now.sha, "Edit");
  });
  await page.screenshot({ path: `${OUT}/changed.png` });
  await page.click("#save-btn");
  await page.waitForFunction(() => { const b = document.querySelector("#save-btn"); return b.disabled && !b.classList.contains("busy"); });
  const text = await file("Note.md");
  assert.match(text, /First line, changed elsewhere\./);
  assert.match(text, /Typed\./);
  await clean("after saving");
  console.log("PASS a change saves, together with another tool's edit");

  await page.evaluate(async (text) => {
    const { LocalSource } = await import("./src/local.js"), src = new LocalSource(), repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    await src.writeText(repo, "Note.md", text, (await src.readText(repo, "Note.md")).sha, "Edit");
  }, FILES["Note.md"]);
  await page.reload({ waitUntil: "networkidle0" });
  await mode("Edit");
  await pause(600);
  for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 390]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height: 800, hasTouch: true });
    await pause(300);
    await clean(`${name} ${scheme}`);
    await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
  }
  console.log("PASS desktop and phone, light and dark");
} finally { await browser.close(); }
assert.deepEqual(errors, []);
