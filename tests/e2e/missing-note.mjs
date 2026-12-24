// An address with no note behind it offers to create the note, and Home. A made-up GitHub and vaults in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8843/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest("hex"); // text, or a picture's bytes
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
const errors = [], unexpected = [];

/** A page with one repo, on GitHub (`push`: whether this person can save to it) or, without `push`, in the browser. */
async function open(docs, { push = null, vault = false, notes = "", partial = null } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage(), f = { context, page, docs, saves: [], beforeSave: null, offline: false };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setBypassServiceWorker(true);
  await page.setViewport({ width: 1280, height: 800 });
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    try {
      const u = new URL(r.url()), at = () => decodeURIComponent(u.pathname.split("/contents/")[1]);
      if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
      if (u.origin !== "https://api.github.com") { unexpected.push(r.url()); return r.abort(); }
      if (f.offline) return r.abort();
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
      if (r.method() === "PUT") {
        const answer = await f.beforeSave?.();
        if (answer) return r.respond(answer);
        const path = at(), body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64").toString("utf8");
        if (docs[path] != null && body.sha !== hash(docs[path])) return r.respond(json({ message: "Invalid request.\n\n\"sha\" wasn't supplied." }, 422));
        docs[path] = text; f.saves.push({ path, text });
        return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "saved" + f.saves.length } }));
      }
      if (u.pathname === "/graphql") {
        const q = JSON.parse(r.postData()).query, repository = {};
        if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
        for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find((t) => hash(t) === m[2]);
          repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: CORS, body: hash(JSON.stringify(docs)) });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).filter(([path]) => !partial?.includes(path)).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: !!partial }));
      const blob = u.pathname.includes("/git/blobs/") && /raw/.test(r.headers().accept ?? "") && Object.values(docs).find((t) => u.pathname.endsWith(hash(t)));
      if (blob) return r.respond({ status: 200, contentType: "application/octet-stream", headers: CORS, body: Buffer.from(blob) });
      const text = u.pathname.includes("/git/blobs/") ? Object.values(docs).find((t) => u.pathname.endsWith(hash(t))) : u.pathname.includes("/contents/") ? docs[at()] : null;
      return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (docs, remote, vault, notes) => {
    localStorage.clear();
    const repo = { id: "notes", label: "Notes", owner: remote ? "example" : "", repo: remote ? "notes" : "", branch: remote ? "main" : "", folder: "", home: "Home.md", notes, vault, ...(remote ? {} : { local: "browser" }) };
    if (remote) localStorage.setItem("commonplace:token", JSON.stringify("made-up"));
    else {
      const { LocalSource } = await import("./src/local.js");
      await new LocalSource().create(repo, { seed: Object.entries(docs).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    }
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    location.hash = "#/notes/Home.md";
  }, docs, push != null, vault, notes);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview h1");
  return f;
}
const go = async (page, path) => {
  await page.evaluate((path) => { location.hash = `#/notes/${path.split("/").map(encodeURIComponent).join("/")}`; }, path);
  await page.waitForFunction((path) => /No such file/.test(document.querySelector("#main h2")?.textContent) && document.querySelector("#main").textContent.includes(path), {}, path);
};
const offers = (page) => page.$$eval("#main .empty .btn", (all) => all.map((b) => b.textContent.trim()));
const text = (page) => page.$eval(".cm-content", async (node) => {
  const { EditorView } = await import(new URL("vendor/vendor.js", location.href).href);
  return EditorView.findFromDOM(node.closest(".cm-editor")).state.doc.toString();
});
const writing = (page) => page.waitForFunction(() => document.activeElement?.classList.contains("cm-content"), { timeout: 8000 });
const where = (page) => page.evaluate(() => decodeURIComponent(location.hash));
const toast = (page, words) => page.waitForFunction((words) => document.querySelector("#toast")?.textContent.includes(words), {}, words);
const HOME = { "Home.md": "# Home\n\nWelcome.\n", "Other.md": "# Other\n" };

try {
  for (const scheme of ["light", "dark"]) for (const [size, width, height] of [["desktop", 1280, 800], ["phone", 390, 800]]) {
    const { context, page } = await open(HOME);
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await page.setViewport({ width, height, hasTouch: size === "phone", isMobile: size === "phone" });
    await go(page, "Ideas/New one.md");
    assert.deepEqual(await offers(page), ["Create this note", "Go to Home"]);
    const boxes = await page.$$eval("#main .empty .btn", (all) => all.map((b) => { const r = b.getBoundingClientRect(); return [r.height, r.left, r.right]; }));
    assert.ok(boxes.every(([h, l, r]) => h >= 40 && l >= 0 && r <= width), JSON.stringify(boxes));
    await new Promise((r) => setTimeout(r, 400)); // the colours fade in
    await page.screenshot({ path: `${OUT}/missing-${size}-${scheme}.png` });
    const press = async (n) => { const b = (await page.$$("#main .empty .btn"))[n]; if (size === "phone") await b.tap(); else { await b.focus(); await page.keyboard.press("Enter"); } };
    await press(1);
    await page.waitForFunction(() => /Welcome/.test(document.querySelector(".preview")?.textContent));
    assert.equal(await where(page), "#/notes/Home.md");
    await go(page, "Ideas/New one.md");
    await press(0); await writing(page);
    await page.keyboard.type("Mine.");
    assert.equal(await where(page), "#/notes/Ideas/New one.md");
    assert.equal(await text(page), "# New one\n\nMine.");
    await context.close();
    console.log(`PASS ${size} ${scheme}: Go to Home goes home, and Create this note makes it at its address, ready to type in`);
  }

  { // What can't be made as a note offers only Home.
    const { context, page } = await open(HOME);
    for (const path of ["picture.png", ".hidden.md", "a/../b.md", "what?.md", "..md", " .github/x.md", "\u202egnp.md"]) {
      await go(page, path);
      assert.deepEqual(await offers(page), ["Go to Home"], path);
    }
    await page.evaluate(() => { location.hash = "#/notes/Two%0Alines.md"; });
    await page.waitForFunction(() => /Two\nlines/.test(document.querySelector("#main .empty p")?.textContent));
    assert.deepEqual(await offers(page), ["Go to Home"], "a line break in the name");
    // A long name without spaces stays on a phone's screen.
    await page.setViewport({ width: 320, height: 640, isMobile: true, hasTouch: true });
    await go(page, `${"Long_name_".repeat(12)}.md`);
    assert.ok(await page.$eval("#main", (m) => m.scrollWidth <= m.clientWidth));
    await context.close();
    console.log("PASS a picture, or a name a note can't have, offers only Home");
  }

  { // The file system or the vault's rules allow one page of a name: the one that's there is offered.
    const { context, page } = await open({ ...HOME, "Ideas/Moved.md": "# Moved\n\nIts new place.\n" }, { vault: true });
    await go(page, "Old/Moved.md");
    assert.deepEqual(await offers(page), ["Open that page", "Go to Home"]);
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => /Its new place/.test(document.querySelector(".preview")?.textContent));
    assert.equal(await where(page), "#/notes/Ideas/Moved.md");
    await go(page, "OTHER.md");
    assert.deepEqual(await offers(page), ["Open that page", "Go to Home"]);
    await context.close();
    const plain = await open({ ...HOME, "Ideas/Moved.md": "# Moved\n", "D#/Old.md": "# Old\n" });
    await go(plain.page, "Old/Moved.md");
    assert.deepEqual(await offers(plain.page), ["Create this note", "Go to Home"]);
    await go(plain.page, "OTHER.md");
    assert.deepEqual(await offers(plain.page), ["Open that page", "Go to Home"]);
    // A folder that's there can have a name New note wouldn't make.
    await go(plain.page, "C#/New.md");
    assert.deepEqual(await offers(plain.page), ["Go to Home"]);
    await go(plain.page, "D#/New.md");
    assert.deepEqual(await offers(plain.page), ["Create this note", "Go to Home"]);
    // A folder written with other capitals is the same folder.
    await go(plain.page, "ideas/deeper/New one.md");
    await plain.page.click("#main .empty .btn"); await writing(plain.page);
    assert.equal(await where(plain.page), "#/notes/Ideas/deeper/New one.md");
    await plain.context.close();
    console.log("PASS a page that was moved, or is written with other capitals, is offered instead of a second one");
  }

  { // Someone who can only read.
    const { context, page, saves } = await open({ ...HOME }, { push: false });
    await go(page, "New one.md");
    assert.deepEqual(await offers(page), ["Go to Home"]);
    assert.equal(saves.length, 0);
    await context.close();
    console.log("PASS someone who can only read is offered only Home");
  }

  { // On GitHub: one save, however fast it's pressed; an error keeps the button; a note made meanwhile isn't overwritten.
    const f = await open({ ...HOME }, { push: true }), { page } = f;
    await go(page, "New one.md");
    f.beforeSave = () => json({ message: "Not allowed here" }, 403);
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => document.querySelector("#main .missing-said.bad[role=alert]")?.textContent === "It wasn't created: Not allowed here");
    assert.deepEqual(await offers(page), ["Create this note", "Go to Home"]);
    assert.ok(await page.$eval("#main .empty .btn", (b) => !b.hasAttribute("aria-disabled") && b === document.activeElement));
    f.beforeSave = null;
    await page.evaluate(() => { const b = document.querySelector("#main .empty .btn"); b.click(); b.click(); });
    await writing(page);
    assert.deepEqual(f.saves, [{ path: "New one.md", text: "# New one\n\n" }]);
    await page.evaluate(() => { location.hash = "#/notes/Home.md"; });
    await page.waitForFunction(() => location.hash === "#/notes/Home.md" && document.querySelector(".cm-content")?.textContent.includes("Welcome"));
    await go(page, "Shared.md");
    f.docs["Shared.md"] = "# Shared\n\nSomeone else's words.\n";
    await page.click("#main .empty .btn");
    await toast(page, "is there already");
    await page.waitForFunction(() => /Someone else's words/.test(document.querySelector("#main").textContent));
    // Made in the moment between the look and the save: GitHub refuses, and it opens as it is.
    await go(page, "Tight.md");
    f.beforeSave = () => { f.docs["Tight.md"] = "# Tight\n\nFirst by a second.\n"; };
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => /First by a second/.test(document.querySelector("#main").textContent));
    assert.equal(f.docs["Tight.md"], "# Tight\n\nFirst by a second.\n");
    f.beforeSave = null;
    assert.equal(f.docs["Shared.md"], "# Shared\n\nSomeone else's words.\n");
    assert.equal(f.saves.length, 1);
    // Leaving while it saves stays where the person went.
    await go(page, "Slow.md");
    let letGo; f.beforeSave = () => new Promise((done) => { letGo = () => done(null); });
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => document.querySelector("#main .missing-said[role=status]")?.textContent === "Creating…");
    while (!letGo) await new Promise((r) => setTimeout(r, 20));
    await page.evaluate(() => { location.hash = "#/notes/Other.md"; });
    await page.waitForFunction(() => /Other/.test(document.querySelector("#main .cm-content, #main .preview")?.textContent));
    letGo(); await toast(page, "Created Slow");
    assert.equal(await where(page), "#/notes/Other.md");
    await f.context.close();
    console.log("PASS on GitHub it's one save; an error can be tried again, a note made meanwhile opens unchanged, and leaving meanwhile stays left");
  }
  { // GitHub sent only part of the file list.
    // A 1 by 1 picture: its bytes aren't text, so reading it as text and keeping that would damage it.
    const dot = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
    const partial = ["Far.md", "dot.png"], f = await open({ ...HOME, "Far.md": "# Far\n\nNot in the list.\n" }, { push: true, partial }), { page } = f;
    await page.evaluate(() => { location.hash = "#/notes/Far.md"; });
    await page.waitForFunction(() => /Not in the list/.test(document.querySelector(".preview")?.textContent));
    f.docs["dot.png"] = dot;
    for (const visit of ["first", "second"]) { // the second one reads what this device kept
      await page.evaluate(() => { location.hash = "#/notes/dot.png"; });
      if (visit === "second") await page.reload({ waitUntil: "networkidle0" });
      // A damaged picture can't be drawn: it has no width.
      await page.waitForFunction(() => { const img = document.querySelector("img.image-view"); return img?.src && img.complete; }, { timeout: 8000 });
      assert.equal(await page.$eval("img.image-view", (img) => img.naturalWidth), 1, `${visit} visit`);
      await new Promise((r) => setTimeout(r, 600)); // what's kept is written
    }
    await go(page, "Nowhere.md");
    assert.deepEqual(await offers(page), ["Create this note", "Go to Home"]);
    // Made meanwhile, and still not in the part GitHub sends: it opens, and isn't overwritten.
    f.docs["Nowhere.md"] = "# Nowhere\n\nMade by someone.\n"; partial.push("Nowhere.md");
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => /Made by someone/.test(document.querySelector("#main").textContent));
    assert.equal(f.saves.length, 0);
    await f.context.close();
    console.log("PASS with part of the file list, a note or picture that's there opens whole, and a note that isn't is offered");
  }
  { // With no connection: the note waits on this device, and the file list keeps the files that aren't kept here.
    const f = await open({ ...HOME, "photo.png": "not kept on this device until it's opened" }, { push: true }), { page } = f;
    const listed = () => page.$$eval("#tree .row.file", (all) => all.map((a) => a.dataset.path));
    await page.waitForFunction(async () => (await indexedDB.databases()).length > 0);
    await new Promise((r) => setTimeout(r, 1500)); // the copy on this device is written
    await go(page, "On the train.md");
    assert.ok((await listed()).includes("photo.png"));
    f.offline = true;
    await page.click("#main .empty .btn"); await writing(page);
    assert.equal(await text(page), "# On the train\n\n");
    assert.ok((await listed()).includes("photo.png") && (await listed()).includes("On the train.md"), JSON.stringify(await listed()));
    await f.context.close();
    console.log("PASS with no connection the note is made on this device, and the file list stays whole");
  }
  { // Moved since the page was drawn, in a vault that allows one page of a name.
    const f = await open({ ...HOME }, { push: true, vault: true }), { page } = f;
    await go(page, "Old/Plan.md");
    assert.deepEqual(await offers(page), ["Create this note", "Go to Home"]);
    f.docs["New/Plan.md"] = "# Plan\n";
    await page.click("#main .empty .btn");
    await page.waitForFunction(() => /Open that page/.test(document.querySelector("#main").textContent));
    assert.equal(f.saves.length, 0);
    await f.context.close();
    console.log("PASS a page made elsewhere meanwhile is offered, and no second one is made");
  }
  assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
  console.log("PASS no page errors or outside requests");
} finally { await browser.close(); }
