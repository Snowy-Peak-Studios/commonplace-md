// Fictional local notes only. No token, remote reads or remote writes.
// BASE=http://127.0.0.1:8833/ node formatting.mjs <screenshots-folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";

const BASE = process.env.BASE || "http://127.0.0.1:8833/";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = process.argv[2] || "formatting-shots";
fs.mkdirSync(OUT, { recursive: true });
const NOTE = "---\ntitle: Writer\n---\n\n# Writer\n\nAlpha Beta.\n\nOne\nTwo\n";
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
const errors = [], remote = [];
page.on("dialog", (d) => d.accept()); // "Leave the page?", if a save is still under way
page.on("pageerror", (e) => errors.push(e.message));
await page.setRequestInterception(true);
page.on("request", (r) => {
  if (/^https?:/.test(r.url()) && !r.url().startsWith(BASE)) { remote.push(r.url()); return r.abort(); }
  r.continue();
});
await page.setBypassServiceWorker(true);
const pause = (ms = 150) => new Promise((resolve) => setTimeout(resolve, ms));
const state = () => page.evaluate(async () => {
  const { EditorView } = await import("./vendor/vendor.js");
  const v = EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor"));
  const s = v.state.selection.main;
  return { text: v.state.doc.toString(), selected: v.state.sliceDoc(s.from, s.to), focused: v.hasFocus };
});
const reset = (text, from, to = from) => page.evaluate(async (data) => {
  const { EditorView } = await import("./vendor/vendor.js");
  const v = EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor"));
  v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: data.text }, selection: { anchor: data.from, head: data.to }, filter: false, userEvent: "input.test" });
  v.focus();
}, { text, from, to });
const click = (id) => page.click(`[data-format="${id}"]`);
const key = async (name, shift = false) => {
  await page.keyboard.down("Control"); if (shift) await page.keyboard.down("Shift");
  await page.keyboard.press(name);
  if (shift) await page.keyboard.up("Shift"); await page.keyboard.up("Control");
};
let checks = 0;
const pass = (name) => { checks++; console.log(`PASS ${name}`); };
try {
  await page.setViewport({ width: 1440, height: 1000, hasTouch: true });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (note) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "formatting", label: "Writing example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Note.md", notes: "Notes", vault: true };
    await new LocalSource().create(repo, { seed: [{ path: "Note.md", bytes: new TextEncoder().encode(note) }, { path: "Plain.txt", bytes: new TextEncoder().encode("Plain text") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:mode", JSON.stringify("edit"));
    history.replaceState(null, "", "#/formatting/Note.md");
  }, NOTE);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#edit-tools:not([hidden]) .format-control");
  assert.equal(await page.$$eval("#edit-tools [data-format]", (els) => els.length), 8);
  pass("formatting, Insert and Add media share one editing row");
  const at = NOTE.indexOf("Alpha");
  await reset(NOTE, at, at + 5); await click("bold");
  assert.equal((await state()).text, NOTE.replace("Alpha", "**Alpha**"));
  assert.equal((await state()).selected, "Alpha");
  await key("z"); assert.equal((await state()).text, NOTE);
  await key("y"); assert.equal((await state()).text, NOTE.replace("Alpha", "**Alpha**"));
  pass("selected text is retained and formatting has its own undo/redo step");
  await reset(NOTE, at, at + 5); await key("b");
  assert.equal((await state()).text, NOTE.replace("Alpha", "**Alpha**"));
  await key("i"); assert.equal((await state()).text, NOTE.replace("Alpha", "***Alpha***"));
  pass("keyboard bold and italic match toolbar actions");
  const boldNote = NOTE.replace("Alpha", "**Alpha**");
  await reset(boldNote, at, at + 9); await click("italic");
  assert.equal((await state()).text, NOTE.replace("Alpha", "***Alpha***"));
  assert.equal((await state()).selected, "Alpha");
  await key("z"); assert.equal((await state()).text, boldNote);
  await key("y"); assert.equal((await state()).text, NOTE.replace("Alpha", "***Alpha***"));
  await reset(NOTE.replace("Alpha", "***Alpha***"), at, at + 11); await key("i");
  assert.equal((await state()).text, boldNote);
  pass("toolbar and keyboard preserve bold through italic toggles and undo/redo");
  await reset(NOTE, at); await click("bold");
  assert.equal((await state()).selected, "bold text"); assert.ok((await state()).focused);
  pass("a caret gets a selected placeholder and returns focus to the editor");
  await reset(NOTE, NOTE.indexOf("One"), NOTE.indexOf("Two") + 3); await click("numbers");
  assert.ok((await state()).text.includes("1. One\n2. Two"));
  await click("checklist"); assert.ok((await state()).text.includes("- [ ] One\n- [ ] Two"));
  pass("selected lines switch cleanly between numbered lists and checklists");
  await reset(NOTE, at, at + 5); await page.select(".format-heading", "h2");
  assert.ok((await state()).text.includes("## Alpha Beta."));
  pass("heading choice formats the current line");
  await reset(NOTE, at, at + 5); await click("link");
  assert.equal((await state()).selected, "https://example.com");
  await page.keyboard.type("https://example.org");
  assert.ok((await state()).text.includes("[Alpha](https://example.org)"));
  pass("links keep selected words and let typing replace the URL");
  await reset(NOTE, 5, 10); await click("bold"); assert.equal((await state()).text, NOTE);
  const nav = "%% nav: start %%\n> Generated navigation\n%% /nav %%\n\nBody";
  await reset(nav, 20, 25); await click("quote"); assert.equal((await state()).text, nav);
  pass("properties and protected navigation cannot be formatted accidentally");
  await page.evaluate(async () => {
    const { createEditor, formatEditor } = await import("./src/editor.js");
    const host = document.createElement("div"); document.body.append(host);
    const v = createEditor(host, "Read only", { readOnly: true, resolve: () => null });
    if (formatEditor(v, "bold") || v.state.doc.toString() !== "Read only") throw Error("Read-only edit accepted");
    v.destroy(); host.remove();
  });
  pass("read-only editors reject formatting");
  await reset(NOTE, at, at + 5);
  await page.focus('[data-format="bold"]'); await page.keyboard.press("ArrowRight");
  assert.equal(await page.evaluate(() => document.activeElement.dataset.format), "italic");
  await page.keyboard.press("Home"); assert.equal(await page.evaluate(() => document.activeElement.dataset.format), "bold");
  await page.keyboard.press("End"); assert.equal(await page.evaluate(() => document.activeElement.id), "image-btn");
  await page.keyboard.press("Tab"); assert.equal(await page.evaluate(() => !!document.activeElement.closest("#edit-tools")), false);
  pass("toolbar arrow navigation, Home, End and Tab work");
  await page.click('#mode button:first-child');
  assert.ok(await page.$eval("#edit-tools", (e) => e.hidden));
  await page.click('#mode button:last-child');
  pass("formatting is hidden in Read mode");
  await reset(NOTE, at, at + 5);
  await page.waitForFunction(() => !document.querySelector("#toast").classList.contains("show"));
  // Keep the representative note saved for settled layout snapshots.
  await reset(NOTE.replace("Alpha", "***Alpha***"), at + 3, at + 8);
  await key("s");
  await page.waitForFunction(() => document.querySelector("#save-btn").disabled);
  for (const [size, width, height] of [["desktop",1440,1000],["phone",390,844],["narrow",320,640]]) {
    for (const theme of ["light","dark"]) {
      await page.setViewport({ width, height, hasTouch: true });
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
      await pause(250);
      const boldText = NOTE.replace("Alpha", "**Alpha**");
      await reset(boldText, at, at + 9);
      if (size === "desktop") await click("italic");
      else {
        await page.tap('[data-format="italic"]');
      }
      assert.equal((await state()).text, NOTE.replace("Alpha", "***Alpha***"));
      assert.equal((await state()).selected, "Alpha");
      await pause(250);
      const fit = await page.evaluate(() => {
        const box = document.querySelector("#edit-tools").getBoundingClientRect();
        const phone = innerWidth < 860, shown = (b) => { const r = b.getBoundingClientRect(); return r.left >= box.left - 1 && r.right <= box.right + 1; };
        const buttons = [...document.querySelectorAll("#edit-tools button, #edit-tools select")];
        return buttons.every((b) => b.getBoundingClientRect().height >= (phone ? 44 : 32)) && document.documentElement.scrollWidth <= innerWidth
          && (phone ? box.height < 70 && shown(document.querySelector("#insert-btn")) : buttons.every(shown));
      });
      assert.ok(fit, `${size} ${theme} toolbar fits`);
      await page.screenshot({ path: `${OUT}/formatting-${size}-${theme}.png` });
    }
  }
  pass("desktop, phone and narrow light/dark layouts fit without horizontal overflow");
  // On a phone: one row that scrolls sideways, and Insert opens without the keyboard, which a focused text field brings up.
  const tools = () => page.$eval("#edit-tools", (e) => ({ left: e.scrollLeft, over: e.scrollWidth - e.clientWidth }));
  const under = (sel) => page.$eval(sel, (b) => { const r = b.getBoundingClientRect(); return b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
  for (const [width, height] of [[390, 844], [320, 640]]) {
    await page.setViewport({ width, height, hasTouch: true, isMobile: true });
    await page.waitForSelector("#edit-tools:not([hidden]) .format-control");
    await pause(400);
    assert.ok((await tools()).over > 40, "the row is wider than the screen");
    const row = await page.$eval("#edit-tools", (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, width: r.width }; });
    let end = null;
    for (let i = 0; i < 4 && !(end && end.over - end.left < 2); i++) { // a few swipes, each shorter than the screen
      const finger = await page.touchscreen.touchStart(row.x + 210, row.y);
      for (let x = 195; x >= 15; x -= 15) { await finger.move(row.x + x, row.y); await pause(16); }
      await finger.end();
      await pause(250);
      end = await tools();
    }
    assert.ok(Math.abs(end.left - end.over) < 2, `a finger scrolls the row to its end: ${JSON.stringify(end)}`);
    assert.ok(await under("#image-btn") && await under("#insert-btn"), "Add media and Insert can be tapped there");
    await page.screenshot({ path: `${OUT}/formatting-row-end-${width}.png` });
    // With the keys, every control comes out from under Insert.
    await page.focus('[data-format="bold"]');
    for (let i = 0; i < 10; i++) {
      assert.ok(await page.evaluate(() => { // both its sides, not only a part of it
        const a = document.activeElement, r = a.getBoundingClientRect(), y = r.top + r.height / 2;
        return [r.left + 2, r.right - 2].every((x) => a.contains(document.elementFromPoint(x, y)));
      }), `control ${i} shows whole when it has the focus`);
      await page.keyboard.press("ArrowRight");
      await pause(60);
    }
    await page.$eval("#edit-tools", (e) => { e.scrollLeft = 0; });
    const typing = () => page.evaluate(() => { const a = document.activeElement; return a.matches("input, textarea, select") || a.isContentEditable; });
    const before = await page.evaluate(async () => { const { EditorView } = await import("./vendor/vendor.js"); return EditorView.findFromDOM(document.querySelector(".editor-pane .cm-editor")).state.doc.toString(); });
    await page.evaluate(() => { window.typed = 0; document.addEventListener("focusin", (e) => { if (e.target.matches(".insert-search")) window.typed++; }); });
    await page.tap("#insert-btn");
    await page.waitForSelector("dialog.insert-modal[open]");
    assert.equal(await typing(), false, "no text field has the focus");
    await page.tap("#insert-list .insert-option:nth-of-type(3)");
    assert.equal(await typing(), false, "nor after a tap on an entry");
    assert.equal(await page.evaluate(() => window.typed), 0, "the search box never had it");
    await page.screenshot({ path: `${OUT}/insert-phone-${width}.png` });
    // A keyboard with a phone still works there, and the search box takes a tap.
    const chosen = () => page.$eval('#insert-list [aria-selected="true"]', (e) => e.id);
    const first = await chosen();
    await page.keyboard.press("ArrowDown");
    assert.notEqual(await chosen(), first);
    await page.tap(".insert-search");
    assert.equal(await typing(), true);
    await page.keyboard.type("table");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
    const after = await state();
    assert.notEqual(after.text, before); assert.match(after.text, /\| /);
    await key("s"); // a changed note asks before the page is loaded again
    await page.waitForFunction(() => document.querySelector("#save-btn:disabled:not(.busy)"));
    await pause(300);
  }
  pass("on a phone the row scrolls by touch and by keys, and Insert opens without the keyboard");
  await page.setViewport({ width: 1440, height: 1000 });
  await page.waitForSelector("#edit-tools:not([hidden]) .format-control");
  await page.click("#insert-btn");
  await page.waitForSelector("dialog.insert-modal[open]");
  assert.ok(await page.evaluate(() => document.activeElement.matches(".insert-search")));
  await page.keyboard.press("Escape");
  pass("with a mouse, Insert opens in its search box");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log(`PASS ${checks} browser checks; no page errors or external requests`);
} finally { await browser.close(); }
