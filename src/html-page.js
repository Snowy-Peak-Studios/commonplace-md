// An HTML file from the vault, shown as a page (Read). The file is treated as hostile. Three walls, each enough by itself
// for scripts: a sandboxed frame with nothing allowed (no scripts, forms, pop-ups or app storage), a policy inside the page
// that allows only what is in the file, and a cleaned copy without the parts that could still ask another site for something.

const POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; base-uri 'none'; form-action 'none'";
// `link` and `meta` can look up or open other sites without the policy's say; a `template` can hide them in a shadow tree.
const GONE = "script, link, meta, base, iframe, frame, object, embed, applet, portal, fencedframe, template";
const fromOutside = (address) => !!address?.trim() && !/^\s*(data:|#)/i.test(address);
const CSS_OUTSIDE = /@import|url\(\s*["']?\s*(?!["']?\s*(?:data:|#))/i;

/** The addresses that lead out of the page: [element, attribute]. A drawing (SVG) has its own kind of `href`, and may hold a picture. */
const waysOut = (doc) => [...doc.querySelectorAll("[*|href]")].flatMap((el) => [...el.attributes]
  .filter((a) => a.localName === "href" && !a.value.trim().startsWith("#") && (isLink(el) || fromOutside(a.value))).map((a) => [el, a]));
const isLink = (el) => el.localName === "a" || el.localName === "area";

/** What the page asks for and doesn't get: scripts, and files or sites outside it. */
function missing(doc) {
  const scripts = [...doc.scripts].some((s) => !s.type || /javascript|module|babel|jsx/i.test(s.type))
    || [...doc.querySelectorAll("*")].some((el) => [...el.attributes].some((a) => /^on/i.test(a.name)));
  const outside = waysOut(doc).some(([el]) => !isLink(el) && !el.matches("link, base"))
    || [...doc.querySelectorAll('link[rel~="stylesheet" i], iframe, frame, object, embed')].length > 0
    || [...doc.querySelectorAll("[src]:not(script)")].some((el) => fromOutside(el.getAttribute("src")))
    || [...doc.querySelectorAll("[srcset], [poster]")].some((el) => fromOutside(el.getAttribute("srcset")) || fromOutside(el.getAttribute("poster")))
    || [...doc.querySelectorAll("style")].some((el) => CSS_OUTSIDE.test(el.textContent))
    || [...doc.querySelectorAll("[style]")].some((el) => CSS_OUTSIDE.test(el.getAttribute("style")));
  return { scripts, outside };
}

/**
 * The page to put in the frame's `srcdoc`, and what it misses. `html` is null when the file can't be made safe:
 * written out and read again, it must have nothing left to take away.
 */
export function readHtmlPage(text) {
  const parse = (s) => new DOMParser().parseFromString(s, "text/html");
  let doc = parse(text);
  const misses = missing(doc);
  let html = null;
  for (let turn = 0; turn < 5; turn++) {
    const gone = doc.querySelectorAll(GONE), out = waysOut(doc);
    if (turn && !gone.length && !out.length) {
      const policy = doc.createElement("meta"), fit = doc.createElement("style");
      policy.httpEquiv = "Content-Security-Policy";
      policy.content = POLICY;
      // Room under the end, so the suggestion box in the corner of the app never covers the last lines.
      fit.textContent = ":where(html) { padding-bottom: 110px; } :where(img, video) { max-width: 100%; height: auto; } :where(body) { overflow-wrap: break-word; }";
      doc.head.prepend(policy, fit);
      // A frame made from `srcdoc` takes "#part" as the app's own address, so a link inside the page names the frame's.
      for (const el of doc.querySelectorAll("a[href], area[href]")) el.setAttribute("href", `about:srcdoc${el.getAttribute("href").trim()}`);
      html = (doc.doctype ? "<!doctype html>" : "") + doc.documentElement.outerHTML;
      break;
    }
    for (const el of gone) el.remove();
    for (const [el, a] of out) {
      if (isLink(el) && !el.hasAttribute("title")) el.setAttribute("title", /^\s*(https?|mailto):/i.test(a.value) ? `Links don't open here: ${a.value.trim().slice(0, 300)}` : "Links don't open here");
      el.removeAttributeNode(a);
    }
    doc = parse((doc.doctype ? "<!doctype html>" : "") + doc.documentElement.outerHTML);
  }
  return { html, ...misses };
}

/** One line on what the page misses, or "". */
export const missesText = ({ html, scripts, outside }) => html === null ? "This page can't be shown safely. Its source is still here."
  : scripts && outside ? "This page's scripts don't run here, and it can't load fonts, styles or pictures from outside the file."
    : scripts ? "This page's scripts don't run here, so some of it may not work."
      : outside ? "This page can't load fonts, styles or pictures from outside the file, so it may look different." : "";
