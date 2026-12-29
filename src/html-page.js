// An HTML file from the vault, shown as a page (Read). The file is treated as hostile. Three walls: a sandboxed frame with
// nothing allowed (no scripts, forms, pop-ups or app storage), a policy inside the page that loads nothing, and a cleaned
// copy without the parts that open a connection before any policy is asked (`link`, `iframe`, a link that is pressed).

import { DOMPurify } from "../vendor/vendor.js";

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
const GONE = "script, noscript, link, meta, base, iframe, frame, frameset, object, embed, applet, portal, fencedframe, template, form, set, animate";
const RULES = { WHOLE_DOCUMENT: true, RETURN_DOM: true, SANITIZE_DOM: false, FORBID_TAGS: GONE.split(", "), FORBID_ATTR: ["action", "formaction", "ping"] };
const MAX_LENGTH = 30e6, MAX_PARTS = 40000, MAX_ATTRIBUTES = 2000; // a bigger one would hold up the app while it's read

const isLink = (el) => el.localName === "a" || el.localName === "area";
const fromOutside = (address) => !!address?.trim() && !/^(data:|#)/i.test(address.trim());
/** Whether styles ask for a font or a file. The address is read in one go, so odd text can't make the search slow. */
const cssAsks = (css) => /@import|@font-face/i.test(css) || [...css.matchAll(/url\(\s*["']?([^\s"')]{0,5})/gi)].some((m) => fromOutside(m[1]));

/** The addresses that lead out of the page: [element, attribute]. A drawing (SVG) has its own kind of `href`, and may hold a picture. */
const addresses = (root) => [...root.querySelectorAll("[*|href]")].flatMap((el) => [...el.attributes].filter((a) => a.localName === "href").map((a) => [el, a]));
const waysOut = (root) => addresses(root).filter(([el, a]) => !a.value.trim().startsWith("#") && (isLink(el) || fromOutside(a.value)));

/** What the page has that doesn't work here: scripts, fonts and files, links to other pages. */
function missing(root) {
  const has = (selector, test = () => true) => [...root.querySelectorAll(selector)].some(test);
  return {
    scripts: has("script", (s) => !s.type || /javascript|module|babel|jsx/i.test(s.type)) || has("*", (el) => [...el.attributes].some((a) => /^on/i.test(a.name))),
    files: has('link[rel~="stylesheet" i], iframe, frame, object, embed, audio[src], video[src], source[src]')
      || has("[src]:not(script)", (el) => fromOutside(el.getAttribute("src")))
      || has("[srcset], [poster]", (el) => fromOutside(el.getAttribute("srcset")) || fromOutside(el.getAttribute("poster")))
      || has("style", (el) => cssAsks(el.textContent)) || has("[style]", (el) => cssAsks(el.getAttribute("style")))
      || waysOut(root).some(([el]) => !isLink(el) && !el.matches("link, base")),
    links: waysOut(root).some(([el]) => isLink(el)),
  };
}

// A page can name its fields so that `form.attributes` or `document.head` means a field. So the page is only reached through
// its root element, which has no such names, and its forms become plain boxes (they can't be sent here anyway).
const getRoot = Object.getOwnPropertyDescriptor(globalThis.Document?.prototype ?? {}, "documentElement")?.get;
const parse = (text) => getRoot.call(new DOMParser().parseFromString(text, "text/html"));
function plainForms(root) {
  const { getAttributeNames, getAttribute, replaceWith } = Element.prototype;
  for (const form of root.querySelectorAll("form")) {
    const box = document.createElement("div"), all = document.createRange();
    for (const name of getAttributeNames.call(form)) if (/^(id|class|style|title|lang|dir)$/.test(name)) box.setAttribute(name, getAttribute.call(form, name));
    all.selectNodeContents(form);
    box.append(all.extractContents());
    replaceWith.call(form, box);
  }
}

/**
 * Whether some tag has more attributes than anyone writes: reading them takes time by their square. Each place where a tag
 * could start is read by itself, so a quote in a comment can't hide a tag after it; doing that for too long counts as too big.
 */
function hugeTag(text) {
  const next = /[\t\n\f\r /]*(?:(>|$)|[^\t\n\f\r />][^\t\n\f\r />=]*(?:[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*"|'[^']*'|[^\t\n\f\r >]*))?)/y;
  const start = /<\/?[a-z][^\t\n\f\r />]*/iy;
  let work = 0;
  for (let at = text.indexOf("<"); at >= 0; at = text.indexOf("<", at + 1)) {
    start.lastIndex = at;
    if (!start.test(text)) continue;
    next.lastIndex = start.lastIndex; // after the tag's name
    for (let n = 0; ; n++) {
      const m = next.exec(text);
      if (!m || m[1] !== undefined) break;
      if (n > MAX_ATTRIBUTES) return true;
    }
    work += next.lastIndex - at;
    if (work > 2 * MAX_LENGTH) return true;
  }
  return false;
}

/**
 * Whether the page has too many parts to read at once. A few unclosed tags can make a small file grow a thousandfold, so
 * it's read a few tags at a time, into a page that is never shown, and counted on the way.
 */
function tooBig(text) {
  if (text.length > MAX_LENGTH) return true;
  const short = text.replace(/[\w+/=]{200,9999}/g, "x"); // pictures inside the file are one part each
  if (short.split("<", MAX_PARTS + 2).length > MAX_PARTS + 1 || hugeTag(short)) return true;
  const page = document.implementation.createHTMLDocument(""), { open, write } = Document.prototype;
  const parts = page.getElementsByTagName("*");
  open.call(page);
  let counted = performance.now();
  for (let from = 0, to; from < short.length; from = to) {
    to = from;
    for (let tags = 0; tags < 8 && to >= 0; tags++) to = short.indexOf("<", to + 1);
    if (to < 0) to = short.length;
    write.call(page, short.slice(from, to));
    if (performance.now() - counted > 50) {
      if (parts.length > 2 * MAX_PARTS) return true;
      counted = performance.now();
    }
  }
  return parts.length > 2 * MAX_PARTS;
}
/** The page as text. Reading drops a line break right after these tags, so one that belongs there is written twice. */
function write(root) {
  const first = [...root.querySelectorAll("pre, textarea, listing")].map((el) => el.firstChild).filter((n) => n?.nodeType === 3 && n.data.startsWith("\n"));
  for (const n of first) n.data = `\n${n.data}`;
  const text = `<!doctype html>${root.outerHTML}`; // always with this: a frame made from `srcdoc` reads by its rules anyway
  for (const n of first) n.data = n.data.slice(1);
  return text;
}

/** Takes away what must go. Says whether there was anything. */
function clean(root) {
  const gone = root.querySelectorAll(GONE), out = waysOut(root);
  for (const el of gone) el.remove();
  for (const [el, a] of out) {
    if (isLink(el)) {
      if (!el.hasAttribute("title")) el.setAttribute("title", /^\s*(https?|mailto):/i.test(a.value) ? `Links don't open here: ${a.value.trim().slice(0, 300)}` : "Links don't open here");
      el.setAttribute("role", "link");
      el.setAttribute("aria-disabled", "true");
    }
    el.removeAttributeNode(a);
  }
  return gone.length + out.length > 0;
}

/**
 * The page to put in the frame's `srcdoc`, and what doesn't work in it. `html` is null when the file is too big (`big`)
 * or can't be made safe: read again, a safe page has nothing to take away and is written the same, letter for letter.
 */
export function readHtmlPage(text) {
  try {
    if (tooBig(text)) return { html: null, big: true };
    let root = parse(text);
    plainForms(root);
    const misses = missing(root);
    for (const el of root.querySelectorAll("noscript")) el.replaceWith(...el.childNodes); // scripts are off, so this is what to show
    for (const el of root.querySelectorAll("style")) el.textContent = el.textContent.replace(/<(?=[/\w!])/g, "\\3c "); // the same to CSS, and never a tag
    clean(root);
    const purify = DOMPurify(window); // its own, without the hooks for notes
    let before = write(purify.sanitize(write(root), RULES));
    for (let turn = 0; turn < 5; turn++) {
      root = parse(before);
      const changed = clean(root), after = write(root);
      if (!changed && after === before) return { html: framed(root), ...misses };
      before = after;
    }
  } catch (e) { console.warn("This HTML page can't be read", e); }
  return { html: null };
}

/** A clean page with its policy first, a look that fits the frame, and its own links pointing into the frame. */
function framed(root) {
  const policy = document.createElement("meta"), fit = document.createElement("style");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = POLICY;
  // Room under the end, so the suggestion box in the corner of the app never covers the last lines.
  fit.textContent = ":where(html) { padding-bottom: 110px; } :where(img, video) { max-width: 100%; height: auto; } :where(body) { overflow-wrap: break-word; }"
    + " :where(a[aria-disabled]) { text-decoration: underline dotted; cursor: not-allowed; }";
  root.querySelector("head").prepend(policy, fit);
  // A frame made from `srcdoc` takes "#part" as the app's own address, so a link inside the page names the frame's.
  for (const [el, a] of addresses(root)) if (isLink(el)) a.value = `about:srcdoc${a.value.trim()}`;
  return write(root);
}

/** One line on what doesn't work in the page, or "". */
export function missesText({ html, big, scripts, files, links }) {
  if (html === null) return `This page ${big ? "is too big to show here" : "can't be shown safely"}. You can still read its source: press Edit or Source above.`;
  const parts = [scripts && "scripts", files && "its own fonts and files from outside it", links && "links to other pages"].filter(Boolean);
  return parts.length ? `To keep your notes safe, some things don't work on this page: ${parts.join(parts.length > 2 ? ", " : " and ")}.` : "";
}
