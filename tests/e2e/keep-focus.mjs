// With the keyboard: the focus stays in its place after a checkbox, a task field, Export, Claim and a board's status. A made-up vault in the browser; nothing remote is contacted.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8850/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const page = await browser.newPage(), errors = [], remote = [];
page.setDefaultTimeout(10000);
page.on("pageerror", (e) => errors.push(e.message));
await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);
page.on("request", (r) => { if (r.url().startsWith("https://")) { remote.push(r.url()); return r.abort(); } return r.continue(); });
const at = () => page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return { tag: e.tagName, id: e.id, line: e.dataset.line ?? "", name: e.getAttribute("aria-label") || (e.matches("button, a, summary") ? e.textContent.trim() : ""), row: e.closest("li, article")?.querySelector("a[href]")?.textContent.trim() ?? "", seen: r.width > 0 && r.bottom > 0 && r.top < innerHeight }; });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const press = async (...keys) => { for (const k of keys) await page.keyboard.press(k); };
const tag = () => page.$eval(".preview", (p) => { for (const e of p.children) e.dataset.old = "1"; }); // to see that the note was drawn again
const redrawn = () => page.waitForFunction(() => document.querySelector(".preview > :last-child") && !document.querySelector(".preview > :last-child").dataset.old);
const open = async (path, ready) => { await page.evaluate((p) => { location.hash = `#/focus/${encodeURI(p)}`; }, path); await page.waitForSelector(ready); await wait(600); };
/** Goes to an element with the keyboard's own Tab, from the page's title on. */
const tabTo = async (test, what) => { for (let i = 0; i < 80; i++) { if (await page.evaluate(test)) return; await press("Tab"); } throw Error(`Tab never reached ${what}`); };
const task = (id, status, assignee = "") => `---\nid: ${id}\nstatus: ${status}\ntype: Task\nassignee: "${assignee}"\npriority: Medium\nestimate: 2\n---\n# ${id}\n\nText.\n\n- [ ] One\n- [ ] Two\n`;
try {
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (notes) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js");
    const repo = { id: "focus", label: "Focus", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", inbox: "Inbox.md", notes: "Tasks", vault: false };
    await new LocalSource().create(repo, { seed: Object.entries(notes).map(([path, text]) => ({ path, bytes: new TextEncoder().encode(text) })) });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
  }, {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { on: true, values: ["To Do", "In Progress", "Testing", "Done"] }, type: { on: true }, assignee: { on: true }, priority: { on: true }, estimate: { on: true } } } }),
    "Home.md": "# Home\n\nSee [[Inbox]].\n\n- [ ] First\n- [ ] Second\n- [ ] Third\n\n" + "Text.\n\n".repeat(30) + "- [ ] Far down\n",
    "Inbox.md": "---\nowner: Ana Lee\n---\n# Inbox\n\n```top-tasks\nowner: Ana Lee\nsprint: off\nrange: 5\n```\n",
    "Board.md": "# Board\n\n```board\ncolumns: To Do, In Progress, Done\n```\n",
    "Tasks/One.md": task("X-1", "To Do"), "Tasks/Two.md": task("X-2", "To Do"), "Tasks/Three.md": task("X-3", "To Do"), "Tasks/Mine.md": task("X-4", "In Progress", "Ana Lee"),
  });
  for (const [size, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) {
    await page.setViewport({ width, height, isMobile: size === "phone", hasTouch: size === "phone" }); // a phone: its main pointer is a finger
    await page.evaluate(() => { location.hash = "#/focus/Home.md"; }); await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".preview input.task");

    // Checkboxes: Space ticks, and Tab goes on to the next one.
    await tabTo(() => document.activeElement.matches("input.task"), "a checkbox");
    const first = await at();
    for (const line of [0, 1, 2]) {
      const box = await at(); assert.equal(Number(box.line), Number(first.line) + line, `${size}: the next checkbox`);
      const was = await page.evaluate(() => document.activeElement.checked);
      await tag(); await press("Space"); await redrawn();
      assert.deepEqual(await at(), box, `${size}: still on the checkbox`);
      assert.equal(await page.evaluate(() => document.activeElement.checked), !was);
      if (line === 0) await page.screenshot({ path: `${OUT}/checkbox-${size}.png` });
      await press("Tab");
    }
    assert.equal((await at()).tag, "INPUT"); assert.ok((await at()).seen, `${size}: Tab brings the far one into view`);
    const scroll = await page.$eval("#main", (m) => m.scrollTop);
    await tag(); await press("Space"); await redrawn();
    assert.equal(await page.$eval("#main", (m) => m.scrollTop), scroll, `${size}: ticking doesn't scroll`);

    // Export: closed by Escape or Cancel, the focus is on More, which opened it.
    for (const close of [["Escape"], ["Tab", "Enter"]]) {
      await page.focus("#more > summary"); await press("Enter");
      await tabTo(() => document.activeElement.id === "export-note-btn", "Export"); await press("Enter");
      await page.waitForSelector("dialog.modal[open]"); await press(...close); await page.waitForFunction(() => !document.querySelector("dialog.modal"));
      assert.equal(await page.evaluate(() => document.activeElement === document.querySelector("#more > summary")), true, `${size}: back on More after ${close}`);
    }

    await page.$eval("#save-btn", (b) => b.click()); await page.waitForFunction(() => document.querySelector("#save-btn").matches(":disabled:not(.busy)")); await wait(300);

    // A task's fields: a choice, a text field left with Enter, and one left with Tab while it saves.
    await open("Tasks/Mine.md", ".task-form #tf-priority");
    await page.focus("#tf-priority"); await tag(); await press(size === "desktop" ? "ArrowDown" : "ArrowUp"); await redrawn(); await wait(400);
    assert.equal((await at()).id, "tf-priority", `${size}: still on the field that was changed`);
    await tag(); await press(size === "desktop" ? "ArrowUp" : "ArrowDown"); await redrawn(); await wait(400);
    assert.equal((await at()).id, "tf-priority", `${size}: also the second time`);
    await page.focus("#tf-estimate"); await page.keyboard.down("Control"); await press("a"); await page.keyboard.up("Control");
    await tag(); await page.keyboard.type(size === "desktop" ? "3" : "5"); await press("Enter"); await redrawn(); await wait(400);
    if (size === "phone") assert.equal((await at()).tag, "BODY", "phone: a text field isn't given the focus, which would open the keyboard");
    else {
    assert.equal((await at()).id, "tf-estimate", `${size}: Enter saves and stays`);
    // Pressed with the mouse while it has the focus already: also then.
    await page.click("#tf-estimate", { count: 3 }); await tag(); await page.keyboard.type("4"); await press("Enter"); await redrawn(); await wait(400);
    assert.equal((await at()).id, "tf-estimate", "pressed again, saved, and still there");
    await page.keyboard.down("Control"); await press("a"); await page.keyboard.up("Control"); await tag(); await page.keyboard.type("8"); await press("Tab");
    const next = await at(); assert.notEqual(next.id, "tf-estimate"); assert.notEqual(next.tag, "BODY"); await wait(1200);
    assert.deepEqual([(await at()).id, (await at()).name], [next.id, next.name], `${size}: Tab went on, and the save leaves it there`);
    }

    // A board's status: the card moves to another column, and the focus with it.
    await open("Board.md", ".board-card select");
    await page.focus('select[aria-label="Status of X-1"]'); await tag(); await press(size === "desktop" ? "ArrowDown" : "ArrowUp");
    await redrawn(); await wait(600);
    assert.equal((await at()).name, "Status of X-1", `${size}: still on the card's status`);
  }

  // Claim: Cancel goes back to its button; Claim keeps to the task, whose button is now another.
  await page.setViewport({ width: 1280, height: 900 }); await open("Inbox.md", ".suggest-list button");
  const claims = await page.$$eval(".suggest-list button", (all) => all.filter((b) => b.textContent.trim() === "Claim").length); assert.ok(claims >= 2);
  const claim = () => page.evaluate(() => { const b = [...document.querySelectorAll(".suggest-list button")].filter((b) => b.textContent.trim() === "Claim")[1]; b.focus(); });
  await claim(); const on = await at(); assert.match(on.name, /Claim/);
  await press("Enter"); await page.waitForSelector("dialog.modal[open]"); await press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog.modal"));
  assert.deepEqual(await at(), on, "closed, back on Claim");
  // The note is drawn again behind the dialog: the button it was opened from is another one now.
  await press("Enter"); await page.waitForSelector("dialog.modal[open]"); await tag(); await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await page.evaluate(async () => { const p = document.querySelector(".preview"); const old = p.querySelector(".suggest-list"); const copy = old.cloneNode(true); old.replaceWith(copy); });
  await press("Escape"); await page.waitForFunction(() => !document.querySelector("dialog.modal")); assert.deepEqual(await at(), on, "also when the page was drawn again behind it");
  await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".suggest-list button"); await wait(600); await claim(); await tag();
  await press("Enter"); await page.waitForSelector("dialog.modal[open]"); await tabTo(() => document.activeElement.matches("dialog .btn.primary"), "Claim in the dialog"); await press("Enter");
  await redrawn(); await page.waitForFunction((row) => [...document.querySelectorAll(".suggest-list .claimed")].some((e) => e.closest("li").textContent.includes(row)), {}, on.row); await wait(500);
  const after = await at(); assert.equal(after.tag, "BUTTON"); assert.equal(after.row, on.row, "after Claim the focus is on the same task"); assert.match(after.name, /^Claimed task/, "on the button that took Claim's place");
  await page.screenshot({ path: `${OUT}/claimed-dark.png` });

  // Gone on by hand, nothing pulls the focus back.
  await open("Home.md", ".preview input.task"); await page.focus("input.task"); await page.mouse.click(1000, 700); assert.equal((await at()).tag, "BODY");
  await tag(); await page.evaluate(() => document.querySelectorAll("input.task")[1].click()); await redrawn(); await wait(300);
  assert.equal((await at()).tag, "BODY", "a redraw after a press beside it doesn't bring the focus back");

  // Harder places, on small made-up pages: [before, what has the focus, after, where it must be].
  const cases = await page.evaluate(async () => {
    const { placeOf, toPlace } = await import("./src/keep-focus.js"), out = {};
    const item = (line, words, id) => `<li><input type="checkbox" class="task" data-line="${line}" data-id="${id}">${words}</li>`;
    const row = (button, id) => `<ul><li><a href="#/t">T</a><button data-id="${id}">${button}</button></li></ul>`;
    const fold = (open) => `<details ${open}><summary data-id="fold">More</summary><ul>${item(1, "In it", "in")}</ul></details>`;
    const few = (x) => `<div><details><summary>More</summary><button>1</button><button>2</button></details><button>A</button>${x}<button data-id="c">C</button><button>D</button><button>E</button></div>`;
    const many = `<ul>${Array.from({ length: 4000 }, (_, i) => item(i, `Item ${i}`, i)).join("")}</ul>`;
    for (const [name, before, from, after] of [
      ["a line came above", `<ul>${item(1, "one", 1)}${item(2, "two", 2)}</ul>`, "2", `<ul>${item(1, "new", 0)}${item(2, "one", 1)}${item(3, "two", 2)}</ul>`],
      ["a task in two lists", row("Claim", "a") + row("Claim", "b"), "b", row("Unclaim", "a") + row("Unclaim", "b")],
      ["a fold that closed", fold("open"), "in", fold("")],
      ["one that is gone, after a closed fold", few("<button data-id='x'>X</button>"), "x", few("")],
      ["a big list", many, "3000", many],
    ]) {
      const root = document.createElement("div"); document.body.append(root); root.innerHTML = before;
      const el = root.querySelector(`[data-id="${from}"]`); el.focus();
      const start = performance.now(), place = placeOf(root, el);
      root.innerHTML = after; toPlace(root, place);
      out[name] = document.activeElement.dataset.id; if (name === "a big list") out.ms = Math.round(performance.now() - start);
      document.activeElement.blur(); root.remove();
    }
    return out;
  });
  const { ms, ...places } = cases; console.log("A list of 4000 checkboxes takes", ms, "ms");
  assert.deepEqual(places, { "a line came above": "2", "a task in two lists": "b", "a fold that closed": "fold", "one that is gone, after a closed fold": "c", "a big list": "3000" });
  console.log("PASS the focus stays in its place after a checkbox, a task field, a board's status, Export and Claim");
  assert.deepEqual(errors, []); assert.deepEqual(remote, []);
  console.log("PASS no page errors or remote requests");
} catch (e) { console.log("Page errors:", errors, await at().catch(() => "")); await page.screenshot({ path: `${OUT}/failure.png` }); throw e; } finally { await browser.close(); }
