// The Last handoff box on a task: the newest handoff in its history, above its text, and the copy for a new session.
// A made-up vault on the device; nothing may be saved or sent.
//   node last-handoff.mjs <screenshot directory>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const example = fs.readFileSync(new URL("../../example-vault/Tasks/Try the app on a phone.md", import.meta.url), "utf8");
const task = (id, status, history) => `---\nid: ${id}\nstatus: ${status}\n---\n\n# ${id} A task\n\n\`\`\`description\nThe text.\n\`\`\`\n\n${history}`;
const handoff = "- 2026-01-01: **Handoff** (the first one)\n  - Next: the old step.\n- 2026-01-02: **Handoff**, stopped early. (Ada)\n  - **Done:** one.\n  - **Next (Ada):** open [the page](https://example.com/a-long-address-without-any-break-in-it-at-all/that-goes-on-and-on-and-on), then:\n    - [ ] look at it\n  - **Open:** none.\n  - **Checks:** `npm test` passes.\n";
const NOTES = {
  ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true, values: ["To Do", "In Progress", "Done"] } } } }),
  "Home.md": "# Home\n\n![[New]]\n",
  "Tasks/Phone.md": example,
  "Tasks/New.md": task("T-10", "In Progress", `\`\`\`task-history\n${handoff}\`\`\`\n`),
  "Tasks/Resumed.md": task("T-11", "In Progress", `\`\`\`task-history\n${handoff}- 2026-01-03: Picked up again.\n\`\`\`\n`),
  "Tasks/Finished.md": task("T-12", "Done", `\`\`\`task-history\n${handoff}\`\`\`\n`),
  "Tasks/Plain.md": task("T-13", "To Do", "```task-history\n- 2026-01-03: Started.\n```\n"),
  "Tasks/Free.md": task("T-14", "To Do", "```work-history\n- **Handoff**: stopped here.\n\n  Go on with the second file.\n```\n"),
  "Tasks/Hidden.md": task("T-15", "To Do", "````task-history\n- **Handoff** (Ada)\n  - Next: read this. <!-- not this --><span style=\"opacity:0\">faint</span>\n\n    1. first\n    2. second\n\n    - [x] tested\n    - [ ] not yet [how](../Home.md) [web](https://example.com/#%0Aunseen%20words) [](https://example.com/empty)\n\n    ```new-tasks\n    - An item\n    ```\n````\n"),
  "Notes/Not a task.md": `# Not a task\n\n\`\`\`work-history\n${handoff}\`\`\`\n`,
};
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage(), errors = [], offsite = [];
  await page.setBypassServiceWorker(true);
  await page.setViewport({ width: 1280, height: 900 });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) offsite.push(r.url()); });
  await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, "clipboard", { value: { writeText: async (t) => { window.copied = t; } } }));
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (notes) => {
    localStorage.clear();
    const { LocalSource } = await import(new URL("src/local.js", location.href));
    const repo = { id: "made-up", label: "Made-up vault", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", notes: "", vault: false };
    await new LocalSource().create(repo, { seed: Object.entries(notes).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  }, NOTES);
  const open = async (path, title) => {
    await page.evaluate((p) => { location.hash = "#/made-up/" + p; }, path);
    await page.reload({ waitUntil: "networkidle0" });
    await page.waitForFunction((t) => document.querySelector(".preview h1")?.textContent.includes(t), {}, title);
  };
  const box = () => page.$eval(".last-handoff", (e) => e.innerText);
  const pass = (text) => console.log("PASS " + text);

  await open("Tasks/Phone.md", "phone");
  assert.match(await box(), /Last handoff[\s\S]*2026-05-02[\s\S]*Done[\s\S]*Next[\s\S]*Open[\s\S]*Checks/);
  assert(await page.evaluate(() => { const b = document.querySelector(".last-handoff"), d = document.querySelector('[data-section="description"]'); return b.compareDocumentPosition(d) & Node.DOCUMENT_POSITION_FOLLOWING; }), "above the description");
  assert(await page.$eval('details[data-section="work-history"]', (e) => !e.open && e.textContent.includes("Handoff")));
  assert.match(await page.$eval(".last-handoff dd a", (a) => decodeURIComponent(a.href)), /How To\/Connect to GitHub\.md$/);
  await page.click(".last-handoff .btn");
  await page.waitForFunction(() => window.copied);
  const copied = await page.evaluate(() => window.copied);
  assert.match(copied, /^Continue the task "T-3 Phone" \(Tasks\/Phone\.md\)/);
  assert.match(copied, /\nNext: make a token[\s\S]*\nOpen: the question[\s\S]*\nChecks: none to run yet/);
  assert.doesNotMatch(copied, /Done:/);
  pass("the example's old history shows its handoff above the text, and the copy has the next step, questions and checks");

  await open("Tasks/New.md", "T-10");
  assert.match(await box(), /2026-01-02 · stopped early\. \(Ada\)[\s\S]*Next \(Ada\)/);
  assert.doesNotMatch(await box(), /the old step|Work notes were added/);
  assert(await page.$eval(".last-handoff input", (e) => e.disabled && !e.hasAttribute("data-line")));
  for (const scheme of ["light", "dark"]) {
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const [name, width, height] of [["desktop", 1280, 900], ["phone", 375, 812]]) {
      await page.setViewport({ width, height });
      for (const [file, title] of [["Phone", "phone"], ["New", "T-10"]]) {
        await open(`Tasks/${file}.md`, title);
        assert(await page.$eval(".last-handoff", (e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth; }), `${name}: inside the page`);
        if (name === "phone") assert(await page.$eval(".last-handoff .btn", (b) => b.offsetHeight >= 44));
        await page.screenshot({ path: `${OUT}/${file}-${name}-${scheme}.png` });
        if (name === "phone") { await page.$eval(".last-handoff", (e) => e.scrollIntoView()); await page.screenshot({ path: `${OUT}/${file}-${name}-${scheme}-box.png` }); }
      }
    }
  }
  await page.setViewport({ width: 1280, height: 900 });
  pass("the newest of two in the new history, in four layouts, with long addresses inside the box");

  await open("Tasks/Resumed.md", "T-11");
  assert.match(await box(), /Work notes were added after this handoff/);
  await open("Tasks/Free.md", "T-14");
  assert.match(await box(), /stopped here\.[\s\S]*Go on with the second file/);
  await open("Tasks/Hidden.md", "T-15");
  assert.deepEqual(await page.$$eval(".last-handoff dd :is(button:not(.fold), input:not(:disabled)), .task-history-list :is(button:not(.fold), input:not(:disabled))", (els) => els.map((e) => e.outerHTML.slice(0, 160))), [], "a block in a handoff is code");
  await page.click(".last-handoff .btn");
  await page.waitForFunction(() => window.copied);
  assert.match(await page.evaluate(() => window.copied), /Next: read this\. faint\n1\. first\n2\. second\n- ?\[x\] tested\n- ?\[ \] not yet how \(Home\.md\) web \(https:\/\/example\.com\/#%0Aunseen%20words\)\s*\n- An item/);
  assert(await page.$eval(".last-handoff", (e) => [...e.querySelectorAll("span")].some((x) => x.textContent === "faint" && getComputedStyle(x).opacity === "1")), "nothing is out of sight");
  assert.doesNotMatch(await page.evaluate(() => window.copied), /not this/);
  pass("a block in a handoff is code, and hidden words aren't copied");
  for (const [path, title] of [["Tasks/Finished.md", "T-12"], ["Tasks/Plain.md", "T-13"], ["Notes/Not a task.md", "Not a task"], ["Home.md", "Home"]]) {
    await open(path, title);
    assert.equal(await page.$(".last-handoff"), null, path);
  }
  pass("a resumed task says so; a finished task, one with no handoff, a plain note and an embed show no box");
  assert(await page.$eval("#save-btn", (b) => b.disabled));
  assert.deepEqual(errors, []); assert.deepEqual(offsite, []);
  pass("nothing was changed or sent");
} finally { await browser.close(); }
