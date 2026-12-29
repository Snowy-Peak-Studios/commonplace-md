// An HTML file from the vault, shown as a page (Read). The file is treated as hostile. Three walls: a sandboxed frame with
// nothing allowed (no scripts, forms, pop-ups or app storage), a policy inside the page that loads nothing, and a cleaned
// copy without the parts that open a connection before any policy is asked (`link`, `iframe`, a link that is pressed).

import { DOMPurify } from "../vendor/vendor.js";

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
const GONE = "script, noscript, link, meta, base, iframe, frame, frameset, object, embed, applet, portal, fencedframe, template, set, animate";
const RULES = { WHOLE_DOCUMENT: true, RETURN_DOM: true, SANITIZE_DOM: false, FORBID_TAGS: GONE.split(", "), FORBID_ATTR: ["action", "formaction", "ping"] };
const MAX_LENGTH = 30e6, MAX_TAGS = 40000; // a bigger one would hold up the app while it's read

const isLink = (el) => el.localName === "a" || el.localName === "area";
const fromOutside = (address) => !!address?.trim() && !/^(data:|#)/i.test(address.trim());
/** Whether styles ask for a font or a file. The address is read in one go, so odd text can't make the search slow. */
const cssAsks = (css) => /@import|@font-face/i.test(css) || [...css.matchAll(/url\(\s*["']?([^\s"')]{0,5})/gi)].some((m) => fromOutside(m[1]));

/** The addresses that lead out of the page: [element, attribute]. A drawing (SVG) has its own kind of `href`, and may hold a picture. */
const addresses = (doc) => [...doc.querySelectorAll("[*|href]")].flatMap((el) => [...el.attributes].filter((a) => a.localName === "href").map((a) => [el, a]));
const waysOut = (doc) => addresses(doc).filter(([el, a]) => !a.value.trim().startsWith("#") && (isLink(el) || fromOutside(a.value)));

/** What the page has that doesn't work here: scripts, fonts and files, links to other pages. */
function missing(doc) {
  const has = (selector, test = () => true) => [...doc.querySelectorAll(selector)].some(test);
  return {
    scripts: has("script", (s) => !s.type || /javascript|module|babel|jsx/i.test(s.type)) || has("*", (el) => [...el.attributes].some((a) => /^on/i.test(a.name))),
    files: has('link[rel~="stylesheet" i], iframe, frame, object, embed, audio[src], video[src], source[src]')
      || has("[src]:not(script)", (el) => fromOutside(el.getAttribute("src")))
      || has("[srcset], [poster]", (el) => fromOutside(el.getAttribute("srcset")) || fromOutside(el.getAttribute("poster")))
      || has("style", (el) => cssAsks(el.textContent)) || has("[style]", (el) => cssAsks(el.getAttribute("style")))
      || waysOut(doc).some(([el]) => !isLink(el) && !el.matches("link, base")),
    links: waysOut(doc).some(([el]) => isLink(el)),
  };
}

const parse = (text) => new DOMParser().parseFromString(text, "text/html");
/** The page as text. Reading drops a line break right after these tags, so one that belongs there is written twice. */
function write(root) {
  const first = [...root.querySelectorAll("pre, textarea, listing")].map((el) => el.firstChild).filter((n) => n?.nodeType === 3 && n.data.startsWith("\n"));
  for (const n of first) n.data = `\n${n.data}`;
  const text = `<!doctype html>${root.outerHTML}`; // always with this: a frame made from `srcdoc` reads by its rules anyway
  for (const n of first) n.data = n.data.slice(1);
  return text;
}

/** Takes away what must go. Says whether there was anything. */
function clean(doc) {
  const gone = doc.querySelectorAll(GONE), out = waysOut(doc);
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
  if (text.length > MAX_LENGTH || text.split("<", MAX_TAGS + 2).length > MAX_TAGS + 1) return { html: null, big: true };
  let doc = parse(text), html = null;
  const misses = missing(doc);
  for (const el of doc.querySelectorAll("noscript")) el.replaceWith(...el.childNodes); // scripts are off, so this is what to show
  for (const el of doc.querySelectorAll("style")) el.textContent = el.textContent.replace(/<(?=[/\w!])/g, "\\3c "); // the same to CSS, and never a tag
  clean(doc);
  const purify = DOMPurify(window); // its own, without the hooks for notes
  let text1 = write(purify.sanitize(write(doc.documentElement), RULES));
  for (let turn = 0; turn < 5; turn++) {
    doc = parse(text1);
    const changed = clean(doc), text2 = write(doc.documentElement);
    if (!changed && text2 === text1) {
      html = framed(doc);
      break;
    }
    text1 = text2;
  }
  return { html, ...misses };
}

/** A clean page with its policy first, a look that fits the frame, and its own links pointing into the frame. */
function framed(doc) {
  const policy = doc.createElement("meta"), fit = doc.createElement("style");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = POLICY;
  // Room under the end, so the suggestion box in the corner of the app never covers the last lines.
  fit.textContent = ":where(html) { padding-bottom: 110px; } :where(img, video) { max-width: 100%; height: auto; } :where(body) { overflow-wrap: break-word; }"
    + " :where(a[aria-disabled]) { text-decoration: underline dotted; cursor: not-allowed; }";
  doc.head.prepend(policy, fit);
  // A frame made from `srcdoc` takes "#part" as the app's own address, so a link inside the page names the frame's.
  for (const [el, a] of addresses(doc)) if (isLink(el)) a.value = `about:srcdoc${a.value.trim()}`;
  return write(doc.documentElement);
}

/** One line on what doesn't work in the page, or "". */
export function missesText({ html, big, scripts, files, links }) {
  if (html === null) return `This page ${big ? "is too big to show here" : "can't be shown safely"}. You can still read its source: press Edit or Source above.`;
  const parts = [scripts && "scripts", files && "its own fonts and files from outside it", links && "links to other pages"].filter(Boolean);
  return parts.length ? `To keep your notes safe, some things don't work on this page: ${parts.join(parts.length > 2 ? ", " : " and ")}.` : "";
}
