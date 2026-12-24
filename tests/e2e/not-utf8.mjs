// A file that isn't UTF-8 is never damaged: it can be read and uploaded as it is, not changed. A byte order mark stays.
// A made-up GitHub and a vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8845/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (data) => createHash("sha1").update(`blob ${Buffer.byteLength(data)}\0`).update(data).digest("hex"); // text or bytes
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
const latin = (text) => Buffer.from(text, "latin1"), MARK = Buffer.from([0xef, 0xbb, 0xbf]);
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));

try {
  for (const place of ["github", "local"]) {
    const context = await browser.createBrowserContext(), page = await context.newPage();
    const docs = Object.fromEntries(Object.entries({ "Home.md": "# Home\n\nWelcome.\n", "Plain.md": "# Plain\n\nzażółć\n" }).map(([p, t]) => [p, Buffer.from(t)]));
    docs["prices.csv"] = latin("name,price\ncafé,3\n");
    docs["Old.md"] = latin("# Old\n\nA café.\n\n- [ ] Tidy up\n\n```rating\n```\n");
    docs["setup.txt"] = latin("café = yes\n");
    docs["Marked.md"] = Buffer.concat([MARK, Buffer.from("# Marked\n\nOne.\n")]);
    const first = { ...docs };
    const errors = [], unexpected = [], saves = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setBypassServiceWorker(true);
    await page.setRequestInterception(true);
    page.on("request", async (r) => {
      try {
        const u = new URL(r.url()), at = () => decodeURIComponent(u.pathname.split("/contents/")[1]);
        if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
        if (u.origin !== "https://api.github.com") { unexpected.push(r.url()); return r.abort(); }
        if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
        if (r.method() === "PUT") {
          const path = at(), body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64");
          if (docs[path] == null || body.sha !== hash(docs[path])) return r.respond(json({ message: "does not match" }, 409));
          docs[path] = text; saves.push(path);
          return r.respond(json({ content: { sha: hash(text) }, commit: { sha: "saved" + saves.length } }));
        }
        if (u.pathname === "/graphql") {
          const q = JSON.parse(r.postData()).query, repository = {};
          if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
          for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
            const text = Object.values(docs).find((t) => hash(t) === m[2]);
            repository[m[1]] = text == null ? null : { text: text.toString("utf8"), isBinary: false };
          }
          return r.respond(json({ data: { repository } }));
        }
        if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
        if (u.pathname === "/user/repos") return r.respond(json([]));
        if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: true } }));
        if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", headers: CORS, body: hash(JSON.stringify(Object.entries(docs).map(([p, d]) => [p, hash(d)]))) });
        if (u.pathname.includes("/git/trees/")) return r.respond(json({ truncated: false, tree: Object.entries(docs).map(([path, data]) => ({ path, type: "blob", sha: hash(data), size: data.length })) }));
        const data = u.pathname.includes("/git/blobs/") ? Object.values(docs).find((t) => u.pathname.endsWith(hash(t))) : u.pathname.includes("/contents/") ? docs[at()] : null;
        if (data == null) return r.respond(json({}, 404));
        if (/raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, contentType: "application/octet-stream", headers: CORS, body: Buffer.from(data) });
        return r.respond(json({ content: Buffer.from(data).toString("base64"), sha: hash(data) }));
      } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
    });
    await page.goto(BASE, { waitUntil: "networkidle0" });
    await page.evaluate(async (place, files) => {
      localStorage.clear();
      const repo = { id: "notes", label: "Notes", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
      if (place === "local") {
        const { BrowserFiles } = await import("./src/local.js");
        for (const [path, bytes] of files) await new BrowserFiles("notes").write(path, new Uint8Array(bytes));
        repo.local = "browser";
      } else {
        localStorage.setItem("commonplace:token", JSON.stringify("made-up"));
        Object.assign(repo, { owner: "example", repo: "notes", branch: "main" });
      }
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
      location.hash = "#/notes/Home.md";
    }, place, Object.entries(docs).map(([p, d]) => [p, [...d]]));
    /** The file on the device: a local vault's own, or the copy's. */
    const here = async (path) => Buffer.from(await page.evaluate(async (id, path) => {
      const { BrowserFiles } = await import("./src/local.js");
      return [...await new BrowserFiles(id).read(path)];
    }, place === "local" ? "notes" : "mirror:notes", path));
    const there = async (path) => (place === "local" ? here(path) : docs[path]); // where it's saved
    const until = async (ok, what) => {
      for (const end = Date.now() + 8000; Date.now() < end; await new Promise((r) => setTimeout(r, 60))) if (await ok().catch(() => false)) return;
      assert.fail(`${place}: ${what}`);
    };
    const open = async (path, words) => {
      await page.evaluate((path) => { location.hash = `#/notes/${path}`; }, path);
      await page.waitForFunction((words) => document.querySelector("#main .doc")?.textContent.includes(words), { timeout: 8000 }, words);
    };
    const reload = () => page.reload({ waitUntil: "networkidle0" });
    const ctrl = async (key) => { await page.keyboard.down("Control"); await page.keyboard.press(key); await page.keyboard.up("Control"); };
    const pause = () => new Promise((r) => setTimeout(r, 500));
    const button = (text) => page.evaluate((text) => [...document.querySelectorAll("button")].some((b) => b.offsetParent && b.textContent.trim() === text), text);
    const press = (text) => page.evaluate((text) => [...document.querySelectorAll("button")].find((b) => b.offsetParent && b.textContent.trim() === text).click(), text);
    await reload();

    // Every way to type in one, then Save.
    await open("prices.csv", "price");
    const cell = await page.$('td[data-r="1"][data-c="1"]');
    await cell.click(); await page.keyboard.type("9"); await ctrl("s"); await pause();
    assert.ok(same(await there("prices.csv"), first["prices.csv"]), `${place}: typing in the table damaged the file: ${(await there("prices.csv")).toString("hex")}`);
    assert.equal(await page.$$eval("#main .locked-file", (all) => all.length), 1);
    assert.equal(await page.$eval("#save-btn", (b) => b.hidden), true);
    await page.screenshot({ path: `${OUT}/${place}-table.png` });
    await open("setup.txt", "= yes");
    await page.click(".cm-content"); await page.keyboard.type("x"); await ctrl("s"); await pause();
    assert.ok(same(await there("setup.txt"), first["setup.txt"]), `${place}: typing in a text file damaged it`);
    await open("Old.md", "Tidy up");
    await page.evaluate(() => document.querySelector("#main input.task")?.click());
    await page.evaluate(() => document.querySelector('#main .note-rating [data-stars="3"]')?.click());
    await ctrl("e"); await pause();
    if (await page.$(".cm-content")) { await page.focus(".cm-content"); await page.keyboard.type("x"); }
    await ctrl("s"); await pause();
    assert.ok(same(await there("Old.md"), first["Old.md"]), `${place}: editing a note damaged it`);
    assert.match(await page.$eval("#main .locked-file", (e) => e.textContent), /isn't saved as UTF-8/);
    assert.equal(await page.$("#title .dirty"), null);
    assert.equal(await page.evaluate(() => /upload|saved/i.test(document.querySelector("#toast").textContent)), false);
    assert.match(await page.$eval("#title", (e) => e.textContent), /Read only/);
    for (const [name, width, height, scheme] of [["desktop-light", 1280, 800, "light"], ["phone-dark", 375, 812, "dark"], ["phone-light", 320, 700, "light"]]) {
      await page.setViewport({ width, height }); await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await pause();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${name}: the page is too wide`);
      await page.screenshot({ path: `${OUT}/${place}-note-${name}.png` });
    }
    await page.setViewport({ width: 1280, height: 800 });
    /** The bytes a press of this button downloads. */
    const downloads = async (text) => {
      await page.evaluate(() => {
        window.made = null;
        const real = URL.createObjectURL;
        URL.createObjectURL = (blob) => { window.made = blob; URL.createObjectURL = real; return real.call(URL, blob); };
      });
      await press(text);
      await page.waitForFunction(() => window.made, { timeout: 5000 });
      return Buffer.from(await page.evaluate(async () => [...new Uint8Array(await window.made.arrayBuffer())]));
    };
    assert.ok(same(await downloads("Download"), first["Old.md"]), `${place}: the download isn't the file`);
    console.log(`PASS ${place}: a table, a text file and a note that aren't UTF-8 can be read, say why, and can't be changed`);

    // Changes that waited from before can be copied, not put back.
    await page.evaluate(() => localStorage.setItem("commonplace:draft:notes:Old.md", JSON.stringify({ id: "one", text: "# Old\n\nTyped before.\n", sha: "older", at: Date.now() })));
    await reload(); await open("Old.md", "Tidy up");
    await until(() => button("Copy them"), "the older changes can be copied");
    assert.equal(await button("Restore them"), false);
    // Typed on the file before another program made it UTF-8.
    await page.evaluate(() => localStorage.setItem("commonplace:draft:notes:Home.md", JSON.stringify({ id: "two", text: "# Home\n\nA caf\uFFFD.\n", sha: "older", at: Date.now() })));
    await open("Home.md", "Welcome");
    await until(() => button("Copy them"), "changes with damaged letters can be copied");
    assert.equal(await button("Restore them"), false);
    console.log(`PASS ${place}: unsaved changes from before can be copied`);

    // A note with a byte order mark, and one without.
    for (const path of ["Marked.md", "Plain.md"]) {
      await open(path, path === "Marked.md" ? "One." : "zażółć");
      assert.equal(await page.$("#main .locked-file"), null);
      for (const word of ["two", "three"]) {
        if (!(await page.$(".cm-content"))) await ctrl("e");
        await page.waitForSelector(".cm-content"); await page.focus(".cm-content");
        await ctrl("End"); await page.keyboard.type(word); await ctrl("s");
        await until(async () => (await there(path)).includes(word), `${path} is saved`);
        await page.waitForFunction(() => document.querySelector("#save-btn").textContent.trim() === "Saved");
      }
      assert.ok(same(await there(path), Buffer.concat([first[path], Buffer.from("twothree")])), `${place}: ${path} has other bytes: ${(await there(path)).toString("hex")}`);
      if (place === "github") await until(async () => same(await here(path), docs[path]), "the copy has the same bytes");
    }
    console.log(`PASS ${place}: other notes are saved as before, and a byte order mark stays`);

    if (place === "github") {
      const change = (path, data) => page.evaluate(async (path, bytes) => {
        const { BrowserFiles } = await import("./src/local.js");
        await new BrowserFiles("mirror:notes").write(path, new Uint8Array(bytes));
      }, path, [...data]);
      const mine = latin("name,price\ncafé,4\nthé,2\n");
      await change("prices.csv", mine);
      await reload(); await open("prices.csv", "4");
      await until(() => button("Upload"), "Upload is offered");
      await press("Upload");
      await until(async () => same(docs["prices.csv"], mine), "the file is uploaded byte for byte");
      assert.ok(same(await here("prices.csv"), mine));
      await until(() => page.$eval("#save-btn", (b) => b.hidden), "nothing is left to upload");
      console.log("PASS github: Upload sends a file changed by another tool byte for byte");

      // Changed in both places: GitHub's can be taken, byte for byte; nothing is combined.
      await change("prices.csv", latin("name,price\ncafé,5\n"));
      await reload(); await open("prices.csv", "5");
      docs["prices.csv"] = latin("name,price\ncafé,6\n");
      await until(() => button("Upload"), "Upload is offered again");
      await press("Upload");
      await until(() => button("Compare"), "Compare is offered");
      await press("Compare");
      await until(() => button("Use the GitHub version"), "both versions show");
      assert.equal(await button("Combine"), false); assert.equal(await button("Save my version"), false);
      await page.screenshot({ path: `${OUT}/compare.png` });
      assert.ok(same(await downloads("Download yours"), latin("name,price\ncafé,5\n")), "yours can be kept");
      assert.equal(await button("Use the GitHub version"), true); // still asking
      assert.equal(await page.$$eval("dialog[open] .cm-content", (all) => all.every((e) => e.contentEditable === "false")), true);
      for (const [width, name] of [[320, "phone"], [1280, "desktop"]]) {
        await page.setViewport({ width, height: 800 }); await pause();
        assert.ok(await page.$eval("#title .name", (e) => e.getBoundingClientRect().width) > 40, `the file's name shows beside the badges at ${width}`);
        await page.screenshot({ path: `${OUT}/compare-${name}.png` });
      }
      await press("Use the GitHub version");
      await until(async () => same(await here("prices.csv"), docs["prices.csv"]), "the copy has GitHub's bytes");
      assert.ok(same(docs["prices.csv"], latin("name,price\ncafé,6\n")));
      console.log("PASS github: changed in both places, GitHub's version is taken byte for byte");

      // Made UTF-8 by another tool: it can be changed again.
      await change("prices.csv", Buffer.from("name,price\ncafé,7\n"));
      await reload(); await open("prices.csv", "café");
      assert.equal(await page.$("#main .locked-file"), null);
      await until(() => button("Upload"), "Upload is offered for the UTF-8 file");
      await press("Upload");
      await until(async () => docs["prices.csv"].toString("utf8") === "name,price\ncafé,7\n", "the UTF-8 file is uploaded");
      // Only GitHub's isn't UTF-8: what was typed can be copied, and isn't lost.
      await open("Plain.md", "zażółć");
      if (!(await page.$(".cm-content"))) await ctrl("e");
      await page.waitForSelector(".cm-content"); await page.focus(".cm-content");
      await ctrl("End"); await page.keyboard.type("typed here");
      docs["Plain.md"] = latin("# Plain\n\nthé\n");
      await ctrl("s");
      await until(() => button("Copy yours"), "yours can be copied");
      assert.equal(await button("Save my version"), false);
      await page.screenshot({ path: `${OUT}/compare-theirs.png` });
      await page.evaluate(() => { navigator.clipboard.writeText = async (text) => { window.copied = text; }; }); // not this computer's clipboard
      await press("Copy yours");
      await until(() => page.evaluate(() => window.copied?.includes("typed here")), "yours is copied");
      assert.equal(await button("Use the GitHub version"), true); // still asking
      await press("Use the GitHub version");
      await page.waitForSelector("#main .locked-file[role=status]");
      await until(async () => same(await here("Plain.md"), docs["Plain.md"]), "the copy has GitHub's bytes");
      assert.ok(same(docs["Plain.md"], latin("# Plain\n\nthé\n")));
      console.log("PASS github: when only GitHub's version isn't UTF-8, yours can be copied first");
      console.log("PASS github: once another program saved it as UTF-8, it can be changed and uploaded");
    }
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    await context.close();
  }
} finally { await browser.close(); }
