// Settings in tabs: one panel at a time; tabs switch by click, by keyboard and on a phone; an address names a tab; a
// change that redraws the page stays on its tab. Local vaults only: nothing goes to GitHub.
// Usage: BASE=http://127.0.0.1:<port>/ node settings-tabs.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/";
const OUT = process.argv[2];
if (!OUT) throw Error("Pass a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--no-first-run", "--no-default-browser-check"] });
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
const errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => { if (r.url().startsWith("https://api.github.com")) remote.push(r.url()); });
const pass = (name) => console.log("PASS " + name);
// Which tab is chosen and which panels show.
const state = () => page.evaluate(() => ({
  tabs: [...document.querySelectorAll('.settings-tabs [role=tab]')].map((t) => t.textContent.trim()),
  selected: document.querySelector('.settings-tabs [aria-selected=true]')?.textContent.trim(),
  shown: [...document.querySelectorAll(".settings-panel")].filter((p) => !p.hidden).map((p) => p.id),
  focused: document.activeElement?.textContent.trim(),
  tabbable: [...document.querySelectorAll('.settings-tabs [role=tab]')].filter((t) => t.tabIndex === 0).length,
}));
const tab = (label) => page.evaluateHandle((label) => [...document.querySelectorAll(".settings-tabs [role=tab]")].find((t) => t.textContent.trim() === label), label);
try {
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem("commonplace:repos", JSON.stringify([{ id: "tabs-test", label: "Tabs test", local: "browser", owner: "", repo: "", branch: "", home: "", inbox: "Inbox.md", inboxes: "", notes: "Notes", template: "" }]));
  });
  await page.goto(BASE + "#/settings", { waitUntil: "networkidle0" });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".settings-tabs");

  let s = await state();
  assert.deepEqual(s.tabs, ["Vaults", "Look", "GitHub", "This device", "About"]);
  assert.equal(s.selected, "Vaults");
  assert.deepEqual(s.shown, ["settings-panel-vaults"]);
  assert.equal(s.tabbable, 1, "only the chosen tab is in the Tab order");
  assert(await page.$eval("#settings-panel-vaults", (p) => !!p.querySelector(".repo-card")), "Vaults holds the repos");
  await page.screenshot({ path: `${OUT}/vaults.png` });
  pass("Settings opens on Vaults, one panel at a time");

  await (await tab("Look")).click();
  s = await state();
  assert.equal(s.selected, "Look");
  assert.deepEqual(s.shown, ["settings-panel-look"]);
  assert(await page.$eval("#settings-panel-look", (p) => !!p.querySelector(".line-length-range") && p.textContent.includes("Note width") && p.textContent.includes("Fonts")), "Look holds width, line length and fonts");
  assert(await page.$eval("#settings-panel-device", (p) => !p.textContent.includes("Note width") && !!p.querySelector(".overview-setting")), "This device keeps the rest");
  pass("a click shows that tab's panel: Look holds note width, line length and fonts");

  await page.focus(".settings-tabs [aria-selected=true]");
  await page.keyboard.press("ArrowRight");
  s = await state();
  assert.equal(s.selected, "GitHub");
  assert.equal(s.focused, "GitHub");
  assert.deepEqual(s.shown, ["settings-panel-github"]);
  await page.keyboard.press("End");
  assert.equal((await state()).selected, "About");
  await page.keyboard.press("ArrowRight");
  assert.equal((await state()).selected, "Vaults", "round the end");
  await page.keyboard.press("ArrowLeft");
  assert.equal((await state()).selected, "About");
  await page.keyboard.press("Home");
  assert.equal((await state()).selected, "Vaults");
  pass("Left, Right, Home and End move between the tabs and show them");

  await page.goto(BASE + "#/settings?tab=device", { waitUntil: "networkidle0" });
  s = await state();
  assert.equal(s.selected, "This device");
  assert.deepEqual(s.shown, ["settings-panel-device"]);
  pass("#/settings?tab=device opens This device");

  // Discarding the drafts redraws the whole page: it stays on This device, not back on Vaults.
  await page.evaluate(() => localStorage.setItem("commonplace:draft:tabs-test:Notes/A.md", JSON.stringify({ text: "x" })));
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#settings-panel-device");
  await page.evaluate(() => [...document.querySelectorAll("#settings-panel-device .btn")].find((b) => b.textContent.includes("Discard all drafts")).click());
  await page.waitForSelector("dialog.modal[open]");
  await page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] .btn")].find((b) => b.textContent === "Discard all").click());
  await page.waitForFunction(() => document.querySelector("#settings-panel-device")?.textContent.includes("No unsaved drafts"));
  s = await state();
  assert.equal(s.selected, "This device");
  assert.deepEqual(s.shown, ["settings-panel-device"]);
  pass("a change that redraws Settings keeps its tab");

  for (const [name, scheme] of [["phone-light", "light"], ["phone-dark", "dark"]]) {
    await page.setViewport({ width: 375, height: 760, isMobile: true, hasTouch: true });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.goto(BASE + "#/settings?tab=about", { waitUntil: "networkidle0" });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ": no sideways scroll on the page");
    await (await tab("This device")).tap();
    s = await state();
    assert.equal(s.selected, "This device", name + ": a tap switches tabs");
    assert(await page.$eval('.settings-tabs [aria-selected=true]', (t) => { const r = t.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), name + ": the chosen tab is in view");
    await page.screenshot({ path: `${OUT}/${name}.png` });
  }
  pass("on a phone the tab row scrolls sideways, a tap switches, and the page doesn't");

  // Settings opens with its chosen tab in view, whole, and with the page at its top; also when a change redraws it, and on a computer.
  const inView = () => page.$eval(".settings-tabs [aria-selected=true]", (t) => { const r = t.getBoundingClientRect(), row = t.parentElement.getBoundingClientRect(); return { label: t.textContent.trim(), whole: r.left >= Math.max(0, row.left) && r.right <= Math.min(innerWidth, row.right), top: document.querySelector("#main").scrollTop }; });
  for (const width of [320, 390, 1280]) for (const [id, label] of [["about", "About"], ["device", "This device"], ["vaults", "Vaults"]]) {
    await page.setViewport({ width, height: 760, isMobile: width < 600, hasTouch: width < 600 });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: id === "about" ? "light" : "dark" }]);
    await page.goto(`${BASE}#/tabs-test`, { waitUntil: "networkidle0" });
    await page.goto(`${BASE}#/settings?tab=${id}`, { waitUntil: "networkidle0" });
    await page.waitForFunction((label) => document.querySelector(".settings-tabs [aria-selected=true]")?.textContent.trim() === label, {}, label);
    assert.deepEqual(await inView(), { label, whole: true, top: 0 }, `${width}px: opened on ${label}`);
    if (width === 390) await page.screenshot({ path: `${OUT}/opened-${id}.png` });
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".settings-tabs");
    assert.deepEqual(await inView(), { label, whole: true, top: 0 }, `${width}px: ${label} after a reload`);
  }
  // A change that redraws the page (discarding the drafts) leaves the tab in view too.
  await page.setViewport({ width: 320, height: 760, isMobile: true, hasTouch: true });
  await page.evaluate(() => localStorage.setItem("commonplace:draft:tabs-test:Notes/A.md", JSON.stringify({ text: "x" })));
  await page.goto(`${BASE}#/settings?tab=device`, { waitUntil: "networkidle0" }); await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector("#settings-panel-device");
  await page.evaluate(() => { document.querySelector(".settings-tabs").dataset.old = "1"; [...document.querySelectorAll("#settings-panel-device .btn")].find((b) => b.textContent.includes("Discard all drafts")).click(); });
  await page.waitForSelector("dialog.modal[open]");
  await page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] .btn")].find((b) => b.textContent === "Discard all").click());
  await page.waitForSelector(".settings-tabs:not([data-old])");
  assert.deepEqual(await inView(), { label: "This device", whole: true, top: 0 }, "after a redraw");
  pass("Settings opens with its chosen tab in view, on phones and a computer");

  // The chosen button of a row stands out from the row: in Settings, in New note, and Read/Edit above a note.
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "chosen-test", label: "Chosen test", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode("# Home\n\nText.\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  });
  // Each row in view: how many are chosen, and the contrast of the chosen one with its row and with its own text.
  const rows = (selector) => page.$$eval(selector, (all) => all.filter((x) => x.offsetParent).map((row) => {
    const light = (color) => {
      const [r, g, b] = color.match(/[\d.]+/g).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a, b) => { const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
    const on = [...row.querySelectorAll("button.on")], look = on[0] && getComputedStyle(on[0]);
    return {
      name: row.ariaLabel || row.className, on: on.length,
      row: look && contrast(look.backgroundColor, getComputedStyle(row).backgroundColor),
      words: look && contrast(look.color, look.backgroundColor),
    };
  }));
  for (const scheme of ["light", "dark"]) for (const [size, width, height] of [["desktop", 1280, 800], ["phone", 375, 760]]) {
    const where = `${size}-${scheme}`, phone = size === "phone";
    const visible = async (selector) => {
      const all = await rows(selector);
      assert(all.length, `${where}: ${selector} is there`);
      for (const x of all) {
        assert.equal(x.on, 1, `${where}, ${x.name}: one is chosen`);
        assert(x.row >= (scheme === "dark" ? 2 : 1.1), `${where}, ${x.name}: the chosen one stands out from its row (${x.row.toFixed(2)})`);
        assert(x.words >= 4.5, `${where}, ${x.name}: its text is readable (${x.words.toFixed(2)})`);
      }
    };
    const choose = async (button) => { if (phone) await button.tap(); else { await button.focus(); await page.keyboard.press("Enter"); } };
    await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.goto(BASE + "#/settings?tab=look", { waitUntil: "networkidle0" });
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector("#settings-panel-look .seg button.on");
    await visible("#settings-panel-look .seg");
    const other = await page.$("#settings-panel-look .note-width-pick button:not(.on)");
    const label = await other.evaluate((b) => b.textContent.trim());
    await choose(other);
    await page.waitForFunction((label) => document.querySelector("#settings-panel-look .note-width-pick button.on")?.textContent.trim() === label, {}, label);
    await visible("#settings-panel-look .seg");
    await page.screenshot({ path: `${OUT}/chosen-settings-${where}.png` });

    await page.goto(BASE + "#/chosen-test/Home.md", { waitUntil: "networkidle0" });
    await page.waitForSelector("#mode button.on");
    await visible("#mode");
    await choose((await page.$$("#mode button"))[1]);
    await page.waitForFunction(() => document.querySelectorAll("#mode button")[1].classList.contains("on"));
    await visible("#mode");
    await page.screenshot({ path: `${OUT}/chosen-mode-${where}.png` });
    await page.$eval("#new-btn", (b) => b.click()); // in the More menu
    await page.waitForSelector("dialog.modal[open] .choice");
    await visible("dialog.modal[open] .choice");
    await choose((await page.$$("dialog.modal[open] .choice button"))[1]);
    await page.waitForFunction(() => document.querySelectorAll("dialog.modal[open] .choice button")[1].classList.contains("on"));
    await visible("dialog.modal[open] .choice");
    await page.screenshot({ path: `${OUT}/chosen-new-${where}.png` });
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector("dialog.modal[open]"));
  }
  pass("the chosen button stands out in Settings, Read/Edit and New note, light and dark, desktop and phone");

  assert.deepEqual(errors, [], "no page errors");
  assert.deepEqual(remote, [], "no GitHub requests");
  pass("no page errors and no GitHub requests");
} finally {
  await browser.close();
}
