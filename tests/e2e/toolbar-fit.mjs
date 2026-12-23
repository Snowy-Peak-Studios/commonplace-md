// The top bar on narrow phones and on a desktop, with a saved and a changed note, in light and dark, on a local vault in
// the browser's own private file system; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node toolbar-fit.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const NOTE = "A note with a rather long name for a phone.md";
const errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    errors.push("Unexpected remote request to " + u.origin);
    return r.abort();
  });
  await page.setViewport({ width: 1280, height: 740, hasTouch: true }); // changing touch later would reload the page
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (note) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js"), bytes = (text) => new TextEncoder().encode(text);
    const repo = { id: "bar", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "Notes", vault: true };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: bytes("# Home\n\nSome text.\n") }, { path: note, bytes: bytes("# A long name\n\nSome text.\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/bar/Home.md");
  }, NOTE);
  await page.reload({ waitUntil: "networkidle0" });
  // Opened from another page, so Back is in the bar too.
  await page.evaluate((note) => { location.hash = "#/bar/" + encodeURIComponent(note); }, NOTE);
  await page.waitForSelector("#save-btn");

  const EXTRA = ["inbox-btn", "up-btn"]; // shown for a vault with an inbox, and for a note with a parent
  /** The page's width, and each control of the bar that's shown: its box, its name, and whether a tap there reaches it. */
  const measure = () => page.evaluate(() => {
    const shown = [...document.querySelectorAll(".bar button, .bar summary")].filter((b) => !b.closest(".menu") && b.offsetParent);
    return { title: Math.round(document.querySelector("#title").getBoundingClientRect().width), page: document.documentElement.scrollWidth, screen: innerWidth, controls: shown.map((b) => {
      const box = b.getBoundingClientRect(), at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return { id: b.id || b.getAttribute("aria-label") || b.textContent.trim(), left: box.left, right: box.right, width: box.width, tap: b.contains(at) };
    }) };
  });
  const fits = async (what, needed) => {
    const now = await measure(), where = `${what} at ${now.screen}px`;
    assert.ok(now.page <= now.screen, `${where}: the page is ${now.page}px wide`);
    for (const c of now.controls) {
      assert.ok(c.left >= 0 && c.right <= now.screen + 0.5, `${where}: ${c.id} is off the screen`);
      assert.ok(c.width >= 24, `${where}: ${c.id} is only ${c.width}px wide`);
      assert.ok(c.tap, `${where}: ${c.id} is covered`);
    }
    for (const id of needed) assert.ok(now.controls.some((c) => c.id === id), `${where}: ${id} is missing`);
    // On a phone these three are in the More menu, and the title has their room.
    for (const id of MOVED) assert.equal(now.controls.some((c) => c.id === id), now.screen > 600, `${where}: ${id}`);
    if (now.screen <= 600) assert.ok(now.title >= 50, `${where}: the title has only ${now.title}px`);
  };
  // Two frames for the new size, then the side panel's slide.
  const still = () => page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    await Promise.allSettled(document.querySelector("#side").getAnimations().map((a) => a.finished));
  });
  const extras = (on) => page.evaluate((ids, on) => { for (const id of ids) document.getElementById(id).hidden = !on; }, EXTRA, on);
  const label = (text) => page.evaluate((text) => { document.querySelector("#save-btn .label").textContent = text; }, text);
  const WIDTHS = [320, 340, 360, 375, 380, 381, 390, 412, 430, 450, 451, 600, 860, 861, 960, 961, 1280];
  const BESIDE = [861, 880, 900, 940, 961, 1000, 1040, 1060, 1100, 1160, 1200, 1280, 1440];
  const always = ["menu-btn", "back-btn", "Read", "Edit", "More"], MOVED = ["forward-btn", "reload-btn", "help-btn"];

  await page.waitForFunction(() => document.querySelector("#mode button")?.offsetParent);
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await page.waitForSelector(".editor-pane .cm-content");
  for (const state of ["saved", "changed"]) {
    if (state === "changed") {
      await page.click(".editor-pane .cm-content");
      await page.keyboard.type("More. ");
      await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
    }
    for (const width of WIDTHS) {
      await page.setViewport({ width, height: 740, hasTouch: true });
      await still();
      const needed = state === "changed" ? [...always, "save-btn"] : always;
      await fits(`${state} note`, needed);
      await extras(true);
      await fits(`${state} note with Inbox and Up`, [...needed, ...EXTRA]);
      if (state === "changed") { await label("Upload"); await fits("a save that waits", [...needed, ...EXTRA]); await label("Save"); }
      await extras(false);
    }
    console.log(`PASS the bar of a ${state} note fits at ${WIDTHS.length} widths, with Inbox and Up too`);
    // Beside a side panel of any width, up to half the window: the bar has less room than the window says.
    for (const width of BESIDE) {
      await page.setViewport({ width, height: 740, hasTouch: true });
      await new Promise((r) => setTimeout(r, 150)); // the panel is fitted to a new window a moment later
      // Also with the room just above each step where the buttons shrink (24px are the bar's own edges).
      const half = Math.min(600, Math.round(width / 2));
      for (const panel of new Set([200, 280, 340, half, ...[481, 571, 681].map((room) => width - 24 - room)])) {
        if (panel < 200 || panel > half) continue;
        await page.evaluate((w) => document.documentElement.style.setProperty("--side-w", `${w}px`), panel);
        const needed = state === "changed" ? [...always, "save-btn"] : always;
        await still();
        await fits(`${state} note beside a ${panel}px panel`, needed);
        await extras(true);
        if (state === "changed") await label("Upload");
        await fits(`${state} note with Inbox and Up beside a ${panel}px panel`, [...needed, ...EXTRA]);
        if (state === "changed") await label("Save");
        await extras(false);
      }
    }
    console.log(`PASS the bar of a ${state} note fits beside a panel of any width`);
  }

  for (const scheme of ["light", "dark"]) for (const [name, width] of [["narrow", 320], ["phone", 390], ["desktop", 1280]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height: 740, hasTouch: true });
    await extras(name !== "desktop");
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
  }
  await extras(false);
  // The panel dragged as wide as it goes in a small window.
  await page.setViewport({ width: 900, height: 740, hasTouch: true });
  await new Promise((r) => setTimeout(r, 150));
  const edge = await page.$eval("#side-resize", (e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 300 }; });
  await page.mouse.move(edge.x, edge.y);
  await page.mouse.down();
  await page.mouse.move(800, edge.y, { steps: 5 });
  await page.mouse.up();
  await still();
  assert.equal(await page.$eval("#side", (e) => Math.round(e.getBoundingClientRect().width)), 450);
  assert.ok(await page.evaluate(() => {
    const box = document.querySelector("#side-resize").getBoundingClientRect();
    return [20, 300].every((y) => [box.left + 1, box.right - 1].every((x) => document.elementFromPoint(x, y)?.id === "side-resize"));
  }), "the panel's edge can be dragged beside the bar too");
  await extras(true);
  await fits("the panel dragged to half the window", [...always, "save-btn", ...EXTRA]);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: `${OUT}/wide-panel-${scheme}.png` });
  }
  await page.click("#more summary");
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("#more .menu button")].filter((b) => b.offsetParent).every((b) => {
    const box = b.getBoundingClientRect();
    return box.right <= innerWidth && b.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
  })), "the More menu opens over the page beside a wide panel");
  await page.screenshot({ path: `${OUT}/wide-panel-more.png` });
  const names = async () => (await (await page.createCDPSession()).send("Accessibility.getFullAXTree")).nodes.filter((n) => n.role?.value === "button").map((n) => n.name?.value);
  assert.ok((await names()).includes("Save"), "Save keeps its name beside a wide panel");
  await page.click("#more summary");
  await extras(false);
  console.log("PASS with the panel dragged to half the window, the bar fits and More opens over the page");
  await page.setViewport({ width: 320, height: 740, hasTouch: true });
  assert.equal(await page.$eval("#save-btn", (b) => b.title), "Save");
  await still();
  await extras(true);
  await page.evaluate(() => document.querySelector("#inbox-btn").classList.add("has-dot"));
  await page.click("#more summary");
  assert.ok(await page.evaluate(() => {
    const box = document.querySelector("#more .menu").getBoundingClientRect();
    return box.width > 0 && box.left >= 0 && box.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
  }), "the More menu opens on the screen");
  await page.screenshot({ path: `${OUT}/narrow-more.png` });
  await page.click("#more summary");
  await extras(false);
  const cdp = await page.createCDPSession(), tree = await cdp.send("Accessibility.getFullAXTree");
  assert.ok(tree.nodes.some((n) => n.role?.value === "button" && n.name?.value === "Save"), "Save keeps its name for screen readers");
  const saved = () => page.waitForFunction(() => document.querySelector("#save-btn").disabled);
  await page.focus("#save-btn");
  await page.keyboard.press("Enter");
  await saved();
  await page.focus(".editor-pane .cm-content");
  await page.keyboard.type("Again. ");
  await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  await page.tap("#save-btn");
  await saved();
  const text = await page.evaluate(async (note) => {
    const { LocalSource } = await import("./src/local.js");
    return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], note)).text;
  }, NOTE);
  assert.match(text, /More\. /);
  assert.match(text, /Again\. /);
  console.log("PASS at 320px Save has its name, and works by keyboard and by touch");
  // Forward, Reload and Help in the More menu of a phone: Forward by touch is in forward.mjs, these by touch and by keyboard.
  await page.click("#mode button");
  await page.waitForSelector(".preview h1");
  for (const [scheme, touch] of [["light", true], ["dark", false]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width: 390, height: 740, hasTouch: true });
    await still();
    const pick = async (id) => {
      if (touch) { await page.tap("#more summary"); await page.tap(id); return; }
      await page.focus("#more summary"); await page.keyboard.press("Enter");
      for (let i = 0; i < 12 && !(await page.evaluate((id) => document.activeElement.matches(id), id)); i++) await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
    };
    assert.equal(await page.$eval("#more", (m) => m.open), false, "More starts closed");
    await page.click("#more summary");
    await page.screenshot({ path: `${OUT}/phone-more-${scheme}.png` });
    const shown = await page.$$eval("#more .menu button", (all) => all.filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
    for (const name of ["Forward", "Reload", "Help and FAQ"]) assert.ok(shown.includes(name), `${name} is missing in ${shown}`);
    await page.click("#more summary");
    await page.evaluate(() => { document.querySelector(".preview").dataset.old = "1"; });
    await pick("#more-reload");
    await page.waitForFunction(() => document.querySelector(".preview h1") && !document.querySelector(".preview").dataset.old);
    assert.equal(await page.$eval("#more", (m) => m.open), false, "More closes after a pick");
    await pick("#more-help");
    await page.waitForFunction(() => location.hash.startsWith("#/help") && /Help/.test(document.querySelector("#title").textContent));
    assert.equal(await page.$eval("#more", (m) => m.open), false, "More closes after a pick");
    await page.click("#back-btn");
    await page.waitForFunction(() => document.querySelector("#mode button")?.offsetParent && document.querySelector(".preview h1"));
  }
  await page.setViewport({ width: 1280, height: 740, hasTouch: true });
  await page.click("#more summary");
  assert.equal(await page.evaluate(() => [...document.querySelectorAll("#more .narrow-only")].some((b) => b.offsetParent)), false, "on a computer the menu doesn't repeat the bar's buttons");
  await page.click("#more summary");
  console.log("PASS on a phone Reload and Help work from the More menu, by touch and by keyboard; a computer keeps them in the bar");
} finally { await browser.close(); }
assert.deepEqual(errors, []);
