// The first page opens with the cabin: sharp, still, with the app's name, and the two choices in view; also offline. Nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8851/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("request", (r) => { if (r.url().startsWith("https://")) remote.push(r.url()); });
const look = () => page.evaluate(() => {
  const h1 = document.querySelector(".welcome h1"), img = h1.querySelector("img"), a = h1.getBoundingClientRect(), b = img.getBoundingClientRect(), s = getComputedStyle(img);
  const main = document.querySelector("#main");
  return { loaded: img.naturalWidth, width: b.width, height: b.height, rendering: s.imageRendering, still: s.animationName === "none", name: img.alt, left: b.left - a.left, seen: a.width,
    inside: a.left >= 0 && a.right <= innerWidth, wide: Math.max(document.documentElement.scrollWidth - innerWidth, main.scrollWidth - main.clientWidth),
    choices: [...document.querySelectorAll(".welcome-choices .btn.primary")].map((x) => Math.round(x.getBoundingClientRect().bottom)) };
});
try {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.waitForSelector(".welcome-choices");
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [size, width, height, times] of [["desktop", 1280, 800, 2], ["small-desktop", 1280, 640, 2], ["tablet", 768, 1024, 2], ["phone", 390, 844, 1], ["small-phone", 320, 640, 1], ["phone-sideways", 844, 390, 1]]) {
      const phone = width < 600 || height < 500;
      await page.setViewport({ width, height, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 3 : 1 });
      const a = await look(), say = `${size}, ${scheme}: ${JSON.stringify(a)}`;
      assert.equal(a.loaded, 384, say); assert.equal(a.width, 384 * times, say); assert.equal(a.height, 108 * times, say);
      assert.equal(a.rendering, "pixelated", say); assert.equal(a.still, true, say); assert.equal(a.name, "Commonplace.md", say);
      assert.equal(a.left, 0, say); assert.ok(a.seen >= 200 * times, `the whole name shows; ${say}`);
      assert.equal(a.inside, true, say); assert.ok(a.wide <= 0, `no sideways scroll; ${say}`);
      assert.ok(size === "phone-sideways" || a.choices[0] < height, `the first choice's button is in view; ${say}`);
      if (size === "desktop") assert.ok(a.choices.every((y) => y < height), `both choices are in view; ${say}`);
      await page.screenshot({ path: `${OUT}/${size}-${scheme}.png` });
    }
  }
  console.log("PASS the cabin is sharp and still, with the name and the choices in view, at six sizes, light and dark");

  // An invited person's page is narrower: the whole cabin fits at its own size.
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE + "#/join?owner=ann-example&repo=shared-notes&branch=main&label=Shared%20notes"); await page.waitForSelector("#welcome-github:not([hidden])");
  const invited = await look(); assert.equal(invited.width, 384); assert.equal(invited.seen, 384); assert.equal(invited.loaded, 384); await page.screenshot({ path: `${OUT}/invited.png` });
  await page.evaluate(() => localStorage.clear()); await page.goto(BASE); await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".welcome-choices");

  // With no connection: from the offline copy.
  await page.setViewport({ width: 1280, height: 800 });
  await page.waitForFunction(async () => { for (const key of await caches.keys()) if (await (await caches.open(key)).match(new URL("icons/cabin.png", location.href).href)) return !!navigator.serviceWorker.controller || (await navigator.serviceWorker.ready, true); return false; }, { timeout: 30000 });
  await page.reload({ waitUntil: "networkidle0" });
  await page.setCacheEnabled(false); await page.setOfflineMode(true); await page.reload(); await page.waitForSelector(".welcome-art img");
  await page.waitForFunction(() => document.querySelector(".welcome-art img").complete);
  assert.equal((await look()).loaded, 384, "offline");
  assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true);
  await page.setOfflineMode(false);

  console.log("PASS the cabin shows offline");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} catch (e) { console.log("Page errors:", errors); await page.screenshot({ path: `${OUT}/failure.png` }); throw e; } finally { await browser.close(); }
