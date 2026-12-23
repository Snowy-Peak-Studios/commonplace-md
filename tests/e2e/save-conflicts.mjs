// Fictional notes and intercepted API reads/writes; no real repository can be changed.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8784/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = text => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (body, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(body) });
const resultText = page => page.$eval(".combined-text .cm-editor", async e => {
  const { EditorView } = await import("/vendor/vendor.js");
  return EditorView.findFromDOM(e).state.doc.toString();
});
const initial = "# Note\n\nFirst line\nSecond line\nLast line\n";
const mine = initial.replace("First line", "My first line");
const theirs = initial.replace("Last line", "Their last line");
/** The vault's copy in a folder, with `fixtureDisk` (name -> bytes) for the other tool that edits it. */
async function fakeFolder(page) {
  // Use FolderFiles with a fake handle: the external writer changes the same bytes
  // as the app, while preserving file metadata to ensure this checks contents.
  await page.evaluate(async () => {
    const { Mirror } = await import("/src/mirror.js");
    const { BrowserFiles, FolderFiles } = await import("/src/local.js");
    const original = Mirror.prototype.files;
    const repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    const browserFiles = new BrowserFiles("mirror:" + repo.id);
    const disk = new Map();
    for (const f of await browserFiles.list()) disk.set(f.path, await f.bytes());
    if (!disk.has("Note.md")) throw Error("Mirror was not initialized");
    const handle = {
      name: "Fixture folder", kind: "directory",
      async *entries() { for (const name of disk.keys()) yield [name, await this.getFileHandle(name)]; },
      async getFileHandle(name, { create = false } = {}) {
        if (!disk.has(name)) {
          if (!create) throw new DOMException("Missing", "NotFoundError");
          disk.set(name, new Uint8Array());
        }
        return {
          kind: "file", name,
          async getFile() { return new File([disk.get(name)], name, { lastModified: 1 }); },
          async createWritable() {
            let next;
            return { async write(bytes) { next = bytes; }, async close() { disk.set(name, next); } };
          },
        };
      },
    };
    const folder = new FolderFiles(handle);
    Mirror.prototype.files = async function(r) {
      if (r.id !== repo.id) return original.call(this, r);
      this.state(r).files = folder;
      return folder;
    };
    window.fixtureDisk = disk;
  });
}
const diskText = page => page.evaluate(() => new TextDecoder().decode(window.fixtureDisk.get("Note.md")));
const setDisk = (page, text) => page.evaluate(text => { window.fixtureDisk.set("Note.md", new TextEncoder().encode(text)); }, text);
async function fixture({ draft = null, baseAvailable = true, initialText = initial, draftRemote = theirs } = {}) {
  const context = await browser.createBrowserContext();
  const docs = { ".commonplace.json": "{}", "Note.md": initialText, "Other.md": "# Other\n" };
  const blobs = new Map([[hash(initialText), initialText]]), writes = [], errors = [];
  let writeHook = null, offline = false;
  const setRemote = text => { docs["Note.md"] = text; blobs.set(hash(text), text); };
  if (draft) setRemote(draftRemote);
  const answer = async r => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
      if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote request"); return r.abort(); }
      if (offline) return r.abort("internetdisconnected");
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
      if (r.method() === "PUT") {
        const body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64").toString("utf8");
        writes.push({ body, text });
        if ((await writeHook?.(writes.at(-1), writes.length))?.abort) return r.abort("internetdisconnected");
        const path = decodeURIComponent(u.pathname.split("/contents/")[1]);
        if (body.sha !== hash(docs[path])) return r.respond(json({ message: "Changed since opened" }, 409));
        if (path === "Note.md") setRemote(text); else docs[path] = text;
        return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "saved" + writes.length, parents: [] } }));
      }
      const body = r.postData() ? JSON.parse(r.postData()) : {};
      if (u.pathname === "/graphql") {
        if (body.query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: "{}", oid: hash("{}") } } } }));
        const repository = {};
        for (const m of body.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find(t => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (r.method() !== "GET") { errors.push("Unexpected write"); return r.respond(json({}, 403)); }
      if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", body: "main" });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      if (u.pathname.includes("/git/blobs/")) {
        const sha = u.pathname.split("/").at(-1), text = baseAvailable ? blobs.get(sha) : null;
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha }));
      }
      if (u.pathname.includes("/contents/")) {
        const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])];
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
      }
      return r.respond(json({}, 404));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  };
  /** One more tab of the same browser, with the same GitHub. */
  const tab = async () => {
    const page = await context.newPage();
    await page.setBypassServiceWorker(true);
    page.on("pageerror", e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on("request", answer);
    return page;
  };
  const page = await tab();
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(({ draft, originalSha }) => {
    localStorage.clear();
    const repo = { id: "conflicts", label: "Conflict fixture", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Note.md", vault: false };
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:token", JSON.stringify("fixture-token"));
    localStorage.setItem("commonplace:user", JSON.stringify({ login: "example-user" }));
    localStorage.setItem("commonplace:discovery", JSON.stringify({ at: Date.now() }));
    if (draft) localStorage.setItem("commonplace:draft:conflicts:Note.md", JSON.stringify({ text: draft, sha: originalSha, at: Date.now() }));
    history.replaceState(null, "", "#/conflicts/Note.md");
  }, { draft, originalSha: hash(initialText) });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#mode");
  const button = async label => {
    await page.evaluate(label => {
      const button = [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent.trim() === label);
      if (!button || button.disabled) throw Error("Unavailable dialog button: " + label);
      button.click();
    }, label);
  };
  const edit = async (text, at = page) => {
    const page = at;
    await page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
    await page.waitForSelector(".cm-content[contenteditable=true]");
    await page.click(".cm-content[contenteditable=true]");
    await page.keyboard.down("Control"); await page.keyboard.press("KeyA"); await page.keyboard.up("Control");
    await page.keyboard.sendCharacter(text);
    await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  };
  const conflict = async text => {
    await edit(mine); setRemote(text); await page.click("#save-btn");
    await page.waitForSelector("dialog[open] .cm-mergeView");
  };
  const combine = async () => { await button("Combine"); await page.waitForSelector(".combine-modal[open]"); };
  return { page, tab, context, docs, writes, errors, setRemote, button, edit, conflict, combine, setWriteHook: hook => { writeHook = hook; }, setOffline: value => { offline = value; } };
}
const clash = initial.replace("First line", "Their first line").replace("Last line", "Their last line");
const saved = page => page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
const editorText = page => page.$eval(".cm-editor", async e => {
  const { EditorView } = await import("/vendor/vendor.js"); return EditorView.findFromDOM(e).state.doc.toString();
});
const typeDuringSave = (page, fromText, insert) => page.$eval(".cm-editor", async (e, { fromText, insert }) => {
  const { EditorView } = await import("/vendor/vendor.js"); const view = EditorView.findFromDOM(e);
  const from = fromText == null ? view.state.doc.length : view.state.doc.toString().indexOf(fromText);
  view.dispatch({ changes: { from, to: from + (fromText?.length || 0), insert } });
}, { fromText, insert });
try {
  let f = await fixture();
  await f.edit(mine); f.setRemote(theirs); await f.page.click("#save-btn"); await saved(f.page);
  const both = mine.replace("Last line", "Their last line");
  assert.equal(f.docs["Note.md"], both); assert.equal(f.writes.length, 2);
  assert.equal(f.writes.at(-1).body.sha, hash(theirs)); assert.equal(await f.page.$("dialog"), null);
  assert.equal(await editorText(f.page), both);
  assert.match(await f.page.$eval("#toast", e => e.textContent), /Combined changes/);
  for (const scheme of ["light", "dark"]) for (const [name,width,height] of [["desktop",1280,900],["phone",390,844]]) {
    await f.page.emulateMediaFeatures([{name:"prefers-color-scheme",value:scheme}]); await f.page.setViewport({width,height});
    await f.page.evaluate(() => Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
    await f.page.screenshot({path:`${OUT}/automatic-${name}-${scheme}.png`});
  }
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS disjoint edits auto-save once against the latest SHA, update the editor and announce the merge without a dialog");

  const header = "---\nstatus: Open\nassignee: Alex\nsummary: |\n  Keep this\n---\n# Note\n";
  f = await fixture({initialText:header});
  await f.edit(header.replace("status: Open","status: Doing")); f.setRemote(header.replace("assignee: Alex","assignee: Sam"));
  await f.page.click("#save-btn"); await saved(f.page);
  assert.equal(f.docs["Note.md"],header.replace("status: Open","status: Doing").replace("assignee: Alex","assignee: Sam"));
  assert.equal(await f.page.$("dialog"),null); assert.deepEqual(f.errors,[]); await f.context.close();
  console.log("PASS separate front-matter fields auto-save with the multiline field intact");

  f = await fixture(); await f.conflict(clash); await f.combine();
  assert.equal(await f.page.$eval(".combine-modal .btn.primary",e=>e.disabled),true);
  await f.button("Decide later"); assert.equal(f.writes.length,1); assert.equal(f.docs["Note.md"],clash);
  assert.equal(await f.page.$eval("#save-btn",e=>e.disabled),false);
  await f.page.click("#save-btn"); await f.page.waitForSelector(".cm-mergeView"); await f.combine();
  for (const scheme of ["light","dark"]) for (const [name,width,height] of [["desktop",1280,900],["phone",390,844]]) {
    await f.page.emulateMediaFeatures([{name:"prefers-color-scheme",value:scheme}]); await f.page.setViewport({width,height});
    await f.page.evaluate(() => Promise.all(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{}))));
    await f.page.screenshot({path:`${OUT}/${name}-${scheme}.png`});
    assert.equal(await f.page.$eval(".combine-modal",e=>e.scrollWidth<=e.clientWidth),true);
    assert.equal(await f.page.$eval(".combine-modal .modal-foot",e=>e.getBoundingClientRect().bottom<=innerHeight),true);
  }
  await f.page.click(".merge-overlap button"); assert.equal(await resultText(f.page),both);
  await f.page.$eval(".combined-text .cm-editor", async e=>{
    const {EditorView}=await import("/vendor/vendor.js");const view=EditorView.findFromDOM(e);
    view.dispatch({changes:{from:view.state.doc.length,insert:"Reviewed\n"}});
  });
  await f.button("Save combined version");await saved(f.page);
  assert.equal(f.docs["Note.md"],both+"Reviewed\n");assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS real overlaps keep the manual choices, cancellation, editable result and desktop/phone light/dark layout");

  for (const baseAvailable of [true,false]) {
    f=await fixture({draft:mine,baseAvailable});
    await f.page.evaluate(()=>[...document.querySelectorAll(".banner button")].find(b=>b.textContent.startsWith("Restore")).click());
    await f.page.click("#save-btn");
    if(baseAvailable){await saved(f.page);assert.equal(f.docs["Note.md"],both);assert.equal(await f.page.$("dialog"),null);}
    else {await f.page.waitForSelector(".cm-mergeView");await f.combine();assert.match(await f.page.$eval(".combine-modal",e=>e.textContent),/original version isn't available/);await f.button("Decide later");assert.equal(f.writes.length,1);}
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  console.log("PASS restored drafts recover the original blob; missing originals keep both versions for manual review");

  f=await fixture();await f.edit(mine);f.setRemote(mine);await f.page.click("#save-btn");await saved(f.page);
  assert.equal(f.writes.length,1);assert.equal(f.docs["Note.md"],mine);assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS identical concurrent edits are acknowledged without a duplicate commit");

  f=await fixture();await f.edit(mine);f.setRemote(theirs);
  f.setWriteHook(async (_write,n)=>{if(n===2)f.setRemote(theirs+"Another save\n");});
  await f.page.click("#save-btn");await saved(f.page);assert.equal(f.writes.length,3);assert.equal(f.docs["Note.md"],both+"Another save\n");
  assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS another disjoint remote save is retried against its new SHA without losing either edit");

  f=await fixture();await f.edit(mine);f.setRemote(theirs);
  f.setWriteHook(async (_write,n)=>{f.setRemote(theirs+`Remote ${n}\n`);});
  await f.page.click("#save-btn");await f.page.waitForSelector(".cm-mergeView");assert.equal(f.writes.length,3);
  await f.button("Decide later");assert.equal(await editorText(f.page),mine);assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS repeated remote writes are bounded to three attempts and retain the draft for comparison");

  for(const ambiguous of [false,true]){
    f=await fixture();await f.edit(mine);f.setRemote(theirs);
    f.setWriteHook(async (_write,n)=>{if(n===2)await typeDuringSave(f.page,ambiguous?"Last line":null,ambiguous?"Typed last line":"Typed while saving\n");});
    await f.page.click("#save-btn");
    if(ambiguous){await f.page.waitForSelector(".cm-mergeView");await f.button("Decide later");assert.match(await editorText(f.page),/Typed last line/);assert.equal(f.docs["Note.md"],both);}
    else {await f.page.waitForFunction(()=>document.querySelector("#toast")?.textContent.includes("newer edits"));assert.equal(await editorText(f.page),both+"Typed while saving\n");assert.equal(f.docs["Note.md"],both);await f.page.click("#save-btn");await saved(f.page);assert.equal(f.docs["Note.md"],both+"Typed while saving\n");}
    assert.deepEqual(f.errors,[]);await f.context.close();
  }
  console.log("PASS edits typed during an accepted automatic save stay as a rebased draft or an explicit real-clash comparison");

  f=await fixture();await f.edit(mine);f.setRemote(theirs);
  f.setWriteHook(async (_write,n)=>{if(n===1)await typeDuringSave(f.page,null,"New draft line\n");});
  await f.page.click("#save-btn");await f.page.waitForFunction(()=>document.querySelector("#toast")?.textContent.includes("note changed while saving"));
  assert.equal(f.writes.length,1);assert.equal(f.docs["Note.md"],theirs);assert.equal(await editorText(f.page),mine+"New draft line\n");
  assert.equal(await f.page.$("dialog"),null);f.setWriteHook(null);await f.page.click("#save-btn");await saved(f.page);
  assert.equal(f.docs["Note.md"],both+"New draft line\n");assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS typing before an automatic retry stops the write and keeps the new draft until Save is requested again");

  f=await fixture();await f.edit(mine);f.setRemote(theirs);f.setWriteHook(async (_write,n)=>n===2?{abort:true}:null);
  await f.page.click("#save-btn");await f.page.waitForFunction(()=>document.querySelector("#toast")?.textContent.includes("Combined changes and saved on this device"));
  assert.equal(f.docs["Note.md"],theirs);assert.equal(await editorText(f.page),both);assert.deepEqual(f.errors,[]);await f.context.close();
  console.log("PASS loss of connection during the merge retry queues the combined note on the device");

  for(const [label,expected]of [["Save my version",mine],["Use the GitHub version",clash]]){
    f=await fixture();await f.conflict(clash);await f.button(label);await saved(f.page);
    assert.equal(f.docs["Note.md"],expected);assert.deepEqual(f.errors,[]);await f.context.close();
  }
  console.log("PASS both original manual conflict choices retain their behavior");
  f = await fixture();
  const nav = "%% nav: generated %%\n> Navigation\n%% /nav %%\n";
  const localInitial = nav + initial;
  await f.page.evaluate(async text => {
    const { LocalSource } = await import("/src/local.js"); const local = new LocalSource();
    const repo = { id: "local-combine", label: "Local conflict", local: "browser", folder: "", home: "Note.md", vault: true };
    await local.create(repo, { seed: [{ path: "Note.md", bytes: new TextEncoder().encode(text) }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.removeItem("commonplace:token"); localStorage.removeItem("commonplace:user");
    history.replaceState(null, "", "#/local-combine/Note.md");
  }, localInitial);
  await f.page.reload({ waitUntil: "networkidle0" }); await f.page.waitForSelector("#mode");
  await f.page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
  await f.page.waitForSelector(".cm-content");
  await f.page.$eval(".cm-editor", async e => {
    const { EditorView } = await import("/vendor/vendor.js"); const view = EditorView.findFromDOM(e);
    const from = view.state.doc.toString().indexOf("First line");
    view.dispatch({ changes: { from, to: from + 10, insert: "My first line" } });
  });
  await f.page.evaluate(async text => {
    const { LocalSource } = await import("/src/local.js"); const local = new LocalSource();
    const repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    const old = await local.readText(repo, "Note.md"); await local.writeText(repo, "Note.md", text, old.sha, "Other edit");
  }, nav + clash);
  await f.page.click("#save-btn"); await f.page.waitForSelector(".cm-mergeView"); await f.combine();
  await f.page.click(".merge-overlap button");
  const localResult = nav + mine.replace("Last line", "Their last line");
  assert.equal(await resultText(f.page), localResult);
  await f.page.$eval(".combined-text .cm-editor", async e => {
    const { EditorView } = await import("/vendor/vendor.js"); const view = EditorView.findFromDOM(e);
    const from = view.state.doc.toString().indexOf("Navigation");
    view.dispatch({ changes: { from, to: from + 10, insert: "Changed nav" } });
  });
  assert.equal(await resultText(f.page), localResult);
  await f.button("Save combined version"); await f.page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
  const localSaved = await f.page.evaluate(async () => {
    const { LocalSource } = await import("/src/local.js"); const repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    return (await new LocalSource().readText(repo, "Note.md")).text;
  });
  assert.equal(localSaved, localResult); assert.equal(f.writes.length, 0); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS local vaults combine without remote writes and generated navigation remains protected");

  f = await fixture();
  await fakeFolder(f.page);
  await f.edit(mine);
  await f.page.evaluate(text => window.fixtureDisk.set("Note.md", new TextEncoder().encode(text)), theirs);
  f.setOffline(true);
  await f.page.click("#save-btn");
  await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Not saved"));
  assert.equal(await editorText(f.page), mine);
  assert.equal(await f.page.$eval("#save-btn", e => e.disabled), false);
  // Draft persistence is debounced by 400 ms; the failed request can finish sooner.
  await f.page.waitForFunction(expected => {
    const draft = JSON.parse(localStorage.getItem("commonplace:draft:conflicts:Note.md"));
    return draft?.text === expected;
  }, {}, mine);
  const preserved = await f.page.evaluate(() => ({
    disk: new TextDecoder().decode(window.fixtureDisk.get("Note.md")),
    draft: JSON.parse(localStorage.getItem("commonplace:draft:conflicts:Note.md")),
  }));
  assert.equal(preserved.disk, theirs);
  assert.equal(preserved.draft.text, mine);
  assert.equal(f.writes.length, 0);
  for (const scheme of ["light", "dark"]) for (const [name, width, height] of [["desktop",1280,900],["phone",390,844]]) {
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await f.page.setViewport({ width, height });
    // Resizing preserves the drawer state; close it through the real phone control.
    if (name === "phone") {
      if (await f.page.evaluate(() => document.body.classList.contains("side-open"))) await f.page.tap("#side-close");
      // The drawer animates for 200 ms; do not capture its intermediate position.
      await f.page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 0);
    }
    assert.equal(await editorText(f.page), mine);
    await f.page.screenshot({ path: OUT + "/offline-folder-" + name + "-" + scheme + ".png" });
  }
  // Keep the unsaved draft through the existing leave dialog, using its keyboard action.
  await f.page.evaluate(() => { location.hash = "#/conflicts/Other.md"; });
  await f.page.waitForFunction(() => [...document.querySelectorAll("dialog[open] button")].some(b => b.textContent.trim() === "Keep as a draft"));
  await f.page.evaluate(() => [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent.trim() === "Keep as a draft").focus());
  await f.page.keyboard.press("Enter");
  await f.page.waitForFunction(() => document.querySelector(".doc")?.textContent.includes("Other"));
  await f.page.evaluate(() => { location.hash = "#/conflicts/Note.md"; });
  await f.page.waitForFunction(() => [...document.querySelectorAll(".banner button")].some(b => b.textContent.startsWith("Restore")));
  assert.equal(await f.page.evaluate(() => JSON.parse(localStorage.getItem("commonplace:draft:conflicts:Note.md")).text), mine);
  // The final viewport is phone width: restore through an actual touch event.
  const restoreDraft = await f.page.evaluateHandle(() => [...document.querySelectorAll(".banner button")].find(b => b.textContent.startsWith("Restore")));
  await restoreDraft.asElement().tap();
  await restoreDraft.dispose();
  assert.equal(await editorText(f.page), mine);
  assert.equal(await f.page.evaluate(() => new TextDecoder().decode(window.fixtureDisk.get("Note.md"))), theirs);
  assert.equal(f.writes.length, 0);
  assert.deepEqual(f.errors, []);
  await f.context.close();
  console.log("PASS offline folder changes stop saves, preserve external bytes and recover the original draft");

  // Another tool's edit made while the choice is on the screen stays in the folder, and the app says so.
  f = await fixture(); await fakeFolder(f.page); await f.conflict(clash);
  await setDisk(f.page, initial + "Added by another tool\n");
  await f.button("Use the GitHub version");
  await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("was not replaced"));
  assert.equal(await diskText(f.page), initial + "Added by another tool\n");
  assert.equal(await editorText(f.page), clash);
  assert.equal(f.writes.length, 1, "only the refused save"); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS taking GitHub's version leaves another tool's newer edit in the folder and says so");

  // Text that isn't on GitHub yet, from another tool or a save made offline, is part of the combined note.
  const second = text => text.replace("Second line", "Second line, not on GitHub yet");
  for (const [from, choose] of [["another tool", false], ["another tool", true], ["an offline save", false], ["an offline save", true]]) {
    f = await fixture(); await fakeFolder(f.page);
    if (from === "another tool") {
      await setDisk(f.page, second(initial));
      await f.page.click("#reload-btn");
      await f.page.waitForFunction(() => document.querySelector(".doc")?.textContent.includes("not on GitHub yet"));
    } else {
      f.setOffline(true); await f.edit(second(initial)); await f.page.click("#save-btn");
      await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Saved on this device"));
      f.setOffline(false);
    }
    await f.edit(second(mine));
    const other = choose ? clash : theirs;
    f.setRemote(other); await f.page.click("#save-btn");
    if (choose) {
      await f.page.waitForSelector("dialog[open] .cm-mergeView"); await f.combine();
      await f.page.click(".merge-overlap button");
      assert.equal(await resultText(f.page), second(mine).replace("Last line", "Their last line"));
      await f.button("Save combined version");
    }
    await saved(f.page);
    const all = second(mine).replace("Last line", "Their last line");
    assert.equal(f.docs["Note.md"], all, from); assert.equal(await diskText(f.page), all, from);
    assert.equal(await f.page.evaluate(() => document.body.textContent.includes("Not on GitHub")), false);
    assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS combining keeps text that wasn't on GitHub yet, and the folder gets the combined note");

  // Combining, refused once more, kept as a draft and taken up later: the folder still gets the note.
  f = await fixture(); await fakeFolder(f.page);
  f.setOffline(true); await f.edit(second(initial)); await f.page.click("#save-btn");
  await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Saved on this device"));
  f.setOffline(false); await f.edit(second(mine)); f.setRemote(clash); await f.page.click("#save-btn");
  await f.page.waitForSelector("dialog[open] .cm-mergeView"); await f.combine(); await f.page.click(".merge-overlap button");
  const before = f.writes.length;
  f.setWriteHook(async (_write, n) => { if (n === before + 1) f.setRemote(clash.replace("Their first", "Their other first")); });
  await f.button("Save combined version");
  await f.page.waitForFunction(() => document.querySelector("dialog[open] .cm-mergeView")); await f.button("Decide later");
  await f.page.evaluate(() => { location.hash = "#/conflicts/Other.md"; });
  await f.page.waitForFunction(() => [...document.querySelectorAll("dialog[open] button")].some(b => b.textContent.trim() === "Keep as a draft"));
  await f.button("Keep as a draft");
  await f.page.waitForFunction(() => document.querySelector(".doc")?.textContent.includes("Other"));
  await f.page.evaluate(() => { location.hash = "#/conflicts/Note.md"; });
  await f.page.waitForFunction(() => [...document.querySelectorAll(".banner button")].some(b => b.textContent.startsWith("Restore")));
  await f.page.evaluate(() => [...document.querySelectorAll(".banner button")].find(b => b.textContent.startsWith("Restore")).click());
  await f.page.click("#save-btn"); await f.page.waitForSelector("dialog[open] .cm-mergeView"); await f.button("Save my version");
  await saved(f.page);
  assert.equal(f.docs["Note.md"], second(mine).replace("Last line", "Their last line"));
  assert.equal(await diskText(f.page), f.docs["Note.md"]);
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS a combined note kept as a draft still reaches the folder when it's saved later");

  // Saved offline, then edited and saved again online before the first save went up: both edits stay, also after a reload.
  for (const [reopened, elsewhere] of [[false, false], [true, false], [false, true], [true, true]]) {
    const name = `${reopened ? "app reopened offline" : "same session"}, ${elsewhere ? "changed on GitHub meanwhile" : "GitHub unchanged"}`;
    f = await fixture(); f.setOffline(true);
    const edited = second(initial), last = edited.replace("First line", "My first line");
    await f.edit(edited); await f.page.click("#save-btn");
    await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Saved on this device"));
    if (reopened) {
      await f.page.reload({ waitUntil: "networkidle0" });
      await f.page.waitForFunction(() => document.querySelector(".doc")?.textContent.includes("not on GitHub yet"));
    }
    assert.equal(f.writes.length, 0, name);
    await f.edit(last);
    if (elsewhere) f.setRemote(theirs);
    f.setOffline(false); await f.page.click("#save-btn"); await saved(f.page);
    // The first save was still waiting: this one goes up with both edits, made from GitHub's original.
    assert.equal(f.writes[0].text, last, name); assert.equal(f.writes[0].body.sha, hash(initial), name);
    const all = elsewhere ? last.replace("Last line", "Their last line") : last;
    assert.equal(f.docs["Note.md"], all, name); assert.equal(await editorText(f.page), all, name);
    await f.page.reload({ waitUntil: "networkidle0" });
    await f.page.waitForSelector("#mode"); await f.page.evaluate(() => document.querySelectorAll("#mode button")[1].click());
    await f.page.waitForSelector(".cm-content[contenteditable=true]");
    assert.equal(await editorText(f.page), all, name + ", after a reload"); assert.equal(f.docs["Note.md"], all, name + ", after a reload");
    assert.equal(await f.page.evaluate(() => /Not on GitHub|Waiting to upload/.test(document.body.textContent)), false, name);
    assert.equal(await f.page.$("dialog[open]"), null, name); assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS a note saved offline and then again online keeps both edits, also after the app was reopened or GitHub changed");

  // Two tabs on one vault, both with no connection: each one's save stays in the queue, whichever tab writes last.
  f = await fixture();
  const other = await f.tab();
  await other.goto(BASE + "#/conflicts/Other.md", { waitUntil: "networkidle0" });
  await other.waitForFunction(() => document.querySelector(".doc .note-body")?.textContent.includes("Other"));
  f.setOffline(true);
  const onDevice = page => page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Saved on this device"));
  for (const [page, text] of [[f.page, mine], [other, "# Other\n\nFrom the second tab\n"]]) {
    await page.bringToFront(); await f.edit(text, page); await page.click("#save-btn"); await onDevice(page);
  }
  const queue = page => page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("commonplace");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const get = open.result.transaction("meta").objectStore("meta").get("bases:mirror:conflicts");
      get.onsuccess = () => { open.result.close(); resolve(Object.keys(get.result.pending).sort()); };
      get.onerror = () => reject(get.error);
    };
  }));
  assert.deepEqual(await queue(other), ["Note.md", "Other.md"], "both saves wait");
  assert.equal(f.writes.length, 0);
  // Both tabs are closed; the app opened later uploads both.
  const last = await f.tab();
  await f.page.close(); await other.close();
  f.setOffline(false);
  await last.goto(BASE + "#/conflicts/Note.md", { waitUntil: "networkidle0" });
  for (let i = 0; i < 50 && (await queue(last)).length; i++) await new Promise(done => setTimeout(done, 100));
  assert.deepEqual(await queue(last), [], "nothing waits any more");
  assert.equal(f.docs["Note.md"], mine); assert.equal(f.docs["Other.md"], "# Other\n\nFrom the second tab\n");
  assert.equal(f.writes.length, 2); assert.equal(await last.$("dialog[open]"), null);
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS notes saved offline in two tabs both wait, and both reach GitHub once it's back");
} finally { await browser.close(); }
