// Rows of buttons (Read/Edit, Kind in New note, those in Settings), the More menu, a dialog's buttons and messages: said to
// screen readers, seen in both themes, and big enough to tap. A made-up vault in the browser; nothing remote is contacted.
// Usage: BASE=http://127.0.0.1:<port>/ node button-rows.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [], remote = [], failed = [];
/** Every fault is listed, not only the first. */
const check = (name, test) => { try { test(); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 12).join(" ")}`); return; } console.log(`PASS ${name}`); };

async function visit([size, width, height], scheme) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), phone = size === "phone", at = `${size} ${scheme}`;
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    remote.push(r.url()); return r.abort();
  });
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.goto(BASE, { waitUntil: "networkidle0" });

  // The first page's two cards are called .choice too: their buttons keep their own colours, also under the mouse.
  await page.waitForSelector(".welcome-choices .btn.primary");
  const first = [];
  for (const b of await page.$$(".welcome-choices .btn.primary")) {
    const look = () => b.evaluate((x) => getComputedStyle(x).color), before = await look();
    if (!phone) await b.hover();
    await new Promise((r) => setTimeout(r, 350));
    first.push([before, await look()]);
  }
  const cards = await page.$$eval(".welcome-choices .choice", (all) => all.map((x) => getComputedStyle(x).boxShadow));
  check(`${at}: the first page's cards and buttons keep their look`, () => {
    assert.equal(first.length, 2); for (const [plain, over] of first) assert.equal(over, plain);
    assert.deepEqual(cards, ["none", "none"]);
  });

  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js"), bytes = (text) => new TextEncoder().encode(text);
    const repo = { id: "rows", label: "Rows", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: bytes("# Home\n\nSome text.\n") }, { path: "List.csv", bytes: bytes("a,b\n1,2\n") }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/rows/Home.md");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview h1");

  const settle = () => new Promise((r) => setTimeout(r, 350)); // the colours fade in
  const shot = async (name) => { await settle(); await page.screenshot({ path: `${OUT}/${name}-${size}-${scheme}.png` }); };
  const press = async (el) => { if (phone) await el.tap(); else { await el.focus(); await page.keyboard.press("Enter"); } };
  const go = (hash) => page.evaluate((hash) => { location.hash = hash; }, hash);
  const heights = (selector) => page.$$eval(selector, (all) => all.filter((b) => b.offsetParent).map((b) => Math.round(b.getBoundingClientRect().height * 10) / 10));
  const tappable = (list) => { assert.ok(list.length, "there are some"); if (phone) assert.ok(list.every((h) => h >= 40), `${list} px high`); };
  /** A row as the browser tells it to a screen reader: its name, and each button with whether it's chosen. */
  const told = async (name) => {
    let row = null;
    const look = (n, depth = 0) => { if (n.role === "group" && n.name === name) row = n; n.children?.forEach((c) => look(c, depth + 1)); };
    look(await page.accessibility.snapshot({ interestingOnly: false }));
    const buttons = [], walk = (n) => { if (n.role === "button" || n.role === "toggle button" || n.pressed !== undefined) buttons.push([n.name, n.pressed]); else n.children?.forEach(walk); };
    if (row) walk(row);
    return buttons;
  };
  /** The contrast of a row's edge (its line, or its colour) with the box around it. */
  const edge = (selector) => page.$eval(selector, (row) => {
    const rgb = (color) => color.match(/[\d.]+/g).map(Number);
    const light = (color) => { const [r, g, b] = rgb(color).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    let around = row.parentElement;
    while (around && (rgb(getComputedStyle(around).backgroundColor)[3] ?? 1) === 0) around = around.parentElement;
    const back = light(getComputedStyle(around).backgroundColor), look = getComputedStyle(row);
    const colors = [look.backgroundColor, look.boxShadow.match(/rgba?\([^)]+\)/)?.[0], parseFloat(look.borderTopWidth) ? look.borderTopColor : null].filter(Boolean);
    return Math.max(...colors.map((c) => { const [hi, lo] = [light(c), back].sort((a, b) => b - a); return (hi + 0.05) / (lo + 0.05); }));
  });

  // Read and Edit, and a table's Table and Text.
  const reading = await told("Mode");
  await press((await page.$$("#mode button"))[1]);
  await page.waitForSelector(".cm-content");
  const editing = await told("Mode"), mode = await heights("#mode button");
  await shot("edit");
  check(`${at}: Read/Edit says which one is chosen`, () => {
    assert.deepEqual(reading, [["Read", true], ["Edit", false]]); assert.deepEqual(editing, [["Read", false], ["Edit", true]]);
  });
  await press((await page.$$("#mode button"))[0]); await page.waitForSelector(".preview h1"); // it stays in Edit from page to page
  check(`${at}: Read/Edit is big enough to tap`, () => tappable(mode));
  const bar = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth, document.querySelector(".bar").getBoundingClientRect().height]);
  check(`${at}: the top bar fits`, () => { assert.ok(bar[0] <= bar[1], bar.join(" ")); assert.ok(bar[2] <= 54, `${bar[2]} px high`); });
  await go("#/rows/List.csv");
  await page.waitForFunction(() => document.querySelector("#mode button")?.textContent.includes("Table"));
  const table = await told("Mode");
  check(`${at}: Table/Text says it too`, () => assert.deepEqual(table.map(([name, on]) => [name, typeof on]), [["Table", "boolean"], ["Text", "boolean"]]));

  // The More menu.
  await go("#/rows/Home.md"); await page.waitForFunction(() => document.querySelector("#mode button")?.textContent.includes("Read"));
  await page.$eval("#more", (m) => { m.open = true; });
  const menu = await heights("#more .menu button");
  await shot("menu");
  check(`${at}: More's rows are big enough to tap`, () => tappable(menu));
  await page.$eval("#more", (m) => { m.open = false; });

  // Kind, in New note.
  await page.$eval("#new-btn", (b) => b.click());
  await page.waitForSelector("dialog.modal[open] .choice");
  const kind = await told("Kind");
  const second = (await page.$$("dialog.modal[open] .choice button"))[1], color = () => second.evaluate((b) => getComputedStyle(b).color);
  const plain = await color();
  if (!phone) await second.hover();
  await settle();
  const over = await color();
  await press(second);
  await page.waitForFunction(() => document.querySelectorAll("dialog.modal[open] .choice button")[1].classList.contains("on"));
  const picked = await told("Kind"), kindHigh = await heights("dialog.modal[open] .choice button"), kindEdge = await edge("dialog.modal[open] .choice");
  await shot("kind");
  check(`${at}: Kind has a name and says which one is chosen`, () => {
    assert.deepEqual(kind, [["Note", true], ["Table (CSV)", false]]); assert.deepEqual(picked, [["Note", false], ["Table (CSV)", true]]);
  });
  check(`${at}: Kind is big enough to tap`, () => tappable(kindHigh));
  if (!phone) check(`${at}: Kind's buttons change under the mouse`, () => assert.notEqual(over, plain));
  check(`${at}: Kind's row has an edge`, () => assert.ok(kindEdge >= (scheme === "dark" ? 1.4 : 1.1), kindEdge.toFixed(2)));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog.modal"));

  // Settings' rows.
  await go("#/settings?tab=look"); await page.waitForSelector("#settings-panel-look .note-width-pick");
  const setHigh = await heights("#settings-panel-look .seg button"), setEdge = await edge("#settings-panel-look .note-width-pick");
  await page.$eval("#settings-panel-look .note-width-pick", (x) => x.scrollIntoView({ block: "center" }));
  await shot("settings");
  check(`${at}: Settings' rows are big enough to tap`, () => tappable(setHigh));
  check(`${at}: Settings' rows have an edge`, () => assert.ok(setEdge >= (scheme === "dark" ? 1.4 : 1.1), setEdge.toFixed(2)));

  // A dialog's buttons: New note's above are two; Task fields has a gap between its two on a computer.
  await go("#/settings?tab=vaults"); await page.waitForSelector("#settings-panel-vaults .repo-card");
  await page.evaluate(() => [...document.querySelectorAll("#settings-panel-vaults .btn")].find((b) => b.textContent.includes("Task fields")).click());
  await page.waitForSelector("dialog.modal[open] .modal-foot .btn.primary");
  await shot("task-fields"); // it has opened to its full size by then
  const footer = () => page.$$eval("dialog.modal[open] .modal-foot .btn", (all) => all.map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height, r.left, r.right, r.top].map(Math.round); }));
  const even = (foot, screen = width) => {
    tappable(foot.map((b) => b[1]));
    assert.ok(Math.max(...foot.map((b) => b[0])) - Math.min(...foot.map((b) => b[0])) <= 1, `${foot.map((b) => b[0])} px wide`);
    assert.ok(foot.every((b) => b[2] >= 0 && b[3] <= screen));
    assert.ok(Math.max(...foot.map((b) => b[3])) - foot[0][2] >= Math.min(460, screen) - 90, "they use the dialog's width");
    const rows = Object.values(Object.groupBy(foot, (b) => b[4])).map((row) => row.length);
    assert.equal(new Set(rows).size, 1, `rows of ${rows}`);
  };
  const foot = await footer();
  if (phone) check(`${at}: a dialog's buttons are big enough to tap and evenly wide`, () => even(foot));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !document.querySelector("dialog.modal"));

  // A message longer than the screen: it uses the width there is.
  const said = await page.evaluate(() => {
    const toast = document.querySelector("#toast");
    toast.querySelectorAll("*").forEach((x) => x.remove());
    const words = document.createElement("span"); words.textContent = "Not changed: Paint the door changed on GitHub meanwhile. You see its newest state now; try again if you still want to.";
    toast.append(words); toast.className = "show error";
    const r = toast.getBoundingClientRect();
    return [r.width, r.left, r.right].map(Math.round);
  });
  await shot("message");
  if (phone) check(`${at}: a long message uses the screen's width`, () => { assert.ok(said[0] >= width - 40, `${said[0]} of ${width} px`); assert.ok(said[1] >= 0 && said[2] <= width, said.join(" ")); });
  await page.$eval("#toast", (t) => { t.className = ""; });

  // A page that isn't there: named in the tab, and nothing is marked as open.
  await go("#/rows/Home.md"); await page.waitForSelector(".preview h1");
  await page.waitForSelector("#tree a.file.active");
  await go("#/rows/Gone.md");
  await page.waitForFunction(() => /No such file/.test(document.querySelector("#main h2")?.textContent));
  const missing = await page.evaluate(() => [document.title, document.querySelectorAll("#side a.file.active").length]);
  await shot("missing");
  check(`${at}: a missing page is named in the tab, and the file list marks nothing`, () => { assert.match(missing[0], /^No such file · /); assert.equal(missing[1], 0); });

  // The scrolling text of a dialog, focused from the keyboard: its ring is inside the dialog, so none of it is cut off.
  await go("#/rows/Home.md"); await page.waitForSelector(".preview h1");
  await page.click("#mode button:nth-child(2)"); await page.waitForSelector(".cm-content");
  await page.click(".cm-content"); await page.keyboard.type("Changed. ");
  await page.evaluate(() => document.querySelector("#settings-btn").click());
  await page.waitForSelector("dialog.modal[open]");
  await shot("leaving");
  if (phone) for (const screen of [320, 390, 600, 860]) {
    await page.setViewport({ width: screen, height, isMobile: true, hasTouch: true });
    await settle();
    const four = await footer();
    const cut = await page.$$eval("dialog.modal[open] .modal-foot .btn", (all) => all.filter((b) => b.scrollWidth > b.clientWidth).map((b) => b.textContent));
    if (screen === 320) await shot("leaving-narrow");
    check(`${at}, ${screen} px: so are the four of Leave without saving, with their names whole`, () => { assert.equal(four.length, 4); even(four, screen); assert.deepEqual(cut, []); });
  }
  await page.setViewport({ width, height: 190, isMobile: phone, hasTouch: phone }); // so its text scrolls
  let ring = null;
  for (let i = 0; i < 12 && !ring; i++) {
    await page.keyboard.press("Tab");
    ring = await page.evaluate(() => { const x = document.activeElement; if (!x.matches(".modal-body")) return null; const s = getComputedStyle(x); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), offset: parseFloat(s.outlineOffset) }; });
  }
  await shot("ring");
  check(`${at}: the ring around a dialog's text is whole`, () => { assert.ok(ring, "the text takes the focus"); assert.notEqual(ring.style, "none"); assert.ok(ring.offset <= -ring.width, JSON.stringify(ring)); });
  await context.close();
}

try {
  // Each has its own browser context, so they go side by side.
  await Promise.all([["desktop", 1280, 860], ["phone", 390, 844]].flatMap((size) => ["light", "dark"].map((scheme) => visit(size, scheme))));
  check("no page errors or remote requests", () => { assert.deepEqual(errors, []); assert.deepEqual(remote, []); });
  if (failed.length) { console.log(`${failed.length} failed`); process.exitCode = 1; }
} finally { await browser.close(); }
