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
      "Tasks/Without parent.md": task("X-1"),
      "Tasks/With parent.md": task("X-2", `part_of: \"[[${parent}]]\"\n`),
      "Tasks/Agent work.md": task("X-3", 'assignee: "Example User (Helper)"\n').replace("status: To Do", "status: In Progress"),
      "Tasks/Waiting.md": task("X-4").replace("status: To Do", "status: Waiting"),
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
  await page.evaluate(() => [...document.querySelectorAll(".suggest-row")].find(row => row.textContent.includes("X-1")).querySelector(".suggest-actions button").click());
  await page.waitForSelector("dialog.modal[open] .btn.primary");
  await page.click("dialog.modal[open] .btn.primary");
  await page.waitForFunction(() => [...document.querySelectorAll(".suggest-row")].some(row => row.textContent.includes("X-1") && row.querySelector(".claimed")));
  await page.setViewport({ width: 1440, height: 900 });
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
