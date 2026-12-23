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

Last words.
`;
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
    await new LocalSource().create(repo, { seed: Object.entries(notes).map(([path, text]) => ({ path, bytes: bytes(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/safe/Plain.md");
  }, { "Plain.md": PLAIN, "Hostile.md": HOSTILE, "Embeds.md": "# Embeds\n\n![[Hostile]]\n" });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".preview .red");

  const plain = await page.evaluate(() => {
    const $ = (s) => document.querySelector(`.preview ${s}`), css = (s) => getComputedStyle($(s));
    return { boxes: document.querySelectorAll(".preview input.task").length, right: css("td:nth-child(2)").textAlign, colour: css(".red").color, bold: css(".red").fontWeight,
      kept: ["kbd", "sub", "details > summary", ".callout", "#here"].filter((s) => $(s)).length };
  });
  assert.deepEqual(plain, { boxes: 2, right: "right", colour: "rgb(200, 0, 0)", bold: "700", kept: 5 });
  await page.click(".preview input.task");
  await page.waitForFunction(() => document.querySelectorAll(".preview input.task:checked").length === 2);
  await page.click("#save-btn");
  await page.waitForFunction(() => document.querySelector("#save-btn").disabled);
  console.log("PASS task boxes, table alignment, text colour, details, callouts and anchors stay");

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
  const box = () => page.evaluate(() => {
    const found = (s) => document.querySelectorAll(`.preview ${s}`).length;
    const main = document.querySelector("#main").getBoundingClientRect();
    // Points all over the app outside the note: none of them may belong to the note.
    const covered = [];
    for (let x = 5; x < innerWidth; x += 20) for (let y = 5; y < innerHeight; y += 20) {
      if (x >= main.left && x <= main.right && y >= main.top && y <= main.bottom) continue;
      if (document.elementFromPoint(x, y)?.closest(".preview")) covered.push([x, y]);
    }
    return { banned: ["style", "form", "input", "textarea", "select", "button:not(.fold)", "dialog", "[popover]", "#toast"].filter(found), covered: covered.length,
      text: document.querySelector(".preview").innerText, anchor: found("#my-anchor"), styled: document.querySelector(".preview .styled").getAttribute("style"),
      own: document.querySelector("#toast").closest(".preview") === null };
  });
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
  assert.deepEqual(remote, [], "nothing is fetched from another site");
  console.log("PASS a note's style code, forms, dialogs and ids can't change or cover the app, also embedded and on a phone");
} catch (e) {
  for (const p of await browser.pages()) await p.screenshot({ path: `${OUT}/failure.png` }).catch(() => {});
  throw e;
} finally { await browser.close(); }
assert.deepEqual(errors, []);
