// A connection that is there but carries nothing: GitHub gets a save and its answer never comes. The app stops waiting,
// the save waits in the copy, and it goes up later with no false conflict. A fictional vault; every GitHub request is
// answered here. Usage: BASE=http://127.0.0.1:<port>/ node weak-connection.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const hash = (text) => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const cors = { "Access-Control-Allow-Origin": "*" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
const NOTE = "Shopping.md";
let docs = { "Home.md": "# Home\n\nStart here.\n", [NOTE]: "# Shopping\n\nMilk.\n" }, silent = false, dead = false;
const errors = [], writes = [], owners = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const context = await browser.createBrowserContext();

async function open() {
  const page = await context.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote origin " + u.origin); return r.abort(); }
    if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { ...cors, "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
    if (u.pathname === "/graphql") {
      const query = JSON.parse(r.postData()).query, repository = {};
      if (query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
      for (const [, name, oid] of query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
        const found = Object.entries(docs).find(([, text]) => hash(text) === oid);
        repository[name] = !found ? null : { text: found[1], isBinary: false };
      }
      return r.respond(json({ data: { repository } }));
    }
    if (r.method() === "PUT") {
      if (dead) return r.abort();
      owners.push(u.pathname.split("/")[2]);
      const path = decodeURIComponent(u.pathname.split("/contents/")[1]), body = JSON.parse(r.postData());
      if ((docs[path] == null ? undefined : hash(docs[path])) !== body.sha) { writes.push("refused"); return r.respond(json({ message: "sha does not match" }, 409)); }
      docs[path] = Buffer.from(body.content, "base64").toString();
      writes.push("saved");
      if (silent) return; // GitHub has it, but its answer never comes
      return r.respond(json({ content: { sha: hash(docs[path]) }, commit: { sha: "c", parents: [{ sha: "head" }] } }));
    }
    if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
    if (u.pathname === "/user/repos") return r.respond(json([]));
    if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
    if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: cors, body: "head" });
    if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
    const blob = u.pathname.split("/git/blobs/")[1];
    const path = blob ? Object.keys(docs).find((p) => hash(docs[p]) === blob) : decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
    const text = docs[path];
    if (text == null) return r.respond(json({ message: "Not Found" }, 404));
    if (blob && /raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: cors, body: text });
    return r.respond(json({ content: Buffer.from(text).toString("base64"), encoding: "base64", sha: hash(text) }));
  });
  return page;
}
try {
  const page = await open();
  await page.goto(BASE, { waitUntil: "load" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "weak", label: "Shopping notes", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Home.md", inbox: "", notes: "", vault: false };
    for (const [key, value] of Object.entries({ repos: [repo], token: "fixture-token", user: { login: "example-user" }, discovery: { at: Date.now() } })) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
  });
  await page.goto(BASE + "#/weak/" + NOTE);
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => /Milk/.test(document.querySelector(".preview")?.innerText ?? "") && document.querySelector("#mode button")?.offsetParent, { timeout: 20000 });
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await page.waitForSelector(".editor-pane .cm-content");
  const type = async (text) => {
    await page.click(".editor-pane .cm-content");
    await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
    await page.keyboard.type(text);
    await page.waitForFunction(() => !document.querySelector("#save-btn").disabled);
  };

  silent = true;
  await type("Bread. ");
  const began = Date.now();
  await page.click("#save-btn");
  await page.waitForFunction(() => /Waiting to upload/.test(document.querySelector("#title").textContent), { timeout: 30000 });
  const took = Date.now() - began;
  assert(took > 15000 && took < 26000, `the app stops waiting after about 20 seconds: ${took} ms`);
  assert.deepEqual(writes, ["saved"]);
  await page.screenshot({ path: `${OUT}/weak-connection-waiting.png` });
  for (const [view, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]]) for (const theme of ["light", "dark"]) {
    await page.setViewport({ width, height });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await page.waitForFunction(() => /1 waiting|1 save waiting/.test(document.querySelector("#local-note").textContent));
    await page.evaluate(async () => { // two frames for the new look, then its transitions
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await Promise.allSettled(document.getAnimations().filter((x) => x.effect.getComputedTiming().endTime < 2000).map((x) => x.finished));
    });
    assert(await page.evaluate(() => [...document.querySelectorAll("#local-note button")].some((b) => /Upload now/.test(b.textContent) && !b.disabled)), "Upload now can be pressed");
    await page.screenshot({ path: `${OUT}/weak-connection-${view}-${theme}.png` });
  }
  await page.setViewport({ width: 1280, height: 800 });
  console.log(`PASS a save GitHub doesn't answer waits in the copy after ${Math.round(took / 1000)} seconds`);

  // Changed and saved again once answers come: it goes on the text GitHub got, and nothing is asked.
  silent = false;
  await type("Eggs. ");
  await page.click("#save-btn");
  await page.waitForFunction(() => !/Waiting to upload/.test(document.querySelector("#title").textContent) && document.querySelector("#save-btn").disabled, { timeout: 20000 });
  assert.equal(await page.$("dialog[open]"), null, "no false conflict");
  assert.match(docs[NOTE], /Bread\. Eggs\./);
  assert.deepEqual(writes, ["saved", "refused", "saved"]);
  console.log("PASS the next save goes on the one GitHub got, with no false conflict");

  // Without a press: the app tries again when the person comes back to it, and every few minutes. By the keyboard here.
  silent = true;
  await type("Tea. ");
  await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
  await page.waitForFunction(() => /Waiting to upload/.test(document.querySelector("#title").textContent), { timeout: 30000 });
  silent = false;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => !/Waiting to upload/.test(document.querySelector("#title").textContent) && document.querySelector("#local-note").hidden, { timeout: 10000 });
  assert.match(docs[NOTE], /Bread\. Eggs\. Tea\./);
  assert.deepEqual(writes, ["saved", "refused", "saved", "saved", "refused"], "GitHub had it already: no second commit");
  console.log("PASS a waiting save goes up by itself once GitHub answers again");
  // A save that waits when the vault's settings name another repo: it's held until the person says it goes there.
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector(".editor-pane .cm-content") && document.querySelector("#save-btn").disabled, { timeout: 20000 });
  dead = true;
  await type("Only for this repo. ");
  await page.click("#save-btn");
  await page.waitForFunction(() => /Waiting to upload/.test(document.querySelector("#title").textContent), { timeout: 20000 });
  dead = false;
  owners.length = 0;
  await page.evaluate(() => {
    const [repo] = JSON.parse(localStorage.getItem("commonplace:repos"));
    localStorage.setItem("commonplace:repos", JSON.stringify([{ ...repo, owner: "another-owner" }]));
  });
  await page.reload({ waitUntil: "load" });
  await page.waitForFunction(() => /Waiting to upload/.test(document.querySelector("#title").textContent) && !document.querySelector("#save-btn").disabled, { timeout: 20000 });
  await page.evaluate(() => { dispatchEvent(new Event("online")); return new Promise((r) => setTimeout(r, 1000)); });
  assert.deepEqual(owners, [], "nothing goes to the other repo by itself");
  const answer = async (label) => {
    await page.click("#save-btn");
    await page.waitForFunction(() => /was saved for example-owner\/example-notes/.test(document.querySelector("dialog[open]")?.innerText ?? ""));
    if (label === "Cancel") await page.screenshot({ path: `${OUT}/upload-here.png` });
    await page.evaluate((label) => [...document.querySelectorAll("dialog[open] button")].find((b) => b.textContent.trim() === label).click(), label);
    await page.waitForFunction(() => !document.querySelector("dialog[open]"));
  };
  await answer("Cancel");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 500)));
  assert.deepEqual(owners, []);
  await answer("Upload here");
  await page.waitForFunction(() => !/Waiting to upload/.test(document.querySelector("#title").textContent), { timeout: 20000 });
  assert.deepEqual([...new Set(owners)], ["another-owner"]);
  assert(docs[NOTE].includes("Only for this repo."));
  console.log("PASS a waiting save goes to another repo only when the person says so");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
