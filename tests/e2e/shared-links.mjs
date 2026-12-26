// A GitHub link to a file opens that file in the vault on this device that has it; else a page says why, with the link.
// A made-up GitHub in the browser; nothing remote is contacted. Usage: BASE=http://127.0.0.1:<port>/ node shared-links.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
let offline = false;
const errors = [], unexpected = [], failed = [];
const check = (name, test) => { try { test(); console.log(`PASS ${name}`); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 14).join(" ").slice(0, 700)}`); } };
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const AT = "https://github.com/example/notes/blob/main/", LONG = "Text.\n\n".repeat(60);
const LINKS = {
  note: AT + "Notes/A%20page%20%231.md", heading: AT + "Notes/A%20page%20%231.md#the-second-part", encoded: AT + "Notes/%C5%81%C4%85ka.md", picture: "https://github.com/example/notes/raw/main/Pictures/dot.png",
  other: "https://github.com/Example/Garden/blob/plants/new/Wiki/Roses.md", self: AT + "Home.md#last", newer: AT + "Notes/New.md",
  gone: AT + "Notes/Gone.md", moved: AT + "Old/Moved.md", branch: "https://github.com/example/notes/blob/0a1b2c3/Home.md", folder: "https://github.com/example/garden/blob/plants/new/README.md",
  nowhere: "https://github.com/someone/else/blob/main/README.md", refused: "https://github.com/example/closed/blob/main/Home.md", lines: AT + "Home.md#L2", commit: "https://github.com/example/notes/commit/0a1b2c3",
};
const repos = {
  "example/notes": { "Home.md": `# Home\n\n${Object.entries(LINKS).map(([k, url]) => `- [${k}](${url})`).join("\n")}\n- bare ${LINKS.note}\n- <a href="https://example.com/" data-github="javascript:alert(1)">trap</a>\n\n${LONG}## Last\n\n${LONG}`,
    "Notes/A page #1.md": `# A page\n\n${LONG}## The second part\n\n${LONG}`, "Notes/Łąka.md": "# Meadow\n", "Notes/Moved.md": "# Moved\n", "Pictures/dot.png": PNG },
  "example/garden": { "README.md": "# Read me\n", "Wiki/Home.md": "# Garden\n", "Wiki/Roses.md": "# Roses\n" },
};
const page = await (await browser.createBrowserContext()).newPage();
page.setDefaultTimeout(20000);
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", async (r) => {
  try {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { unexpected.push(r.url()); return r.abort(); }
    if (offline) return r.abort();
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
    const all = Object.values(repos).flatMap((d) => Object.values(d));
    if (u.pathname === "/graphql") {
      const q = JSON.parse(r.postData()).query, repository = {};
      if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = all.find((t) => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text: String(text) }; }
      return r.respond(json({ data: { repository } }));
    }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    const docs = repos[/^\/repos\/([^/]+\/[^/]+)/.exec(u.pathname)?.[1].toLowerCase()];
    if (!docs) return r.respond(json({ message: "Not Found" }, 404));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: CORS, body: hash(JSON.stringify(docs)) });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const body = u.pathname.includes("/git/blobs/") ? all.find((t) => u.pathname.endsWith(hash(t))) : u.pathname.includes("/contents/") ? docs[decodeURIComponent(u.pathname.split("/contents/")[1])] : null;
    if (body == null) return r.respond(json({}, 404));
    if (/raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: CORS, body: Buffer.from(body) });
    return r.respond(json({ content: Buffer.from(body).toString("base64"), sha: hash(body) }));
  } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
});
await page.setViewport({ width: 1280, height: 860 });
await page.goto(BASE, { waitUntil: "networkidle0" });
const vault = (id, label, repo, extra = {}) => ({ id, label, owner: "example", repo, branch: "main", folder: "", home: "Home.md", vault: true, notes: "Notes", ...extra });
await page.evaluate((list) => {
  localStorage.clear();
  localStorage.setItem("commonplace:token", JSON.stringify("made-up"));
  localStorage.setItem("commonplace:repos", JSON.stringify(list));
  location.hash = "#/my-own-id/Home.md";
}, [vault("my-own-id", "My notes", "notes"), vault("g7", "Garden", "garden", { branch: "plants/new", folder: "Wiki" }), vault("c9", "Closed", "closed")]);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".preview h1");
const at = () => page.evaluate(() => decodeURIComponent(location.hash));
const home = async () => { await page.evaluate(() => { location.hash = "#/my-own-id/Home.md"; }); await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Home"); };
/** Presses the link of that name on Home, and gives the address and the main text once `done` is on the page. */
const press = async (name, done, touch = false) => {
  await home();
  let link;
  for (let i = 0; i < 20; i++) { // the note can be drawn again just after it opened: wait for a link that stays
    link = await page.evaluateHandle((name) => [...document.querySelectorAll(".note-body a")].find((a) => a.textContent.trim() === name), name);
    await new Promise((r) => setTimeout(r, 250));
    if (await link.evaluate((a) => !!a?.isConnected)) break;
  }
  await link.evaluate((a) => a.scrollIntoView({ block: "center" }));
  if (touch) await link.tap(); else await link.click();
  await page.waitForFunction((done) => document.querySelector("#main").textContent.includes(done) && !document.querySelector("#main .skeleton"), {}, done).catch(() => {});
  return { at: await at(), text: await page.$eval("#main", (m) => m.innerText), tabs: (await browser.pages()).length };
};
const tabs = (await browser.pages()).length;

const hrefs = await page.$$eval(".note-body a", (all) => Object.fromEntries(all.map((a) => [a.textContent.trim(), [a.getAttribute("href"), a.target]])));
const bare = await page.$$eval(".note-body li", (all) => all.find((li) => li.textContent.startsWith("bare")).querySelector("a").getAttribute("href"));
check("links to lines and commits stay on GitHub, in a new tab; so does one to a repo no vault here has, and another version", () => {
  for (const k of ["lines", "commit", "nowhere", "branch", "folder"]) assert.deepEqual(hrefs[k], [LINKS[k], "_blank"], k);
  assert.equal(hrefs.note[1], ""); assert.equal(bare, hrefs.note[0], "an address written as it is");
});
const note = await press("note", "Text.");
check("a link to a note opens it here, in the same tab", () => { assert.equal(note.at, "#/my-own-id/Notes/A page #1.md"); assert.equal(note.tabs, tabs); });
await press("heading", "The second part");
await new Promise((r) => setTimeout(r, 400));
const top = await page.evaluate(() => [...document.querySelectorAll(".preview h2")].find((x) => x.textContent.includes("second part")).getBoundingClientRect().top);
check("with a heading, it goes to the heading", () => assert.ok(top > 0 && top < 250, String(top)));
const encoded = await press("encoded", "Meadow");
check("a name with other letters opens", () => assert.equal(encoded.at, "#/my-own-id/Notes/Łąka.md"));
await press("picture", "\u0000");
const picture = await page.waitForFunction(() => document.querySelector(".image-view")?.naturalWidth > 0).then(() => at());
check("an attachment opens in the app", () => assert.equal(picture, "#/my-own-id/Pictures/dot.png"));
const other = await press("other", "Roses");
check("a file of another vault opens in that vault, with its own branch and folder", () => assert.equal(other.at, "#/g7/Roses.md"));
await home();
await page.evaluate(() => [...document.querySelectorAll(".note-body a")].find((a) => a.textContent.trim() === "self").click());
await new Promise((r) => setTimeout(r, 900));
const self = await page.evaluate(() => [...document.querySelectorAll(".preview h2")].find((x) => x.textContent.includes("Last")).getBoundingClientRect().top);
check("a link to a heading of the same note goes there", () => assert.ok(self > 0 && self < 250, String(self)));

repos["example/notes"]["Notes/New.md"] = "# Brand new\n";
const newer = await press("newer", "Brand new");
check("a file newer than the list here is found", () => assert.equal(newer.at, "#/my-own-id/Notes/New.md"));
const keeps = async (url) => { const href = await page.$eval(".empty a[target=_blank]", (a) => a.href).catch(() => ""); check(`the page keeps the link ${url}`, () => assert.equal(href, url)); };
const gone = await press("gone", "isn't in the vault");
check("a missing file is explained", () => assert.match(gone.text, /There's no Notes\/Gone\.md in My notes/));
await keeps(LINKS.gone);
const moved = await press("moved", "isn't in the vault");
check("a moved page is offered, not opened by itself", () => { assert.match(moved.text, /“Moved” is at Notes\/Moved\.md/); assert.match(moved.text, /Open that page/); });
const refused = await press("refused", "Couldn't open Closed");
check("a repo this token can't open is explained", () => assert.match(refused.text, /Couldn't open Closed/));
await keeps(LINKS.refused);

// A link from elsewhere: opened as the app's own address, or pasted into the search box.
const opened = async (url, done) => { await page.evaluate((h) => { location.hash = h; }, `#/open/${url.slice(8)}`); await page.waitForFunction((done) => document.querySelector("#main").textContent.includes(done), {}, done); return page.$eval("#main", (m) => m.innerText); };
for (const [k, says] of [["branch", "reads the branch main"], ["folder", "reads the folder Wiki"], ["nowhere", "no vault on this device reads that repo"]]) {
  const text = await opened(LINKS[k], says), last = await at();
  check(`${k}: it says why, and nothing else opens`, () => { assert.ok(text.includes(LINKS[k])); assert.match(last, /^#\/open\//); });
  await keeps(LINKS[k]);
}
await home();
await page.click("#filter"); await page.keyboard.type(LINKS.other);
await page.waitForSelector('#tree a[href^="#/open/"]');
const row = await page.$eval("#tree", (t) => t.innerText);
await page.screenshot({ path: `${OUT}/search.png` });
await page.keyboard.press("Tab");
for (let i = 0; i < 8 && !(await page.evaluate(() => document.activeElement.matches('#tree a[href^="#/open/"]'))); i++) await page.keyboard.press("Tab");
await page.keyboard.press("Enter");
await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Roses");
check("a link pasted into Search opens the file, by keyboard", () => assert.match(row, /Open Roses/));

// Copy link: the same on every device.
await page.evaluate(() => { navigator.clipboard.writeText = async (t) => { window.copied = t; }; document.querySelector("#title").focus(); });
await page.keyboard.press("Enter"); await page.waitForSelector("#title-menu"); await page.keyboard.press("Enter");
await page.waitForFunction(() => window.copied);
const copied = await page.evaluate(() => window.copied);
check("Copy link names the repo, not this device's ID for the vault", () => assert.equal(copied, `${BASE}#/open/github.com/example/garden/blob/plants/new/Wiki/Roses.md`));
await home();
await page.goto(copied, { waitUntil: "networkidle0" });
await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Roses");
check("the copied link opens the page", () => assert.ok(true));

offline = true;
const away = await press("gone", "GitHub can't be reached");
offline = false;
check("with no connection it doesn't say the file is gone", () => { assert.match(away.text, /GitHub can't be reached now/); assert.doesNotMatch(away.text, /deleted/); });
await page.reload({ waitUntil: "networkidle0" });
// Back skips the app's own address for the link; unsaved changes are asked about first.
await press("note", "Text.");
await page.goBack(); await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Home");
await press("other", "Roses");
await page.goBack(); await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent.trim() === "Home");
check("Back from a shared file goes to the note with the link", () => assert.ok(true));
// A printed or exported copy keeps GitHub's address.
const printed = await page.evaluate(async () => {
  const { createPrintView, clearPrintView } = await import("./src/print.js");
  createPrintView(document.querySelector(".preview"), "Home");
  const href = (name) => [...document.querySelectorAll("#print-note a")].find((a) => a.textContent.trim() === name).getAttribute("href"), out = [href("note"), href("other"), href("trap")];
  clearPrintView();
  return out;
});
check("a printed copy has the link to GitHub", () => assert.deepEqual(printed, [LINKS.note, LINKS.other, "https://example.com/"]));

// The link is the first page opened: the file list is there beside the message.
for (const k of ["nowhere", "gone"]) {
  await page.goto("about:blank");
  await page.goto(`${BASE}#/open/${LINKS[k].slice(8)}`, { waitUntil: "networkidle0" });
  await page.waitForSelector(".empty a[target=_blank]");
  const list = await page.waitForFunction(() => document.querySelector("#tree").textContent.includes("Notes"), { timeout: 5000 }).then(() => true, () => false);
  check(`${k}, opened first: the message, and the file list beside it`, () => assert.equal(list, true));
}
const fresh = await (await browser.createBrowserContext()).newPage();
fresh.on("pageerror", (e) => errors.push(e.message));
await fresh.setBypassServiceWorker(true);
await fresh.setViewport({ width: 1280, height: 860 });
await fresh.goto(`${BASE}#/open/${LINKS.note.slice(8)}`, { waitUntil: "networkidle0" });
const first = await fresh.evaluate(() => ({ text: document.querySelector("#main").innerText, bar: document.body.classList.contains("no-token") }));
await fresh.screenshot({ path: `${OUT}/not-set-up.png` });
check("a device with nothing set up says so, with the link and a way to set up", () => { assert.equal(first.bar, true); assert.match(first.text, /no vault on this device reads that repo/); assert.ok(first.text.includes(LINKS.note)); assert.match(first.text, /Set up the app/); });
await fresh.close();

for (const [name, width, scheme] of [["desktop-light", 1280, "light"], ["desktop-dark", 1280, "dark"], ["phone-light", 390, "light"], ["phone-dark", 390, "dark"]]) {
  await page.setViewport({ width, height: 844, hasTouch: width < 700, isMobile: width < 700 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.reload({ waitUntil: "networkidle0" }); // touch is read when the page loads
  const missing = await press("gone", "isn't in the vault", width < 700);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(`${name}: the missing page fits, with its link and a button to GitHub`, () => { assert.equal(wide, false); assert.ok(missing.text.includes(LINKS.gone)); assert.match(missing.text, /Open it on GitHub/); });
  await page.screenshot({ path: `${OUT}/${name}.png` });
}
check("no page errors, nothing remote", () => { assert.deepEqual(errors, []); assert.deepEqual(unexpected, []); });
await browser.close();
if (failed.length) { console.log(`${failed.length} failed`); process.exitCode = 1; }
