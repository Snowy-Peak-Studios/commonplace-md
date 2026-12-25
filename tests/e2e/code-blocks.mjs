// Code blocks in a note: coloured by their language in Read, in Edit and on paper, in the page's own colours and in a
// scheme's, light and dark, on a computer and a phone. A made-up vault in the browser; nothing remote is contacted.
// Usage: BASE=http://127.0.0.1:<port>/ node code-blocks.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const errors = [], remote = [], failed = [];
const check = (name, test) => { try { test(); } catch (e) { failed.push(name); console.log(`FAIL ${name}: ${e.message.split("\n").slice(0, 12).join(" ")}`); return; } console.log(`PASS ${name}`); };
const fence = "```";
const JS = `// A greeting\nconst name = "world";\nfunction greet(count) {\n  return name.repeat(count + 2); // [[1, 2]]\n}`;
const PY = `def total(rows):\n    return sum(r["cost"] for r in rows)  # all of them`;
const HTML = `<img src="x" onerror="window.hacked = 1">\n<script>window.hacked = 2</script>`;
const NOTE = `# Code\n\nWords before const.\n\n${fence}js\n${JS}\n${fence}\n\n${fence}Python\n${PY}\n${fence}\n\n${fence}\nconst plain = 1;\n${fence}\n\n${fence}no-such\nconst other = 1;\n${fence}\n\n${fence}html\n${HTML}\n${fence}\n\n![[Part]]\n\nWords after.\n`;
const MONOKAI = { keyword: "rgb(250, 79, 141)", box: "rgb(39, 40, 34)", text: "rgb(248, 248, 242)" };
const settle = () => new Promise((r) => setTimeout(r, 350));

for (const [size, width, height] of [["desktop", 1280, 900], ["phone", 390, 844]]) for (const scheme of ["light", "dark"]) {
  const at = `${size} ${scheme}`, phone = size === "phone";
  const context = await browser.createBrowserContext(), page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setBypassServiceWorker(true);
  await page.setRequestInterception(true);
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.origin === new URL(BASE).origin || ["data:", "blob:"].includes(u.protocol)) return r.continue();
    remote.push(r.url()); return r.abort();
  });
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate(async (note, lines) => {
    localStorage.clear();
    const { LocalSource } = await import("./src/local.js"), bytes = (text) => new TextEncoder().encode(text);
    const repo = { id: "code", label: "Code", local: "browser", owner: "", repo: "", branch: "", folder: "", home: "Home.md", vault: false };
    await new LocalSource().create(repo, { seed: [{ path: "Home.md", bytes: bytes(note) }, { path: "Part.md", bytes: bytes("# Part\n\n```sh\necho \"hi\" # part\n```\n") }, { path: "Lines.md", bytes: bytes(lines) }] });
    localStorage.setItem("commonplace:repos", JSON.stringify([repo]));
    history.replaceState(null, "", "#/code/Home.md");
  }, NOTE, `# Lines\n\n![[Part]]\n\n${fence}js\n${JS}\n${fence}\n`);
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".embed-page .code-string");

  const read = () => page.evaluate(() => [...document.querySelectorAll(".preview pre > code")].map((code) => ({
    text: code.textContent, box: getComputedStyle(code.parentElement).backgroundColor,
    parts: [...code.querySelectorAll("span")].map((s) => [s.textContent, s.className, getComputedStyle(s).color]),
  })));
  const colourOf = (block, text) => block.parts.find((p) => p[0] === text)?.[2];
  const syn = await page.evaluate(() => { // the page's own code colours, as the browser says them
    const el = document.body.appendChild(document.createElement("i")), out = {};
    for (const k of ["keyword", "string", "comment"]) { el.style.color = `var(--syn-${k})`; out[k] = getComputedStyle(el).color; }
    el.remove(); return out;
  });
  const own = await read();
  check(`${at}: Read colours each block by its language, in the page's own colours, and keeps its text`, () => {
    assert.deepEqual(own.map((b) => b.text.trimEnd()), [JS, PY, "const plain = 1;", "const other = 1;", HTML, 'echo "hi" # part']);
    assert.equal(colourOf(own[0], "const"), syn.keyword); assert.equal(colourOf(own[0], '"world"'), syn.string); assert.equal(colourOf(own[0], "// A greeting"), syn.comment);
    assert.equal(colourOf(own[1], "def"), syn.keyword); assert.equal(colourOf(own[1], "# all of them"), syn.comment); assert.equal(colourOf(own[5], '"hi"'), syn.string);
    assert.deepEqual(own[2].parts, []); assert.deepEqual(own[3].parts, []);
  });
  check(`${at}: code that is HTML stays text`, () => assert.ok(own[4].parts.length > 4));
  assert.equal(await page.evaluate(() => window.hacked), undefined); assert.equal(await page.$(".preview pre img, .preview pre script"), null);
  await page.screenshot({ path: `${OUT}/read-own-${size}-${scheme}.png` });

  const mode = async (n) => { await page.click(`#mode button:nth-child(${n})`); await page.waitForSelector(n === 2 ? ".cm-content" : ".preview h1", { visible: true }); await settle(); };
  const editor = () => page.evaluate(() => {
    const lines = [...document.querySelectorAll(".cm-line")], z = (s) => Number(getComputedStyle(document.querySelector(s)).zIndex);
    const colour = (text) => { const el = [...document.querySelectorAll(".cm-line span")].filter((s) => s.textContent === text && !s.children.length)[0]; return el && getComputedStyle(el).color; };
    const rows = lines.filter((l) => l.classList.contains("cm-code-line")).map((l) => l.getBoundingClientRect());
    const boxes = [...document.querySelectorAll(".cm-code-box")].map((b) => { const r = b.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, bg: getComputedStyle(b).backgroundColor }; });
    return {
      code: lines.filter((l) => l.classList.contains("cm-code-line")).map((l) => l.textContent),
      keyword: colour("const"), comment: colour("// A greeting"),
      before: lines.find((l) => l.textContent.startsWith("Words before"))?.querySelector("span") === null,
      boxes, covered: rows.length > 0 && rows.every((r) => boxes.some((b) => r.top >= b.top - 1 && r.bottom <= b.bottom + 1 && r.left >= b.left - 1 && r.right <= b.right + 1)),
      under: z(".cm-code-boxes") < z(".cm-selectionLayer"),
      caret: getComputedStyle(document.querySelector(".cm-cursor-primary")).borderLeftColor, inCode: !!document.querySelector(".cm-editor.cm-in-code"),
      wide: document.documentElement.scrollWidth > innerWidth,
      link: (() => { const l = document.querySelector(".cm-code-line .cm-wikilink"); return l && [getComputedStyle(l).textDecorationLine, getComputedStyle(l).color === getComputedStyle(l.parentElement).color]; })(),
    };
  });
  const cursorTo = async (text) => { // a click in the middle of that line
    const box = await page.evaluate((text) => { const r = [...document.querySelectorAll(".cm-line")].find((l) => l.textContent.startsWith(text)).getBoundingClientRect(); return [r.left + 40, r.top + 10]; }, text);
    await page.mouse.click(...box); await settle();
  };
  await mode(2); await cursorTo("const name");
  const edit = await editor();
  check(`${at}: Edit colours the same blocks, over a box under the selection`, () => {
    assert.equal(edit.keyword, syn.keyword); assert.equal(edit.comment, syn.comment); assert.ok(edit.before);
    assert.ok(edit.code.includes(fence + "js") && edit.code.includes(fence + "Python")); assert.ok(!edit.code.includes("const plain = 1;") && !edit.code.includes("const other = 1;"));
    assert.ok(edit.covered, JSON.stringify(edit.boxes)); assert.ok(edit.under); assert.ok(!edit.wide); assert.deepEqual(edit.link, ["none", true]);
  });
  await page.screenshot({ path: `${OUT}/edit-own-${size}-${scheme}.png` });

  // A scheme: its colours and box, in Read and Edit; the cursor shows on it, and is the page's own outside.
  await page.evaluate(async () => { (await import("./src/code-colours.js")).applyCodeColours(document.documentElement, "monokai"); });
  await cursorTo("const name");
  const dark = await editor();
  check(`${at}: Edit wears a scheme's colours, on its own box`, () => {
    assert.equal(dark.keyword, MONOKAI.keyword); assert.ok(dark.boxes.length >= 2 && dark.boxes.every((b) => b.bg === MONOKAI.box));
    assert.ok(dark.inCode); assert.equal(dark.caret, MONOKAI.text);
  });
  await page.mouse.click(...await page.evaluate(() => { const r = [...document.querySelectorAll(".cm-line")].find((l) => l.textContent.startsWith("const name")).getBoundingClientRect(); return [r.left + 60, r.top + 10]; }), { count: 2 });
  await settle(); await page.screenshot({ path: `${OUT}/edit-monokai-${size}-${scheme}.png` });
  await cursorTo("Words before");
  const outside = await editor();
  check(`${at}: outside the code the cursor keeps the page's colour`, () => { assert.ok(!outside.inCode); if (scheme === "light") assert.notEqual(outside.caret, MONOKAI.text); });

  // Typing a language after a plain fence colours the block at once.
  if (!phone) {
    await page.evaluate(() => [...document.querySelectorAll(".cm-line")].find((l) => l.textContent === "```" && l.nextElementSibling?.textContent === "const plain = 1;").scrollIntoView({ block: "center" }));
    await page.mouse.click(...await page.evaluate(() => { const r = [...document.querySelectorAll(".cm-line")].find((l) => l.textContent === "const plain = 1;").getBoundingClientRect(); return [r.right - 5, r.top + 8]; }));
    await page.keyboard.press("ArrowUp"); await page.keyboard.press("End"); await page.keyboard.type("ts"); await settle();
    const typed = await editor();
    check(`${at}: typing a language colours the block at once`, () => { assert.ok(typed.code.includes("const plain = 1;")); assert.ok(typed.covered); });
    await page.keyboard.down("Control"); await page.keyboard.press("z"); await page.keyboard.up("Control"); await settle();
    const undone = await editor(); check(`${at}: and taking it out leaves it plain`, () => assert.ok(!undone.code.includes("const plain = 1;")));
  }
  await mode(1);
  const monokai = await read();
  check(`${at}: Read wears the scheme too`, () => { assert.equal(colourOf(monokai[0], "const"), MONOKAI.keyword); assert.ok(monokai.every((b) => b.box === MONOKAI.box)); });
  await page.screenshot({ path: `${OUT}/read-monokai-${size}-${scheme}.png` });

  // Paper: the app's own light colours, whatever the screen shows.
  await page.evaluate(() => dispatchEvent(new Event("beforeprint"))); await page.emulateMediaType("print");
  const paper = await page.evaluate(() => { const pre = document.querySelector("#print-note pre"), part = (c) => getComputedStyle(pre.querySelector(c)).color; return { box: getComputedStyle(pre).backgroundColor, keyword: part(".code-keyword"), string: part(".code-string") }; });
  check(`${at}: paper has the app's own light colours`, () => assert.deepEqual(paper, { box: "rgb(245, 245, 245)", keyword: "rgb(122, 62, 194)", string: "rgb(35, 121, 78)" }));
  if (size === "desktop") await page.screenshot({ path: `${OUT}/paper-${scheme}.png` });
  await page.evaluate(() => dispatchEvent(new Event("afterprint"))); await page.emulateMediaType("screen");

  if (size === "desktop" && scheme === "light") {
    // With Match lines on, the space kept above a block's first line isn't part of its box.
    await page.evaluate(() => { localStorage.setItem("commonplace:alignViews", '"lines"'); location.hash = "#/code/Lines.md"; });
    await page.reload({ waitUntil: "networkidle0" }); await page.waitForSelector(".embed-page .code-string"); await mode(2);
    await page.waitForFunction(() => [...document.querySelectorAll(".cm-align-pad")].some((p) => p.offsetHeight > 40)); await settle();
    const lined = await page.evaluate(() => { const box = document.querySelector(".cm-code-box").getBoundingClientRect(), rows = [...document.querySelectorAll(".cm-code-line")].map((l) => l.getBoundingClientRect()); return { above: rows[0].top - box.top, below: box.bottom - rows.at(-1).bottom }; });
    check("with Match lines on, the box fits its block", () => assert.ok(Math.abs(lined.above) < 2 && Math.abs(lined.below) < 2, JSON.stringify(lined)));
    await page.screenshot({ path: `${OUT}/match-lines.png` });
    const spent = await page.evaluate(async () => {
      const { colourCode } = await import("./src/editor.js"), root = document.createElement("div");
      root.innerHTML = '<pre><code class="language-js"></code></pre>'; root.querySelector("code").textContent = "const a = 'text'; // note\n".repeat(3000);
      const t = performance.now(); colourCode(root); return { ms: performance.now() - t, parts: root.querySelectorAll("span").length };
    });
    console.log(`A block of 3000 lines: ${Math.round(spent.ms)} ms, ${spent.parts} parts`);
    // Hostile code: many blocks, in many calls, share one budget; one nested too deep doesn't stop the next.
    await settle(); await settle(); await settle(); await settle();
    const hostile = await page.evaluate(async () => {
      const { colourCode } = await import("./src/editor.js"), block = (lang, text) => { const pre = document.createElement("pre"), code = document.createElement("code"); code.className = "language-" + lang; code.textContent = text; pre.append(code); return pre; };
      const t = performance.now();
      for (let i = 0; i < 40; i++) { const root = document.createElement("div"); root.append(block(["js", "html", "c", "toml", "yaml"][i % 5], ["${", "a<", "a", "a\\n", "? "][i % 5].repeat(20000))); colourCode(root); }
      const ms = performance.now() - t; await new Promise((r) => setTimeout(r, 1500));
      const root = document.createElement("div"); root.append(block("kotlin", "/*".repeat(50000)), block("js", "const a = 1;")); colourCode(root);
      return { ms, after: !!root.lastChild.querySelector(".code-keyword") };
    });
    console.log(`40 hostile blocks: ${Math.round(hostile.ms)} ms`);
    check("40 hostile blocks hold the page up for two seconds at most, and good code after them is coloured", () => { assert.ok(hostile.ms < 2000, `${hostile.ms} ms`); assert.ok(hostile.after); });
    check("a block of 3000 lines is coloured in under a second", () => { assert.ok(spent.parts > 5000); assert.ok(spent.ms < 1000); });
  }
  await context.close();
}
check("no page errors, nothing fetched from elsewhere", () => { assert.deepEqual(errors, []); assert.deepEqual(remote, []); });
await browser.close();
if (failed.length) { console.log(`${failed.length} failed`); process.exitCode = 1; }
