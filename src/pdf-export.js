// Locally bundled HTML-to-PDF rendering; no note text or images are uploaded.
import { preparePrintView, clearPrintView } from "./print.js";
import { fitBanner } from "./banner.js";
import { drawPixelArt } from "./markdown.js";
import { fitPages, unfitPages, splitWrappedInlines, innerRatio, pageHeight, pdfScale, copyWidth } from "./pdf-pages.js";

const MARGIN = 16;
// The copy is laid out as on paper at any screen width: rules for a screen's size (a phone's layout) are kept off it.
const OUTSIDE_COPY = ":where(:not(.pdf-copy, .pdf-copy *))";
const SCREEN_SIZE = /width|height|aspect-ratio|orientation/;
// A run of this many characters with no space (a link, a hash, a path) may break anywhere in a table cell.
const LONG_WORD = /\S{24,}/;

/** A selector list split at its own commas, not those inside brackets or quotes. */
function selectors(list) {
  const out = [];
  let depth = 0, quote = "", start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) { if (c === "\\") i++; else if (c === quote) quote = ""; }
    else if (c === '"' || c === "'") quote = c;
    else if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (c === "," && !depth) { out.push(list.slice(start, i).trim()); start = i + 1; }
  }
  return [...out, list.slice(start).trim()].filter(Boolean);
}

/**
 * The selector list with each selector kept off the PDF copy and everything in it, at the same specificity
 * (the guard is a :where). It goes on the element itself, before a pseudo-element such as ::after.
 */
export function outsideCopy(list) {
  return selectors(list).map(s => {
    if (s.includes(":not(.pdf-copy")) return s;
    let depth = 0, at = s.length;
    for (let i = 0; i < s.length && at === s.length; i++) {
      if (s[i] === "(" || s[i] === "[") depth++;
      else if (s[i] === ")" || s[i] === "]") depth--;
      else if (!depth && s[i] === ":" && (s[i + 1] === ":" || /^:(before|after|first-line|first-letter)\b/i.test(s.slice(i)))) at = i;
    }
    return s.slice(0, at) + OUTSIDE_COPY + s.slice(at);
  }).join(", ");
}

/** True when a media query depends on the screen's size, so a phone and a computer would lay the copy out differently. */
export function isScreenSize(media) {
  return SCREEN_SIZE.test(media);
}

/** True when a cell's text has a word long enough to be broken anywhere rather than run off the paper. */
export function hasLongWord(text) {
  return LONG_WORD.test(text);
}

/** Keep every rule inside a screen-size media query off the copy in `doc`; returns a function that puts them back. */
export function keepScreenRulesOff(doc) {
  const changed = [];
  const walk = (rules, sized) => {
    for (const rule of rules) {
      if (rule.constructor.name === "CSSStyleRule") {
        if (!sized) continue;
        const before = rule.selectorText;
        rule.selectorText = outsideCopy(before);
        if (rule.selectorText !== before) changed.push([rule, before]);
      } else if (rule.cssRules) walk(rule.cssRules, sized || (rule.media && isScreenSize(rule.media.mediaText)));
    }
  };
  for (const sheet of doc.styleSheets) {
    try { walk(sheet.cssRules, false); } catch { /* a sheet from another site can't be read, and has no rules of the app's */ }
  }
  return () => { for (const [rule, before] of changed) rule.selectorText = before; };
}

/** Let a long word in a table cell (and only that word's own element) break anywhere, so the table fits the paper. */
function markLongWords(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (hasLongWord(node.data) && node.parentElement.closest("td, th")) node.parentElement.classList.add("pdf-long-word");
  }
}

/** The renderer smooths every picture it enlarges, so pixel art in the copy is enlarged here, sharp, to the size it's drawn at. */
async function enlargePixelArt(root, scale) {
  await Promise.all([...root.querySelectorAll("img.pixel-art")].map(async (img) => {
    const box = img.getBoundingClientRect(), canvas = document.createElement("canvas");
    canvas.width = Math.round(box.width * scale); canvas.height = Math.round(box.height * scale);
    if (canvas.width < img.naturalWidth || canvas.height < img.naturalHeight) return; // made smaller to fit a page: it stays smooth
    try {
      const g = canvas.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0, canvas.width, canvas.height);
      img.src = canvas.toDataURL(); await img.decode();
    } catch { /* A picture from another site can't be read back: it stays smooth. */ }
  }));
}

export async function exportPdf({ preview, title, isCurrent, drawDiagram }) {
  if (document.getElementById("print-note")) throw Error("Another export is running. Wait for it to finish.");
  let wrapper, overlay, restoreRules;
  try {
    const root = await preparePrintView({ preview, title, isCurrent, drawDiagram });
    // The copy has a width of its own, in whole px: html2pdf's container is 178 mm (672.75 px), and the renderer draws
    // ceil(672.75) = 673 px. At that one width the copy is fitted here and laid out the same way in the container.
    root.classList.add("pdf-copy"); root.style.display = "block"; root.style.width = copyWidth(MARGIN) + "px";
    markLongWords(root);
    // Fitted here and drawn in the renderer's own copy of the page: both without the rules for the screen's size.
    restoreRules = keepScreenRulesOff(document);
    wrapper = document.createElement("div");
    Object.assign(wrapper.style, { position: "fixed", left: "-100000px", top: "0", width: copyWidth(MARGIN) + "px", pointerEvents: "none" });
    document.body.append(wrapper); wrapper.append(root);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    root.querySelectorAll("img[data-pixel]").forEach(drawPixelArt); // now that the copy has the paper's width
    fitBanner(root);
    // A code chip or highlight that wraps would be painted as one box over both lines' text: one box per line instead.
    splitWrappedInlines(root);
    const width = wrapper.getBoundingClientRect().width, tooLong = () => Error("This note is too long for direct PDF export. Export smaller sections instead.");
    let height = wrapper.getBoundingClientRect().height, scale = pdfScale(width, height);
    if (!width || !height || height > 14000 || scale < 1) throw tooLong();
    // Page cuts fall between lines. The gaps make the copy taller; if that lowers the scale, fit again at the new page height.
    fitPages(wrapper, pageHeight(width, scale, innerRatio(MARGIN)));
    height = wrapper.getBoundingClientRect().height;
    if (pdfScale(width, height) < scale) {
      scale = pdfScale(width, height);
      if (scale < 1) throw tooLong();
      unfitPages(root); fitPages(wrapper, pageHeight(width, scale, innerRatio(MARGIN)));
    }
    await enlargePixelArt(root, scale);
    const html2pdf = (await import("../vendor/pdf-export.js")).default;
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    const worker = html2pdf().set({ margin: MARGIN, enableLinks: true,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale, backgroundColor: "#ffffff", logging: false, useCORS: false, scrollX: 0, scrollY: 0, onclone: keepScreenRulesOff },
      jsPDF: { unit: "mm", format: "a4", orientation: "portrait", compress: true },
      // The copy is already fitted to pages; html2pdf's own page breaks would move it off its cuts.
      pagebreak: { mode: [] },
    }).from(root).toContainer();
    overlay = await worker.get("overlay");
    const blob = await worker.toPdf().outputPdf("blob");
    if (!blob?.size) throw Error("The PDF could not be created. Try a smaller note.");
    if (!isCurrent()) throw Error("The page changed. Export the current page again.");
    return blob;
  } finally { overlay?.remove(); clearPrintView(); wrapper?.remove(); restoreRules?.(); }
}
