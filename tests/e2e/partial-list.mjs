// A vault so large that GitHub sends only part of its file list, and a file that isn't text: the copy on the device stays
// whole, in the browser and in a picked folder. A made-up GitHub; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8844/";
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (data) => createHash("sha1").update(`blob ${Buffer.byteLength(data)}\0`).update(data).digest("hex"); // text or bytes
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
const ODD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0xff, 0xd8, 0x80, 0xfe]); // bytes that aren't text

try {
  for (const place of ["browser", "folder"]) {
    const context = await browser.createBrowserContext(), page = await context.newPage();
    const docs = { "Home.md": "# Home\n\nWelcome.\n", "Far.md": "# Far\n\nFar down the list.\n", "Trip.md": "# Trip\n\nPlans.\n", "data.xyz": ODD };
    const errors = [], unexpected = [], saves = [];
    let left = [], offline = false;
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on("request", async (r) => {
      try {
        const u = new URL(r.url()), at = () => decodeURIComponent(u.pathname.split("/contents/")[1]);
        if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
        if (u.origin !== "https://api.github.com") { unexpected.push(r.url()); return r.abort(); }
        if (offline) return r.abort();
        if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
        if (r.method() === "PUT") {
          const path = at(), body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64").toString("utf8");
          if (docs[path] == null || body.sha !== hash(docs[path])) return r.respond(json({ message: "does not match" }, 409));
          docs[path] = text; saves.push(path);
          return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "saved" + saves.length } }));
        }
        if (u.pathname === "/graphql") {
          const q = JSON.parse(r.postData()).query, repository = {};
          if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
          for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
            const text = Object.values(docs).find((t) => hash(t) === m[2]);
            repository[m[1]] = text == null ? null : typeof text === "string" ? { text, isBinary: false } : { text: null, isBinary: true };
          }
          return r.respond(json({ data: { repository } }));
        }
        if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
        if (u.pathname === "/user/repos") return r.respond(json([]));
        if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
        if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: CORS, body: hash(JSON.stringify([docs, left])) });
        if (u.pathname.includes("/git/trees/")) return r.respond(json({ truncated: left.length > 0, tree: Object.entries(docs).filter(([path]) => !left.includes(path))
          .map(([path, data]) => ({ path, type: "blob", sha: hash(data), size: typeof data === "string" ? data.length : 2_000_000 })) })); // too big to be kept at once
        const data = u.pathname.includes("/git/blobs/") ? Object.values(docs).find((t) => u.pathname.endsWith(hash(t))) : u.pathname.includes("/contents/") ? docs[at()] : null;
        if (data == null) return r.respond(json({}, 404));
        if (/raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: CORS, body: Buffer.from(data) });
        return r.respond(json({ content: Buffer.from(data).toString("base64"), sha: hash(data) }));
      } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
    });
    await page.goto(BASE, { waitUntil: "networkidle0" });
    await page.evaluate(async (place) => {
      localStorage.clear();
      if (place === "folder") {
        const { keepFolder } = await import("./src/local.js");
        await keepFolder("mirror:notes", await (await navigator.storage.getDirectory()).getDirectoryHandle("clone", { create: true }));
      }
      localStorage.setItem("commonplace:token", JSON.stringify("made-up"));
      localStorage.setItem("commonplace:repos", JSON.stringify([{ id: "notes", label: "Notes", owner: "example", repo: "notes", branch: "main", folder: "", home: "Home.md", vault: false }]));
      location.hash = "#/notes/Home.md";
    }, place);
    /** The files on the device, as they are there: path -> bytes. */
    const kept = async () => Object.fromEntries((await page.evaluate(async (place) => {
      const { BrowserFiles, FolderFiles, folderOf } = await import("./src/local.js");
      const files = place === "folder" ? new FolderFiles(await folderOf("mirror:notes")) : new BrowserFiles("mirror:notes");
      const all = (await files.list()).filter(({ path }) => !path.endsWith(".crswap")); // Chrome's own, there only while it writes
      return Promise.all(all.map(async ({ path }) => [path, [...await files.read(path)]]));
    }, place)).map(([path, bytes]) => [path, Buffer.from(bytes)]));
    const until = async (ok, what) => {
      for (const end = Date.now() + 10000; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (await ok()) return;
      assert.fail(`${place}: ${what}; the device has ${Object.keys(await kept())}`);
    };
    /** Opened again, with the copy brought up to date. */
    const again = async () => {
      const before = await page.evaluate(async () => { const { idb } = await import("./src/local.js"); return (await idb("meta", "readonly", (s) => s.get("bases:mirror:notes")))?.syncedAt ?? 0; });
      await page.reload({ waitUntil: "networkidle0" });
      await until(() => page.evaluate(async (before) => { const { idb } = await import("./src/local.js"); return ((await idb("meta", "readonly", (s) => s.get("bases:mirror:notes")))?.syncedAt ?? 0) > before; }, before), "the copy isn't brought up to date");
    };
    const open = async (path, words) => {
      await page.evaluate((path) => { location.hash = `#/notes/${path}`; }, path);
      await page.waitForFunction((words) => document.querySelector("#main").textContent.includes(words), { timeout: 8000 }, words);
    };
    const listed = () => page.$$eval("#tree .row.file", (all) => all.map((a) => a.dataset.path));

    await again();
    await until(async () => (await kept())["Far.md"] && (await kept())["Trip.md"], "the notes are kept");
    left = ["Far.md", "Trip.md"];
    await again();
    assert.deepEqual(Object.keys(await kept()).sort(), ["Far.md", "Home.md", "Trip.md"]);
    assert.ok((await listed()).includes("Far.md"));
    assert.match(await page.$eval("#tree", (t) => t.textContent), /only part of the file list/);
    await open("Far.md", "Far down the list");
    console.log(`PASS ${place}: notes that GitHub left out of the list stay on the device, and in the file list`);

    // Saved with no connection, a note that isn't in the list is uploaded all the same.
    await open("Trip.md", "Plans");
    offline = true;
    await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")?.click());
    await page.waitForSelector(".cm-content"); await page.focus(".cm-content");
    await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control");
    await page.keyboard.type("Pack a map.");
    await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
    await until(async () => (await kept())["Trip.md"].includes("Pack a map."), "the save waits on the device");
    offline = false;
    await page.reload({ waitUntil: "networkidle0" });
    await until(() => saves.length === 1, "the save is uploaded");
    assert.match(docs["Trip.md"], /Pack a map\./);
    console.log(`PASS ${place}: a save made with no connection is uploaded, though its note isn't in the list`);

    // A file that isn't text, with an ending the app doesn't know.
    await open("data.xyz", "data.xyz");
    await until(async () => (await kept())["data.xyz"], "the opened file is kept");
    assert.deepEqual((await kept())["data.xyz"], ODD, `${place}: the file on the device isn't GitHub's`);
    console.log(`PASS ${place}: a file that isn't text is kept byte for byte once it's opened`);

    // With the whole list again, what was deleted on GitHub goes, as before.
    left = []; delete docs["Far.md"];
    await again();
    await until(async () => !(await kept())["Far.md"], "a note deleted on GitHub goes");
    assert.deepEqual(Object.keys(await kept()).filter((p) => p !== "data.xyz").sort(), ["Home.md", "Trip.md"]);
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    console.log(`PASS ${place}: with the whole list, a note deleted on GitHub leaves the device, and nothing else does`);
    await context.close();
  }
} finally { await browser.close(); }
