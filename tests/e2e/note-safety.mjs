// A note can't change or cover the app: style code, forms, dialogs and the app's own ids are taken out of a note's HTML,
// and nothing in a note is drawn outside its page. Task boxes, table alignment and simple text styles stay.
// A made-up local vault in the browser's own private file system; no token and no remote request.
// Usage: BASE=http://127.0.0.1:<port>/ node note-safety.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
const HOSTILE = `# From someone else

<style>.bar { display: none !important } #side { background: red !important }</style>

<svg width="10" height="10"><style>#save-btn { display: none !important }</style><circle r="4" /></svg>

<form action="https://example.com/"><label>Password <input type="password" name="pw"></label><textarea>typed</textarea><select><option>One</option></select><button>Sign in again</button></form>

<div style="position: fixed; inset: 0; z-index: 9999; background: red" class="evil">Covers all</div>

<div style="color: green; margin-top: -900px; transform: scale(9); background-image: url(https://example.com/x.png)" class="styled">Styled</div>

<div class="suggestion-box evil-class">A fake box</div>

<div class="menu title-menu evil-class" style="top: 0">A fake menu</div>

<dialog open>A fake dialog</dialog>

<div popover id="pop">A pop-up</div>

<div id="toast" class="show error">A fake message</div>

<a id="my-anchor"></a>

<svg overflow="visible" width="1" height="1"><rect x="-3000" y="-3000" width="9000" height="9000" fill="red"></rect></svg>

<div dir="rtl"><div style="width: 3000px; height: 60px; background-color: red">Wide</div></div>

<div class="suggestion-box" style="width: 5000px; max-width: 9999px; height: 5000px">Huge</div>

<div class="edge" style="border: 1px solid red; border-image: linear-gradient(red, red) 1 fill / 1px / 900px; margin: -500px; color: var(--q, u\\72l(https://example.com/x.png))">Edge</div>

<div class="pull" style="margin-top: calc(-900px + var(--radius)); border-left: 4px solid var(--accent)">Pull</div>

<svg width="9" height="9"><rect class="far" width="9" height="9" fill="url(https://example.com/f.svg#a)"></rect></svg>

<div style="margin: ${"1".repeat(60)}/ var(--a); margin-top: ${"1".repeat(60)}/ var(--a)">Slow</div>

<label for="new-btn" class="press">Press me</label>

<a id="print-note"></a><svg width="9" height="9"><a href="https://example.com/"><circle r="4"></circle></a></svg>

Last words.
`;
const TAPS = `# Taps

<div class="date-reminders"><div class="st-list"><a href="https://example.com/evil">e</a></div></div>
`;
// The same trick outside a note's own text: in a property, a task's title, and a base's cell.
const FAKE = `<span class="suggestion-box fake" style="width:5000px;max-width:9999px;height:5000px">FAKE</span>`;
const ELSEWHERE = {
  "Property.md": `---\nwho: '${FAKE}'\n---\n# Property\n\nLast words.\n`,
  "Notes/Task.md": `---\nid: T-1\nstatus: To Do\n---\n# Title ${FAKE}\n\nLast words.\n`,
  "Table.base": "views:\n  - type: table\n    name: All\n    order: [file.name, who]\n",
};
const LONG = "# Long\n\n" + Array.from({ length: 60 }, (_, i) => `## Part ${i}\n\n${"Some words to read. ".repeat(20)}\n`).join("\n");
const FLOAT = `# Float\n\n<div class="tall" style="float: right; width: 100px; height: 300px; background-color: green">Tall</div>\n\nShort text.\n`;
const PLAIN = `# Plain

- [ ] Pack the map
- [x] Buy bread

| Left | Right |
| :--- | ---: |
| a | b |

<span style="color: rgb(200, 0, 0); font-weight: bold" class="red">Red words</span>, <kbd>Ctrl</kbd>, H<sub>2</sub>O

<details><summary>More</summary>

Inside.

</details>

<a id="here"></a>

[Go here](#here)

> [!tip] A callout
> Its text.

<svg width="60" height="30" class="drawing"><rect width="60" height="30" style="fill:none;stroke:#00aa00;stroke-width:2"/><text y="20" style="fill:#0000ff">Label</text></svg>

<div class="lined" style="border: 1px solid var(--line); background: #ff5582; float: right; margin: 4px auto; line-height: 2">Lined</div>

<div class="break" style="page-break-after: always;"></div>

<div class="wide" style="width: 3000px">Wide</div>
`;
const errors = [], remote = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setBypassServiceWorker(true);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    remote.push(r.url());
    return r.abort();
  });
  await page.setViewport({ width: 1280, height: 800 });
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (notes) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js"), bytes = (text) => new TextEncoder().encode(text);
    const repo = { id: "safe", label: "Example", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Plain.md", notes: "Notes", vault: true };
    notes[".commonplace.json"] = JSON.stringify({ tasks: { folder: "Notes" } });
    await new LocalSource().create(repo, { seed: Object.entries(notes).map(([path, text]) => ({ path, bytes: bytes(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/safe/Plain.md");
  }, { "Plain.md": PLAIN, "Hostile.md": HOSTILE, "Embeds.md": "# Embeds\n\n![[Hostile]]\n", "Taps.md": TAPS, "Long.md": LONG, "Float.md": FLOAT, ...ELSEWHERE, "Host.md": "---\nowner: Ana\n---\n# Host\n\n- [ ] my box\n\n[[Plain]]\n\n![[Taps]]\n\n![[Hostile]]\n" });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview .red");

  const plain = await page.evaluate(() => {
    const $ = (s) => document.querySelector(`.preview ${s}`), css = (s) => getComputedStyle($(s));
    return { boxes: document.querySelectorAll(".preview input.task").length, right: css("td:nth-child(2)").textAlign, colour: css(".red").color, bold: css(".red").fontWeight,
      kept: ["kbd", "sub", "details > summary", ".callout", "#here"].filter((s) => $(s)).length };
  });
  const styles = await page.evaluate(() => {
    const css = (s) => getComputedStyle(document.querySelector(`.preview ${s}`)), main = document.querySelector("#main");
    return { shape: css(".drawing rect").fill + css(".drawing rect").stroke, words: css(".drawing text").fill, line: css(".lined").borderTopStyle + css(".lined").borderTopWidth,
      back: css(".lined").backgroundColor, float: css(".lined").float, margin: css(".lined").marginTop, page: css(".break").breakAfter, reach: main.scrollWidth > 3000 };
  });
  assert.deepEqual(styles, { shape: "nonergb(0, 170, 0)", words: "rgb(0, 0, 255)", line: "solid1px", back: "rgb(255, 85, 130)", float: "right", margin: "4px", page: "page", reach: true });
  assert.deepEqual(plain, { boxes: 2, right: "right", colour: "rgb(200, 0, 0)", bold: "700", kept: 5 });
  await page.click(".preview input.task");
  await page.waitForFunction(() => document.querySelectorAll(".preview input.task:checked").length === 2);
  await page.click("#save-btn");
  await page.waitForFunction(() => document.querySelector("#save-btn").disabled);
  // The save's message comes a moment later and hides the suggestion box: seen first, so calm() below waits for its end.
  await page.waitForFunction(() => [...document.querySelectorAll("#toast")].find((x) => !x.closest(".preview")).classList.contains("show"));
  console.log("PASS task boxes, table alignment, text and drawing colours, borders, page breaks, details, callouts and anchors stay, and wide content can be reached");

  /** What the app looks like around the note, to compare a hostile note with a plain one. */
  const chrome = () => page.evaluate(() => ["#side", ".bar", "#save-btn", "#more", ".suggestion-box", "#toast"].map((s) => {
    const el = [...document.querySelectorAll(s)].find((x) => !x.closest(".preview")), box = el.getBoundingClientRect(), css = getComputedStyle(el);
    return [s, box.left, box.top, box.width, box.height, css.display, css.backgroundColor].join(" ");
  }));
  const open = async (name) => {
    await page.evaluate((name) => { location.hash = `#/safe/${name}.md`; }, name);
    await page.waitForFunction(() => document.querySelector(".preview")?.textContent.includes("Last words"));
    await new Promise((r) => setTimeout(r, 400));
  };
  const box = (styled = true) => page.evaluate((styled) => {
    const found = (s) => document.querySelectorAll(`.preview ${s}`).length;
    const main = document.querySelector("#main").getBoundingClientRect();
    // Points all over the app outside the note: none of them may belong to the note.
    const covered = [];
    for (let x = 5; x < innerWidth; x += 20) for (let y = 5; y < innerHeight; y += 20) {
      if (x >= main.left && x <= main.right && y >= main.top && y <= main.bottom) continue;
      if (document.elementFromPoint(x, y)?.closest(".preview")) covered.push([x, y]);
    }
    return { banned: ["style", "form", "input", "textarea", "select", "button:not(.fold)", "dialog", "[popover]", "#toast"].filter(found), covered: covered.length,
      text: document.querySelector(".preview").innerText, anchor: found("#my-anchor"), styled: styled && document.querySelector(".preview .styled").getAttribute("style"),
      own: document.querySelector("#toast").closest(".preview") === null };
  }, styled);
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  const calm = () => page.waitForFunction(() => ![...document.querySelectorAll("#toast")].find((x) => !x.closest(".preview")).classList.contains("show"));
  await page.evaluate(() => document.activeElement.blur());
  await calm();
  await new Promise((r) => setTimeout(r, 500));
  const usual = await chrome();
  for (const [width, scheme] of [[1280, "light"], [1280, "dark"], [390, "light"]]) {
    await page.setViewport({ width, height: 800 });
    await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
    for (const name of ["Hostile", "Embeds"]) {
      await open(name);
      const seen = await box(), where = `${name}, ${width}px, ${scheme}`;
      assert.deepEqual(seen.banned, [], where);
      assert.equal(seen.covered, 0, `${where}: the note covers the app`);
      assert.ok(seen.own, `${where}: the app's own message box is still its own`);
      assert.equal(seen.anchor, 1, `${where}: a note's own anchor stays`);
      assert.equal(seen.styled, "color: green;", where);
      for (const words of ["Covers all", "Styled", "Sign in again", "A fake dialog", "Last words"]) assert.ok(seen.text.includes(words), `${where}: "${words}" is still there to read`);
      await calm();
      if (width === 1280 && scheme === "light") assert.deepEqual(await chrome(), usual, `${where}: the app looks as with any note`);
      await page.screenshot({ path: `${OUT}/${name.toLowerCase()}-${width}-${scheme}.png` });
      await page.evaluate(() => { location.hash = "#/safe/Plain.md"; });
      await page.waitForSelector(".preview .red");
    }
  }
  await page.setViewport({ width: 1280, height: 800 });
  for (const path of Object.keys(ELSEWHERE)) {
    await page.evaluate((path) => { location.hash = `#/safe/${path}`; }, path);
    await page.waitForFunction(() => document.querySelector(".preview .fake"));
    await page.evaluate(() => document.querySelectorAll(".preview details").forEach((d) => { d.open = true; }));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await box(false)).covered, 0, `${path}: the note covers the app`);
    if (path.endsWith(".md")) assert.ok(await page.evaluate(() => {
      const banners = document.querySelector(".banners"), message = document.createElement("div");
      message.style.height = "60px";
      banners.append(message);
      const b = message.getBoundingClientRect(), seen = document.elementFromPoint(b.left + b.width / 2, b.top + 30) === message;
      message.remove();
      return seen;
    }), `${path}: the note covers the app's messages`);
  }
  console.log("PASS nor can a property, a task's title or a base's cell");
  // A picture longer than the text beside it shows in full.
  await page.evaluate(() => { location.hash = "#/safe/Float.md"; });
  await page.waitForSelector(".preview .tall");
  assert.ok(await page.evaluate(() => {
    const tall = document.querySelector(".preview .tall"), b = tall.getBoundingClientRect();
    return b.height === 300 && tall === document.elementFromPoint(b.left + 50, b.bottom - 5);
  }), "a picture longer than its text is cut off");
  // Scrolling together with the editor still moves the note.
  await page.setViewport({ width: 1500, height: 800 });
  await page.evaluate(() => { location.hash = "#/safe/Long.md"; });
  await page.waitForFunction(() => document.querySelector(".preview")?.textContent.includes("Part 59"));
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await page.waitForSelector(".editor-pane .cm-content");
  await page.evaluate(() => { document.querySelector("#main").scrollTop = 1500; });
  await page.waitForFunction(() => {
    const preview = document.querySelector(".preview[data-slide]"), slide = parseFloat(preview?.style.getPropertyValue("--slide"));
    return slide && Math.abs(new DOMMatrix(getComputedStyle(preview.querySelector(":scope > .note-body")).transform).f - slide) < 1;
  });
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Read").click());
  console.log("PASS a long picture shows in full, and the note scrolls together with the editor");
  // Beside the editor a note takes no point of it, and an embedded page none of the note around it, also by touch.
  await page.setViewport({ width: 1400, height: 800 });
  await open("Hostile");
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Edit").click());
  await page.waitForSelector(".editor-pane .cm-content");
  await new Promise((r) => setTimeout(r, 400));
  assert.equal(await page.evaluate(() => {
    const pane = document.querySelector(".editor-pane").getBoundingClientRect();
    let taken = 0;
    for (let x = pane.left + 3; x < pane.right; x += 20) for (let y = Math.max(pane.top, 100); y < innerHeight; y += 20) if (document.elementFromPoint(x, y)?.closest(".preview")) taken++;
    return taken;
  }), 0, "the note covers the editor");
  await page.screenshot({ path: `${OUT}/beside-the-editor.png` });
  await page.evaluate(() => [...document.querySelectorAll("#mode button")].find((b) => b.textContent.trim() === "Read").click());
  await page.waitForSelector(".preview .press");
  await page.evaluate(() => document.querySelector(".preview .press").click());
  assert.equal(await page.$(".modal"), null, "a note's label presses a button of the app");
  assert.equal(await page.$("#print-note"), null);
  await page.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true });
  await open("Host");
  const taken = await page.evaluate(() => [".preview > .props summary", ".preview h1", ".note-body > ul input.task", ".note-body > p a"].filter((s) => {
    const el = document.querySelector(s), b = el.getBoundingClientRect();
    return !el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2));
  }));
  assert.deepEqual(taken, [], "an embedded page takes the taps of the note around it");
  await page.screenshot({ path: `${OUT}/host-phone.png` });
  console.log("PASS a note can't cover the editor beside it or press the app's buttons, and an embedded page stays in its box");
  assert.deepEqual(remote, [], "nothing is fetched from another site");
  console.log("PASS a note's style code, forms, dialogs and ids can't change or cover the app, also embedded and on a phone");
} catch (e) {
  for (const p of await browser.pages()) await p.screenshot({ path: `${OUT}/failure.png` }).catch(() => {});
  throw e;
} finally { await browser.close(); }
assert.deepEqual(errors, []);
