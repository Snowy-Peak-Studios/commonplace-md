// Direct PDF export draws the note as one tall picture and cuts it into pages. Before it is drawn,
// move every page cut into a gap between lines, so no line, row, picture or code line is cut in half.

const EDGE = 0.5;   // how far a box may touch a page cut (CSS px) before it counts as cut
const PAD = 2;      // room left above a box moved to the top of a page
const GAP = "pdf-page-gap", HEAD = "pdf-head-copy", PADDED = "data-pdf-padding", SIZED = "data-pdf-size";
const ATOMIC = "tr, img, svg, hr, canvas, .mermaid-diagram, .callout, .board-column, .board-head";
const NO_DESCEND = "svg, img, canvas, video, iframe";
// A table's header row is kept with the rows under it, as a heading is.
const HEADINGS = "h1, h2, h3, h4, h5, h6, .board-paper-name, summary, thead > tr:not(.pdf-page-gap)";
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

/**
 * The top of the line that starts with the box `first`: the highest of `rects` on that line (each holds `first`'s
 * middle height). A smaller code or ID chip sits lower than the bigger text beside it, so its own top is not the line's.
 */
export function highestOnLine(first, rects) {
  const y = (first.top + first.bottom) / 2;
  let top = first.top;
  for (const r of rects) if ((r.width || r.height) && r.top <= y && r.bottom >= y) top = Math.min(top, r.top);
  return top;
}

/** True when a computed style paints a box of its own: a background or a border. */
export function paintsBox(s) {
  return !/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor) || s.backgroundImage !== "none"
    || ["Top", "Right", "Bottom", "Left"].some(side => parseFloat(s["border" + side + "Width"]) > 0 && s["border" + side + "Style"] !== "none");
}

/**
 * Split a wrapped box's text where its second line starts (`at`): the first line's text, the space between the lines
 * (kept outside both boxes, so neither ends in a space) and the rest. Null when no text is on the first line.
 */
export function splitLine(text, at) {
  if (at <= 0 || at >= text.length || !text.slice(0, at).trim()) return null;
  const head = text.slice(0, at), space = head.match(/\s*$/)[0];
  return { head: head.slice(0, head.length - space.length), space, rest: text.slice(at) };
}

/**
 * The width (CSS px) that makes a picture fit on one page of `page` px with its frame (`frame`: the box around it,
 * a diagram's border and padding), or null when it already fits. `own` and `frame` are its and the frame's sizes.
 */
export function fittedWidth(own, frame, page, pad = PAD) {
  const room = page - 4 * pad - (frame.height - own.height);
  if (frame.height <= page - 2 * pad || own.height <= 0 || room <= 0) return null;
  return own.width * room / own.height;
}

/**
 * The top of the line `first` starts (in client px): the highest text or inline box on that line of `block`.
 * A smaller code or ID chip sits lower than the bigger text beside it, so the chip's own top is not the line's.
 */
function lineTop(block, first) {
  const r0 = first.nodeType === 3 ? (charRect(first, 0) || textRects(first)[0]) : first.getBoundingClientRect();
  if (!r0) return NaN;
  const rects = [];
  const walk = node => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) { if (child.data.trim()) rects.push(...textRects(child)); continue; }
      if (child.nodeType !== 1 || isGap(child) || child.matches("br")) continue;
      if (!child.matches("img, svg, canvas") && isInline(child)) { rects.push(...child.getClientRects()); walk(child); }
      else if (child.matches("img, svg, canvas") || isInlineLevel(child)) rects.push(child.getBoundingClientRect());
    }
  };
  walk(block);
  return highestOnLine(r0, rects);
}

/** The style that drops a box's padding, border, margin and rounded corners on one side, as a line break slices them. */
export function sliceSide(side) {
  const corners = side === "right" ? ["top-right", "bottom-right"] : ["top-left", "bottom-left"];
  return { [`padding-${side}`]: "0", [`border-${side}-width`]: "0", [`margin-${side}`]: "0", ...Object.fromEntries(corners.map(c => [`border-${c}-radius`, "0"])) };
}

/**
 * The PDF renderer paints an inline box (a code chip, a highlight, a tag) as one rectangle around all its lines, which
 * hides the text beside it. Split each such box that wraps into one box per line, so every piece is one rectangle.
 * The pieces are sliced as the browser slices a wrapped box: no padding, border or round corners where a line breaks,
 * so each piece is as wide as its part was and the lines break where they did. Only boxes holding plain text are
 * split; returns how many pieces were added.
 */
export function splitWrappedInlines(root) {
  let added = 0;
  const slice = (el, side) => { for (const [k, v] of Object.entries(sliceSide(side))) el.style.setProperty(k, v, "important"); };
  for (const el of [...root.querySelectorAll("*")]) {
    if (el.closest("svg") || display(el) !== "inline" || el.getClientRects().length < 2 || !paintsBox(getComputedStyle(el))) continue;
    el.normalize();
    if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) continue;
    // Every piece is checked again, the first ones too, until none of them wraps.
    const todo = [el];
    for (let guard = 0; guard < 200 && todo.length; guard++) {
      const piece = todo.shift();
      if (piece.getClientRects().length < 2) continue;
      const text = piece.firstChild, rects = [...piece.getClientRects()];
      // Where the second line starts: the first character below the first piece of the box.
      const parts = splitLine(text.data, firstCharBelow(text, rects[0].bottom));
      // Nothing of it on the first line (only its padding): keep it whole, on the next line.
      if (!parts) { piece.style.display = "inline-block"; piece.style.maxWidth = "100%"; continue; }
      const rest = piece.cloneNode(false);
      rest.removeAttribute("id");
      rest.textContent = parts.rest;
      text.data = parts.head;
      slice(piece, "right"); slice(rest, "left");
      piece.after(...(parts.space ? [document.createTextNode(parts.space)] : []), rest);
      todo.push(piece, rest); added++;
    }
  }
  return added;
}

/**
 * Make every picture and diagram fit on one page: one taller than a page (`page` CSS px) is drawn narrower, so it is
 * never cut. Its box (a diagram's frame) still fits too. Returns how many were made smaller.
 */
export function fitGraphics(root, page) {
  let changed = 0;
  for (const el of root.querySelectorAll("img, canvas, svg")) {
    if (el.parentElement.closest("svg")) continue;
    const own = el.getBoundingClientRect(), width = fittedWidth(own, (el.closest(".mermaid-diagram") || el).getBoundingClientRect(), page);
    if (width == null) continue;
    // Kept, so unfitPages can put the picture back at its own size before fitting again.
    if (!el.hasAttribute(SIZED)) el.setAttribute(SIZED, JSON.stringify(["width", "height"].map(k => [k, el.style.getPropertyValue(k), el.style.getPropertyPriority(k)])));
    el.style.setProperty("width", width + "px", "important");
    el.style.setProperty("height", "auto", "important");
    changed++;
  }
  return changed;
}

/** Fit the copy inside `origin` (its only child, as the renderer's own container holds it) to pages of `page` CSS px. */
export function fitPages(origin, page) {
  const root = origin.firstElementChild, skip = new Set();
  fitGraphics(root, page);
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
  const gapBefore = (node, tag, cut, measure = () => topOf(node)) => {
    const gap = spacer(tag);
    node.before(gap);
    place(h => { gap.style.height = h + "px"; }, measure, cut);
  };

  /** Move a whole block, or the outermost block that starts with it, to the top of the next page. */
  const pushBlock = (el, cut) => {
    if (el.matches("tr")) {
      const head = el.closest("table")?.tHead, heads = head ? [...head.rows].filter(r => !isGap(r)) : [];
      const inHead = heads.includes(el), rows = head ? [...head.parentElement.rows].filter(r => !isGap(r) && !heads.includes(r)) : [];
      // The first row under the header: the header goes to the next page with it.
      if (heads.length && rows[0] === el && !isAtPageTop(topOf(heads[0]), cut, page)) return pushBlock(heads[0], cut);
      // A row already at the top of its page, below the header drawn again there, or a row taller than a page: it can't fit one.
      let lead = el;
      while (lead.previousElementSibling?.classList.contains(HEAD)) lead = lead.previousElementSibling;
      if (isAtPageTop(topOf(lead), cut, page)) { skip.add(el); return; }
      const row = document.createElement("tr"), cell = spacer("td");
      row.className = GAP; row.setAttribute("aria-hidden", "true");
      cell.colSpan = 1000; Object.assign(cell.style, { display: "table-cell", background: "transparent" });
      row.append(cell); el.before(row);
      // A table that goes on to the next page shows its header row again at the top of it, when both fit one page.
      const height = [...heads, el].reduce((sum, r) => sum + r.getBoundingClientRect().height, 0);
      const copies = inHead || height > page - 4 * PAD ? [] : heads.map(r => {
        const copy = r.cloneNode(true);
        copy.classList.add(GAP, HEAD); copy.setAttribute("aria-hidden", "true");
        [copy, ...copy.querySelectorAll("[id]")].forEach(e => e.removeAttribute("id"));
        return copy;
      });
      el.before(...copies);
      return place(h => { cell.style.height = h + "px"; }, () => topOf(copies[0] || el), cut);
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
    const first = start.offset > 0 ? start.node.splitText(start.offset) : start.node;
    let at = first;
    while (at.parentNode !== block && isFirst(at)) at = at.parentNode;
    if (at.parentNode === block && isFirst(at)) return pushBlock(block, cut);
    // The whole line goes below the cut: its highest text, not only where it starts.
    gapBefore(at, "span", cut, () => lineTop(block, first) - top0());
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

/** Take out the gaps `fitPages` added, joining any text it split, and give pictures it made smaller their own size back. */
export function unfitPages(root) {
  root.querySelectorAll("." + GAP).forEach(el => el.remove());
  root.querySelectorAll(`[${PADDED}]`).forEach(el => { el.style.paddingTop = el.getAttribute(PADDED); el.removeAttribute(PADDED); });
  root.querySelectorAll(`[${SIZED}]`).forEach(el => {
    for (const [k, value, priority] of JSON.parse(el.getAttribute(SIZED))) value ? el.style.setProperty(k, value, priority) : el.style.removeProperty(k);
    el.removeAttribute(SIZED);
  });
  root.normalize();
}
