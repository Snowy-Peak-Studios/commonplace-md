// Fictional local notes; the decoration must not cover the scrollable files or account row.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8843/";
const OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const errors = [], remote = [];
page.on("pageerror", e => errors.push(e.message));
await page.setRequestInterception(true);
page.on("request", r => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
try {
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "sky", label: "Mountain notes", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "", vault: false };
    await new LocalSource().create(repo, { seed: Array.from({ length: 80 }, (_, i) => ({ path: i ? `Page ${String(i).padStart(2, "0")}.md` : "Home.md", bytes: new TextEncoder().encode(i ? "# Page\nA note." : "# Mountain notes\nThe quiet strip sits below the files, above the account controls.") })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.goto(BASE + "#/sky/Home.md");
  await page.waitForSelector("#tree .file");
  await page.waitForSelector(".preview h1");
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
      await page.setViewport({ width, height });
      if (width < 600 && !await page.$eval("body", el => el.classList.contains("side-open"))) { await page.keyboard.down("Control"); await page.keyboard.press("k"); await page.keyboard.up("Control"); }
      await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().left >= -1);
      const geometry = await page.evaluate(() => {
        const sky = document.querySelector(".side-sky"), scroll = document.querySelector(".side-scroll"), foot = document.querySelector(".side-foot");
        const a = sky.getBoundingClientRect(), b = scroll.getBoundingClientRect(), c = foot.getBoundingClientRect();
        scroll.scrollTop = scroll.scrollHeight;
        return { height: a.height, width: a.width, clear: a.top >= b.bottom - 1 && a.bottom <= c.top + 1, image: getComputedStyle(sky).backgroundImage, size: getComputedStyle(sky).backgroundSize, rendering: getComputedStyle(sky).imageRendering, decorative: sky.getAttribute("aria-hidden"), scrolled: scroll.scrollTop > 0, lastVisible: scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1, overflow: document.documentElement.scrollWidth > innerWidth };
      });
      assert.equal(geometry.height, 64); assert.equal(geometry.clear, true);
      assert.ok(geometry.image.includes(`night-strip-${scheme}.png`));
      assert.equal(geometry.size, "280px 64px"); assert.equal(geometry.rendering, "pixelated");
      assert.equal(geometry.decorative, "true"); assert.equal(geometry.scrolled, true); assert.equal(geometry.lastVisible, true); assert.equal(geometry.overflow, false);
      await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
      console.log(`PASS ${name} ${scheme}: sharp strip, clear controls and files, scrolling`);
    }
  }
  await page.setViewport({ width: 1280, height: 900 });
  await page.evaluate(() => document.documentElement.style.setProperty("--side-w", "420px"));
  assert.equal(await page.$eval(".side-sky", el => el.getBoundingClientRect().width), 419);
  assert.equal(await page.$eval(".side-sky", el => getComputedStyle(el).backgroundSize), "280px 64px");
  await page.setViewport({ width: 390, height: 400 });
  assert.equal(await page.$eval(".side-sky", el => getComputedStyle(el).display), "none");
  console.log("PASS wider sidebar tiles at integer scale; short screens preserve space for files");
  await page.evaluate(async () => { const registration = await navigator.serviceWorker.ready; await registration.update(); });
  await page.waitForFunction(async () => {
    const keys = await caches.keys();
    for (const key of keys) { const cache = await caches.open(key); if (await cache.match(new URL("icons/night-strip-light.png", location.href).href) && await cache.match(new URL("icons/night-strip-dark.png", location.href).href)) return true; }
    return false;
  });
  await page.setOfflineMode(true);
  assert.equal(await page.evaluate(async () => (await fetch("icons/night-strip-dark.png")).ok), true);
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS both strips cached; artwork loads offline; no page errors or remote requests");
} finally { await browser.close(); }
