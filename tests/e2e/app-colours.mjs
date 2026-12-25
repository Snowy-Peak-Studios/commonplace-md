// The colour scheme of the whole app (Settings › Look): every visible text of real pages against what is behind it, in
// each scheme; the choice kept, on before the first paint, per person, in another tab; diagrams, paper and the PDF copy.
// The example vault in the browser; nothing remote is contacted.
// Usage: BASE=http://127.0.0.1:<port>/ node app-colours.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { APP_COLOURS } from "../../src/app-colours.js";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [], remote = [], failed = [];
const check = (name, test) => { try { test(); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 25).join(" ")}`); return; } console.log(`PASS ${name}`); };
const settle = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const root = new URL("../../example-vault/", import.meta.url);
const files = fs.readdirSync(root, { recursive: true }).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.(md|csv|base)$/.test(f)).map((path) => [path, fs.readFileSync(new URL(encodeURI(path), root), "utf8")]);
const NOTE = "# Colours\n\nWords, a [[Home]] link, `code`, ==marked== and a #tag.\n\n" + ["note", "tip", "success", "warning", "danger", "quote"].map((k) => `> [!${k}] A ${k}\n> Its text.\n`).join("\n")
  + "\n```js\nconst name = \"world\"; // a comment\n```\n\n```mermaid\ngraph LR\n  A[One] --> B[Two]\n```\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n- [ ] Open\n- [x] Done\n";
files.push(["Colours.md", NOTE]);

async function open(width, height, device) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), phone = width < 700;
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    remote.push(r.url()); return r.abort();
  });
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: device }, { name: "prefers-reduced-motion", value: "reduce" }]);
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (list) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js"), repo = { id: "look", label: "Look", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", inbox: "Notes/Inbox.md", vault: true };
    await new LocalSource().create(repo, { seed: list.map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/look/Colours.md");
  }, files);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".mermaid-diagram.drawn");
  return page;
}
const go = async (page, to, ready) => { await page.evaluate((h) => { location.hash = h; }, to); await page.waitForSelector(ready); await settle(500); };
const put = (page, id) => page.evaluate(async (id) => { const m = await import("./src/app-colours.js"); m.keepAppColours("", id); m.applyAppColours(id); }, id);

/** Every visible text under 4.5:1 (3:1 when large), with what is really behind it: backgrounds and opacity laid over each other. */
const faint = (page) => page.evaluate(() => {
  const read = (c) => { const n = (c.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number); if (c.startsWith("color(srgb")) for (const i of [0, 1, 2]) n[i] *= 255; return [n[0], n[1], n[2], n[3] ?? 1]; };
  const over = (t, u) => [0, 1, 2].map((i) => t[i] * t[3] + u[i] * (1 - t[3]));
  const lum = (c) => { const f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const low = new Map(); let seen = 0;
  const top = document.querySelector("dialog[open]") || document.body;
  const walk = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement;
    if (!walk.currentNode.data.trim() || el.closest("svg, script, style, option, [disabled], [aria-disabled=true]") || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    const s = getComputedStyle(el), chain = []; let opacity = 1;
    for (let e = el; e; e = e.parentElement) { const c = getComputedStyle(e); chain.push(read(c.backgroundColor)); opacity *= Number(c.opacity); }
    const back = chain.reverse().reduce((u, t) => over(t, u), [255, 255, 255]), ink = read(s.color); ink[3] *= opacity;
    const [hi, lo] = [lum(over(ink, back)), lum(back)].sort((a, b) => b - a), ratio = (hi + 0.05) / (lo + 0.05), size = parseFloat(s.fontSize);
    seen++;
    if (ratio < (size >= 24 || (size >= 18.6 && Number(s.fontWeight) >= 700) ? 3 : 4.5)) low.set(`${el.tagName.toLowerCase()}.${el.className} "${walk.currentNode.data.trim().slice(0, 24)}" ${ratio.toFixed(2)}`, 1);
  }
  return { seen, low: [...low.keys()] };
});

const PAGES = [["note", "#/look/Colours.md", ".mermaid-diagram.drawn"], ["home", "#/look/Home.md", ".preview h1"], ["tasks", `#/look/${encodeURIComponent("Set up tasks.md")}`, ".preview h1"], ["board", `#/look/Boards/${encodeURIComponent("Task Board.md")}`, ".preview h1"],
  ["task", `#/look/Tasks/${encodeURIComponent("Get set up.md")}`, ".preview h1, .task-form"], ["blocks", `#/look/${encodeURIComponent("How To")}/${encodeURIComponent("Markdown and blocks.md")}`, ".preview h1"], ["settings", "#/settings", "#app-colours, .settings-page"]];
const audit = async (width, height, name, device, list) => {
  const page = await open(width, height, device);
  for (const [what, to, ready] of PAGES) {
    await go(page, to, ready);
    if (what === "settings") { await page.evaluate(() => [...document.querySelectorAll(".settings-tabs [role=tab]")].find((t) => t.textContent.includes("Look")).click()); await settle(); }
    for (const id of list) {
      await put(page, id); if (what === "settings") await page.$eval("#app-colours", (e, id) => { e.value = id; }, id);
      await settle(250);
      const { seen, low } = await faint(page);
      check(`${name}, ${id}${id === "app" ? ` (${device})` : ""}, ${what}: ${seen} texts read`, () => { assert.ok(seen > 8); assert.deepEqual(low.slice(0, 12), []); });
      if (what !== "settings" || id === "nord") await page.screenshot({ path: `${OUT}/${what}-${id}-${name}${id === "app" ? `-${device}` : ""}.png` });
    }
  }
  return page;
};

const ids = APP_COLOURS.map((s) => s.id), shot = ["nord", "solarized-light"];
const uses = async () => {
  const page = await open(1280, 900, "light");
  const look = () => page.evaluate(() => { const c = (s, p) => getComputedStyle(document.querySelector(s))[p]; return { bg: c("body", "backgroundColor"), side: c("#side", "backgroundColor"), sky: c(".side-sky", "backgroundImage"), bar: document.querySelector("meta[name=theme-color]").content, id: document.documentElement.dataset.appColours, form: c("html", "colorScheme") }; });
  const own = await look(), drawing = () => page.$eval(".mermaid-diagram", (e) => e.innerHTML.match(/\.node rect[^}]*fill:([^;]+)/)?.[1]);
  const lightDrawing = await drawing();
  await page.evaluate(() => document.documentElement.style.setProperty("--muted", "#a0a0a0")); const spoiled = await faint(page);
  await page.evaluate(() => document.documentElement.style.removeProperty("--muted")); const mended = await faint(page);
  check("the measure finds a faint colour", () => { assert.ok(spoiled.low.length > 2); assert.deepEqual(mended.low, []); });
  check("nothing chosen: the app's own colours", () => { assert.equal(own.id, undefined); assert.equal(own.bg, "rgb(255, 255, 255)"); assert.match(own.sky, /night-strip-light/); });
  await go(page, "#/settings", ".settings-tabs");
  await page.evaluate(() => [...document.querySelectorAll(".settings-tabs [role=tab]")].find((t) => t.textContent.includes("Look")).click());
  await page.focus("#app-colours"); await page.keyboard.type("Nord"); await page.keyboard.press("Enter"); await settle();
  const nord = await look();
  check("picked with the keyboard, a dark scheme colours the page at once on a light device", () => { assert.equal(nord.id, "nord"); assert.equal(nord.bg, "rgb(46, 52, 64)"); assert.equal(nord.side, "rgb(41, 46, 57)"); assert.match(nord.sky, /icons\/night-strip-dark\.png/); assert.equal(nord.bar, "#292e39"); assert.equal(nord.form, "dark"); });
  await go(page, "#/look/Colours.md", ".mermaid-diagram.drawn");
  const darkDrawing = await drawing();
  check("diagrams are drawn for a dark page", () => { assert.ok(lightDrawing && darkDrawing); assert.notEqual(darkDrawing, lightDrawing); });
  const code = (sel) => page.$eval(sel, (e) => [getComputedStyle(e).color, getComputedStyle(e.closest("pre")).backgroundColor]);
  const nordCode = await code(".preview .code-keyword");
  await page.evaluate(async () => { (await import("./src/code-colours.js")).applyCodeColours(document.documentElement, "monokai"); });
  const monokai = await code(".preview .code-keyword");
  check("the scheme brings its code colours, and Code colours still decides", () => { assert.equal(nordCode[1], "rgb(55, 62, 76)"); assert.deepEqual(monokai, ["rgb(250, 79, 141)", "rgb(39, 40, 34)"]); });
  await page.evaluate(async () => { (await import("./src/code-colours.js")).applyCodeColours(document.documentElement, "app"); });
  await page.click("#mode button:nth-child(2)"); await page.waitForSelector(".cm-content", { visible: true }); await settle(500);
  const edit = await faint(page);
  check(`Edit reads in the scheme (${edit.seen} texts)`, () => assert.deepEqual(edit.low, []));
  await page.screenshot({ path: `${OUT}/edit-nord-desktop.png` });
  await page.click("#mode button:nth-child(1)"); await settle();
  await page.click("#side-new"); await page.waitForSelector("dialog[open]"); await settle();
  const dialog = await faint(page);
  check(`a dialog reads in the scheme (${dialog.seen} texts)`, () => assert.deepEqual(dialog.low, []));
  await page.screenshot({ path: `${OUT}/dialog-nord-desktop.png` }); await page.keyboard.press("Escape");

  await page.emulateMediaType("print"); await settle();
  const paper = await page.evaluate(() => { const v = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); return [v("--bg"), v("--text"), v("--syn-keyword"), v("--warn"), v("--callout-filter"), getComputedStyle(document.documentElement).colorScheme]; });
  await page.emulateMediaType(null);
  check("paper keeps the app's light colours", () => assert.deepEqual(paper, ["white", "#161616", "#7a3ec2", "#533b00", "none", "light"]));
  const copy = await page.evaluate(() => { const e = document.body.appendChild(document.createElement("div")); e.className = "pdf-copy"; e.innerHTML = '<div class="callout"><div class="callout-title"><span class="callout-text">T</span></div></div><div class="preview"><pre>x</pre></div>'; const c = (s) => getComputedStyle(e.querySelector(s)); const out = [getComputedStyle(e).backgroundColor, c(".callout-text").color, c("pre").backgroundColor, c(".callout-title").filter]; e.remove(); return out; });
  check("the PDF copy is light too", () => assert.deepEqual(copy, ["rgb(255, 255, 255)", "rgb(22, 22, 22)", "rgb(245, 245, 245)", "none"]));

  // The first paint: a page whose app never loads still has the scheme.
  const cold = await page.browserContext().newPage();
  await cold.setBypassServiceWorker(true); await cold.setRequestInterception(true);
  cold.on("request", (r) => (r.url().endsWith("src/app.js") ? r.abort() : r.continue()));
  await cold.goto(BASE, { waitUntil: "load" });
  const first = await cold.evaluate(() => getComputedStyle(document.body).backgroundColor); await cold.close();
  check("after a reload the scheme is on before the app has loaded", () => assert.equal(first, "rgb(46, 52, 64)"));

  await go(page, "#/settings", "#app-colours");
  const other = await page.browserContext().newPage(); await other.setBypassServiceWorker(true); await other.goto(`${BASE}#/settings`, { waitUntil: "networkidle0" });
  await put(other, "paper"); await settle(500);
  const followed = await look(), named = await page.$eval("#app-colours", (e) => e.value);
  check("a choice in another tab changes this one", () => { assert.equal(followed.id, "paper"); assert.equal(named, "paper"); assert.equal(followed.bg, "rgb(250, 247, 240)"); });
  await other.evaluate(() => localStorage.setItem("commonplace:user", JSON.stringify({ login: "ann-example" }))); await settle(500);
  const ann = await look(); await other.evaluate(() => localStorage.removeItem("commonplace:user")); await settle(500); const back = await look(); await other.close();
  check("someone else signed in here has their own", () => { assert.equal(ann.id, undefined); assert.equal(ann.bar, "#ffffff"); assert.equal(back.id, "paper"); });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]); await settle(400);
  const night = await look();
  check("a light scheme stays light on a dark device", () => { assert.equal(night.bg, "rgb(250, 247, 240)"); assert.match(night.sky, /night-strip-light/); });
};
await Promise.all([audit(1280, 900, "desktop", "light", ids), audit(1280, 900, "desktop", "dark", ["app"]), audit(390, 844, "phone", "light", shot), uses()]);
check("no page errors, nothing remote", () => { assert.deepEqual(errors, []); assert.deepEqual(remote, []); });
await browser.close();
if (failed.length) { console.log(`${failed.length} failed`); process.exit(1); }
