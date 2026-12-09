// Direct PDF export draws the note as one tall picture and cuts it into pages. Before it is drawn,
// move every page cut into a gap between lines, so no line, row, picture or code line is cut in half.

const EDGE = 0.5;   // how far a box may touch a page cut (CSS px) before it counts as cut
const PAD = 2;      // room left above a box moved to the top of a page
const GAP = "pdf-page-gap", PADDED = "data-pdf-padding";
const ATOMIC = "tr, img, svg, hr, canvas, .mermaid-diagram, .callout, .board-column";
const NO_DESCEND = "svg, img, canvas, video, iframe";
const HEADINGS = "h1, h2, h3, h4, h5, h6, summary";
const FLOW = new Set(["block", "list-item", "flow-root", "table-cell", "table-caption", "inline-block"]);

/** Paper height over width inside the margins (mm), A4 portrait by default. */
export function innerRatio(margin, width = 210, height = 297) {
  return (height - 2 * margin) / (width - 2 * margin);
}

/**
 * The copy's width in whole CSS px: the paper's width inside the margins (mm), rounded up.
 * The renderer draws the copy in a box of whole px, so the pages are fitted at that same width:
 * even a quarter px less can wrap a paragraph onto one more line and move every later line.
 */
export function copyWidth(margin, width = 210) {
  return Math.ceil((width - 2 * margin) * 96 / 25.4);
}

/** The drawing scale: sharp, but small enough that the canvas stays within the browser's limits. */
export function pdfScale(width, height) {
  return Math.min(2, Math.sqrt(10000000 / (width * height)));
}

/**
 * The height of one page in CSS px, as the PDF renderer cuts it: html2canvas makes a canvas
 * floor(ceil(width) * scale) wide, and html2pdf cuts it every floor(canvasWidth * ratio) rows.
 */
export function pageHeight(width, scale, ratio) {
  return Math.floor(Math.floor(Math.ceil(width) * scale) * ratio) / scale;
}

/** True when the cut at `cut` runs through the box (top and bottom in the same CSS px as the cut). */
export function isCut(box, cut, edge = EDGE) {
  return box.top < cut - edge && box.bottom > cut + edge;
}

/** True when a box starting at `top` is already at the top of the page that ends at `cut`: moving it down would not help. */
export function isAtPageTop(top, cut, page, pad = PAD) {
  return top <= cut - page + pad + 1;
}

/** True when a heading is the last thing on its page: the content after it starts on the next page. */
export function isOrphanHeading(heading, nextTop, cut, page, edge = EDGE) {
  return heading.bottom <= cut + edge && heading.top > cut - page + 3 * PAD && nextTop >= cut - edge && nextTop !== Infinity;
}

const display = el => getComputedStyle(el).display;
const isInlineLevel = el => display(el).startsWith("inline") && display(el) !== "inline";
const isInline = el => ["inline", "contents"].includes(display(el));
const isGap = node => node.nodeType === 1 && node.classList.contains(GAP);
const hasContent = node => node.nodeType === 3 ? node.data.trim() !== "" : node.nodeType === 1 && !isGap(node) && node.getClientRects().length > 0;

function textRects(node) {
  const range = document.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].filter(r => r.width || r.height);
}

function charRect(node, i) {
  const range = document.createRange();
  range.setStart(node, i); range.setEnd(node, i + 1);
  const r = range.getBoundingClientRect();
  return r.width || r.height ? r : null;
}

/** The first character of `node` whose box reaches below `top`: where a line starting at `top` begins. */
function firstCharBelow(node, top) {
  const below = i => { for (let j = i; j < node.length; j++) { const r = charRect(node, j); if (r) return (r.top + r.bottom) / 2 > top; } return true; };
  let lo = 0, hi = node.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (below(mid)) hi = mid; else lo = mid + 1; }
  if (lo > 0 && /[\uDC00-\uDFFF]/.test(node.data[lo])) lo--;
  return lo;
}

/** The nearest ancestor that lays out lines (not an inline element). */
function lineBox(node, root) {
  let el = node.parentElement;
  while (el !== root && isInline(el)) el = el.parentElement;
  return el;
}

/** The first text or inline object in `block`'s own lines that reaches below `top`. */
function lineStart(block, top) {
  const walk = node => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        if (child.data.trim() && textRects(child).some(r => (r.top + r.bottom) / 2 > top)) return { node: child, offset: firstCharBelow(child, top) };
      } else if (child.nodeType === 1 && !isGap(child)) {
        if (child.matches("br")) continue;
        const object = child.matches("img, svg, canvas");
        if (!object && isInline(child)) { const hit = walk(child); if (hit) return hit; continue; }
        if (!object && !isInlineLevel(child)) continue;   // a block of its own lines
        const r = child.getBoundingClientRect();
        if ((r.width || r.height) && r.bottom > top + 1) return { node: child, offset: 0 };
      }
    }
    return null;
  };
  return walk(block);
}

const isFirst = node => { for (let n = node.previousSibling; n; n = n.previousSibling) if (hasContent(n)) return false; return true; };

/** Fit the copy inside `origin` (its only child, as the renderer's own container holds it) to pages of `page` CSS px. */
export function fitPages(origin, page) {
  const root = origin.firstElementChild, skip = new Set();
  const top0 = () => origin.getBoundingClientRect().top;
  const rel = (r, t) => ({ top: r.top - t, bottom: r.bottom - t, height: r.height });

  const spacer = tag => {
    const el = document.createElement(tag);
    el.className = GAP; el.setAttribute("aria-hidden", "true");
    Object.assign(el.style, { display: "block", margin: "0", padding: "0", border: "0" });
    return el;
  };
  /** Size a gap (set(height) in CSS px) so the measured top of what follows lands just below the cut. */
  const place = (set, measure, cut) => {
    let height = cut + PAD - measure();
    if (!Number.isFinite(height)) return;
    set(height = Math.max(1, height));
    for (let i = 0; i < 4; i++) {
      const off = measure() - (cut + PAD);
      if (!Number.isFinite(off) || (off >= 0 && off < 1)) return;
      height = Math.max(1, height - off);
      set(height);
    }
  };
  const topOf = node => (node.nodeType === 3 ? (charRect(node, 0) || textRects(node)[0])?.top : node.getBoundingClientRect().top) - top0();
  const gapBefore = (node, tag, cut) => {
    const gap = spacer(tag);
    node.before(gap);
    place(h => { gap.style.height = h + "px"; }, () => topOf(node), cut);
  };

  /** Move a whole block, or the outermost block that starts with it, to the top of the next page. */
  const pushBlock = (el, cut) => {
    if (el.matches("tr")) {
      if (isAtPageTop(topOf(el), cut, page)) { skip.add(el); return; }   // a row taller than a page: it can't fit one
      const row = document.createElement("tr"), cell = spacer("td");
      row.className = GAP; row.setAttribute("aria-hidden", "true");
      cell.colSpan = 1000; Object.assign(cell.style, { display: "table-cell", background: "transparent" });
      row.append(cell); el.before(row);
      return place(h => { cell.style.height = h + "px"; }, () => topOf(el), cut);
    }
    // Climb to the outermost box that starts with it: a block's first child, a flex or grid box's first row, a table cell's row.
    let target = el;
    for (let parent = target.parentElement; parent !== root && parent !== origin; parent = target.parentElement) {
      const kind = display(parent);
      const firstRow = () => topOf(target) - Math.min(...[...parent.children].filter(hasContent).map(topOf)) < 1;
      if (FLOW.has(kind) ? !isFirst(target) : !(/flex|grid|table-row$/.test(kind) && firstRow())) break;
      target = parent;
      if (kind === "table-row") return pushBlock(target, cut);
    }
    if (isAtPageTop(topOf(target), cut, page)) { skip.add(el); return; }   // already at the top of its page: it can't fit one
    const parent = target.parentElement, style = getComputedStyle(parent);
    if (FLOW.has(style.display) || (/flex/.test(style.display) && style.flexDirection.startsWith("column"))) return gapBefore(target, "div", cut);
    // A later row of a flex or grid box: move its content down inside it.
    const first = [...target.childNodes].find(hasContent);
    if (!first) { skip.add(el); return; }
    if (FLOW.has(display(target))) return gapBefore(first, "div", cut);
    if (!target.hasAttribute(PADDED)) target.setAttribute(PADDED, target.style.paddingTop);
    const padding = parseFloat(getComputedStyle(target).paddingTop) || 0;
    place(h => { target.style.paddingTop = padding + h + "px"; }, () => topOf(first), cut);
  };

  /** Move one line of text (or an inline object) to the top of the next page, without reflowing the lines above. */
  const pushLine = (node, box, cut) => {
    let block = lineBox(node, root), ref = box;
    while (block !== root && isInlineLevel(block)) { node = block; ref = rel(block.getBoundingClientRect(), top0()); block = lineBox(block, root); }
    if (!FLOW.has(display(block)) && block !== root) return pushBlock(block, cut);   // text right in a flex or grid box
    const start = lineStart(block, ref.top + top0());
    if (!start) { skip.add(node); return; }
    let at = start.offset > 0 ? start.node.splitText(start.offset) : start.node;
    while (at.parentNode !== block && isFirst(at)) at = at.parentNode;
    if (at.parentNode === block && isFirst(at)) return pushBlock(block, cut);
    gapBefore(at, "span", cut);
  };

  /** The first box the cut runs through, in document order. */
  const findCut = (el, cut, t) => {
    for (const child of el.childNodes) {
      if (skip.has(child)) continue;
      if (child.nodeType === 3) {
        if (!child.data.trim()) continue;
        const hit = textRects(child).map(r => rel(r, t)).find(r => isCut(r, cut));
        if (hit) return { node: child, box: hit };
        continue;
      }
      if (child.nodeType !== 1 || isGap(child)) continue;
      const rect = child.getBoundingClientRect(), box = rel(rect, t), sized = rect.height > 0 || rect.width > 0;
      if (sized && !isCut(box, cut)) continue;
      const fits = box.height <= page - 2 * PAD;
      if (child.matches(NO_DESCEND)) { if (fits && sized) return { node: child, box }; continue; }
      if (fits && sized && child.matches(ATOMIC)) return { node: child, box };
      const hit = findCut(child, cut, t);
      if (hit) return hit;
    }
    return null;
  };

  /** The top of the first text or picture after `heading`. */
  const nextTop = (heading, t) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    walker.currentNode = heading;
    let node = walker.nextSibling();
    for (let up = heading; !node && up && up !== root; up = up.parentNode) { walker.currentNode = up; node = walker.nextSibling(); }
    while (node) {
      if (node.nodeType === 3 && node.data.trim()) { const r = textRects(node)[0]; if (r) return r.top - t; }
      if (node.nodeType === 1 && node.matches("img, svg, hr, canvas")) { const r = node.getBoundingClientRect(); if (r.height) return r.top - t; }
      node = walker.nextNode();
    }
    return Infinity;
  };

  let moved = 0;
  for (let k = 1; k < 1000; k++) {
    const cut = k * page;
    if (cut >= origin.getBoundingClientRect().height - EDGE) break;
    let last = null;
    for (let guard = 0; guard < 500; guard++) {
      const t = top0(), hit = findCut(root, cut, t);
      if (hit && hit.node === last) { skip.add(hit.node); continue; }   // it would not move: leave it rather than loop
      if (hit) {
        last = hit.node;
        if (hit.node.nodeType === 1 && !isInlineLevel(hit.node) && !(hit.node.matches("img, svg") && display(hit.node) === "inline")) pushBlock(hit.node, cut);
        else pushLine(hit.node, hit.box, cut);
        moved++; continue;
      }
      const orphan = [...root.querySelectorAll(HEADINGS)].find(h => {
        const box = rel(h.getBoundingClientRect(), t);
        return box.height > 0 && box.bottom > cut - page && box.bottom <= cut + EDGE && isOrphanHeading(box, nextTop(h, t), cut, page);
      });
      if (!orphan) break;
      last = null; pushBlock(orphan, cut); moved++;
    }
  }
  return moved;
}

/** Take out the gaps `fitPages` added, joining any text it split. */
export function unfitPages(root) {
  root.querySelectorAll("." + GAP).forEach(el => el.remove());
  root.querySelectorAll(`[${PADDED}]`).forEach(el => { el.style.paddingTop = el.getAttribute(PADDED); el.removeAttribute(PADDED); });
  root.normalize();
}
