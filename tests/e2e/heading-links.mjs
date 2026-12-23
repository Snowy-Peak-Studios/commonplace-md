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
const start = async () => {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (NOTE, words) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "links" + Math.random().toString(36).slice(2, 8), label: "Links", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    const files = { "Home.md": "# Home\n", "Contents.md": NOTE, "Guide.md": `# Guide\n\n${words}\n\n## What's new?\n\n${words}\n`, "Embedded.md": `# Embedded\n\n[Own part](#own-part)\n\n${words}\n\n## Own part\n\n${words}\n` };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  }, NOTE, words);
  await page.reload({ waitUntil: "networkidle0" });
  await page.evaluate(() => { location.hash = `#/${JSON.parse(localStorage.getItem("commonplace:repos"))[0].id}/Contents.md`; });
  await page.waitForFunction(() => document.querySelector(".preview .embed-page a[href*='own']"));
};
const LINK = (text) => `::-p-xpath(//article//a[normalize-space()="${text}"])`;
const follow = async (text, how = "Enter") => {
  await page.evaluate(() => document.querySelector("#main").scrollTo({ top: 0, behavior: "instant" }));
  if (how === "tap") await page.tap(LINK(text));
  else { await page.focus(LINK(text)); await page.keyboard.press("Enter"); }
};
// The nth heading with this text is at the top of the reading view (below the bars), and the note is still open.
const shown = (text, n = 0, note = "Contents.md") => page.waitForFunction((text, n, note) => {
  const heading = [...document.querySelectorAll("article.preview :is(h1, h2, h3, h4)")].filter((x) => x.dataset.heading === text)[n];
  const main = document.querySelector("#main").getBoundingClientRect();
  if (!heading?.offsetParent || !location.hash.split("?")[0].endsWith(`/${note}`)) return false;
  const top = heading.getBoundingClientRect().top - main.top;
  return top >= -2 && top < 160;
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
  await page.waitForFunction(() => /no heading “no such part”/.test(document.body.textContent));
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
  assert.ok(await page.$eval(".cm-content", (x) => x.textContent.includes("Mine.")) || await page.$eval("article.preview", (x) => x.textContent.includes("Mine.")));
  console.log("PASS the note keeps its unsaved text");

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
