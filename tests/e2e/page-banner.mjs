// A note's banner: chosen, changed, uploaded and taken out, on a computer and phones, light and dark, by mouse, touch and
// keyboard, with a made-up GitHub. The saved note may differ in its `banner` line only, and nothing in that line may be
// fetched or drawn unless it is one of the app's banners or a picture in the vault.
// Usage: BASE=http://127.0.0.1:<port>/ node page-banner.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const BASE = process.env.BASE || "http://127.0.0.1:8765/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot folder.");
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (ok, what) => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) failed++; };
const hash = (data) => { const bytes = Buffer.from(data); return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"); };
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const READY = JSON.parse(fs.readFileSync(new URL("../../icons/banners/banners.json", import.meta.url), "utf8"));
const LONG = "A very long name for a page that somebody wrote without thinking about small phones at all and then went on typing until the line was full";

const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
// Pictures to upload: loud stripes, all white and all black.
const maker = await browser.newPage();
const drawn = async (kind) => Buffer.from((await maker.evaluate((kind) => {
  const c = Object.assign(document.createElement("canvas"), { width: 900, height: 600 }), g = c.getContext("2d");
  g.fillStyle = kind; g.fillRect(0, 0, 900, 600);
  if (kind === "stripes") for (let x = 0; x < 900; x += 20) { g.fillStyle = `hsl(${x} 90% ${x % 40 ? 85 : 25}%)`; g.fillRect(x, 0, 20, 600); }
  return c.toDataURL("image/png").split(",")[1];
}, kind)), "base64");
const pictures = { stripes: await drawn("stripes"), white: await drawn("white"), black: await drawn("black") };
fs.writeFileSync(path.join(OUT, "my photo.png"), pictures.stripes);
fs.writeFileSync(path.join(OUT, "not-a-picture.png"), "words");
/** The lowest contrast between the name's colour and any pixel behind its letters. */
async function contrast(page) {
  const box = await page.evaluate(() => {
    const el = document.querySelector(".page-banner h1"), range = document.createRange();
    range.selectNodeContents(el);
    const r = range.getBoundingClientRect(), color = getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number);
    document.head.append(Object.assign(document.createElement("style"), { id: "no-letters", textContent: ".page-banner h1 { visibility: hidden; }" }));
    return { x: r.x, y: r.y, width: r.width, height: r.height, color };
  });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); // painted without its letters
  const { color, ...clip } = box, shot = await page.screenshot({ clip, captureBeyondViewport: false, encoding: "base64" });
  await page.$eval("#no-letters", (el) => el.remove());
  return maker.evaluate(async (shot, color) => {
    const img = new Image(); img.src = `data:image/png;base64,${shot}`; await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }), g = c.getContext("2d"); g.drawImage(img, 0, 0);
    const light = (rgb) => rgb.map((v) => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
    const text = light(color), data = g.getImageData(0, 0, img.width, img.height).data;
    let least = 21;
    for (let i = 0; i < data.length; i += 4) { const b = light([data[i], data[i + 1], data[i + 2]]); least = Math.min(least, (Math.max(b, text) + 0.05) / (Math.min(b, text) + 0.05)); }
    return Math.round(least * 10) / 10;
  }, shot, color);
}

/** Whether the name's letters are drawn in their own colour, in each of its lines: nothing lies over them. */
async function bare(page) {
  const { color, lines } = await page.evaluate(() => {
    const el = document.querySelector(".page-banner h1"), range = document.createRange();
    range.selectNodeContents(el);
    return { color: getComputedStyle(el).color.match(/[\d.]+/g).slice(0, 3).map(Number), lines: [...range.getClientRects()].map((r) => ({ x: r.x, y: r.y, width: Math.min(r.width, 60), height: r.height })) };
  });
  for (const clip of lines) {
    const shot = await page.screenshot({ clip, captureBeyondViewport: false, encoding: "base64" });
    if (!await maker.evaluate(async (shot, color) => {
      const img = new Image(); img.src = `data:image/png;base64,${shot}`; await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height }), g = c.getContext("2d"); g.drawImage(img, 0, 0);
      const data = g.getImageData(0, 0, img.width, img.height).data;
      let same = 0;
      for (let i = 0; i < data.length; i += 4) if (color.every((v, n) => Math.abs(v - data[i + n]) < 6)) same++;
      return same > data.length / 4 / 50;
    }, shot, color)) return false;
  }
  return lines.length > 0;
}

async function fixture({ readOnly = false, start = "Trip.md", noList = false } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setBypassServiceWorker(true);
  page.setDefaultTimeout(10000);
  await page.setViewport({ width: 1280, height: 860 });
  await page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  const docs = {
    "Trip.md": "---\ntags: [travel] # kept\nrating: 4\n---\n\n# Trip\n\nWe leave on Friday.\n\n## Packing\n\n- Boots\n\n## Route\n\n[To the packing list](#packing) and [the top](#trip).\n",
    "Twice.md": `---\nbanner: wiki-map\n---\n# Twice\n\n[By its text]([[#Twice]]) [[#Twice]]\n\n${"Text.\n\n".repeat(60)}## Twice\n\nThe second one.\n`,
    "Plain.md": "# Plain\n\nNo properties here.\n", "Bare.md": "Only text, with no heading.\n",
    "Chapters.md": "---\nbanner: general-forest\n---\n# One\n\nText.\n\n# Two\n\nText.\n",
    [`${LONG}.md`]: "---\nbanner: wiki-library\n---\nText.\n",
    "White.md": "---\nbanner: \"[[white.png]]\"\n---\n# White\n\nText.\n", "Black.md": "---\nbanner: Pictures/black.png\n---\n# Black\n\nText.\n",
    "Loose.md": "---\nbanner: [[black.png]]\n---\n# Loose\n\nText.\n", "Broken.md": "---\nbanner: broken.png\n---\n# Broken\n\nText.\n",
    "Bad yaml.md": "---\nx: [\n---\n# Bad yaml\n\nText.\n", "Letters.md": Buffer.from([0x23, 0x20, 0x4c, 0xf3, 0x64, 0x0a]),
    "Tasks/Work.md": "---\nstatus: To Do\nbanner: coding-desk\n---\n# Work\n\nText.\n",
    "Pictures/white.png": pictures.white, "Pictures/black.png": pictures.black, "Pictures/broken.png": Buffer.from("not a picture"),
  };
  const hostile = ["https://evil.test/a.png", "//evil.test/a.png", "data:image/png;base64,AAAA", "blob:https://evil.test/1.png", "javascript:alert(1)//.png", "../../icons/cabin.png",
    "\"[[https://evil.test/a.png]]\"", "'x\") url(https://evil.test/b.png'", "'\"><img src=x onerror=window.hacked=1>.png'", "constructor", "nothing-like-this", "gone.png", "17", "true", "{a: 1}", "[a, b]", "", "2026-01-01"];
  hostile.forEach((value, i) => { docs[`Junk ${i}.md`] = `---\nbanner: ${value}\n---\n# Junk ${i}\n\nText.\n`; });
  const writes = [], errors = [], outside = [], state = { fail: 0, offline: false };
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on("request", async (r) => {
    try {
      const u = new URL(r.url());
      if (noList && u.pathname.endsWith("banners.json")) return r.respond({ status: 404, body: "" });
      if (u.origin === new URL(BASE).origin || u.protocol === "data:" || r.url().startsWith(`blob:${new URL(BASE).origin}`)) return r.continue();
      if (u.origin !== "https://api.github.com") { outside.push(r.url()); return r.abort(); }
      if (state.offline) return r.abort();
      if (r.method() === "OPTIONS") return r.respond({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET,PUT,POST,OPTIONS", "Access-Control-Allow-Headers": "Authorization,Content-Type,Accept,X-GitHub-Api-Version" } });
      const at = decodeURIComponent(u.pathname.split("/contents/")[1] ?? "");
      if (r.method() === "PUT") {
        if (state.fail) return r.respond(json({ message: "Changed" }, state.fail));
        const body = JSON.parse(r.postData()), bytes = Buffer.from(body.content, "base64");
        if (docs[at] != null && body.sha !== hash(docs[at])) return r.respond(json({ message: "Changed" }, 409));
        docs[at] = /\.md$/.test(at) ? bytes.toString("utf8") : bytes;
        writes.push({ path: at, message: body.message, text: String(docs[at]) });
        return r.respond(json({ content: { sha: hash(bytes) }, commit: { sha: `saved${writes.length}` } }));
      }
      if (u.pathname === "/graphql") {
        const q = JSON.parse(r.postData()).query, repository = {};
        if (q.includes("defaultBranchRef")) return r.respond(json({ data: { repository: { defaultBranchRef: { name: "main" }, object: null } } }));
        for (const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) { const text = Object.values(docs).find((t) => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text: String(text) }; }
        return r.respond(json({ data: { repository } }));
      }
      if (u.pathname === "/user") return r.respond(json({ login: "example-user" }));
      if (u.pathname === "/user/repos") return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: !readOnly } }));
      if (u.pathname.includes("/commits/")) return r.respond({ status: 200, contentType: "text/plain", body: "main" });
      if (u.pathname.includes("/git/trees/")) return r.respond(json({ tree: Object.entries(docs).map(([path, data]) => ({ path, type: "blob", sha: hash(data), size: Buffer.byteLength(data) })), truncated: false }));
      const blob = u.pathname.split("/git/blobs/")[1], found = blob ? Object.values(docs).find((d) => hash(d) === blob) : docs[at];
      if (found == null) return r.respond(json({}, 404));
      if (/raw/.test(r.headers().accept ?? "")) return r.respond({ status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/octet-stream", body: Buffer.from(found) });
      return r.respond(json({ content: Buffer.from(found).toString("base64"), encoding: "base64", sha: hash(found) }));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  const href = (note) => `#/pages/${note.split("/").map(encodeURIComponent).join("/")}`;
  await page.goto(BASE, { waitUntil: "networkidle0" });
  await page.evaluate((hash) => {
    localStorage.clear();
    const keep = (key, value) => localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
    keep("repos", [{ id: "pages", label: "Pages", owner: "example-owner", repo: "example-notes", branch: "main", folder: "", home: "Trip.md", notes: "", attachments: "Pictures", vault: false }]);
    keep("token", "fixture-token"); keep("user", { login: "example-user" }); keep("discovery", { at: Date.now() }); keep("mode", "read");
    history.replaceState(null, "", hash);
  }, href(start));
  await page.reload({ waitUntil: "networkidle0" });
  const until = (fn, ...args) => page.waitForFunction(fn, {}, ...args).then(() => true, () => false);
  const name = (note) => note.split("/").at(-1).replace(/\.md$/, "");
  const open = async (note) => {
    await page.evaluate((h) => { location.hash = h; }, href(note));
    await until((n) => document.querySelector("#title .name")?.textContent === n && !!document.querySelector(".preview h1"), name(note));
  };
  /** The banner shows, with its pictures loaded. */
  const shown = () => until(() => {
    const imgs = [...document.querySelectorAll(".page-banner .banner-art img")].filter((i) => getComputedStyle(i).display !== "none");
    return imgs.length === 1 && imgs[0].complete && imgs[0].naturalWidth > 0;
  });
  const said = (words) => until((w) => document.querySelector("#toast.show")?.textContent.includes(w), words);
  const press = (selector, text = "") => page.waitForFunction((s, t) => { const el = [...document.querySelectorAll(s)].find((x) => x.textContent.includes(t) && !x.disabled && x.getClientRects().length); el?.click(); return !!el; }, {}, selector, text);
  const chooser = async () => { await page.click("#more > summary"); await press("#banner-btn"); return until(() => !!document.querySelector(".banner-modal[open]")); };
  const pick = async (banner) => { await press(`.banner-choice[data-banner="${banner}"]`); return until(() => !document.querySelector(".banner-modal")); };
  const shot = async (file) => { await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime < 1000).map((a) => a.finished.catch(() => {})))); return page.screenshot({ captureBeyondViewport: false, path: path.join(OUT, `${file}.png`) }); };
  const upload = async (file) => {
    await page.waitForFunction(() => !!document.querySelector(".banner-modal .primary:enabled"));
    const [choice] = await Promise.all([page.waitForFileChooser(), press(".banner-modal .primary")]);
    await choice.accept([path.join(OUT, file)]);
  };
  return { context, page, docs, writes, errors, outside, state, hostile, until, open, shown, said, press, chooser, pick, shot, upload };
}
const done = async (f, what) => { check(!f.errors.length && !f.outside.length, `${what}: no errors, nothing fetched from outside ${JSON.stringify([f.errors, f.outside])}`); await f.context.close(); };

try {
  // ---- choose, change and remove, by mouse ----
  let f = await fixture();
  const before = f.docs["Trip.md"], one = (banner) => before.replace("rating: 4\n", `rating: 4\nbanner: ${banner}\n`);
  check(!await f.page.$(".page-banner") && await f.page.$eval(".doc", (d) => getComputedStyle(d).paddingTop) === "8px", "a note without a banner is as it was");
  check(await f.chooser() && await f.until((n) => document.querySelectorAll(".banner-choice").length === n, READY.length), "More > Page banner shows every ready-made banner");
  check(await f.until(() => [...document.querySelectorAll(".banner-thumb img")].every((i) => i.complete && i.naturalWidth === 480)), "each with its picture");
  await f.shot("chooser-desktop-light");
  await f.pick("wiki-library");
  check(await f.shown() && await f.said("Banner: Library"), "a press puts it on the note");
  check(f.docs["Trip.md"] === one("wiki-library") && f.writes.length === 1, `one save, of one added line: ${f.writes[0]?.message}`);
  const look = () => f.page.evaluate(() => {
    const b = document.querySelector(".page-banner").getBoundingClientRect(), main = document.querySelector("#main"), img = [...document.querySelectorAll(".page-banner .pixel-art")].find((i) => getComputedStyle(i).display !== "none"), r = img.getBoundingClientRect(), m = main.getBoundingClientRect();
    return { file: img.getAttribute("src"), times: [r.width / 480, r.height / 72], sharp: getComputedStyle(img).imageRendering, right: b.right - r.right, bottom: b.bottom - r.bottom, edges: [b.left - m.left, m.left + main.clientWidth - b.right, b.top - m.top], names: [...document.querySelectorAll(".preview h1")].map((h) => h.innerText.trim()), inside: !!document.querySelector(".page-banner h1"), wide: main.scrollWidth <= main.clientWidth };
  });
  let l = await look();
  check(l.file.endsWith("wiki-library-light.png") && l.times.every((t) => t === 3) && l.sharp === "pixelated" && !l.right && !l.bottom, `on a computer: the light one, sharp, 3x, at the right and the bottom ${JSON.stringify(l)}`);
  check(l.edges.every((e) => Math.abs(e) < 1) && l.wide, "from edge to edge, with nothing to scroll sideways");
  check(l.names.length === 1 && l.names[0] === "Trip" && l.inside, "the name is on it, once");
  await f.shot("desktop-light");
  await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  check((await look()).file.endsWith("wiki-library-dark.png"), "the dark one as soon as the device turns dark");
  await f.shown(); await f.shot("desktop-dark");
  await f.page.evaluate(() => { document.documentElement.dataset.appColours = "paper"; });
  check((await look()).file.endsWith("wiki-library-light.png"), "and the light one with a light colour scheme on a dark device");
  await f.page.evaluate(() => { document.querySelector(".page-banner h1").textContent = "Everything we know so far"; });
  for (const scheme of ["app", "one-dark", "dracula", "nord", "solarized-dark", "github-light", "solarized-light", "paper"]) {
    await f.page.evaluate((s) => { document.documentElement.dataset.appColours = s; }, scheme);
    const least = Math.min(...await (async () => { const all = []; for (const b of READY) { await f.page.evaluate((b) => { for (const i of document.querySelectorAll(".page-banner .pixel-art")) i.src = i.src.replace(/banners\/.*-(light|dark)/, `banners/${b}-$1`); }, b.name); await f.shown(); all.push(await contrast(f.page)); } return all; })());
    check(least >= 4.5, `the name reads on every ready-made banner in ${scheme}: at least ${least}:1`);
    await f.shot(`scheme-${scheme}`);
  }
  await f.page.evaluate(() => { delete document.documentElement.dataset.appColours; });
  await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);
  await f.page.setViewport({ width: 2200, height: 900 }); l = await look();
  check(l.times.every((t) => t === 3) && !l.right && l.edges.every((e) => Math.abs(e) < 1), "on a very wide window it's still 3x, and fades into the page at the left");
  check(await bare(f.page), "with the name over the fade");
  await f.shot("very-wide");
  await f.page.evaluate(() => document.documentElement.classList.add("note-column"));
  check(await f.page.evaluate(() => { const b = document.querySelector(".page-banner").getBoundingClientRect(), d = document.querySelector(".doc").getBoundingClientRect(); return b.left === d.left && b.right === d.right; }), "and as wide as the column with Middle column");
  await f.shot("middle-column");
  await f.page.evaluate(() => document.documentElement.classList.remove("note-column")); await f.page.setViewport({ width: 1280, height: 860 });
  await f.page.evaluate(() => { document.querySelector('.preview a[href*="packing" i]').click(); });
  check(await f.until(() => { const h = [...document.querySelectorAll(".preview h2")].find((x) => x.innerText.includes("Packing")); return !!h && h.getBoundingClientRect().top < innerHeight; }), "a link to a heading still goes there");
  await f.page.evaluate(() => { document.querySelector('.preview a[href*="trip" i]').click(); });
  check(await f.until(() => document.querySelector("#main").scrollTop === 0), "and one to the name goes to the top");
  await f.press(".preview h2 .fold");
  check(await f.until(() => !!document.querySelector(".preview h2.folded + .heading-fold-hidden")), "sections still fold");
  await f.press(".preview h2 .fold");
  await f.press(".banner-change");
  check(await f.until(() => document.querySelector('.banner-choice[aria-pressed="true"]')?.dataset.banner === "wiki-library"), "Change shows which one it has");
  await f.pick("general-mountains");
  check(await f.said("Banner: Mountains") && f.docs["Trip.md"] === one("general-mountains"), "another one replaces the line");
  await f.press(".banner-change"); await f.press(".banner-modal button", "Remove");
  check(await f.until(() => document.activeElement?.matches("#more > summary")), "after Remove the focus is on More, where a banner is added");
  check(await f.said("Banner: removed") && f.docs["Trip.md"] === before && !await f.page.$(".page-banner"), "Remove gives back the note as it was, byte for byte");
  await f.open("Twice.md"); await f.shown();
  await f.page.evaluate(() => { document.querySelector("#main").scrollTop = 300; [...document.querySelectorAll(".note-body a")].at(-1).click(); });
  check(await f.until(() => document.querySelector("#main").scrollTop < 40), "a link by the name goes to the banner, not to a later heading of the same name");
  await f.open("Plain.md"); await f.chooser(); await f.pick("gaming-arcade"); await f.said("Banner: Arcade");
  check(f.docs["Plain.md"] === "---\nbanner: gaming-arcade\n---\n# Plain\n\nNo properties here.\n", "a note without properties gets them");
  await f.press(".banner-change"); await f.press(".banner-modal button", "Remove"); await f.said("Banner: removed");
  check(f.docs["Plain.md"] === "# Plain\n\nNo properties here.\n", "and loses them again with the banner");

  // ---- unsaved edits, a refused save, no connection ----
  await f.open("Trip.md");
  await f.press("#mode button", "Edit"); await f.page.waitForSelector(".cm-content");
  await f.page.evaluate(() => { const el = document.querySelector(".cm-content"); el.focus(); getSelection().selectAllChildren(el); getSelection().collapseToEnd(); });
  await f.page.keyboard.type("Typed."); await f.until(() => !document.querySelector("#save-btn").disabled);
  const count = f.writes.length;
  await f.chooser(); await f.pick("wiki-map");
  check(await f.said("Save keeps it") && f.writes.length === count, "with unsaved edits it waits for Save");
  check(await f.until(() => document.querySelector(".cm-content").innerText.includes("banner: wiki-map") && document.querySelector(".cm-content").innerText.includes("Typed.")), "in Edit the source has the line, and the typed text");
  await f.shown(); await f.shot("edit-side-by-side");
  await f.press("#save-btn");
  check(await f.until(() => document.querySelector("#save-btn").textContent.includes("Saved")) && f.docs["Trip.md"].includes("banner: wiki-map\n") && f.docs["Trip.md"].includes("Typed."), "Save keeps both");
  await f.press("#mode button", "Read"); await f.shown();
  f.state.fail = 409;
  await f.press(".banner-change"); await f.pick("coding-desk");
  check(await f.said("Not changed") && await f.page.$eval(".page-banner .pixel-art", (i) => i.src.includes("wiki-map")) && f.docs["Trip.md"].includes("wiki-map"), "a refused save says so and changes nothing");
  f.state.fail = 0; f.state.offline = true;
  await f.press(".banner-change"); await f.pick("people-campfire");
  check(await f.said("Banner: Campfire") && await f.shown() && await f.page.$eval(".page-banner .pixel-art", (i) => i.src.includes("people-campfire")), "with no connection it's kept on the device, as a field is");
  f.state.offline = false;
  await done(f, "choosing");

  // ---- upload ----
  f = await fixture();
  await f.chooser(); await f.upload("not-a-picture.png");
  check(await f.until(() => document.querySelector(".modal-problem")?.textContent.includes("can't show that file")) && !f.writes.length, "a file that isn't a picture is refused, in the dialog");
  await f.upload("my photo.png");
  check(await f.said("Banner: your picture") && await f.shown(), "an uploaded picture shows");
  const [saved, note] = f.writes;
  check(/^Pictures\/my-photo-.*\.png$/.test(saved.path) && f.docs[saved.path].equals(pictures.stripes), `it's a file in the vault: ${saved.path}`);
  await f.press(".banner-change");
  check(await f.until(() => { const e = document.querySelector('.banner-choice[aria-pressed="true"]'); return e?.textContent.includes("Your picture") && e === document.activeElement && e.querySelector("img").naturalWidth > 0; }), "Change shows it as the chosen one"); await f.shot("chooser-your-picture");
  await f.press('.banner-choice[aria-pressed="true"]');
  check(await f.until(() => !document.querySelector(".banner-modal")) && f.writes.length === 2, "pressing it again changes nothing");
  check(note.text === one(`"[[${saved.path.split("/")[1]}]]"`), "and the note's line is a link to it");
  check(await f.page.evaluate(() => { const i = document.querySelector(".banner-photo"), r = i.getBoundingClientRect(), b = i.closest(".page-banner").getBoundingClientRect(); return i.src.startsWith("blob:") && getComputedStyle(i).objectFit === "cover" && r.width === b.width && r.height === b.height; }), "it covers the banner");
  check(await contrast(f.page) >= 4.5, `the name reads on it: ${await contrast(f.page)}:1`);
  await f.shot("photo-desktop-light");
  for (const theme of ["light", "dark"]) {
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    for (const n of ["White", "Black"]) { await f.open(`${n}.md`); await f.shown(); const c = await contrast(f.page); check(c >= 4.5, `the name reads on an all ${n.toLowerCase()} picture, ${theme}: ${c}:1`); }
  }
  await f.open("Loose.md"); check(await f.shown(), "a link without quotes works too");
  await f.open("Broken.md"); check(await f.until(() => !document.querySelector(".page-banner") && document.querySelector(".note-body h1")?.innerText.trim() === "Broken"), "a picture that can't be drawn leaves the page without a banner");
  await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "light" }]);

  // ---- names, titles, tasks ----
  await f.open("Bare.md"); await f.chooser(); await f.pick("general-forest"); await f.shown();
  check(await f.page.$eval(".page-banner h1", (h) => h.innerText) === "Bare", "a note with no heading shows its file name");
  await f.open("Chapters.md"); await f.shown();
  check(await f.page.evaluate(() => [...document.querySelectorAll(".preview h1")].map((h) => h.innerText.trim()).join()) === "Chapters,One,Two", "with several main headings, the file's name is on it and they stay in the text");
  await f.open("Tasks/Work.md"); await f.shown();
  check(await f.page.evaluate(() => document.querySelectorAll(".preview h1").length === 1 && !!document.querySelector(".page-banner + .task-form")), "a task has its name on the banner and its fields under it");
  await f.shot("task-desktop-light");

  // ---- hostile and wrong values ----
  let bad = [];
  for (let i = 0; i < f.hostile.length; i++) { await f.open(`Junk ${i}.md`); if (!await f.page.evaluate(() => !document.querySelector(".page-banner") && !window.hacked && document.querySelector(".note-body h1")?.innerText.trim().startsWith("Junk"))) bad.push(f.hostile[i]); }
  check(!bad.length, `${f.hostile.length} wrong or hostile values show the page without a banner ${JSON.stringify(bad)}`);
  await f.open("Junk 0.md"); await f.chooser();
  check(await f.page.$eval(".banner-modal", (d) => d.textContent.includes("can't be shown: “https://evil.test/a.png”")), "the chooser says what is wrong");
  await f.shot("chooser-wrong-value");
  await f.pick("gaming-dungeon"); await f.said("Banner: Dungeon");
  check(f.docs["Junk 0.md"] === "---\nbanner: gaming-dungeon\n---\n# Junk 0\n\nText.\n", "and choosing puts it right");
  await f.open("Bad yaml.md"); await f.chooser(); await f.pick("gaming-dungeon");
  check(await f.said("can't be read") && f.docs["Bad yaml.md"].startsWith("---\nx: [\n---"), "properties that can't be read are left alone");
  await f.chooser(); { const count = f.writes.length; await f.upload("my photo.png");
    check(await f.until(() => document.querySelector(".modal-problem")?.textContent.includes("can't be read")) && f.writes.length === count, "and no picture is uploaded for them"); }
  await f.page.keyboard.press("Escape"); await f.until(() => !document.querySelector(".banner-modal"));
  await f.open("Letters.md"); await f.page.click("#more > summary");
  check(await f.page.$eval("#banner-btn", (b) => b.hidden), "a locked note has no banner control");
  await f.page.click("#more > summary");
  await f.page.evaluate(() => { location.hash = "#/help"; });
  check(await f.until(() => document.title.startsWith("Help") || !!document.querySelector(".help")) && await f.page.$eval("#banner-btn", (b) => b.hidden), "nor has Help");

  // ---- a long name ----
  for (const [w, h] of [[1280, 860], [390, 844], [320, 640]]) {
    await f.page.setViewport({ width: w, height: h, isMobile: w < 800, hasTouch: w < 800 });
    await f.open(`${LONG}.md`); await f.shown();
    const long = await f.page.evaluate(() => { const b = document.querySelector(".page-banner").getBoundingClientRect(), t = document.querySelector(".page-banner h1"), r = t.getBoundingClientRect(), c = document.querySelector(".banner-change").getBoundingClientRect(); return { whole: t.innerText, fits: r.top >= b.top && r.bottom <= b.bottom && r.right <= b.right && t.scrollWidth <= t.clientWidth + 1, clear: r.top >= c.bottom || r.right <= c.left, wide: document.documentElement.scrollWidth <= innerWidth, h: b.height }; });
    const c = await contrast(f.page);
    check(long.whole === LONG && long.fits && long.clear && long.wide && c >= 4.5 && await bare(f.page), `a long name is whole and reads at ${w} px: ${c}:1 ${JSON.stringify({ ...long, whole: "" })}`);
    await f.shot(`long-name-${w}`);
  }

  // ---- phones ----
  for (const [w, h] of [[390, 844], [320, 640]]) for (const theme of ["light", "dark"]) {
    await f.page.setViewport({ width: w, height: h, isMobile: true, hasTouch: true });
    await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: theme }]);
    await f.open("Chapters.md"); await f.shown(); l = await look();
    check(l.times.every((t) => t === 2) && l.file.endsWith(`${theme}.png`) && !l.right && !l.bottom && l.edges.every((e) => Math.abs(e) < 1) && l.wide, `${w} px, ${theme}: 2x, at the right and the bottom, edge to edge`);
    let least = 21; for (const b of READY) { await f.page.evaluate((b) => { for (const i of document.querySelectorAll(".page-banner .pixel-art")) i.src = i.src.replace(/banners\/.*-(light|dark)/, `banners/${b}-$1`); }, b.name); await f.shown(); least = Math.min(least, await contrast(f.page)); }
    check(least >= 4.5, `${w} px, ${theme}: the name reads on every ready-made banner: at least ${least}:1`);
    await f.open("Junk 0.md"); await f.shown(); await f.shot(`phone-${w}-${theme}`);
    const size = await f.page.$eval(".banner-change", (b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; });
    check(size.every((n) => n >= 44), `${w} px: Change is big enough to touch: ${size}`);
    await f.page.tap(".banner-change"); await f.until(() => document.querySelectorAll(".banner-choice").length > 0);
    await f.shot(`chooser-${w}-${theme}`);
    check(await f.page.evaluate(() => { const d = document.querySelector(".banner-modal"), r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && [...d.querySelectorAll("button")].every((b) => { const s = b.getBoundingClientRect(); return s.height >= 44 && s.width >= 44 && s.right <= r.right; }); }), `${w} px: the chooser fits, and its buttons too`);
    await f.press(".banner-modal button", "Cancel"); await f.until(() => !document.querySelector(".banner-modal"));
  }
  await done(f, "uploads, values and phones");

  // ---- keyboard ----
  f = await fixture();
  const at = () => f.page.evaluate(() => { const e = document.activeElement; return e.dataset.banner || e.getAttribute("aria-label") || e.innerText.trim(); });
  const tabTo = async (name) => { for (let i = 0; i < 60; i++) { if (await at() === name) return true; await f.page.keyboard.press("Tab"); } return false; };
  await f.page.focus("#more > summary"); await f.page.keyboard.press("Enter");
  check(await tabTo("Page banner"), "Tab reaches Page banner in More"); await f.page.keyboard.press("Enter");
  await f.until(() => document.querySelectorAll(".banner-choice").length > 0);
  check(await tabTo("people-village"), "and each banner in the chooser");
  check(await f.page.evaluate(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0; }), "with a ring around it");
  await f.shot("chooser-keyboard"); await f.page.keyboard.press("Enter");
  check(await f.said("Banner: Village") && await f.shown(), "Enter chooses it");
  await f.page.focus(".banner-change"); await f.page.keyboard.press("Space");
  check(await f.until(() => document.activeElement?.dataset.banner === "people-village"), "the chooser starts on the banner the note has, not on Remove");
  await f.page.keyboard.press("Escape");
  check(await f.until(() => !document.querySelector(".banner-modal")) && await at() === "Change the banner", "Escape leaves it, back on Change");
  await f.page.keyboard.press("Enter"); await f.until(() => document.querySelectorAll(".banner-choice").length > 0); await tabTo("wiki-map"); await f.page.keyboard.press("Enter"); await f.said("Banner: Map");
  check(await f.until(() => document.activeElement?.matches(".banner-change")), "after a choice too");

  await f.page.keyboard.press("Enter"); await f.until(() => document.activeElement?.dataset.banner === "wiki-map"); await tabTo("Remove"); await f.page.keyboard.press("Enter"); await f.said("Banner: removed");
  check(await f.until(() => !document.querySelector(".page-banner") && document.activeElement?.matches(".preview summary, #more > summary")), "after Remove by keyboard the focus is on what comes next, not lost");
  await f.chooser(); await f.pick("wiki-map"); await f.shown();

  // ---- paper ----
  await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: "dark" }]);
  await f.page.evaluate(() => dispatchEvent(new Event("beforeprint")));
  await f.page.emulateMediaType("print");
  const paper = await f.page.evaluate(() => { const p = document.querySelector("#print-note"), i = [...p.querySelectorAll(".pixel-art")].filter((x) => getComputedStyle(x).display !== "none"); return { file: i.map((x) => x.getAttribute("src")), name: p.querySelector(".page-banner h1").innerText, color: getComputedStyle(p.querySelector(".page-banner h1")).color, buttons: p.querySelectorAll("button").length, times: i[0].getBoundingClientRect().height / 72 }; });
  check(paper.file.length === 1 && paper.file[0].endsWith("wiki-map-light.png") && paper.name === "Trip" && paper.color === "rgb(22, 22, 22)" && !paper.buttons && [2, 3].includes(paper.times), `on paper: the light picture and a dark name ${JSON.stringify(paper)}`);
  await f.page.pdf({ path: path.join(OUT, "printed.pdf"), format: "A4", printBackground: false });
  await f.shot("paper"); await f.page.emulateMediaType(null); await f.page.evaluate(() => dispatchEvent(new Event("afterprint")));
  // The app's own PDF, whose pages are caught as pictures.
  const pdf = async (file) => {
    await f.page.evaluate(() => { window.pages = []; const draw = CanvasRenderingContext2D.prototype.drawImage; window.undo = () => { CanvasRenderingContext2D.prototype.drawImage = draw; };
      CanvasRenderingContext2D.prototype.drawImage = function (src, ...a) { const r = draw.call(this, src, ...a); if (a.length === 8 && src instanceof HTMLCanvasElement) window.pages.push(this.canvas.toDataURL("image/png")); return r; }; });
    await f.page.click("#more > summary"); await f.press("#export-note-btn"); await f.page.waitForSelector("#note-copy-format"); await f.page.select("#note-copy-format", "pdf"); await f.press(".export-modal .primary");
    const ok = await f.page.waitForFunction(() => document.querySelector("#toast.show")?.textContent.includes("PDF download started"), { timeout: 40000 }).then(() => true, () => false);
    const pages = await f.page.evaluate(() => { window.undo(); return window.pages; });
    if (pages[0]) fs.writeFileSync(path.join(OUT, file), Buffer.from(pages[0].split(",")[1], "base64"));
    return ok && pages.length > 0;
  };
  await f.page._client?.().send?.("Browser.setDownloadBehavior", { behavior: "deny" }).catch(() => {});
  check(await pdf("pdf-ready-made.png"), "the PDF export has it");
  await f.open("White.md"); await f.shown(); f.docs["Trip.md"] = f.docs["Trip.md"].replace("wiki-map", "white.png");
  await f.chooser(); await f.upload("my photo.png"); await f.said("Banner: my-photo"); await f.shown();
  check(await pdf("pdf-photo.png"), "also with an uploaded picture");
  await done(f, "keyboard and paper");

  // ---- read only, and no list ----
  f = await fixture({ readOnly: true, start: "Chapters.md" });
  check(await f.shown() && !await f.page.$(".banner-change") && await f.page.$eval("#banner-btn", (b) => b.hidden), "a read-only vault shows the banner with no way to change it");
  await done(f, "read only");
  f = await fixture({ noList: true, start: "Chapters.md" });
  check(await f.until(() => !document.querySelector(".page-banner") && !!document.querySelector(".preview h1")), "without the list of banners, the page shows with none");
  await f.chooser();
  check(await f.until(() => !!document.querySelector(".banner-modal .primary")) && !await f.page.$(".banner-choice"), "and the chooser offers an upload alone");
  await f.upload("my photo.png"); check(await f.said("Banner: your picture") && await f.shown(), "which works");
  await done(f, "no list");
} catch (e) { check(false, e.stack); } finally { await browser.close(); }
console.log(failed ? `${failed} failed` : "All passed");
process.exit(failed ? 1 : 0);
