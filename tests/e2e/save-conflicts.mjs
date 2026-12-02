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
async function fixture({ draft = null, baseAvailable = true } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setBypassServiceWorker(true);
  const docs = { ".commonplace.json": "{}", "Note.md": initial, "Other.md": "# Other\n" };
  const blobs = new Map([[hash(initial), initial]]), writes = [], errors = [];
  const setRemote = text => { docs["Note.md"] = text; blobs.set(hash(text), text); };
  if (draft) setRemote(theirs);
  page.on("pageerror", e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async r => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
      if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote request"); return r.abort(); }
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
      if (r.method() === "PUT") {
        const body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64").toString("utf8");
        writes.push({ body, text });
        if (body.sha !== hash(docs["Note.md"])) return r.respond(json({ message: "Changed since opened" }, 409));
        setRemote(text);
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
  });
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
  }, { draft, originalSha: hash(initial) });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector("#mode");
  const button = async label => {
    await page.evaluate(label => {
      const button = [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent.trim() === label);
      if (!button || button.disabled) throw Error("Unavailable dialog button: " + label);
      button.click();
    }, label);
  };
  const edit = async text => {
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
  return { page, context, docs, writes, errors, setRemote, button, edit, conflict, combine };
}
try {
  let f = await fixture();
  await f.conflict(theirs); await f.combine();
  assert.equal(await resultText(f.page), mine.replace("Last line", "Their last line"));
  assert.equal(f.writes.length, 1);
  await f.button("Decide later");
  assert.equal(f.writes.length, 1); assert.equal(f.docs["Note.md"], theirs);
  assert.equal(await f.page.$eval("#save-btn", e => e.disabled), false);
  await f.page.click("#save-btn"); await f.page.waitForSelector(".cm-mergeView"); await f.combine();
  await f.page.$eval(".combined-text .cm-editor", async e => {
    const { EditorView } = await import("/vendor/vendor.js"); const view = EditorView.findFromDOM(e);
    view.dispatch({ changes: { from: view.state.doc.length, insert: "Reviewed\n" } });
  });
  await f.button("Save combined version");
  await f.page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
  assert.equal(f.writes.at(-1).body.sha, hash(theirs));
  assert.equal(f.docs["Note.md"], mine.replace("Last line", "Their last line") + "Reviewed\n");
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS disjoint edits preview together, cancel preserves drafts, and explicit save uses latest SHA");

  f = await fixture();
  await f.conflict(initial.replace("First line", "Their first line").replace("Last line", "Their last line")); await f.combine();
  assert.equal(await f.page.$eval(".combine-modal .btn.primary", e => e.disabled), true);
  assert.equal(await f.page.$(".combined-text .cm-editor"), null);
  for (const scheme of ["light", "dark"]) for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    await f.page.setViewport({ width, height });
    await f.page.evaluate(() => Promise.all(document.getAnimations().filter(a => a.effect.getTiming().iterations !== Infinity).map(a => a.finished.catch(() => {}))));
    await f.page.screenshot({ path: `${OUT}/${name}-${scheme}.png` });
    assert.equal(await f.page.$eval(".combine-modal", e => e.scrollWidth <= e.clientWidth), true);
    assert.equal(await f.page.$eval(".combine-modal .modal-foot", e => e.getBoundingClientRect().bottom <= innerHeight), true);
  }
  await f.page.click(".merge-overlap button");
  assert.equal(await resultText(f.page), mine.replace("Last line", "Their last line"));
  await f.button("Save combined version"); await f.page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
  assert.equal(f.docs["Note.md"], mine.replace("Last line", "Their last line"));
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS overlaps require a choice, independent edits survive, desktop/phone light/dark screenshots captured");

  for (const baseAvailable of [true, false]) {
    f = await fixture({ draft: mine, baseAvailable });
    await f.page.evaluate(() => [...document.querySelectorAll(".banner button")].find(b => b.textContent.startsWith("Restore")).click());
    await f.page.click("#save-btn"); await f.page.waitForSelector(".cm-mergeView"); await f.combine();
    assert.equal(await f.page.$$eval(".merge-overlap", xs => xs.length), baseAvailable ? 0 : 1);
    if (!baseAvailable) {
      assert.match(await f.page.$eval(".combine-modal", e => e.textContent), /original version isn't available/);
      assert.equal(await f.page.$eval(".combine-modal .btn.primary", e => e.disabled), true);
    } else assert.equal(await resultText(f.page), mine.replace("Last line", "Their last line"));
    await f.button("Decide later"); assert.equal(f.writes.length, 1);
    assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS restored drafts use their original blob; missing originals require full comparison, never a guessed merge");

  f = await fixture(); await f.conflict(theirs); await f.combine();
  const newer = theirs + "Another save\n"; f.setRemote(newer);
  await f.button("Save combined version"); await f.page.waitForSelector(".cm-mergeView");
  assert.equal(f.docs["Note.md"], newer); assert.equal(f.writes.length, 2);
  await f.combine(); assert.match(await resultText(f.page), /Another save/);
  await f.button("Save combined version"); await f.page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
  assert.match(f.docs["Note.md"], /My first line/); assert.match(f.docs["Note.md"], /Another save/);
  assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS a second remote save is refused safely and can be combined again");

  for (const [label, expected] of [["Save my version", mine], ["Use the GitHub version", theirs]]) {
    f = await fixture(); await f.conflict(theirs); await f.button(label);
    await f.page.waitForFunction(() => document.querySelector("#save-btn .label")?.textContent === "Saved");
    assert.equal(f.docs["Note.md"], expected); assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS both original conflict choices retain their behavior");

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
  }, nav + theirs);
  await f.page.click("#save-btn"); await f.page.waitForSelector(".cm-mergeView"); await f.combine();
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
} finally { await browser.close(); }
