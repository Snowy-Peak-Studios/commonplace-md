// Real local note navigation, with a controllable read delay and no remote requests.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8844/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.on("pageerror", e => errors.push(e.message));
await page.setRequestInterception(true);
page.on("request", r => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
const open = async path => { await page.goto(BASE + "#/cabin/" + path); await page.waitForSelector(".preview h1"); };
try {
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "cabin", label: "Mountain notes", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "", vault: false };
    await new LocalSource().create(repo, { seed: ["Home", "Slow", "Fast"].map(name => ({ path: name + ".md", bytes: new TextEncoder().encode(`# ${name}\nThe note is ready.`) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  });
  await page.reload({ waitUntil: "networkidle0" }); await open("Home.md");
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    const original = LocalSource.prototype.readText;
    LocalSource.prototype.readText = async function(repo, path, ...args) {
      if (path === "Slow.md" && window.holdSlow) await new Promise(resolve => { window.releaseSlow = resolve; });
      if (path === "Fast.md") await new Promise(resolve => setTimeout(resolve, 60));
      return original.call(this, repo, path, ...args);
    };
  });
  for (const scheme of ["light", "dark"]) for (const motion of ["no-preference", "reduce"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }, { name: "prefers-reduced-motion", value: motion }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
      await page.setViewport({ width, height }); await open("Home.md");
      await page.evaluate(() => { window.holdSlow = true; window.releaseSlow = null; location.hash = "#/cabin/Slow.md"; });
      await page.waitForSelector(".skeleton");
      assert.equal(await page.$eval(".skeleton", el => getComputedStyle(el).opacity), "0");
      await page.waitForFunction(() => getComputedStyle(document.querySelector(".skeleton")).opacity === "1");
      const a = await page.$eval(".loading-cabin", el => ({ position: getComputedStyle(el).backgroundPosition, animation: getComputedStyle(el).animationName, image: getComputedStyle(el).backgroundImage, width: el.clientWidth, height: el.clientHeight, rendering: getComputedStyle(el).imageRendering }));
      assert.ok(a.image.includes(`chimney-smoke-${scheme}.png`)); assert.equal(a.width, 96); assert.equal(a.height, 92); assert.equal(a.rendering, "pixelated");
      assert.equal(await page.$eval(".skeleton", el => el.getAttribute("role")), "status");
      assert.match(await page.$eval(".skeleton", el => el.textContent), /Loading/);
      await new Promise(resolve => setTimeout(resolve, 600));
      const b = await page.$eval(".loading-cabin", el => getComputedStyle(el).backgroundPosition);
      if (motion === "reduce") { assert.equal(a.animation, "none"); assert.equal(a.position, "0px 0px"); assert.equal(b, a.position); }
      else { assert.equal(a.animation, "chimney-smoke"); assert.notEqual(a.position, b); }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await page.screenshot({ path: `${OUT}/${name}-${scheme}-${motion}.png` });
      await page.waitForFunction(() => typeof window.releaseSlow === "function");
      await page.evaluate(() => { window.holdSlow = false; window.releaseSlow(); });
      await page.waitForSelector(".preview h1"); assert.equal(await page.$(".skeleton"), null);
      console.log(`PASS ${name} ${scheme} ${motion}: delayed accessible loader, sprite behavior, cleanup`);
    }
  }
  await open("Home.md");
  await page.evaluate(() => {
    window.flash = false; window.watchLoading = true;
    const sample = () => { const el = document.querySelector(".skeleton"); if (el && getComputedStyle(el).opacity !== "0") window.flash = true; if (window.watchLoading) requestAnimationFrame(sample); };
    requestAnimationFrame(sample); location.hash = "#/cabin/Fast.md";
  });
  await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent === "Fast");
  assert.equal(await page.evaluate(() => { window.watchLoading = false; return window.flash; }), false);
  console.log("PASS quick note read never flashes the cabin");
  await open("Home.md");
  await page.evaluate(() => { window.holdSlow = true; window.releaseSlow = null; location.hash = "#/cabin/Slow.md"; });
  await page.waitForSelector(".skeleton"); await page.waitForFunction(() => typeof window.releaseSlow === "function");
  await open("Home.md");
  await page.evaluate(() => { window.holdSlow = false; window.releaseSlow(); });
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(await page.$(".skeleton"), null); assert.equal(await page.$eval(".preview h1", el => el.textContent), "Home");
  console.log("PASS leaving a slow read cancels the visible loader without replacing the new page");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.waitForFunction(async () => { for (const key of await caches.keys()) { const cache = await caches.open(key); if (await cache.match(new URL("icons/chimney-smoke-light.png", location.href).href) && await cache.match(new URL("icons/chimney-smoke-dark.png", location.href).href)) return true; } return false; });
  await page.setOfflineMode(true);
  for (const scheme of ["light", "dark"]) assert.equal(await page.evaluate(async scheme => (await fetch(`icons/chimney-smoke-${scheme}.png`)).ok, scheme), true);
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS both sprite sheets load offline; no page errors or remote requests");
} finally { await browser.close(); }
