// Pixel art in a note: `|pixel` in a picture's text draws it sharp, at a whole multiple of its size; other pictures stay as they were. A made-up vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8849/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
/** The share of a picture's pixels on the page that are neither of its two colours: none when it's drawn sharp. */
const blur = async (selector) => {
  const el = await page.$(selector); await el.scrollIntoView();
  const data = await el.screenshot({ encoding: "base64" });
  return page.evaluate(blurOf, `data:image/png;base64,${data}`);
};
const blurOf = async (src) => {
  const img = new Image(); img.src = src; await img.decode();
  const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
  const g = c.getContext("2d"); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data, near = (i, rgb) => rgb.every((v, k) => Math.abs(d[i + k] - v) < 12);
  let mixed = 0;
  for (let i = 0; i < d.length; i += 4) if (!near(i, [200, 40, 40]) && !near(i, [30, 40, 120])) mixed++;
  return mixed / (d.length / 4);
};
const NOTE = `# Pictures

Smooth: ![[sprite.png|128]]

Sharp: ![[sprite.png|pixel|130]]

In text ![A cabin|pixel|64](sprite.png) like this.

As big as its file: ![[sprite.png|pixel]]

Wider than the page: ![[sprite.png|pixel|5000]]

Bigger than its place: ![[big.png|pixel|1000]]

Smaller than its file: ![[big.png|pixel|100]]

![pixel](sprite.png)

| Picture | Text |
| --- | --- |
| ![[sprite.png\\|64\\|pixel]] | In a table |

| A |
| --- |
| ![Short column\\|pixel\\|128](sprite.png) |

<details><summary>Folded</summary>

![[sprite.png|pixel|64]]

</details>

![[Other]]
`;
const pictures = () => page.$$eval(".preview img", (all) => all.map((i) => ({ alt: i.alt, width: i.getBoundingClientRect().width, sharp: getComputedStyle(i).imageRendering === "pixelated" })));
try {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (note) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    // A chessboard with a border, in two colours.
    const board = async (size) => {
      const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
      for (let x = 0; x < size; x++) for (let y = 0; y < size; y++) { g.fillStyle = (x + y) % 2 ? "rgb(200,40,40)" : "rgb(30,40,120)"; g.fillRect(x, y, 1, 1); }
      return new Uint8Array(await (await new Promise((done) => c.toBlob(done))).arrayBuffer());
    };
    const text = (t) => new TextEncoder().encode(t);
    const repo = { id: "pixel", label: "Pixel", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: text(note) }, { path: "Other.md", bytes: text("# Other\n\n![[sprite.png|pixel|96]]\n") }, { path: "Long.md", bytes: text("# Long\n\n" + "Text.\n\n".repeat(150) + "![[sprite.png|pixel|130]]\n\n![In a paragraph|pixel|96](sprite.png)\n\n<details><summary>Folded</summary>\n\n![[sprite.png|pixel|96]]\n\n</details>\n") }, { path: "sprite.png", bytes: await board(16) }, { path: "big.png", bytes: await board(1400) }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  }, NOTE);
  for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) for (const scheme of ["light", "dark"]) {
    const where = `${name}, ${scheme}`;
    await page.setViewport({ width, height, isMobile: name === "phone", hasTouch: name === "phone" });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.evaluate(() => { location.hash = "#/pixel/Home.md"; });
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForFunction(() => document.querySelectorAll(".preview img").length === 12);
    for (let i = 0; i < 12; i++) { await page.evaluate((i) => { const el = document.querySelectorAll(".preview img")[i]; const fold = el.closest("details"); if (fold) fold.open = true; el.scrollIntoView(); }, i); await page.waitForFunction((i) => document.querySelectorAll(".preview img")[i].naturalWidth, {}, i); }
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const room = await page.$eval(".preview h1", (e) => e.clientWidth), got = await pictures();
    const small = (width, alt = "sprite.png") => ({ alt, width, sharp: true });
    assert.deepEqual(got.slice(0, 4), [{ alt: "sprite.png", width: 128, sharp: false }, small(128), small(64, "A cabin"), small(16)], where);
    assert.deepEqual(got[4], small(Math.floor(room / 16) * 16), `${where}: as wide as whole pixels fit`);
    assert.equal(got[5].sharp, false, `${where}: a picture that must shrink isn't cut to every second pixel`); assert(got[5].width <= room);
    assert.deepEqual(got[6], { alt: "big.png", width: 100, sharp: false }, where);
    assert.deepEqual(got[7], { alt: "pixel", width: 16, sharp: false }, `${where}: a description that is just the word`);
    assert.deepEqual(got.slice(8), [small(64), small(128, "Short column"), small(64), small(96)], `${where}: in tables, in a folded part and in an embedded page`);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${where}: nothing sticks out`);
    const blurred = await blur(".preview .embed-img img"), sharp = await blur(".preview img.pixel-art");
    assert(blurred > 0.2, `${where}: the usual picture is smoothed (${blurred})`); assert(sharp < 0.01, `${where}: pixel art has only its own colours (${sharp})`);
    await page.evaluate(() => document.querySelector("#main").scrollTo(0, 0));
    await page.screenshot({ path: `${OUT}/pixel-${name}-${scheme}.png` });
  }
  console.log("PASS |pixel draws a picture sharp at a whole multiple of its size, and other pictures stay as they were");

  await page.setViewport({ width: 1280, height: 900 }); await page.evaluate(() => { location.hash = "#/pixel/Long.md"; }); await page.waitForFunction(() => document.querySelectorAll(".preview img[data-pixel]").length === 3);
  assert.equal(await page.$eval(".preview .embed-img img", (i) => i.naturalWidth), 0, "far down the note, not loaded yet");
  const pdf = await page.evaluate(async () => {
    const { exportPdf } = await import("./src/pdf-export.js");
    const bytes = new Uint8Array(await (await exportPdf({ preview: document.querySelector(".preview"), title: "Long", isCurrent: () => true, drawDiagram: () => "" })).arrayBuffer());
    // Each page of the PDF is one JPEG.
    const pages = []; let start = -1, own = 0, mixed = 0, url = "";
    for (let i = 0; i < bytes.length - 2; i++) { if (start < 0 && bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) start = i; if (start >= 0 && bytes[i] === 0xff && bytes[i + 1] === 0xd9) { pages.push(bytes.slice(start, i + 2)); start = -1; } }
    for (const bytes of pages) {
      const img = new Image(); img.src = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" })); await img.decode();
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height; const g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      for (let i = 0; i < d.length; i += 4) { const [r, g, b] = [d[i], d[i + 1], d[i + 2]]; if (Math.max(r, g, b) - Math.min(r, g, b) < 40 || g > 90) continue; if ((Math.abs(r - 200) < 25 && b < 70) || (r < 60 && Math.abs(b - 120) < 25)) own++; else mixed++; }
      url = c.toDataURL();
    }
    return { own, mixed, url, pages: pages.length };
  });
  fs.writeFileSync(`${OUT}/pdf.png`, Buffer.from(pdf.url.split(",")[1], "base64"));
  // Smoothed, about 15 are mixed for one of its own; an edge between two rows may still fall between two pixels of the page.
  assert(pdf.own > 50000 && pdf.mixed < pdf.own, `sharp in the PDF too, on ${pdf.pages} pages: ${pdf.own} of its colours, ${pdf.mixed} mixed`);
  console.log("PASS it is sharp in an exported PDF too, also when it hadn't loaded yet or was folded");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} catch (e) { console.log("Page errors:", errors); await page.screenshot({ path: `${OUT}/failure.png` }); throw e; } finally { await browser.close(); }
