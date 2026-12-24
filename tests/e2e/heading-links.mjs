// Markdown links to a heading of the same note scroll there. A local vault only, no remote requests.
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
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });

const words = Array.from({ length: 30 }, (_, i) => `Line ${i + 1}.`).join("\n\n");
const links = [["Goals", "#goals"], ["News", "#whats-new"], ["Vault", "#-your-vault"], ["Again", "#goals-1"], ["Deep", "#deep-part"], ["Inside", "#inside-a-section"], ["Lost", "#no-such-part"], ["Top", "#top"], ["Guide", "Guide.md#whats-new"]];
const NOTE = `# Contents\n\n${links.map(([t, to]) => `- [${t}](${to})`).join("\n")}\n\n![[Embedded]]\n\n## Goals\n\n${words}\n\n## What's new?\n\n${words}\n\n## 🗂️ Your vault\n\n${words}\n\n## Goals\n\n${words}\n\n## Folded\n\n### Middle\n\n#### Deep part\n\n${words}\n\n\`\`\`description\n### Inside a section\n\nText.\n\`\`\`\n\n${words}\n`;
const start = async (note = NOTE) => {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (NOTE, words) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "links" + Math.random().toString(36).slice(2, 8), label: "Links", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    const files = { "Home.md": "# Home\n", "Contents.md": NOTE, "Guide.md": `# Guide\n\n${words}\n\n## What's new?\n\n${words}\n`, "Embedded.md": `# Embedded\n\n[Own part](#own-part)\n\n${words}\n\n## Own part\n\n${words}\n` };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  }, note, words);
  await page.reload({ waitUntil: "networkidle0" });
  await page.evaluate(() => { location.hash = `#/${JSON.parse(localStorage.getItem("commonplace:repos"))[0].id}/Contents.md`; });
  await page.waitForFunction((embed) => document.querySelector(embed ? ".preview .embed-page a[href*='own']" : ".preview a[data-path='Contents.md']"), {}, note === NOTE);
};
const LINK = (text) => `::-p-xpath(//article//a[normalize-space()="${text}"])`;
const follow = async (text, how = "Enter") => {
  await page.evaluate(() => document.querySelector("#main").scrollTo({ top: 0, behavior: "instant" }));
  if (how === "tap") await page.tap(LINK(text));
  else { await page.focus(LINK(text)); await page.keyboard.press("Enter"); }
};
// The nth heading with this text is at the top of the reading view (below the bars), and the note is still open. It has
// to stay there for 20 frames: a scroll that goes too far passes the right place too.
const shown = (text, n = 0, note = "Contents.md") => page.waitForFunction((text, n, note) => {
  const at = () => {
  const heading = [...document.querySelectorAll("article.preview :is(h1, h2, h3, h4)")].filter((x) => x.dataset.heading === text)[n];
  const main = document.querySelector("#main").getBoundingClientRect();
  if (!heading?.offsetParent || !location.hash.split("?")[0].endsWith(`/${note}`)) return false;
  const top = heading.getBoundingClientRect().top - main.top;
  return top >= -2 && top < 160;
  };
  window.stays = at() ? (window.stays ?? 0) + 1 : 0;
  if (window.stays < 20) return false;
  window.stays = 0;
  return true;
}, { timeout: 6000 }, text, n, note);

try {
  for (const scheme of ["light", "dark"]) for (const [size, width, height, how] of [["desktop", 1440, 900, "Enter"], ["phone", 390, 844, "tap"]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height, hasTouch: size === "phone", isMobile: size === "phone" });
    await start();
    await page.screenshot({ path: `${OUT}/contents-${size}-${scheme}.png` });
    for (const [link, heading, n] of [["Goals", "Goals", 0], ["News", "What's new?", 0], ["Vault", "🗂️ Your vault", 0], ["Again", "Goals", 1], ["Goals", "Goals", 0], ["Deep", "Deep part", 0], ["Inside", "Inside a section", 0]]) {
      await follow(link, how); await shown(heading, n);
    }
    await follow("News", how); await shown("What's new?"); await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${OUT}/heading-${size}-${scheme}.png` });
    console.log(`PASS ${size} ${scheme}: every link of the list of contents goes to its heading`);
  }
  await page.setViewport({ width: 1440, height: 900 }); await start();

  // Folded away twice: the link opens what hides the heading, and nothing else.
  await page.evaluate(() => { for (const t of ["Middle", "Folded", "Goals"]) [...document.querySelectorAll("article.preview :is(h2, h3)")].find((x) => x.dataset.heading === t).querySelector(".fold").click(); });
  await page.waitForFunction(() => ![...document.querySelectorAll("article h4")].find((x) => x.dataset.heading === "Deep part").offsetParent);
  await follow("Deep"); await shown("Deep part");
  assert.deepEqual(await page.$$eval("article :is(h2, h3).folded", (all) => all.map((x) => x.dataset.heading)), ["Goals"]);
  console.log("PASS a link opens the folded sections around its heading");

  await follow("Lost");
  await page.waitForFunction(() => /no heading “no-such-part”/.test(document.body.textContent));
  assert.match(page.url(), /\/Contents\.md$/);
  await page.evaluate(() => { const a = [...document.querySelectorAll("article a")].find((x) => x.textContent === "Top"); document.querySelector("#main").scrollTo({ top: 3000, behavior: "instant" }); a.click(); });
  await page.waitForFunction(() => document.querySelector("#main").scrollTop === 0);
  console.log("PASS a heading that isn't there says so, and #top goes to the top");

  // Unsaved text stays, and nothing asks.
  await page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
  await page.waitForSelector(".cm-content"); await page.focus(".cm-content"); await page.keyboard.type("Mine. ");
  await page.waitForFunction(() => document.querySelector("article.preview").textContent.includes("Mine."));
  await follow("News"); await shown("What's new?");
  assert.equal(await page.$("dialog.modal[open]"), null);
  // Beside the editor the reading view slides as the page scrolls, and the embedded page makes it much the taller one.
  for (const [choice, slow] of [["scroll", 1], ["scroll", 6], ["lines", 1]]) {
    await page.evaluate((choice) => { localStorage.setItem("commonplace:alignViews", JSON.stringify(choice)); dispatchEvent(new StorageEvent("storage", { key: "commonplace:alignViews" })); }, choice);
    await page.emulateCPUThrottling(slow);
    for (const [link, heading, n] of [["Goals", "Goals", 0], ["News", "What's new?", 0], ["Again", "Goals", 1], ["Deep", "Deep part", 0], ["Vault", "🗂️ Your vault", 0]]) { await follow(link); await shown(heading, n); }
    // The first Goals is still folded, so the links above also went past a section that is short here and long in the editor.
    assert.deepEqual(await page.$$eval("article :is(h2, h3).folded", (all) => all.map((x) => x.dataset.heading)), ["Goals"]);
    // From the bottom up too: a link pressed while the page is scrolled down.
    await page.evaluate(() => { document.querySelector("#main").scrollTop = 1e6; });
    await new Promise((r) => setTimeout(r, 200));
    await page.evaluate(() => [...document.querySelectorAll("article a")].find((x) => x.textContent === "News").click());
    await shown("What's new?");
    const level = await page.evaluate(() => {
      const top = (list) => [...list].find((x) => x.textContent.endsWith("What's new?"))?.getBoundingClientRect().top;
      return Math.abs(top(document.querySelectorAll(".cm-line")) - top(document.querySelectorAll("article.preview h2")));
    });
    assert.ok(level < 40, `the heading is level in both panes (${level} apart)`);
    await page.screenshot({ path: `${OUT}/beside-the-editor-${choice}.png` });
  }
  await page.emulateCPUThrottling(1);
  await page.evaluate(() => localStorage.removeItem("commonplace:alignViews"));
  console.log("PASS beside the editor a link stops at its heading, with the panes scrolling together or lined up, fast or slow");
  assert.ok(await page.$eval(".cm-content", (x) => x.textContent.includes("Mine.")) || await page.$eval("article.preview", (x) => x.textContent.includes("Mine.")));
  console.log("PASS the note keeps its unsaved text");

  // Closed around the heading: a callout that starts closed, one folded by hand, a list item, the work history.
  const CLOSED = `# Contents\n\n- [One](#in-closed)\n- [Two](#in-callout)\n- [Three](#in-list)\n- [Four](#in-history)\n- [Plain](#goals)\n- [Ten](#version-10)\n- [Fake](#after-a-fake)\n\n${words}\n\n> [!tip]- Closed\n> ## In closed\n> Text.\n\n${words}\n\n> [!note] Open\n> ## In callout\n> Text.\n\n${words}\n\n- Item\n  - ### In list\n\n${words}\n\n## 🎯 Goals\n\n${words}\n\n## Goals\n\n${words}\n\n## Version 1.0\n\n${words}\n\n## Version 10\n\n${words}\n\n<h2 class="folded"><a class="fold" href="#/settings">x</a>Fake</h2>\n\n### After a fake\n\n${words}\n\n\`\`\`work-history\n### In history\n\nText.\n\`\`\`\n`;
  await start(CLOSED);
  await page.evaluate(() => {
    [...document.querySelectorAll("article .callout")].find((x) => /Open/.test(x.textContent)).querySelector(".fold").click();
    [...document.querySelectorAll("article li")].find((x) => /^\s*Item/.test(x.textContent)).querySelector(".fold").click();
  });
  for (const [link, heading, n] of [["One", "In closed"], ["Two", "In callout"], ["Three", "In list"], ["Plain", "Goals"], ["Ten", "Version 1.0"], ["Fake", "After a fake"]]) { await follow(link); await shown(heading, n); }
  await follow("Four"); // the last line, so it can't reach the top
  await page.waitForFunction(() => { const r = [...document.querySelectorAll("article h3")].find((x) => x.dataset.heading === "In history").getBoundingClientRect(); return r.height && r.top > 0 && r.bottom < innerHeight; });
  console.log("PASS a link opens a closed callout, list item or block, and goes by GitHub's own address first");

  await start();
  await follow("Guide"); await shown("What's new?", 0, "Guide.md");
  await new Promise((r) => setTimeout(r, 1000)); await shown("What's new?", 0, "Guide.md"); // also once all is drawn
  await page.goBack(); await page.waitForFunction(() => document.querySelector("article .embed-page a[href*='own']"));
  await page.focus(LINK("Own part")); await page.keyboard.press("Enter");
  await shown("Own part", 0, "Embedded.md");
  console.log("PASS a link to another page's heading, and one in an embedded page, open that page there");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
