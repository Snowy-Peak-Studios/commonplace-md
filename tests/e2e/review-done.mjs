// Fictional GitHub fixtures: every request is intercepted, including all saves.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8781/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = text => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const task = (status = "Testing", reviewer = "Ann Example", key = "status") => `---\nid: X-1\n${key}: ${status}\nreviewer: ${reviewer}\nassignee: Original Worker\nsprint: "[[Sprint 1]]"\ncustom: keep this\n---\n# Review task\n\n\`\`\`review\nchanged:\n- Clearer example.\ntest:\n- Read the example.\n\`\`\`\n`;
async function fixture({ readOnly = false, custom = false } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage(); await page.setBypassServiceWorker(true);
  const key = custom ? "stage" : "status", reviewState = custom ? "Verify" : "Testing", finished = custom ? "Shipped" : "Done";
  const docs = {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { prop: key, values: ["Open", reviewState, finished] }, sprint: { on: true } } } }),
    "Inbox.md": `---\nowner: Ann Example\ngithub: ann-example\n---\n# Inbox\n\n\`\`\`needs-attention\nshow: reviews\nowner: Ann Example\nlogin: ann-example\nreview-statuses: ${reviewState}\n\`\`\`\n`,
    "Tasks/Review.md": task(reviewState, "Ann Example", key),
  };
  const writes = [], errors = [], requests = [];
  let conflict = false;
  page.on("pageerror", e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async r => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || u.protocol === "data:" || u.protocol === "blob:") return r.continue();
      if (u.origin !== "https://api.github.com") { errors.push("Unexpected remote request"); return r.abort(); }
      requests.push([r.method(), u.pathname]);
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
      if (r.method() === "PUT") {
        const body = JSON.parse(r.postData());
        const path = decodeURIComponent(u.pathname.split("/contents/")[1]);
        writes.push({ path, body, text: Buffer.from(body.content, "base64").toString("utf8") });
        if (conflict || readOnly || body.sha !== hash(docs[path])) return r.respond(json({ message: "Changed" }, 409));
        docs[path] = writes.at(-1).text;
        return r.respond(json({ content: { sha: hash(docs[path]) }, commit: { sha: "saved" + writes.length } }));
      }
      const b = r.postData() ? JSON.parse(r.postData()) : {};
      if (u.pathname === "/graphql") {
        if (b.query.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: { text: docs[".commonplace.json"], oid: hash(docs[".commonplace.json"]) } } } }));
        const repository = {};
        for (const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find(t => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (r.method() !== "GET") { errors.push("Unexpected write"); return r.respond(json({}, 403)); }
      if (u.pathname === "/user") return r.respond(json({ login: "ann-example" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: !readOnly } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", body: "main" });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path, type: "blob", sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      if (u.pathname.includes("/contents/")) {
        const text = docs[decodeURIComponent(u.pathname.split("/contents/")[1])];
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString("base64"), sha: hash(text) }));
      }
      return r.respond(json({}, 404));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(() => {
    localStorage.clear();
    const repo = { id: "reviews", label: "Review fixture", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Tasks", vault: false };
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    localStorage.setItem("commonplace:token", JSON.stringify("fixture-token"));
    localStorage.setItem("commonplace:user", JSON.stringify({ login: "ann-example" }));
    localStorage.setItem("commonplace:discovery", JSON.stringify({ at: Date.now() }));
    history.replaceState(null, "", "#/reviews/Inbox.md");
  });
  await page.reload({ waitUntil: "networkidle0" });
  try { await page.waitForSelector(".attention-review", {timeout:10000}); } catch(e) {console.log(await page.evaluate(()=>document.body.innerText));console.log(errors);await page.screenshot({path:OUT+"/fixture-failure.png"});throw e;}
  const confirm = async () => {
    await page.click(".review-done"); await page.waitForSelector("dialog[open] .btn.primary");
    assert.match(await page.$eval("dialog[open]", e => e.textContent), /Mark X-1 as Done\?/);
    await page.click("dialog[open] .btn.primary");
  };
  return { page, context, docs, writes, errors, requests, key, finished, confirm, conflict: () => { conflict = true; } };
}
try {
  let f = await fixture();
  const before = f.docs["Tasks/Review.md"];
  assert.equal(await f.page.$$eval(".attention-review a.btn", xs => xs.length), 0);
  assert.equal(await f.page.$eval(".attention-review .suggest-name", e => e.getAttribute("href")), "#/reviews/Tasks/Review.md");
  await f.page.click(".review-done"); await f.page.waitForSelector("dialog[open]");
  await f.page.evaluate(() => [...document.querySelectorAll("dialog[open] button")].find(b => b.textContent === "Cancel").click());
  assert.equal(f.writes.length, 0); assert.equal(f.docs["Tasks/Review.md"], before);
  console.log("PASS cancelling confirmation saves nothing and the task name remains its link");
  for (const scheme of ["light", "dark"]) {
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
      await f.page.setViewport({ width, height });
      if (width < 600) { if (await f.page.$eval("body", e => e.classList.contains("side-open"))) await f.page.click("#side-close"); await f.page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1); }
      await f.page.screenshot({ path: `${OUT}/${name}-${scheme}.png`, fullPage: true });
      assert(await f.page.$eval(".review-done", e => e.getBoundingClientRect().right <= innerWidth));
    }
  }
  await f.page.focus(".review-done"); await f.page.keyboard.press("Enter"); await f.page.waitForSelector("dialog[open] .btn.primary"); await f.page.click("dialog[open] .btn.primary");
  await f.page.waitForFunction(() => !document.querySelector(".attention-review"));
  assert.equal(f.writes.length, 1); assert.equal(f.writes[0].text, before.replace("status: Testing", "status: Done")); assert.deepEqual(f.errors, []);
  console.log("PASS keyboard completion saves exactly one status change, preserves fields and removes the row; desktop/phone light/dark fit"); await f.context.close();
  f = await fixture({ custom: true }); await f.confirm(); await f.page.waitForFunction(() => !document.querySelector(".attention-review")); assert.match(f.docs["Tasks/Review.md"], /^stage: Shipped$/m); assert.equal(f.writes.length, 1); assert.deepEqual(f.errors, []);
  console.log("PASS custom status property and finished state are honoured"); await f.context.close();
  for (const change of [text => text.replace("status: Testing", "status: In Progress"), text => text.replace("reviewer: Ann Example", "reviewer: Other"), text => text + "Newer body.\n"]) {
    f = await fixture(); f.docs["Tasks/Review.md"] = change(f.docs["Tasks/Review.md"]); await f.confirm(); await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("changed since")); assert.equal(f.writes.length, 0); assert(await f.page.$(".attention-review")); assert.deepEqual(f.errors, []); await f.context.close();
  }
  console.log("PASS stale status, reviewer and body changes are refused without saving or removing the row");
  f = await fixture(); f.conflict(); await f.confirm(); await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("changed before")); assert.equal(f.writes.length, 1); assert.match(f.docs["Tasks/Review.md"], /status: Testing/); assert(await f.page.$(".attention-review")); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS concurrent-save conflict preserves the review row and original task");
  f = await fixture({ readOnly: true }); assert.equal(await f.page.$(".review-done"), null); assert.equal(f.writes.length, 0); assert(await f.page.$(".attention-review .suggest-name")); assert.deepEqual(f.errors, []); await f.context.close();
  console.log("PASS read-only review keeps its task link and has no write action");
  // Vaults on this device: the file list has stand-in ids there, not the texts' own, so each vault is opened fresh from its files.
  for (const kind of ["folder", "browser"]) for (const change of [null, "body", "status"]) {
    const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [], offsite = [];
    await page.setBypassServiceWorker(true);
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) offsite.push(r.url()); });
    await page.goto(BASE, { waitUntil: "networkidle0" });
    const inbox = "# Inbox\n\n```needs-attention\nshow: reviews\nowner: Ann Example\nlogin: ann-example\n```\n";
    await page.evaluate(async (kind, docs) => {
      const { keepFolder, FolderFiles, BrowserFiles } = await import("./src/local.js");
      const repo = { id: "here", label: "On this device", local: kind, owner: "", repo: "", branch: "", folder: "", home: "Inbox.md", inbox: "Inbox.md", inboxes: "", notes: "Tasks", vault: false };
      let files = new BrowserFiles(repo.id);
      if (kind === "folder") {
        const handle = await (await navigator.storage.getDirectory()).getDirectoryHandle("vault", { create: true });
        await keepFolder(repo.id, handle); files = new FolderFiles(handle);
      }
      for (const [path, text] of Object.entries(docs)) await files.write(path, new TextEncoder().encode(text));
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
      history.replaceState(null, "", "#/here/Inbox.md");
    }, kind, { "Inbox.md": inbox, "Tasks/Review.md": before });
    const onDisk = (text = null) => page.evaluate(async (kind, text) => {
      const { FolderFiles, BrowserFiles } = await import("./src/local.js");
      const files = kind === "folder" ? new FolderFiles(await (await navigator.storage.getDirectory()).getDirectoryHandle("vault")) : new BrowserFiles("here");
      if (text !== null) await files.write("Tasks/Review.md", new TextEncoder().encode(text));
      return new TextDecoder().decode(await files.read("Tasks/Review.md"));
    }, kind, text);
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".attention-review .review-done", { timeout: 10000 });
    const changed = change === "body" ? before + "Newer body.\n" : before.replace("status: Testing", "status: In Progress");
    if (change) await onDisk(changed);
    await page.click(".review-done"); await page.waitForSelector("dialog[open] .btn.primary"); await page.click("dialog[open] .btn.primary");
    await page.waitForFunction(() => /changed since|marked as Done|Not changed/.test(document.querySelector("#toast")?.textContent || ""));
    const said = await page.$eval("#toast", e => e.textContent);
    if (change) {
      assert.match(said, /changed since/); assert.equal(await onDisk(), changed); assert(await page.$(".attention-review"));
    } else {
      assert.match(said, /marked as Done/, kind); assert.equal(await onDisk(), before.replace("status: Testing", "status: Done"));
      await page.waitForFunction(() => !document.querySelector(".attention-review"));
    }
    assert.deepEqual(errors, []); assert.deepEqual(offsite, []); await context.close();
    if (change === "status") console.log(`PASS a vault on this device (${kind}): Mark as Done saves only the status, and refuses a task changed since`);
  }
  // Where to find it and the screenshots: small in the inbox and on the task, and each opens in full size.
  {
    const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [];
    await page.setBypassServiceWorker(true);
    page.on("pageerror", e => errors.push(e.message));
    const picture = colour => `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="1600" height="900" fill="${colour}"/><circle cx="300" cy="300" r="200" fill="white"/></svg>`;
    const review = lines => before.replace(/```review[\s\S]*?```/, "```review\n" + lines.join("\n") + "\n```");
    const files = {
      "Inbox.md": "# Inbox\n\n```needs-attention\nshow: reviews\nowner: Ann Example\nlogin: ann-example\n```\n",
      "Tasks/Review.md": review(["changed:", "- Clearer example.", "test:", "- Read the example.", "where: The [[Plain]] task, the Look tab", "screenshot:", "- ![[X-1 page.svg|300]] [the phone](Shots/X-1%20phone.svg)", "- ![[X-1 page.svg]]", "- ![[X-1 phone.svg]]"]),
      "Tasks/Plain.md": review(["where:", "- The first page", "- [The review](Review.md), and [the site](https://example.com/)", "screenshot: not applicable", "changed:", "- A rule.", "test:", "- Nothing to see."]).replace("X-1", "X-2"),
      "Tasks/Gone.md": review(["screenshot: ![[Not there.svg]]", "changed:", "- A thing.", "test:", "- Look."]).replace("X-1", "X-3"),
      "Tasks/Shots/X-1 page.svg": picture("teal"), "Tasks/Shots/X-1 phone.svg": picture("purple"),
    };
    await page.goto(BASE, { waitUntil: "networkidle0" });
    await page.evaluate(async files => {
      const { LocalSource } = await import("./src/local.js");
      const repo = { id: "shots", label: "Pictures", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Inbox.md", inbox: "Inbox.md", inboxes: "", notes: "Tasks", vault: false };
      await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
      localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
      history.replaceState(null, "", "#/shots/Inbox.md");
    }, files);
    const row = id => `li.attention-review:has(.suggest-name[href$="${id}.md"])`;
    const drawn = sel => page.waitForFunction(sel => { const all = [...document.querySelectorAll(sel)]; return all.length && all.every(i => i.complete && i.naturalWidth); }, { timeout: 10000 }, sel);
    for (const scheme of ["light", "dark"]) for (const [name, width] of [["desktop", 1280], ["phone", 390]]) {
      await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
      await page.setViewport({ width, height: 900, isMobile: width < 600, hasTouch: width < 600 });
      const shut = async () => { if (width < 600) { await page.evaluate(() => document.body.classList.remove("side-open")); await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1); } };
      const press = async sel => { const link = await page.waitForSelector(sel); await link.evaluate(e => e.scrollIntoView({ block: "center" })); if (width < 600) await link.tap(); else { await page.evaluate(sel => document.querySelector(sel).focus(), sel); await page.keyboard.press("Enter"); } };
      await page.evaluate(() => { location.hash = "#/shots/Inbox.md"; }); await page.reload({ waitUntil: "networkidle0" }); await shut();
      await page.waitForSelector(row("Review")); await page.$eval(row("Review"), li => li.scrollIntoView({ block: "center" }));
      await drawn(row("Review") + " .review-picture img");
      const seen = await page.$eval(row("Review"), li => ({ text: li.innerText, oneRow: li.querySelector('.review-pictures').clientHeight <= 130, link: li.querySelector('.review-part a')?.getAttribute('href'), pictures: [...li.querySelectorAll(".review-picture")].map(a => [a.getAttribute("aria-label"), Math.round(a.getBoundingClientRect().height)]), wide: li.scrollWidth > li.clientWidth }));
      assert.match(seen.text, /Where to find it: The Plain task, the Look tab[\s\S]*and 1 more on the task[\s\S]*What changed[\s\S]*What to test/);
      assert.doesNotMatch(seen.text, /!\[\[|Shots/, "no picture's code among the lists");
      assert.deepEqual(seen.pictures, [["Screenshot X-1 page.svg: open in full size", width < 600 ? 72 : 96], ["Screenshot X-1 phone.svg: open in full size", width < 600 ? 72 : 96], ["Screenshot X-1 page.svg: open in full size", width < 600 ? 72 : 96]]);
      assert.deepEqual([seen.wide, seen.oneRow, seen.link], [false, true, "#/shots/Tasks/Plain.md"]);
      assert.match(await page.$eval(row("Plain"), li => li.innerText), /Where to find it\s+The first page\s+The review, and the site/);
      assert.deepEqual(await page.$$eval(row("Plain") + " .review-part a", as => as.map(a => [a.getAttribute("href"), a.target])), [["#/shots/Tasks/Review.md", ""], ["https://example.com/", "_blank"]]);
      assert.equal(await page.$(row("Plain") + " .review-pictures"), null, "no empty place for a picture");
      assert.equal(await page.$eval(row("Gone") + " .review-pictures", e => e.textContent), "Missing image: Not there.svg");
      await page.$eval(row("Review"), li => li.scrollIntoView({ block: "center" }));
      await page.screenshot({ path: `${OUT}/where-inbox-${name}-${scheme}.png` });
      await press(row("Review") + " .review-picture");
      await page.waitForFunction(() => location.hash === "#/shots/Tasks/Shots/X-1%20page.svg"); await drawn(".image-view");
      await page.goBack(); await page.waitForSelector(row("Review"));

      await page.evaluate(() => { location.hash = "#/shots/Tasks/Review.md"; }); await shut();
      const shot = '.preview [data-section="review"] .review-picture';
      await page.waitForSelector(shot); await page.$eval(shot, e => e.scrollIntoView({ block: "center" })); await drawn(shot + " img");
      const task = await page.$$eval(shot, as => as.map(a => { const r = a.getBoundingClientRect(); return { small: r.height <= 262 && r.right <= innerWidth && Math.abs(r.width / r.height - 16 / 9) < 0.05, img: a.firstElementChild.tagName }; }));
      assert.deepEqual(task, Array(4).fill({ small: true, img: "IMG" }));
      await page.screenshot({ path: `${OUT}/where-task-${name}-${scheme}.png` });
      await press(shot); await page.waitForFunction(() => location.hash === "#/shots/Tasks/Shots/X-1%20page.svg");
      await page.evaluate(() => { location.hash = "#/shots/Tasks/Plain.md"; });
      await page.waitForFunction(() => /Screenshot\s+not applicable/.test(document.querySelector('.preview [data-section="review"]')?.innerText ?? ""));
      await page.evaluate(() => { location.hash = "#/shots/Tasks/Gone.md"; });
      await page.waitForFunction(() => /Missing image: Not there\.svg/.test(document.querySelector('.preview [data-section="review"]')?.innerText ?? ""));
    }
    // A review kept in this browser by an older version, without the new parts, is read again.
    await page.evaluate(() => { const key = "commonplace:taskReview:shots", kept = JSON.parse(localStorage.getItem(key)); for (const k of Object.keys(kept)) if (kept[k]) kept[k] = { changed: kept[k].changed, test: kept[k].test }; localStorage.setItem(key, JSON.stringify(kept)); location.hash = "#/shots/Inbox.md"; });
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(row("Review") + " .review-pictures");
    // A picture too far down isn't read yet, and leaves no empty image: an export waits for those.
    await page.setViewport({ width: 1280, height: 300 }); await page.reload({ waitUntil: "networkidle0" });
    await page.waitForSelector(row("Review") + " .review-picture");
    assert.equal(await page.$(".review-picture img"), null, "not read yet");
    assert.deepEqual(errors, []); await context.close();
    console.log("PASS where to find it and the screenshots show in the inbox and on the task, small, and open in full size by keyboard and touch; desktop/phone light/dark");
  }
} finally { await browser.close(); }
