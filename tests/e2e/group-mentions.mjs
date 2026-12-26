// @all, @allhumans and @allagents: they reach the people and agents the vault's inboxes name, and nobody else; Seen
// clears one for one person; typing @ offers them; Read mode says who is in a group. A made-up vault in the browser.
// Usage: BASE=http://127.0.0.1:<port>/ node group-mentions.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [], remote = [], failed = [];
const check = (name, test) => { try { test(); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 14).join(" ").slice(0, 700)}`); return; } console.log(`PASS ${name}`); };
const F = "```", box = (login, owner) => `${F}needs-attention\nshow: mentions\nowner: ${owner}\nlogin: ${login}\n${F}\n`;
const docs = {
  "Home.md": "# Home\n",
  "Inboxes/Ann.md": `---\nowner: Ann Example\ngithub: ann-example\nagent_mention: anns-agent\n---\n# Ann\n\n${box("ann-example", "Ann Example")}`,
  "Inboxes/Bob.md": `---\nowner: Bob Example\ngithub: bob-example\n---\n# Bob\n\n${box("bob-example", "Bob Example")}`,
  "Stranger.md": `# Stranger\n\n${box("not-in-this-vault", "Someone Else")}`,
  "News.md": `# News\n\n@all The plan is new, please read it.\n@bob-example Read it.\n\n@allhumans Lunch is at noon.\n\n@allagents Use the new template.\n\nAsk @ann-example, or @all of us, about it. Not \`@all\` or all@all.example.\n\n${F}comments\n- **ann-example** · 2026-01-02 10:00 UTC\n\n    @all Ann wrote this comment.\n${F}\n`,
};
const page = await (await browser.createBrowserContext()).newPage();
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => {
  const u = new URL(r.url());
  if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
  remote.push(r.url()); return r.abort();
});
await page.setViewport({ width: 1280, height: 900 });
await page.goto(BASE, { waitUntil: "networkidle0" });
await page.evaluate(async (list) => {
  localStorage.clear();
  const { LocalSource } = await import("./src/local.js"), repo = { id: "group", label: "Group", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", inbox: "Inboxes/Ann.md", inboxes: "Inboxes", vault: true };
  await new LocalSource().create(repo, { seed: list.map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
  localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
}, Object.entries(docs));
const open = async (path) => {
  await page.evaluate((path) => history.replaceState(null, "", `#/group/${path}`), path);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview h1");
};
/** The texts of the box: the open rows, and those under Seen. */
const rows = async (path) => {
  await open(path);
  await page.waitForFunction(() => document.querySelector(".attention-list") && !document.querySelector(".attention-list [data-waits]"));
  return page.evaluate(() => {
    const said = (el) => el.querySelector(":scope > .attention-text")?.textContent ?? "";
    const top = document.querySelector(".attention-list");
    return { open: [...top.children].map(said).filter(Boolean), seen: [...top.querySelectorAll(".attention-seen .attention-list > li")].map(said) };
  });
};
const PLAN = "@all The plan is new, please read it.", LUNCH = "@allhumans Lunch is at noon.", ASK = "Ask @ann-example, or @all of us, about it. Not `@all` or all@all.example.", HERS = "@all Ann wrote this comment.";

const ann = await rows("Inboxes/Ann.md");
check("Ann gets @all and @allhumans, a line with both her name and @all once, and not @allagents or her own comment", () => assert.deepEqual([...ann.open].sort(), [ASK, LUNCH, PLAN].sort()));
const bob = await rows("Inboxes/Bob.md");
check("Bob gets them too, with Ann's comment; the reply under the first one doesn't clear it", () => assert.deepEqual([...bob.open].sort(), ["@bob-example Read it.", ASK, HERS, LUNCH, PLAN].sort()));
const stranger = await rows("Stranger.md");
check("a login no inbox has gets none", () => assert.deepEqual(stranger.open, []));

/** Presses Seen on a row of Ann's box and opens it again. */
const markSeen = async (text) => {
  const before = (await rows("Inboxes/Ann.md")).seen.length;
  await page.evaluate((text) => [...document.querySelectorAll(".attention-list > li")].find((li) => li.querySelector(":scope > .attention-text")?.textContent === text).querySelector(".attention-seen-btn").click(), text);
  await page.waitForFunction((n) => document.querySelectorAll(".attention-seen .attention-list > li").length > n, {}, before);
  await new Promise((r) => setTimeout(r, 500));
};
const dot = (on) => page.waitForFunction((on) => document.querySelector("#inbox-btn").classList.contains("has-dot") === on, { timeout: 5000 }, on).then(() => true, () => false);
await markSeen(PLAN);
const annLater = await rows("Inboxes/Ann.md"), bobLater = await rows("Inboxes/Bob.md");
await page.screenshot({ path: `${OUT}/box.png` });
check("Seen clears it for Ann, also after a reload, and only for Ann", () => { assert.deepEqual(annLater.seen, [PLAN]); assert.equal(annLater.open.includes(PLAN), false); assert.ok(bobLater.open.includes(PLAN)); });

await markSeen(ASK);
await rows("Inboxes/Ann.md");
const lit = await dot(true); // only @allhumans is left
await markSeen(LUNCH);
await rows("Inboxes/Ann.md");
const out = await dot(false);
check("a group mention alone lights the Inbox dot, until it's seen", () => assert.deepEqual([lit, out], [true, true]));

for (const [name, width, scheme] of [["desktop-light", 1280, "light"], ["desktop-dark", 1280, "dark"], ["phone-light", 390, "light"], ["phone-dark", 390, "dark"]]) {
  await page.setViewport({ width, height: 844 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await open("News.md");
  await page.waitForSelector(".mention.group");
  // By touch on the phone, by keyboard on a computer: it says who is in the group.
  if (width < 700) await page.click(".note-body .mention.group"); else { await page.focus(".note-body .mention.group"); await page.keyboard.press("Enter"); }
  const told = await page.$eval("#toast", (t) => (t.classList.contains("show") ? t.textContent : ""));
  check(`${name}: pressing a group says who is in it`, () => assert.equal(told, "Everyone in this vault: Ann Example, Bob Example, Ann Example's agent"));
  const said = await page.$$eval(".note-body .mention.group", (all) => all.map((m) => [m.textContent, m.title]));
  check(`${name}: Read mode says who is in each group`, () => {
    assert.deepEqual(said.slice(0, 3), [["@all", "Everyone in this vault: Ann Example, Bob Example, Ann Example's agent"], ["@allhumans", "All people in this vault: Ann Example, Bob Example"], ["@allagents", "All agents in this vault: Ann Example's agent"]]);
  });
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(`${name}: nothing runs off the page`, () => assert.equal(wide, false));
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

await page.setViewport({ width: 1280, height: 900 });
await open("News.md");
await page.click("#mode button:nth-child(2)");
await page.click(".cm-content");
await page.keyboard.down("Control"); await page.keyboard.press("Home"); await page.keyboard.up("Control");
await page.keyboard.press("End"); await page.keyboard.type("\n\n@");
await page.waitForSelector(".cm-tooltip-autocomplete li");
const bare = await page.$$eval(".cm-tooltip-autocomplete li .cm-completionLabel", (l) => l.map((x) => x.textContent));
check("after a bare @, people and agents come first and the groups last", () => assert.deepEqual(bare, ["@ann-example", "@anns-agent", "@bob-example", "@all", "@allagents", "@allhumans"]));
await page.keyboard.type("all");
await page.waitForSelector(".cm-tooltip-autocomplete li");
const offered = await page.$$eval(".cm-tooltip-autocomplete li", (l) => l.map((x) => x.textContent));
await page.screenshot({ path: `${OUT}/typing.png` });
check("typing @all offers the three groups, with what they mean", () => { for (const o of ["@allEveryone in this vault", "@allhumansAll people in this vault", "@allagentsAll agents in this vault"]) assert.ok(offered.includes(o), `${o} in ${JSON.stringify(offered)}`); });
await page.keyboard.type("h"); await new Promise((r) => setTimeout(r, 300)); await page.keyboard.press("Enter");
const line = await page.$$eval(".cm-line", (l) => l.map((x) => x.textContent).find((t) => t.startsWith("@allh")));
check("choosing one by keyboard writes it", () => assert.equal(line, "@allhumans"));
check("no page errors, nothing remote", () => { assert.deepEqual(errors, []); assert.deepEqual(remote, []); });
await browser.close();
if (failed.length) { console.log(`${failed.length} failed`); process.exitCode = 1; }
