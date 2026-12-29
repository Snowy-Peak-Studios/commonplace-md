// A person's own picture under the file list and while a note loads (Settings › Look › Art): picked, kept for that person
// on this device, still there after a reload, and taken away by Back to the app's art. Fictional notes, no token.
// Usage: BASE=http://127.0.0.1:<port>/ node own-art.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const icon = (name) => new URL(`../../icons/${name}`, import.meta.url);
const STRIP = `${OUT}/my strip.png`, LOADING = `${OUT}/my tree.png`, BAD = `${OUT}/notes.png`;
fs.writeFileSync(STRIP, Buffer.concat([fs.readFileSync(icon("banners/general-forest-light.png")), Buffer.from("SECRET PLACE")])); // hidden data after the picture
fs.writeFileSync(BAD, "not a picture");
const errors = [], browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const holds = async (check) => {
  for (const end = Date.now() + 10000; ; await new Promise((r) => setTimeout(r, 50))) {
    try { return await check(); } catch (e) { if (Date.now() > end) throw e; }
  }
};
/** What the strip and a loading picture look like now. */
const look = () => page.evaluate(() => {
  const css = (e) => { const s = getComputedStyle(e); return { image: s.backgroundImage, shown: s.display !== "none", sharp: s.imageRendering === "pixelated", moves: s.animationName, w: s.width, h: s.height }; };
  const at = document.body.appendChild(Object.assign(document.createElement("div"), { className: "loading-cabin" }));
  const out = { strip: css(document.querySelector(".side-sky")), loading: css(at) };
  at.remove();
  return out;
});
const pressed = (key) => page.$eval(`.art-${key}-pick [aria-pressed=true]`, (b) => b.dataset.value);
const own = (s) => /^url\("blob:/.test(s.image);
const settings = async (login) => {
  await page.evaluate((login) => { if (login == null) localStorage.removeItem("commonplace:user"); else localStorage.setItem("commonplace:user", JSON.stringify({ login })); }, login);
  await page.goto("about:blank");
  await page.goto(BASE + "#/settings?tab=look", { waitUntil: "networkidle0" });
  await page.waitForSelector(".art-strip-pick");
};
/** Presses a button that opens the file picker, and gives it a file. */
const pick = async (selector, file) => {
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 10000 }), page.click(selector)]);
  await chooser.accept([file]);
};
const press = async (text, within = "") => {
  await page.waitForFunction((t, w) => [...document.querySelectorAll(`${w} button`)].some((b) => b.innerText.trim() === t), {}, text, within);
  await page.evaluate((t, w) => [...document.querySelectorAll(`${w} button`)].find((b) => b.innerText.trim() === t).click(), text, within);
};
const reset = async (answer) => { await page.click(".art-reset"); await press(answer, "dialog[open]"); await page.waitForFunction(() => !document.querySelector("dialog[open]")); };
try {
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.stack));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:", "about:"].includes(u.protocol)) return r.continue();
    if (r.method() !== "GET") errors.push("A write: " + r.url());
    return r.abort("internetdisconnected");
  });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "garden", label: "Garden", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: new TextEncoder().encode("# Garden\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:repo", JSON.stringify("garden"));
  });

  const tree = await page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 24, height: 24 }), d = c.getContext("2d");
    for (const [colour, x, y, w, hh] of [["#7a4b2a", 10, 18, 4, 6], ["#2f7d4f", 4, 12, 16, 6], ["#3f9d63", 7, 6, 10, 6], ["#ffd166", 11, 2, 2, 4]]) { d.fillStyle = colour; d.fillRect(x, y, w, hh); }
    return c.toDataURL("image/png").split(",")[1];
  });
  fs.writeFileSync(LOADING, Buffer.from(tree, "base64"));

  await settings("ann-example");
  const before = await look();
  assert.ok(!own(before.strip) && !own(before.loading) && before.loading.moves === "chimney-smoke");
  assert.equal(await page.$eval(".art-reset", (b) => b.hidden), true, "nothing to go back from");
  await pick(".art-strip-pick [data-value=own]", BAD);
  await page.waitForFunction(() => /can't read that file as a picture/.test(document.querySelector("#toast")?.textContent));
  assert.equal(await pressed("strip"), "show", "a bad file changes nothing");
  await pick(".art-strip-pick [data-value=own]", STRIP);
  await holds(async () => { assert.equal(await pressed("strip"), "own"); assert.ok(own((await look()).strip)); });
  await pick(".art-loading-pick [data-value=own]", LOADING);
  await holds(async () => { const l = (await look()).loading; assert.ok(own(l) && l.moves === "none" && l.sharp && l.w === "144px" && l.h === "144px", JSON.stringify(l)); });
  const kept = await page.evaluate(async () => {
    const { ownPicture } = await import("./src/own-art.js");
    const p = await ownPicture("ANN-example", "strip");
    return { type: p.blob.type, text: await p.blob.text() };
  });
  assert.ok(/^image\//.test(kept.type) && !kept.text.includes("SECRET PLACE"), "only the picture itself is kept");
  console.log("PASS a picked picture shows under the file list and while a note loads; a file that isn't one is refused");

  await settings("ann-example");
  await holds(async () => { const l = await look(); assert.ok(own(l.strip) && own(l.loading)); });
  for (const [name, width, height] of [["desktop", 1280, 900], ["tablet", 820, 1000], ["phone", 390, 844]]) for (const scheme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.$eval(".art-setting", (e) => e.scrollIntoView({ block: "center" }));
    await holds(async () => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".art-setting *")].every((e) => e.getBoundingClientRect().right <= innerWidth)), `${name} fits`);
      const l = await look();
      assert.ok(own(l.strip) && l.strip.h === "64px" && own(l.loading) && l.loading.w === "144px", JSON.stringify(l));
      assert.ok(await page.$$eval(".art-own img", (all) => all.length === 2 && all.every((i) => i.naturalWidth > 0)), "both show in Settings");
    });
    await page.screenshot({ path: `${OUT}/settings-${name}-${scheme}.png` });
    if (width < 1280) continue;
    await page.evaluate(() => { const m = document.querySelector("#main"); m.dataset.was = "1"; m.replaceChildren(Object.assign(document.createElement("div"), { className: "skeleton", innerHTML: '<div class="loading-cabin"></div><span class="loading-label">Loading…</span>' })); });
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${OUT}/loading-${name}-${scheme}.png` });
    await settings("ann-example");
  }
  await page.setViewport({ width: 1280, height: 900 });
  console.log("PASS both stay after a reload and fit at three sizes, light and dark");

  await settings("bob-example");
  await holds(async () => { const l = await look(); assert.ok(!own(l.strip) && !own(l.loading)); assert.equal(await pressed("strip"), "show"); });
  await page.click(".art-strip-pick [data-value=hide]");
  await pick(".art-loading-pick [data-value=own]", STRIP);
  await holds(async () => assert.equal(await pressed("loading"), "own"));
  await holds(async () => assert.equal(await page.$eval(".art-reset", (b) => b.hidden), false));
  await reset("Cancel");
  assert.equal(await pressed("loading"), "own", "Cancel changes nothing");
  await reset("Remove my pictures");
  await holds(async () => { const l = await look(); assert.ok(!own(l.loading) && l.strip.shown); assert.equal(await pressed("loading"), "cabin"); assert.equal(await page.$eval(".art-reset", (b) => b.hidden), true); });
  await settings("ann-example");
  await holds(async () => { const l = await look(); assert.ok(own(l.strip) && own(l.loading), "Bob's choices and reset change nothing for Ann"); });
  console.log("PASS another person here has their own choices, and their reset changes nobody else's");

  await page.click(".art-strip-pick [data-value=show]");
  await holds(async () => assert.ok(!own((await look()).strip)));
  await page.click(".art-strip-pick [data-value=own]"); // kept, so no picker
  await holds(async () => assert.ok(own((await look()).strip)));
  await page.evaluate(async () => { const { forgetPicture } = await import("./src/own-art.js"); await forgetPicture("ann-example", "strip"); });
  await settings("ann-example");
  await holds(async () => { const l = await look(); assert.ok(l.strip.shown && l.strip.image === before.strip.image, "with the picture gone, the app's own shows"); assert.match(await page.$eval(".art-own button", (b) => b.textContent), /Pick a picture/); });
  await reset("Remove my pictures");
  await holds(async () => assert.equal(await page.evaluate(() => document.activeElement.dataset.value), "show", "the focus stays in the art choices"));
  await holds(async () => { const l = await look(); assert.deepEqual([l.strip.image, l.loading.image, l.loading.moves], [before.strip.image, before.loading.image, "chimney-smoke"]); });
  assert.equal(await page.evaluate(async () => (await import("./src/own-art.js")).ownPicture("ann-example", "loading")), null, "the picture is gone from this browser");
  await pick(".art-strip-pick [data-value=own]", STRIP);
  await holds(async () => assert.ok(own((await look()).strip)));
  await page.click(".art-strip-pick [data-value=show]");
  await page.evaluate(() => { document.querySelector(".art-strip-pick [data-value=own]").click(); document.querySelector(".art-strip-pick [data-value=hide]").click(); });
  await new Promise((r) => setTimeout(r, 300));
  assert.deepEqual([await pressed("strip"), await page.$eval(".art-own", (e) => e.hidden), (await look()).strip.shown], ["hide", true, false], "the last of two quick choices counts");
  await page.click(".art-strip-pick [data-value=own]");
  await page.goto("about:blank");
  const early = await page.evaluateOnNewDocument(() => { new MutationObserver((_, o) => { if (document.body) { window.__early = document.documentElement.className; o.disconnect(); } }).observe(document, { childList: true, subtree: true }); });
  await page.goto(BASE + "#/settings?tab=github", { waitUntil: "networkidle0" });
  assert.match(await page.evaluate(() => window.__early), /art-strip-own/, "chosen before the page is drawn, so the night sky doesn't flash");
  await page.removeScriptToEvaluateOnNewDocument(early.identifier);
  // A browser that refuses to delete the picture still disconnects, and says what stayed.
  await page.evaluate(() => { localStorage.setItem("commonplace:token", '"made-up"'); const was = IDBObjectStore.prototype.delete; IDBObjectStore.prototype.delete = () => { throw new Error("refused"); }; window.__allow = () => { IDBObjectStore.prototype.delete = was; }; });
  await press("Disconnect");
  await press("Disconnect", "dialog[open]");
  await page.waitForFunction(() => /couldn't remove your own pictures/.test(document.querySelector("#toast")?.textContent));
  assert.deepEqual(await page.evaluate(() => [localStorage.getItem("commonplace:token"), localStorage.getItem("commonplace:user")]), [null, null], "the tokens are gone all the same");
  await page.evaluate(() => { window.__allow(); localStorage.setItem("commonplace:user", JSON.stringify({ login: "ann-example" })); });
  await page.goto("about:blank");
  await page.goto(BASE + "#/settings?tab=github", { waitUntil: "networkidle0" });
  await press("Disconnect");
  await page.waitForSelector("dialog[open]");
  assert.match(await page.$eval("dialog[open]", (d) => d.innerText), /and your own pictures/);
  await press("Disconnect", "dialog[open]");
  await holds(async () => assert.ok(!own((await look()).strip)));
  assert.equal(await page.evaluate(async () => (await import("./src/own-art.js")).ownPicture("ann-example", "strip")), null, "Disconnect removes them");
  assert.deepEqual(errors, []);
  console.log("PASS switching keeps the picture, a lost one falls back, and Back to the app's art and Disconnect remove them");
} finally { await browser.close(); }
