// A note's banner: a wide picture at the top of the page in Read mode, with the page's name on it. The choice is the
// note's own `banner` property: the name of a ready-made one (icons/banners/banners.json), or a picture in the vault as
// a link, "[[lake.png]]". Notes are written by other people too, so the value is only ever looked up, in that list or
// among the vault's files; it never becomes an address, a style or HTML.
import { isImagePath, imageAttachment, withBanner, IMAGE_ACCEPT } from "./vault.js";
import { noteProps } from "./bases.js";

const FOLDER = "icons/banners/";
export const BANNERS_FILE = `${FOLDER}banners.json`;
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const PICTURE_FILE = /^[\w-]+\.png$/;
const LIST_AGAIN = 30000; // a list that couldn't be read is asked for again after this, in ms

/** The ready-made banners a list names, without the entries that aren't whole: [{ name, label, light, dark }]. */
export function readBanners(data) {
  const seen = new Set();
  return (Array.isArray(data) ? data : []).filter((b) => typeof b?.name === "string" && NAME.test(b.name) && [b.light, b.dark].every((file) => PICTURE_FILE.test(file))
    && !seen.has(b.name) && seen.add(b.name))
    .map((b) => ({ name: b.name, label: typeof b.label === "string" && b.label.trim() || b.name, light: FOLDER + b.light, dark: FOLDER + b.dark }));
}

/** The app's list of ready-made banners. The download has it packed (a page from the disk can't fetch). Throws when it can't be read. */
export async function fetchBanners({ packed = null, base = null, fetchFn = globalThis.fetch } = {}) {
  if (packed) return readBanners(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(packed[BANNERS_FILE] ?? ""), (c) => c.charCodeAt(0)))));
  const res = await fetchFn(new URL(BANNERS_FILE, base ?? document.baseURI));
  if (!res.ok) throw new Error(`The banners didn't load (${res.status}).`);
  return readBanners(await res.json());
}

/**
 * What a `banner` property asks for: { name } of a ready-made one, { picture } as a link or path of a picture file, or
 * null for anything else (a web address, a number, a list). `[[lake.png]]` without quotes is a list in a list in YAML.
 */
export function bannerValue(raw) {
  if (Array.isArray(raw) && raw.length === 1 && Array.isArray(raw[0]) && raw[0].length === 1 && typeof raw[0][0] === "string") raw = `[[${raw[0][0]}]]`;
  if (typeof raw !== "string") return null;
  const said = raw.trim(), link = /^!?\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec(said);
  const target = (link ? link[1] : said).trim();
  if (/^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(target)) return null; // an address
  if (isImagePath(target)) return { picture: target };
  return !link && NAME.test(target.toLowerCase()) ? { name: target.toLowerCase() } : null;
}

/** The value a picture in the vault is kept as: a link, like the other links in properties. */
export const pictureValue = (name) => `[[${name}]]`;

const words = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * Takes the note's title out of its body, to stand on the banner: its first heading, when that's the page's name, or the
 * only `# Heading` and nothing but boxes (the navigation box) comes before it. Else null: the heading is a part of the text.
 */
function takeTitle(body, name) {
  const kids = [...body.children], headings = kids.filter((el) => /^H[1-6]$/.test(el.tagName)), [first] = headings;
  const said = first?.textContent.trim();
  if (first?.tagName !== "H1" || !said) return null;
  const only = headings.filter((el) => el.tagName === "H1").length === 1 && kids.slice(0, kids.indexOf(first)).every((el) => el.matches(".callout"));
  if (!only && !(words(said) && words(said) === words(name))) return null;
  first.remove();
  return first;
}

/** Whether the browser can draw a picked file as a picture. */
async function draws(file) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try { await img.decode(); return true; } catch { return false; } finally { URL.revokeObjectURL(url); }
}

/** In a PDF's copy: an uploaded picture gets its size and place written out, since the PDF library would stretch it. */
export function fitBanner(root) {
  for (const img of root.querySelectorAll(".page-banner .banner-photo")) {
    const box = img.parentElement.getBoundingClientRect(), times = Math.max(box.width / img.naturalWidth, box.height / img.naturalHeight);
    if (!Number.isFinite(times) || !times) continue;
    const width = img.naturalWidth * times, height = img.naturalHeight * times;
    Object.assign(img.style, { width: `${width}px`, height: `${height}px`, left: `${(box.width - width) / 2}px`, top: `${(box.height - height) / 2}px` });
  }
}

/**
 * The banner's drawing and its chooser, with the app's helpers: app, h, fill, icon, modal, problemLine, sayProblem,
 * canEdit, isLocal, shownName, imageAt, blobUrl, saveAttachment, setProperty, redrawNote, renderHeader, packed.
 */
export function createBanners(tools) {
  const { app, h, fill, icon, canEdit } = tools;
  let list = null, loading = null, failed = 0; // list: null until it was read once, [] when it couldn't be

  const load = () => {
    if (failed && Date.now() - failed > LIST_AGAIN) { loading = null; failed = 0; }
    return loading ??= fetchBanners({ packed: tools.packed }).then((found) => { failed = 0; list = found; },
      () => { failed = Date.now(); list ??= []; }).then(() => list);
  };

  /** What the note's banner is: { ready }, { path, sha } of a picture, { waits } for the list, or null for none that can be shown. */
  function find(f) {
    const wants = bannerValue(noteProps(f.text).banner);
    if (wants?.name) {
      if (list === null || (failed && Date.now() - failed > LIST_AGAIN)) {
        const before = list;
        load().then(() => { if (app.file === f && list !== before && (before === null || list.length)) tools.redrawNote(); });
      }
      const ready = list?.find((b) => b.name === wants.name);
      return list === null ? { key: wants.name, waits: true } : ready ? { key: wants.name, ready } : null;
    }
    const tree = wants && app.trees.get(f.repo.id);
    if (!tree) return null;
    let path = tools.imageAt(tree, wants.picture, f.path);
    if (!path) try { path = tools.imageAt(tree, decodeURIComponent(wants.picture), f.path); } catch { /* a % that is only a % */ }
    const sha = path && isImagePath(path) && tree.files.get(path);
    return sha && f.badBanner !== sha ? { key: `${path}\n${sha}`, path, sha } : null;
  }

  /** The picture's layer. The one shown already is kept when the note is drawn again, so it doesn't blink. */
  function art(f, found) {
    if (f.bannerArt?.key === found.key && !f.bannerArt.waits) return f.bannerArt.el;
    const el = h("div", { class: "banner-art", "aria-hidden": "true" });
    const picture = (cls, src = null) => h("img", { class: cls, alt: "", src, draggable: "false" });
    if (found.ready) el.append(picture("pixel-art banner-light", found.ready.light), picture("pixel-art banner-dark", found.ready.dark));
    else {
      const img = el.appendChild(picture(found.waits ? "banner-light" : "banner-photo")); // with no address yet: an export waits for it
      const bad = () => { f.badBanner = found.sha; if (app.file === f) tools.redrawNote(); };
      if (found.sha) {
        img.addEventListener("error", bad, { once: true });
        tools.blobUrl(f.repo, found.sha, found.path).then((url) => { img.src = url; }, bad);
      }
    }
    f.bannerArt = { key: found.key, waits: found.waits, el };
    return el;
  }

  /** The note's banner with its name on it, taken out of `body`; null when the note has none that can be shown. */
  function draw(f, body) {
    const found = find(f);
    if (!found) return null;
    const picture = art(f, found), name = tools.shownName(f.path);
    const change = canEdit(f) ? h("button", { class: "btn small banner-change", type: "button", title: "Change or remove the banner", "aria-label": "Change the banner",
      onclick: () => choose(f) }, icon("image"), h("span", { class: "label" }, "Change")) : null;
    const title = takeTitle(body, name) ?? h("h1", { class: "inline-title" }, name), length = title.textContent.trim().length;
    return h("header", { class: `page-banner${found.path ? " photo" : ""}` },
      h("div", { class: "banner-box" }, picture,
        h("div", { class: `banner-name${length > 80 ? " longest" : length > 30 ? " long" : ""}` }, title), change));
  }

  /** Whether the note's properties can be read, and so changed: asked before a picture is uploaded for them. */
  const takes = (f) => noteProps(withBanner(f.text, "x")).banner === "x";

  /** The chooser: the ready-made banners, a picture of one's own, or none. A choice is saved in the note at once, as a task's field is. */
  async function choose(f) {
    if (app.file !== f || f.kind !== "md" || !canEdit(f)) return;
    const props = noteProps(f.text), has = "banner" in props, found = find(f), wants = bannerValue(props.banner);
    const said = typeof props.banner === "string" ? props.banner.trim() : JSON.stringify(props.banner ?? "");
    let picked = null, dialog = null;
    const pick = (choice) => { picked = choice; dialog.close(); };
    const grid = h("div", { class: "banner-choices", role: "group", "aria-label": "Banners" });
    const problem = tools.problemLine();
    const input = h("input", { type: "file", accept: IMAGE_ACCEPT, hidden: true, "aria-label": "Choose a picture for the banner" });
    const file = () => new Promise((done) => {
      input.value = "";
      input.onchange = () => done(input.files[0] ?? null);
      input.oncancel = () => done(null);
      input.click();
    });
    const upload = async (work) => {
      tools.sayProblem(problem, "");
      const chosen = await file();
      if (!chosen || !work.open()) return false;
      const wrong = (text) => { tools.sayProblem(problem, text); return false; };
      if (!tools.isLocal(f.repo) && navigator.onLine === false) return wrong("Connect to GitHub before adding a picture.");
      if (app.file !== f || f.imageUpload || app.saving) return wrong("Wait for the current save or upload to finish.");
      if (!takes(f)) return wrong("This note's properties can't be read. Correct them in Edit mode first.");
      let mine = false; // another upload can begin while the picture is looked at
      try {
        imageAttachment(chosen, f.path, f.repo.attachments, []); // says what is wrong with its type or size
        if (!await draws(chosen)) return wrong("This browser can't show that file as a picture. Choose another one.");
        if (app.file !== f || f.imageUpload || app.saving) return wrong("Wait for the current save or upload to finish.");
        if (!work.hold()) return false;
        mine = true;
        f.imageUpload = { capture: true };
        tools.renderHeader();
        tools.sayProblem(problem, "Uploading…", true);
        const { name } = await tools.saveAttachment(f, chosen, imageAttachment);
        return { value: pictureValue(name), said: "your picture", message: name };
      } catch (e) {
        return wrong(`Not added: ${e.message}`);
      } finally {
        if (mine) {
          f.imageUpload = null;
          tools.renderHeader();
        }
      }
    };
    const answer = await tools.modal({
      title: "Page banner", cls: "banner-modal", problem,
      text: "A picture at the top of the note, with its name on it. Everyone who opens the note sees it.",
      body: [grid, input],
      buttons: [
        ...(has ? [{ label: "Remove", icon: "trash", value: { value: null, said: "removed" } }] : []), { spacer: true },
        { label: "Cancel", value: null }, { label: "Upload a picture", icon: "upload", kind: "primary", canLeave: true, onclick: upload },
      ],
      onOpen: ({ dlg }) => {
        dialog = dlg;
        if (has && !found && said && said !== '""') tools.sayProblem(problem, `This note's banner can't be shown: “${said.length > 80 ? `${said.slice(0, 80)}…` : said}”. Choose another one, or remove it.`);
        // The note's own picture comes first, as the chosen one: pressing it changes nothing.
        const own = found?.path ? h("img", { class: "banner-photo", alt: "" }) : null;
        if (own) tools.blobUrl(f.repo, found.sha, found.path).then((url) => { own.src = url; }, () => {});
        const mine = own ? h("button", { type: "button", class: "banner-choice", "aria-pressed": "true", onclick: () => dlg.close() },
          h("span", { class: "banner-thumb" }, own), h("span", { class: "banner-label" }, "Your picture")) : null;
        // The focus starts on the chosen banner, or the first one: never on Remove, where a second Enter would take the banner away.
        const start = () => (grid.querySelector('[aria-pressed="true"]') ?? grid.querySelector(".banner-choice") ?? dlg.querySelector(".modal-foot .primary"))?.focus();
        const show = () => fill(grid, mine, (list ?? []).map((b) => h("button", { type: "button", class: "banner-choice", "data-banner": b.name, "aria-pressed": String(wants?.name === b.name),
          onclick: () => pick({ value: b.name, said: b.label }) },
        h("span", { class: "banner-thumb" }, h("img", { class: "pixel-art banner-light", alt: "", src: b.light }), h("img", { class: "pixel-art banner-dark", alt: "", src: b.dark })),
        h("span", { class: "banner-label" }, b.label))));
        show();
        start();
        if (!list?.length) {
          const at = document.activeElement;
          load().then(() => { show(); if (document.activeElement === at || document.activeElement === document.body || document.activeElement === dlg) start(); });
        }
      },
    });
    const choice = picked ?? answer;
    if (!choice) return;
    if (choice.value !== null) f.badBanner = null; // the same picture may load now
    await tools.setProperty(f, { label: "Banner", said: choice.said, change: (text) => withBanner(text, choice.value),
      message: choice.value === null ? "banner removed" : `banner set to ${choice.message ?? choice.said}`,
      // Without the banner the other properties must still be there: one may have used the banner's value.
      right: (text) => { const now = noteProps(text); return choice.value === null ? !("banner" in now) && Object.keys(now).length >= Object.keys(noteProps(f.text)).length - 1 : now.banner === choice.value; } });
    if (app.file === f && (!document.activeElement || document.activeElement === document.body)) (f.dom.preview.querySelector(".banner-change") ?? document.querySelector("#more > summary"))?.focus({ preventScroll: true });
  }

  return { draw, choose };
}
