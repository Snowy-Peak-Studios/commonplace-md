// Moving a note to another folder: by drag, by keyboard and by touch, on a made-up GitHub and in vaults on the device.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8847/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = text => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const DOCS = {
  "Home.md": "# Home\n\nSee [[Plan]], [[Ideas/Plan]] and [the plan](Ideas/Plan.md).\n",
  "Inbox.md": "# Inbox\n",
  "Ideas/Plan.md": "---\nparent: \"[[Home]]\"\nmood: good\n---\n# Plan\n\nGoes with [the other](Other.md) and [[Other]].\n",
  "Ideas/Other.md": "# Other\n",
  "Ideas/Deep/Down.md": "# Down\n",
  "Archive/Old.md": "# Old\n\n[p](../Ideas/Plan.md)\n",
  "Archive/2025/Note.md": "# Note\n",
  "Archive/Other name/Other.md": "# Second other\n",
};
const MOVED = { ...DOCS, "Home.md": "# Home\n\nSee [[Plan]], [[Archive/Plan]] and [the plan](Archive/Plan.md).\n",
  "Archive/Old.md": "# Old\n\n[p](Plan.md)\n",
  "Archive/Plan.md": "---\nparent: \"[[Home]]\"\nmood: good\n---\n# Plan\n\nGoes with [the other](../Ideas/Other.md) and [[Other]].\n" };
delete MOVED["Ideas/Plan.md"];

async function fixture({ local = "", readOnly = false, width = 1280, scheme = "light", at = "Home.md", start = DOCS } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setBypassServiceWorker(true);
  page.setDefaultTimeout(10000);
  await page.setViewport({ width, height: 850, isMobile: width < 600, hasTouch: width < 600 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  const f = { context, page, docs: { ...start }, commits: [], errors: [], unexpected: [], race: null, refuse: 0, hold: null, head: 1 };
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,PATCH,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version,If-None-Match" };
  let staged = null;
  page.on("pageerror", e => f.errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async r => { try {
    const u = new URL(r.url()), body = r.postData() ? JSON.parse(r.postData()) : null, docs = f.docs;
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { f.unexpected.push(r.url()); return r.abort(); }
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: cors });
    if (u.pathname === "/graphql") {
      const q = body.query, repository = {};
      if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: null } }));
      for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = Object.values(docs).find(t => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text, isBinary: false }; }
      for (const m of q.matchAll(/(f\d+): object\(expression: ("(?:[^"\\]|\\.)*")\)/g)) { const path = JSON.parse(m[2]).replace(/^[^:]*:/, ""); repository[m[1]] = docs[path] == null ? null : { oid: hash(docs[path]) }; }
      return r.respond(json({ data: { repository } }));
    }
    const git = u.pathname.split("/git/")[1];
    if (r.method() === "POST" && git === "trees") { staged = body.tree; return r.respond(json({ sha: "tree" })); }
    if (r.method() === "POST" && git === "commits") { staged.message = body.message; return r.respond(json({ sha: `head${f.head + 1}` })); }
    if (r.method() === "PATCH") {
      if (f.hold) await f.hold;
      if (f.refuse) return r.respond(json({ message: "Not a fast forward" }, f.refuse));
      const texts = new Map(Object.values(docs).map(t => [hash(t), t]));
      for (const e of staged) { if (e.sha === null) delete docs[e.path]; else docs[e.path] = e.content ?? texts.get(e.sha); }
      f.commits.push(staged); f.head++; return r.respond(json({}));
    }
    if (r.method() !== "GET") { f.unexpected.push(r.method() + " " + r.url()); return r.respond(json({}, 403)); }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: !readOnly } }));
    if (git?.startsWith("ref/")) { if (f.race) { f.race(); f.race = null; f.head++; } return r.respond(json({ object: { sha: `head${f.head}` } })); }
    if (git?.startsWith("commits/")) return r.respond(json({ tree: { sha: "headtree" } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, headers: cors, contentType: "text/plain", body: `head${f.head}` });
    if (git?.startsWith("trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    if (u.pathname.includes("/contents/")) { const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])]; return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) })); }
    return r.respond(json({}, 404));
  } catch (e) { f.errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); } });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (local, docs, at) => {
    localStorage.clear();
    const repo = { id: "notes", label: "My notes", owner: local ? "" : "example-owner", repo: local ? "" : "example-notes", branch: local ? "" : "main", folder: "", home: "Home.md", inbox: "Inbox.md", notes: "", vault: false, ...(local ? { local } : {}) };
    if (local) {
      const { LocalSource } = await import("./src/local.js");
      let handle = null;
      if (local === "folder") { const root = await navigator.storage.getDirectory(); handle = await root.getDirectoryHandle("vault", { create: true }); }
      await new LocalSource().create(repo, { handle, seed: Object.entries(docs).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    } else { localStorage.setItem("commonplace:token", '"fixture-token"'); localStorage.setItem("commonplace:user", JSON.stringify({ login: "example-user" })); }
    localStorage.setItem("commonplace:discovery", JSON.stringify({ at: Date.now() }));
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:openFolders", JSON.stringify(["Ideas"]));
    localStorage.setItem("commonplace:mode", '"read"');
    history.replaceState(null, "", "#/notes/" + encodeURI(at));
  }, local, f.docs, at);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview h1");
  f.texts = async () => (local ? page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), src = new LocalSource(), r = JSON.parse(localStorage.getItem("commonplace:repos"))[0], out = {};
    for (const e of (await src.tree(r)).tree) out[e.path] = (await src.readText(r, e.path)).text;
    return out;
  }) : f.docs);
  f.done = async () => { assert.deepEqual([f.errors, f.unexpected], [[], []]); await context.close(); };
  return f;
}
const box = "dialog.modal[open]", ok = `${box} .btn.primary`;
const row = path => `#tree a.row.file[data-path="${path}"]`, folder = path => `#tree details[data-folder="${path}"]`;
const dialogSays = (page, re) => page.waitForFunction((box, re) => new RegExp(re).test(document.querySelector(box)?.innerText ?? ""), {}, box, re.source);
const toast = (page, re) => page.waitForFunction(re => new RegExp(re).test(document.querySelector("#toast")?.textContent ?? ""), {}, re.source);
const same = (a, b) => assert.deepEqual(Object.fromEntries(Object.entries(a).sort()), Object.fromEntries(Object.entries(b).sort()));
const middle = async (page, sel) => { const el = await page.waitForSelector(sel); await el.evaluate(e => e.scrollIntoView({ block: "nearest" })); return el.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 2, 14) }; }); };
/** A real mouse drag; `rest` runs while the button is still down over the last place. */
async function drag(page, from, to, rest) {
  const a = await middle(page, from);
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 6, a.y + 6, { steps: 3 });
  const b = await middle(page, to);
  await page.mouse.move(b.x, b.y, { steps: 6 }); await page.mouse.move(b.x + 2, b.y);
  await rest?.();
  await page.mouse.up();
}
/** A held drag tells the page where it is again and again; this mouse does so only when it moves. */
const rest = async (page, at) => { for (let i = 1; i < 4; i++) await page.mouse.move(at.x + i, at.y); };
const reload = async page => { await page.$eval(row("Ideas/Plan.md"), e => { e.dataset.old = "1"; }); await page.click("#reload-btn"); await page.waitForSelector(row("Ideas/Plan.md") + ":not([data-old])"); await page.waitForSelector(".preview h1"); };
const opened = (page, path) => page.waitForFunction(path => decodeURIComponent(location.hash) === "#/notes/" + path && document.querySelector(".preview h1"), {}, path);
try {
  // By mouse, on GitHub: the note goes in one commit with the notes whose links change; its own bytes and properties stay.
  {
    const f = await fixture(), { page } = f;
    await drag(page, row("Ideas/Plan.md"), folder("Archive") + " > summary", async () => {
      await page.waitForSelector(folder("Archive") + ".drop-here");
      await page.screenshot({ path: `${OUT}/drag-desktop-light.png` });
    });
    await dialogSays(page, /It will be Archive\/Plan\.md\. Links to it keep working/);
    assert.equal(await page.$(".drop-here"), null);
    assert.equal(f.commits.length, 0, "a drop asks first");
    await page.click(box + " .modal-foot .btn"); await page.waitForFunction(box => !document.querySelector(box), {}, box);
    same(f.docs, DOCS);
    await drag(page, row("Ideas/Plan.md"), folder("Archive") + " > summary"); await page.waitForSelector(box); await page.click(ok);
    await toast(page, /Moved Plan to Archive, and updated the links in 2 other notes/);
    same(f.docs, MOVED);
    assert.equal(f.commits.length, 1); assert.equal(f.commits[0].message, "Move Ideas/Plan.md to Archive from Commonplace.md");
    await page.waitForSelector(row("Archive/Plan.md")); assert.equal(await page.$(row("Ideas/Plan.md")), null);
    // The open page is one of the changed ones: it shows its new text, and its link opens the note.
    await page.waitForFunction(() => [...document.querySelectorAll(".preview a")].filter(a => a.getAttribute("href") === "#/notes/Archive/Plan.md").length === 3);
    await page.evaluate(() => [...document.querySelectorAll(".preview a")].at(-1).click()); await opened(page, "Archive/Plan.md");
    // Back to the top level, on the list's empty part, and into a folder inside a closed one, which opens while the drag rests on it.
    await drag(page, row("Archive/Plan.md"), ".side-files", () => page.waitForSelector("#tree.drop-here")); await dialogSays(page, /It will be Plan\.md/); await page.click(ok);
    await opened(page, "Plan.md"); assert.match(f.docs["Plan.md"], /\(Ideas\/Other\.md\)/);
    await page.$eval(folder("Archive"), d => { d.open = false; });
    const a = await middle(page, row("Plan.md")); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(a.x + 6, a.y - 6, { steps: 3 });
    let b = await middle(page, folder("Archive") + " > summary"); await page.mouse.move(b.x, b.y, { steps: 6 }); await rest(page, b); await page.waitForSelector(folder("Archive") + "[open]");
    b = await middle(page, folder("Archive/2025") + " > summary"); await page.mouse.move(b.x, b.y, { steps: 6 }); await rest(page, b); await page.waitForSelector(folder("Archive/2025") + ".drop-here"); await page.mouse.up();
    await dialogSays(page, /It will be Archive\/2025\/Plan\.md/); await page.keyboard.press("Escape"); await page.waitForFunction(box => !document.querySelector(box), {}, box);
    // Its own folder is no target, and a file that isn't a note can't be dragged there.
    await drag(page, row("Ideas/Other.md"), folder("Ideas") + " > summary", async () => assert.equal(await page.$(".drop-here"), null)); assert.equal(await page.$(box), null);
    assert.equal(f.commits.length, 2); await f.done();
  }
  console.log("PASS a drag in the file list asks, then moves the note and the links to it in one commit; cancel changes nothing");

  // By keyboard, in vaults on the device.
  for (const local of ["browser", "folder"]) {
    const f = await fixture({ local, at: "Ideas/Plan.md" }), { page } = f;
    await page.evaluate(() => { document.querySelector("#title").focus(); }); await page.keyboard.press("Enter"); await page.waitForSelector("#title-menu");
    await page.keyboard.press("ArrowUp"); assert.match(await page.evaluate(() => document.activeElement.textContent), /Move to a folder/); await page.keyboard.press("Enter");
    await page.waitForSelector(box); assert.equal(await page.evaluate(() => document.activeElement.tagName), "SELECT"); assert.equal(await page.$eval(ok, b => b.disabled), true, "it's there already");
    await page.keyboard.type("Archive"); await dialogSays(page, /It will be Archive\/Plan\.md/);
    await page.keyboard.press("Tab"); await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    await opened(page, "Archive/Plan.md"); same(await f.texts(), MOVED); await f.done();
  }
  console.log("PASS a vault on this device (browser, folder): moved with the keyboard alone, with its links");

  // By touch, and how it looks.
  for (const scheme of ["light", "dark"]) for (const width of [1280, 390]) {
    const f = await fixture({ width, scheme, at: "Ideas/Plan.md" }), { page } = f, press = sel => (width < 600 ? page.tap(sel) : page.click(sel));
    await press("#more > summary"); await press("#move-note-btn"); await page.waitForSelector(box);
    await page.select(box + " select", "Archive/Other name"); await dialogSays(page, /It will be Archive\/Other name\/Plan\.md/);
    const fits = await page.$eval(box, d => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && d.scrollWidth <= d.clientWidth; }); assert.equal(fits, true);
    await page.waitForFunction(box => document.querySelector(box).getAnimations({ subtree: true }).every(a => a.playState === "finished"), {}, box);
    await page.screenshot({ path: `${OUT}/dialog-${width < 600 ? "phone" : "desktop"}-${scheme}.png` });
    await press(ok); await opened(page, "Archive/Other name/Plan.md");
    // There, a bare [[Other]] would mean the page beside it: it still leads to the one it did.
    assert.match(f.docs["Archive/Other name/Plan.md"], /\[the other\]\(\.\.\/\.\.\/Ideas\/Other\.md\) and \[\[Ideas\/Other\|Other\]\]/); await f.done();
  }
  console.log("PASS a phone and a desktop, light and dark: the More menu's Move to a folder fits and works by touch");

  // Names that are taken, pages the settings name, unsaved text, read-only vaults.
  {
    const f = await fixture({ at: "Ideas/Other.md" }), { page } = f, open = async () => { await page.click("#more > summary"); await page.click("#move-note-btn"); };
    f.docs["Archive/plan.md"] = "x"; await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".preview h1");
    await open(); await page.waitForSelector(box); await page.select(box + " select", "Archive/Other name");
    await dialogSays(page, /Archive\/Other name\/Other\.md already exists/); assert.equal(await page.$eval(ok, b => b.disabled), true); await page.keyboard.press("Escape");
    await page.evaluate(() => { location.hash = "#/notes/Ideas/Plan.md"; }); await opened(page, "Ideas/Plan.md");
    await open(); await page.waitForSelector(box); await page.select(box + " select", "Archive"); await dialogSays(page, /Archive\/plan\.md already exists/); await page.keyboard.press("Escape");
    for (const [path, said] of [["Home.md", /this vault's Home page/], ["Inbox.md", /this vault's Inbox/]]) { await page.evaluate(path => { location.hash = "#/notes/" + path; }, path); await opened(page, path); await open(); await toast(page, said); assert.equal(await page.$(box), null); }
    // Unsaved text in the note itself stops it at once; in a note whose links would change, when it's asked to go.
    await page.evaluate(() => { location.hash = "#/notes/Archive/Old.md"; }); await opened(page, "Archive/Old.md");
    await page.evaluate(() => document.querySelector("#mode-toggle button:last-child, .seg button:last-child").click()); await page.waitForSelector(".cm-content"); await page.click(".cm-content"); await page.keyboard.type("mine ");
    await open(); await toast(page, /This note has unsaved changes\. Save or remove that first/);
    await drag(page, row("Ideas/Plan.md"), folder("Archive/2025") + " > summary"); await page.waitForSelector(box); await page.click(ok);
    await dialogSays(page, /Old links to this note and has unsaved changes/); assert.equal(await page.$eval(ok, b => b.disabled), false);
    await page.keyboard.press("Escape"); assert.equal(f.commits.length, 0); assert.match(await page.$eval(".cm-content", e => e.textContent), /mine /);
    await f.done();
    const r = await fixture({ readOnly: true, at: "Ideas/Plan.md" });
    await r.page.waitForFunction(() => document.querySelector("#new-btn").hidden); assert.equal(await r.page.$eval("#move-note-btn", b => b.hidden), true);
    await drag(r.page, row("Ideas/Plan.md"), folder("Archive") + " > summary", async () => assert.equal(await r.page.$(".drop-here"), null)); assert.equal(await r.page.$(box), null); await r.done();
  }
  console.log("PASS taken names, the Home page and Inbox, unsaved text and read-only vaults: refused with the reason, nothing changed");

  // Someone else saves meanwhile, GitHub refuses or doesn't answer, and what can be cancelled while it works.
  {
    const f = await fixture(), { page } = f, go = async () => { await drag(page, row("Ideas/Plan.md"), folder("Archive") + " > summary"); await page.waitForSelector(box); await page.click(ok); };
    f.race = () => { f.docs["Archive/Old.md"] += "Theirs.\n"; }; const theirs = () => ({ ...DOCS, "Archive/Old.md": DOCS["Archive/Old.md"] + "Theirs.\n" });
    await go(); await dialogSays(page, /at the same moment\. Try again/); same(f.docs, theirs());
    f.race = () => { f.docs["Archive/Plan.md"] = "Someone's\n"; }; await page.click(ok); await dialogSays(page, /at the same moment/); await page.click(ok); await dialogSays(page, /Archive\/Plan\.md already exists/); assert.equal(f.docs["Archive/Plan.md"], "Someone's\n"); assert.equal(f.docs["Ideas/Plan.md"], DOCS["Ideas/Plan.md"]);
    delete f.docs["Archive/Plan.md"]; f.head++; await page.keyboard.press("Escape"); f.refuse = 422; await page.evaluate(() => { document.querySelector("#toast").textContent = ""; }); await reload(page); await go(); await dialogSays(page, /at the same moment\. Try again/);
    f.refuse = 502; await page.click(ok); await dialogSays(page, /may have moved or not\. Reload/); f.refuse = 0; same(f.docs, theirs());
    // A note that someone added since the list was read links to it: that link follows too.
    f.docs["Ideas/New.md"] = "# New\n\n[p](Plan.md)\n"; f.head++;
    // While it saves, a second press or Escape does nothing; then it's moved once.
    let free; f.hold = new Promise(r => { free = r; }); await page.click(ok); await dialogSays(page, /Moving…/);
    await page.screenshot({ path: `${OUT}/moving-desktop-light.png` });
    assert.deepEqual(await page.$$eval(box + " .modal-foot button", bs => bs.map(b => b.disabled)), [true, true]);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await new Promise(r => setTimeout(r, 200)); assert.ok(await page.$(box)); free();
    await toast(page, /Moved Plan to Archive/); assert.equal(f.commits.length, 1);
    same(f.docs, { ...MOVED, "Archive/Old.md": MOVED["Archive/Old.md"] + "Theirs.\n", "Ideas/New.md": "# New\n\n[p](../Archive/Plan.md)\n" }); await f.done();
  }
  console.log("PASS a stale save, a name taken at the last moment, a refusal and no answer lose nothing and make no second copy; a second press saves once");

  // An unsaved draft from an earlier visit goes along.
  {
    const f = await fixture({ at: "Ideas/Down.md", start: { ...DOCS, "Ideas/Down.md": "# Down here\n" } }), { page } = f;
    await page.evaluate(async sha => { const { store } = await import("./src/store.js"); store.set("draft:notes:Ideas/Down.md", { id: "d1", text: "# Down here\n\nNot saved.\n", sha, at: Date.now() }); }, hash("# Down here\n"));
    await page.evaluate(() => { location.hash = "#/notes/Archive/Old.md"; }); await opened(page, "Archive/Old.md");
    await drag(page, row("Ideas/Down.md"), folder("Archive") + " > summary"); await page.waitForSelector(box); await page.click(ok); await toast(page, /Moved Down/);
    await page.evaluate(() => { location.hash = "#/notes/Archive/Down.md"; }); await opened(page, "Archive/Down.md"); await page.waitForFunction(() => /weren't saved/.test(document.querySelector(".banner.draft")?.textContent ?? "")); await f.done();
  }
  // Text typed in a page's boxes, not saved yet: neither that note nor one it links to moves away under it.
  {
    const boxes = "# Down here\n\n[p](Plan.md)\n\n```new-tasks\n```\n\n```comments\n```\n";
    const f = await fixture({ at: "Ideas/Down.md", start: { ...DOCS, "Ideas/Down.md": boxes } }), { page } = f;
    await page.waitForSelector(".comment-input .cm-content"); await page.click(".comment-input .cm-content"); await page.keyboard.type("half a thought");
    await drag(page, row("Ideas/Down.md"), folder("Archive") + " > summary"); await toast(page, /has a comment that isn't posted yet/); assert.equal(await page.$(box), null);
    await drag(page, row("Ideas/Plan.md"), folder("Archive") + " > summary"); await page.waitForSelector(box); await page.click(ok); await dialogSays(page, /Down links to this note and has a comment that isn't posted yet/);
    await page.keyboard.press("Escape"); assert.match(await page.$eval(".comment-input .cm-content", e => e.textContent), /half a thought/); assert.equal(f.commits.length, 0); await f.done();
  }
  console.log("PASS an unsaved draft follows its note, and text typed in a box holds the move");
} finally { await browser.close(); }
