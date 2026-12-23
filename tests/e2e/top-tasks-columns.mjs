// Local fixtures: check shared field positions and real overflow, without remote requests.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8842/";
const OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage();
const errors = [], remote = [];
page.on("pageerror", e => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", r => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
try {
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async () => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "columns", label: "Task columns", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Inbox.md", inbox: "Inbox.md", notes: "Notes", vault: false };
    const task = (id, extra = "") => `---\nid: ${id}\ntype: Story\nready: yes\nstatus: To Do\npriority: Medium\narea: Features\n${extra}---\n# ${id}\n`;
    const parent = "A very long parent task name that should stay inside its own column";
    const files = {
      ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true }, type: { on: true }, priority: { on: true }, area: { on: true }, part_of: { on: true } } } }),
      "Inbox.md": "---\nowner: Example User\n---\n# Inbox\n```top-tasks\nrange: 10\nowner: Example User\nfields: parent, state, priority, area\n```\n",
      "Names.md": "# Names\n```top-tasks\nrange: 10\nowner: Example User\nfields:\n```\n",
      "Custom.md": "# Custom order\n```top-tasks\nrange: 10\nowner: Example User\nfields: area, missing, parent, priority\n```\n",
      "Tasks/Without parent.md": task("X-1") + "```assets\nsrc/shared.js\nsrc/own.js\n```\n",
      "Tasks/With parent.md": task("X-2", `part_of: \"[[${parent}]]\"\n`) + "```assets\nsrc/free.js\n```\n",
      "Tasks/Agent work.md": task("X-3", 'assignee: "Example User (Helper)"\n').replace("status: To Do", "status: In Progress"),
      "Tasks/Waiting.md": task("X-4").replace("status: To Do", "status: Waiting"),
      "Tasks/Busy.md": task("X-6", 'assignee: "Another Person (Helper)"\n').replace("status: To Do", "status: In Progress") + "```assets\nsrc/shared.js\n```\n",
      [`Tasks/${parent}.md`]: task("X-5").replace("type: Story", "type: Epic"),
    };
    await new LocalSource().create(repo, { seed: Object.entries(files).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.goto(BASE + "#/columns/Inbox.md", { waitUntil: "networkidle0" });
  await page.waitForSelector("#mode button:first-child", { visible: true });
  await page.click("#mode button:first-child");
  await page.waitForFunction(() => document.querySelectorAll(".suggest > .suggest-list > .suggest-row").length === 3);
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1440, 900], ["phone", 390, 844], ["small-phone", 320, 740]]) {
      await page.setViewport({ width, height });
      if (width < 600 && await page.$eval("body", e => e.classList.contains("side-open"))) {
        await page.click("#side-close");
        await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1);
      }
      if (width < 600) await page.waitForFunction(() => document.querySelector("#side").getBoundingClientRect().right <= 1);
      const layout = await page.evaluate(() => {
        const rows = [...document.querySelectorAll(".suggest > .suggest-list > .suggest-row")];
        const rect = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, width: r.width }; };
        return {
          rows: rows.map(row => ({ title: row.querySelector(".suggest-name").textContent, fields: [...row.querySelectorAll(".suggest-field")].map(rect), actions: rect(row.querySelector(".suggest-actions")), name: rect(row.querySelector(".suggest-name")) })),
          empty: rows.find(row => row.textContent.includes("X-1")).querySelector('[data-field="parent"]').childElementCount,
          parent: (() => { const el = document.querySelector(".suggest-parent-name"); return { clipped: el.scrollWidth > el.clientWidth, title: el.closest(".parent-chip").title, ellipsis: getComputedStyle(el).textOverflow }; })(),
          overflow: document.documentElement.scrollWidth > innerWidth,
          escaped: rows.some(row => [...row.querySelectorAll(".suggest-field, .suggest-actions")].some(el => el.getBoundingClientRect().right > row.getBoundingClientRect().right + 1)),
        };
      });
      assert.equal(layout.empty, 0);
      assert.equal(layout.overflow, false, JSON.stringify(layout));
      assert.equal(layout.escaped, false, JSON.stringify(layout));
      for (let i = 0; i < 4; i++) assert.ok(layout.rows.every(row => Math.abs(row.fields[i].x - layout.rows[0].fields[i].x) < 1), JSON.stringify(layout));
      assert.ok(layout.rows.every(row => Math.abs(row.actions.x - layout.rows[0].actions.x) < 1));
      assert.equal(layout.parent.ellipsis, "ellipsis");
      assert.match(layout.parent.title, /A very long parent task name/);
      if (width > 1000) assert.equal(layout.parent.clipped, true);
      else assert.ok(layout.rows.every(row => row.fields[0].y > row.name.y));
      await page.screenshot({ path: `${OUT}/${name}-${scheme}.png`, fullPage: true });
      console.log(`PASS ${name} ${scheme}: shared columns, empty parent, full tooltip, no overflow`);
    }
  }
  // The new cell wrappers must preserve editing and action wiring.
  await page.select('.suggest-row select[aria-label="Priority of Without parent"]', "High");
  await page.waitForFunction(async () => {
    const { LocalSource } = await import("./src/local.js");
    const repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0];
    return /priority: High/.test((await new LocalSource().readText(repo, "Tasks/Without parent.md")).text);
  });
  const saved = await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js");
    return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0], "Tasks/Without parent.md")).text;
  });
  assert.match(saved, /priority: High/);
  // The very first Claim, pressed again before the other tasks' files are read: it waits, warns and stays open.
  await page.evaluate(() => {
    [...document.querySelectorAll(".suggest-row")].find(row => row.textContent.includes("X-1")).querySelector(".suggest-actions button").click();
    document.querySelector("dialog.modal[open] .btn.primary").click();
  });
  await page.waitForFunction(() => /Careful/.test(document.querySelector("dialog.modal[open] .claim-check")?.textContent), { timeout: 8000 });
  assert.match(await page.$eval("dialog.modal[open] .claim-check", e => e.textContent), /change the same asset\. src\/shared\.js: X-6 \(In Progress, Another Person \(Helper\)\)\.$/);
  await new Promise(r => setTimeout(r, 300));
  assert.ok(await page.$("dialog.modal[open] .claim-check"), "the warning is read before anything is saved");
  for (const scheme of ["light", "dark"]) for (const [name, width, height] of [["desktop", 1440, 900], ["phone", 390, 844]]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]); await page.setViewport({ width, height });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: `${OUT}/claim-warning-${name}-${scheme}.png` });
  }
  console.log("PASS the first Claim warns about files another task in progress plans to change");
  await page.focus("dialog.modal[open] .btn.primary"); await page.keyboard.press("Enter");
  await page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-1") && row.querySelector(".claimed")));
  await page.setViewport({ width: 1440, height: 900 });
  // Files nobody else plans, beside tasks with no list of their own: nothing to say.
  const claimX2 = () => page.evaluate(() => [...document.querySelectorAll(".suggest-row")].find(row => row.textContent.includes("X-2")).querySelector(".suggest-actions button").click());
  const cancel = () => page.evaluate(() => [...document.querySelectorAll("dialog.modal[open] button")].find(b => b.textContent === "Cancel").click());
  await claimX2();
  await page.waitForFunction(() => !/Checking/.test(document.querySelector("dialog.modal[open] .claim-check")?.textContent ?? "Checking"), { timeout: 7000 });
  assert.deepEqual(await page.$eval("dialog.modal[open] .claim-check", e => [e.textContent, e.hidden]), ["", true]);
  await page.tap("dialog.modal[open] .modal-foot button"); // Cancel, by touch
  await page.waitForFunction(() => !document.querySelector("dialog.modal"));
  console.log("PASS Claim says nothing more when no other task plans the same files");
  // The other tasks can't be read this time: the dialog says so instead of staying silent.
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes("taskAssets:")) localStorage.removeItem(key); });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-2")));
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), proto = LocalSource.prototype;
    window.busy = () => Promise.reject(Error("No answer")); // how reading the busy task goes; null: as always
    for (const name of ["readText", "readBlobText"]) {
      const read = proto[name];
      proto[name] = function (...args) { return window.busy && (name === "readBlobText" || /Busy/.test(String(args[1]))) ? window.busy().then(() => read.apply(this, args)) : read.apply(this, args); };
    }
  });
  const answer = async (re, timeout = 7000) => { await page.waitForFunction(re => new RegExp(re).test(document.querySelector("dialog.modal[open] .claim-check")?.textContent), { timeout }, re); };
  const press = () => page.evaluate(() => document.querySelector("dialog.modal[open] .btn.primary").click());
  const closed = () => page.waitForFunction(() => !document.querySelector("dialog.modal"));
  await claimX2(); await answer("couldn't be checked"); await cancel(); await closed();
  console.log("PASS the Claim dialog says when the other tasks couldn't be checked");
  // No answer at all: Escape on a Claim that still waits claims nothing, and after the time limit the person decides.
  await page.evaluate(() => { window.busy = () => new Promise(done => { window.finishRead = done; }); });
  await claimX2(); await press(); await page.waitForFunction(() => window.finishRead);
  await page.keyboard.press("Escape"); await page.evaluate(() => window.finishRead()); await closed();
  await new Promise(r => setTimeout(r, 300));
  assert.ok(await page.evaluate(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-2") && !row.querySelector(".claimed"))), "nothing was claimed");
  await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (key.includes("taskAssets:")) localStorage.removeItem(key); });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-2")));
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), proto = LocalSource.prototype;
    for (const name of ["readText", "readBlobText"]) {
      const read = proto[name];
      proto[name] = function (...args) { return !window.back && (name === "readBlobText" || /Busy/.test(String(args[1]))) ? new Promise(() => {}) : read.apply(this, args); };
    }
  });
  await claimX2(); await press(); await answer("couldn't be checked", 10000); await cancel(); await closed();
  // The next Claim reads again what failed.
  await page.evaluate(() => { window.back = true; });
  await claimX2(); await answer("^$"); await cancel(); await closed();
  // The claimed task's own first read fails, the second works: its shared file is still found.
  await page.evaluate(async () => {
    for (const key of Object.keys(localStorage)) if (key.includes("taskAssets:")) localStorage.removeItem(key);
    const { LocalSource } = await import("./src/local.js"), repo = JSON.parse(localStorage.getItem("commonplace:repos"))[0], local = new LocalSource();
    const { text, sha } = await local.readText(repo, "Tasks/With parent.md");
    await local.writeText(repo, "Tasks/With parent.md", text.replace("src/free.js", "src/shared.js"), sha, "fixture");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-2")));
  await page.evaluate(async () => {
    const { LocalSource } = await import("./src/local.js"), proto = LocalSource.prototype;
    window.failed = 0;
    for (const name of ["readText", "readBlobText"]) {
      const read = proto[name];
      proto[name] = function (...args) { return window.failed ? read.apply(this, args) : (window.failed++, Promise.reject(Error("No answer"))); };
    }
  });
  await claimX2(); await answer("src/shared\\.js: X-1 \\(In Progress, Example User\\), X-6"); await cancel(); await closed();
  assert.equal(await page.evaluate(() => window.failed), 1);
  console.log("PASS Escape on a waiting Claim claims nothing, the check has a time limit, and the next Claim checks again");
  for (const [path, fields] of [["Names.md", []], ["Custom.md", ["area", "missing", "parent", "priority"]]]) {
    await page.goto(BASE + "#/columns/" + path);
    await page.waitForSelector(".suggest-row");
    const result = await page.evaluate(() => {
      const row = document.querySelector(".suggest-row");
      return { fields: [...row.querySelectorAll(".suggest-field")].map(el => el.dataset.field), columns: getComputedStyle(row.closest(".suggest-list")).gridTemplateColumns.split(" ").length };
    });
    assert.deepEqual(result.fields, fields);
    assert.equal(result.columns, fields.length + 2);
  }
  console.log("PASS names-only and custom field order, including empty custom cells");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS priority save and Claim; no page errors or remote requests");
} finally { await browser.close(); }
