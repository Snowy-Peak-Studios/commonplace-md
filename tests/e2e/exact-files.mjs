// Pictures and PDFs keep every byte: put in the vault's copy by another program (also with no link to them), uploaded, changed on
// GitHub, changed in both places, and attached to a note. A made-up GitHub and a vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8852/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = (data) => createHash("sha1").update(`blob ${Buffer.byteLength(data)}\0`).update(data).digest("hex"); // text or bytes
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: CORS, body: JSON.stringify(data) });
const same = (a, b) => Buffer.from(a).equals(Buffer.from(b));
const pdf = (size = 3000) => Buffer.concat([Buffer.from("%PDF-1.7\n%\xe2\xe3\xcf\xd3\r\n", "latin1"), randomBytes(size), Buffer.from("\r\n%%EOF\n")]); // no valid UTF-8, all line endings
const png = () => Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), randomBytes(2000)]);

try {
  for (const place of ["github", "local"]) {
    const context = await browser.createBrowserContext(), page = await context.newPage(), refuse = new Set(); let push = true;
    const docs = Object.fromEntries(Object.entries({ "Home.md": "# Home\n\nWelcome.\n", "Notes/Plan.md": "# Plan\n\nFirst line.\n" }).map(([p, t]) => [p, Buffer.from(t)]));
    const errors = [], unexpected = [], saves = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setBypassServiceWorker(true);
    await page.setViewport({ width: 1280, height: 800 }); // the reading view beside the editor
    await page.setRequestInterception(true);
    page.on("request", async (r) => {
      try {
        const u = new URL(r.url()), at = () => decodeURIComponent(u.pathname.split("/contents/")[1]);
        if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
        if (u.protocol.startsWith("chrome")) return r.abort(); // the browser's own PDF viewer: closing a window with it can end the browser
        if (u.origin !== "https://api.github.com") { unexpected.push(r.url()); return r.abort(); }
        if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: CORS });
        if (r.method() === "PUT") {
          const path = at(), body = JSON.parse(r.postData()), text = Buffer.from(body.content, "base64");
          if (refuse.has(path)) return r.respond(json({ message: "The file is refused" }, 403));
          if ((docs[path] == null ? undefined : hash(docs[path])) !== body.sha) return r.respond(json({ message: "does not match" }, 409));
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
        if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push } }));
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
    const reload = async (hash = "#/notes/Home.md") => { await page.evaluate((h) => { location.hash = h; }, hash); await page.reload({ waitUntil: "networkidle0" }); };
    const pause = (ms = 500) => new Promise((r) => setTimeout(r, ms));
    const button = (text) => page.evaluate((text) => [...document.querySelectorAll("button")].some((b) => b.offsetParent && !b.disabled && b.textContent.trim() === text), text);
    const press = (text) => page.evaluate((text) => [...document.querySelectorAll("button")].find((b) => b.offsetParent && b.textContent.trim() === text).click(), text);
    const said = () => page.$eval("#toast", (e) => e.textContent);
    const openFile = async (path) => { await page.evaluate((p) => { location.hash = `#/notes/${encodeURI(p)}`; }, path); await page.waitForFunction((n) => document.querySelector("#title .name")?.textContent === n && document.querySelector("#main :is(.pdf-wrap, .image-wrap, .empty)"), { timeout: 8000 }, path.split("/").at(-1)); };
    if (place === "github") {
      await reload();
      /** Another program writes the file into the copy. */
      const put = (path, data) => page.evaluate(async (path, bytes) => {
        const { BrowserFiles } = await import("./src/local.js");
        await new BrowserFiles("mirror:notes").write(path, new Uint8Array(bytes));
      }, path, [...data]);
      /** Settings, This device: after the vault has opened, which finds what changed. */
      const settings = async () => { await reload(); await pause(300); await page.evaluate(() => { location.hash = "#/settings/device"; }); await until(() => page.$$eval(".copies li button", (all) => all.some((b) => b.textContent.trim() === "Upload")), "Settings lists what isn't on GitHub"); };
      const upload = async (name) => {
        await page.evaluate(() => { document.querySelector("#toast").textContent = ""; });
        await page.evaluate((name) => [...document.querySelectorAll(".copies li")].find((li) => li.textContent.includes(name) && li.querySelector("button")).querySelector("button").click(), name);
        await until(async () => (await said()).includes(name), `an answer about ${name}, not: ${await said()}`);
        return said();
      };

      // No note links to them. GitHub refuses the one that was pressed, while the other, which waited, goes: said as it is.
      const report = pdf(400000), photo = png();
      await put("Attachments/Report.pdf", report); await put("Attachments/photo.png", photo);
      refuse.add("Attachments/photo.png");
      await settings();
      await page.screenshot({ path: `${OUT}/settings.png` });
      assert.match(await upload("photo.png"), /isn't uploaded: .*refused/);
      await settings();
      refuse.clear(); refuse.add("Attachments/Report.pdf");
      assert.match(await upload("Report.pdf"), /isn't uploaded/, "the picture went up, not this one");
      assert.ok(same(docs["Attachments/photo.png"], photo)); assert.equal(docs["Attachments/Report.pdf"], undefined);
      refuse.clear(); await pause();
      assert.match(await upload("Report.pdf"), /is on GitHub now/);
      assert.ok(same(docs["Attachments/Report.pdf"], report), "the PDF on GitHub has every byte");
      assert.ok(same(await here("Attachments/Report.pdf"), report)); assert.ok(same(await here("Attachments/photo.png"), photo));
      console.log("PASS a picture and a PDF that no note links to go up byte for byte, and Settings says which one did");

      // Changed on GitHub: the copy gets it. Another device opens it: the same bytes there.
      const second = pdf(50000);
      docs["Attachments/Report.pdf"] = second; docs["Attachments/photo.png"] = png();
      await reload();
      await until(async () => same(await here("Attachments/Report.pdf"), second), "the copy has GitHub's PDF");
      await until(async () => same(await here("Attachments/photo.png"), docs["Attachments/photo.png"]), "the copy has GitHub's picture");
      await page.evaluate(async () => { const { BrowserFiles } = await import("./src/local.js"); await new BrowserFiles("mirror:notes").remove("Attachments/Report.pdf"); });
      await reload(); await openFile("Attachments/Report.pdf");
      await until(async () => same(await here("Attachments/Report.pdf"), second), "kept once it's opened, byte for byte");
      console.log("PASS GitHub's version comes back to the device byte for byte");

      // Changed here: its own page uploads it too.
      const third = pdf();
      await put("Attachments/Report.pdf", third); await reload(); await openFile("Attachments/Report.pdf");
      await until(() => button("Upload"), "Upload is offered on the PDF's page");
      await page.screenshot({ path: `${OUT}/pdf-page.png` });
      await press("Upload");
      await until(async () => same(docs["Attachments/Report.pdf"], third), "the PDF's page uploads it");
      await until(() => page.$eval("#save-btn", (b) => b.hidden), "nothing is left to upload");
      // Changed in both places: nothing is overwritten, and one of the two is picked.
      const mine = pdf(), theirs = pdf();
      await put("Attachments/Report.pdf", mine); await reload(); await openFile("Attachments/Report.pdf"); await until(() => button("Upload"), "Upload again");
      docs["Attachments/Report.pdf"] = theirs;
      await press("Upload"); await until(() => button("Compare"), "both changed");
      assert.ok(same(docs["Attachments/Report.pdf"], theirs)); assert.ok(same(await here("Attachments/Report.pdf"), mine));
      await press("Compare"); await until(() => button("Use the GitHub version"), "the choice shows");
      assert.equal(await button("Combine"), false); assert.equal(await button("Save my version"), false); assert.equal(await page.$("dialog .cm-content"), null);
      await page.evaluate(() => { const real = URL.createObjectURL; URL.createObjectURL = (blob) => { window.made = blob; return real.call(URL, blob); }; });
      await press("Download yours"); await page.waitForFunction(() => window.made);
      assert.ok(same(await page.evaluate(async () => [...new Uint8Array(await window.made.arrayBuffer())]), mine), "yours can be kept");
      for (const [name, width, scheme] of [["desktop-light", 1280, "light"], ["phone-dark", 375, "dark"]]) {
        await page.setViewport({ width, height: 800 }); await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]); await pause(300);
        await page.screenshot({ path: `${OUT}/both-changed-${name}.png` });
      }
      await page.setViewport({ width: 1280, height: 800 });
      await press("Use the GitHub version");
      await until(async () => same(await here("Attachments/Report.pdf"), theirs), "the copy has GitHub's PDF");
      await until(async () => !(await button("Compare")) && !(await button("Upload")), "nothing is left to do");
      assert.ok(same(docs["Attachments/Report.pdf"], theirs));
      // With read access only, Ctrl+S sends nothing.
      const last = pdf(); await put("Attachments/Report.pdf", last); push = false; await page.evaluate(() => Object.keys(localStorage).filter((k) => /access|perm|write/i.test(k)).forEach((k) => localStorage.removeItem(k)));
      await reload(); await openFile("Attachments/Report.pdf");
      await until(() => page.$eval("#title", (e) => e.textContent.includes("Read only")), "read only is known");
      const count = saves.length; await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control"); await pause(700);
      assert.equal(saves.length, count); assert.ok(same(docs["Attachments/Report.pdf"], theirs)); assert.match(await page.$eval("#title", (e) => e.textContent), /Not on GitHub/);
      push = true; await reload(); await until(() => page.$eval("#title", (e) => !e.textContent.includes("Read only")), "it can be changed again");
      console.log("PASS a PDF's own page uploads it, and one changed in both places is never overwritten");
    } else await reload();

    // Attached to a note: chosen, pasted, dropped; a link that opens it.
    const files = `${OUT}/files-${place}`; fs.mkdirSync(files, { recursive: true });
    const chosen = pdf(200000); fs.writeFileSync(`${files}/Umowa [końcowa].pdf`, chosen);
    await page.evaluate(() => { location.hash = "#/notes/Notes/Plan.md"; }); await page.waitForFunction(() => document.querySelector(".preview h1")?.textContent === "Plan");
    await page.keyboard.down("Control"); await page.keyboard.press("e"); await page.keyboard.up("Control"); await page.waitForSelector(".cm-content"); await page.focus(".cm-content");
    await page.keyboard.down("Control"); await page.keyboard.press("End"); await page.keyboard.up("Control"); await page.keyboard.press("Enter");
    const paths = () => page.evaluate(async (id) => { const { BrowserFiles } = await import("./src/local.js"); return (await new BrowserFiles(id).list(false, "")).map((f) => f.path); }, place === "local" ? "notes" : "mirror:notes");
    const added = async (start) => { let path; await until(async () => !!(path = (place === "local" ? await paths() : Object.keys(docs)).find((p) => p.toLowerCase().includes(start))), `${start} is added`); await pause(300); return path; };
    await (await page.$("#image-input")).uploadFile(`${files}/Umowa [końcowa].pdf`);
    const path = await added("umowa");
    assert.match(path, /^(Attachments|attachments|Notes)\/Umowa-koncowa-.*\.pdf$/);
    assert.ok(same(await there(path), chosen), "the attached PDF has every byte"); assert.match(await said(), /PDF added/);
    const small = pdf(500), hand = (kind, name, bytes, size) => page.evaluate((kind, name, bytes, size) => {
      const data = new DataTransfer(); data.items.add(new File([size ? new Uint8Array(size) : new Uint8Array(bytes)], name, { type: "application/pdf" }));
      const at = document.querySelector(".cm-content"), box = at.getBoundingClientRect();
      at.dispatchEvent(kind === "paste" ? new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })
        : new DragEvent("drop", { dataTransfer: data, bubbles: true, cancelable: true, clientX: box.left + 5, clientY: box.bottom - 5 }));
    }, kind, name, [...bytes], size);
    for (const kind of ["paste", "drop"]) { await hand(kind, `${kind}ed.pdf`, small); assert.ok(same(await there(await added(`${kind}ed-`)), small), kind); }
    const text = () => page.$eval(".cm-content", (e) => e.cmTile?.view?.state.doc.toString() ?? e.innerText);
    assert.match(await text(), /(^|[^!])\[\[Umowa-koncowa-[^|]+\.pdf\|Umowa  ?końcowa ?\.pdf\]\]/);
    assert.match(await text(), /\.pdf\|pasteed\.pdf\]\] \[\[droped-/, "a space between two");
    // Too big: said, nothing is added, and the text stays.
    const before = [await text(), (await paths()).length, saves.length];
    await hand("paste", "huge.pdf", [], 25 * 1024 * 1024 + 1); await until(async () => /PDF not added: .*25 MiB/.test(await said()), "says it's too big");
    assert.deepEqual([await text(), (await paths()).length, saves.length], before);
    if (place === "github") { await page.setOfflineMode(true); await hand("paste", "later.pdf", small); await until(async () => /Connect to GitHub before adding a PDF file/.test(await said()), "says there's no connection"); await page.setOfflineMode(false); assert.equal(await text(), before[0]); }
    await page.screenshot({ path: `${OUT}/${place}-attached.png` });
    // In a table's row: no | that would start a new cell.
    await page.keyboard.press("Enter"); await page.keyboard.press("Enter"); await page.keyboard.type("| A | B |"); await page.keyboard.press("Enter"); await page.keyboard.type("| - | - |"); await page.keyboard.press("Enter"); await page.keyboard.type("| see ");
    await hand("paste", "cell.pdf", small); await added("cell-"); await page.keyboard.type(" | last |");
    await until(() => page.$$eval(".preview td", (all) => all.length === 2 && all[0].querySelector("a") && all[1].textContent === "last"), "the table keeps its cells");
    await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
    await until(async () => /\.pdf\|/.test((await there("Notes/Plan.md")).toString()), "the note keeps its links");
    await page.waitForFunction(() => document.querySelector("#save-btn").textContent.trim() === "Saved");
    await page.evaluate(() => {
      const real = URL.createObjectURL; window.blobs = {};
      URL.createObjectURL = (blob) => { const url = real.call(URL, blob); window.blobs[url] = blob; return url; };
      [...document.querySelectorAll(".preview a")].find((a) => a.textContent.includes("Umowa")).click();
    });
    await page.waitForSelector("#main :is(.pdf-wrap, .empty) a[download]:not([aria-disabled])");
    assert.ok(same(await page.$eval("#main a[download]", async (a) => [...new Uint8Array(await window.blobs[a.href].arrayBuffer())]), chosen), "the link opens the same PDF");
    console.log(`PASS ${place}: a chosen, pasted and dropped PDF is kept byte for byte, with a link that opens it; too big or offline is said`);
    assert.deepEqual(errors, []); assert.deepEqual(unexpected, []);
    await context.close();
  }
  console.log("PASS no page errors or remote requests");
} finally { await browser.close(); }
