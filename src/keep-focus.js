// Keeps the keyboard's place when a part of the page is drawn again: the control that had the focus is replaced by a
// new one that does the same, and the focus goes there. Without it the next Tab would start from the top of the page.

const FOCUSABLE = 'a[href], button, input, select, textarea, summary, [tabindex="0"]';
const ROW = "li, tr, .board-card, article:not(.preview)"; // the note itself is no row
const WAIT = 10000; // a list that loads by itself comes later than the page around it

let last = null;   // what had the focus last, also when it was turned off (disabled) or removed since
let placed = null; // what this file gave the focus to, until the person does something themself
let stop = null;   // ends the wait for a part that isn't drawn yet

const text = (el) => el.textContent.replace(/\s+/g, " ").trim().slice(0, 120);
/** The controls in `el`, itself included when it is one. */
const all = (el) => [...(el.matches(FOCUSABLE) ? [el] : []), ...el.querySelectorAll(FOCUSABLE)];
/** Shown: not in a closed fold either, whose controls can't take the focus. */
const shown = (el) => (el.checkVisibility ? el.checkVisibility() : el.getClientRects().length > 0);
const usable = (el) => !el.disabled && shown(el);
const typed = (el) => el.matches("textarea, input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=range], [type=file])");

/** What a row is about: the page its first link leads to. */
const rowOf = (el) => el.closest(ROW)?.querySelector("a[href]")?.getAttribute("href") ?? "";

const attributesOf = (el) => JSON.stringify([el.tagName, ...["id", "aria-label", "name", "type", "href", "data-path", "data-stars"].map((a) => el.getAttribute(a))]);

/** What a control says; a checkbox in a list is known by its item, as its line number moves when a line comes above it. */
function wordsOf(el) {
  if (el.matches("button, summary, a")) return text(el);
  if (el.matches("input.task")) return text(el.closest("li") ?? el.parentElement);
  return el.id || el.hasAttribute("aria-label") || !el.labels?.[0] ? "" : text(el.labels[0]);
}

/** The controls that are the same as `place`'s, by what stays when they're drawn again. The cheap things first: a note can have thousands. */
const alike = (controls, place) => controls.filter((x) => x.tagName === place.tag && attributesOf(x) === place.attributes
  && wordsOf(x) === place.words && rowOf(x) === place.row);

/** The part of the note a control is in: a block, the task's form, or a paragraph. */
function partOf(root, el) {
  let part = el;
  while (part.parentElement !== root && !part.parentElement.matches(".note-body")) part = part.parentElement;
  return part;
}

/** Where a control is in `root`, to find it again there after a redraw. */
export function placeOf(root, el) {
  const part = partOf(root, el);
  const place = { tag: el.tagName, attributes: attributesOf(el), words: wordsOf(el), row: rowOf(el),
    inBody: part.parentElement !== root, part: [...part.parentElement.children].indexOf(part), at: all(part).indexOf(el), inRow: 0, caret: null };
  if (place.row) place.inRow = all(el.closest(ROW)).indexOf(el);
  place.nth = alike(all(root), place).indexOf(el);
  if (typed(el)) try { place.caret = [el.selectionStart, el.selectionEnd]; } catch { /* a date or number has none */ }
  return place;
}

/** The usable control at a place in a list, else the next one, else the one before. */
const nearest = (list, at) => list.slice(at).find(usable) ?? list.slice(0, at).reverse().find(usable) ?? null;

/**
 * The control to go to: the same one (`exact`), else one in the same row (Claim became Unclaim), first in the same part
 * of the note, else the one now in its place.
 */
function find(root, place) {
  const controls = all(root), same = alike(controls, place);
  if (same.length) return { el: same[place.nth] ?? same.at(-1), exact: place.nth in same };
  const part = (place.inBody ? root.querySelector(":scope > .note-body") : root)?.children[place.part];
  const near = part ? all(part) : [];
  if (place.row) for (const group of [near, controls]) {
    const el = nearest(group.filter((x) => rowOf(x) === place.row), place.inRow);
    if (el) return { el };
  }
  return { el: place.at < 0 ? null : nearest(near, place.at) };
}

/** For a control in a fold that is closed now: what opens the outermost one. */
function foldOf(root, el) {
  let fold = null;
  for (let d = el.closest("details:not([open])"); d && root.contains(d); d = d.parentElement.closest("details:not([open])")) fold = d;
  return fold?.querySelector(":scope > summary") ?? null;
}

function give(el, place) {
  if (el === document.activeElement) return;
  // On a touch screen the focus in a text field opens the keyboard, over the page.
  if (typed(el) && matchMedia("(pointer: coarse)").matches) return;
  placed = el;
  el.focus({ preventScroll: true });
  if (place.caret?.[0] != null && typed(el)) try { el.setSelectionRange(...place.caret); } catch { /* it has none */ }
}

/** Gives the focus back to its place in `root`, now and when a part of it that loads by itself comes, until the person goes on. */
export function toPlace(root, place) {
  stop?.();
  let found = false;
  const go = () => {
    const now = document.activeElement;
    if (!root.isConnected || (now && now !== document.body && now !== placed)) return stop?.();
    if (found && now === placed) return; // it's there already: nothing to look for
    const { el, exact } = find(root, place);
    if (!el) return;
    if (el.disabled) return void (last = el); // turned off while it works: the next redraw goes there
    const to = shown(el) ? el : foldOf(root, el);
    if (to) give(to, place);
    found = exact && to === el;
  };
  const watch = new MutationObserver(go), timer = setTimeout(() => stop?.(), WAIT);
  stop = () => { watch.disconnect(); clearTimeout(timer); stop = null; };
  watch.observe(root, { childList: true, subtree: true });
  go();
}

/** The control in `root` that has the focus, or had it when it was turned off for the time its work takes. */
export function focusIn(root) {
  const now = document.activeElement;
  if (now && now !== document.body) return now !== root && root.contains(now) ? now : null;
  return last && last !== root && root.contains(last) ? last : null;
}

/** Whether the focus is where it was put back, and the person hasn't used it since: nothing is lost by drawing it again. */
export const putBack = () => !!placed && placed === document.activeElement;

/** Follows the focus. Once, at the start. */
export function followFocus() {
  const used = () => { placed = null; stop?.(); };
  document.addEventListener("focusin", (e) => { last = e.target; if (e.target !== placed) used(); }, true);
  // Left for nothing else (Done on a phone's keyboard, a press beside it): it isn't wanted back.
  document.addEventListener("focusout", (e) => { if (!e.relatedTarget && !e.target.disabled && e.target.isConnected && document.hasFocus()) last = null; }, true);
  document.addEventListener("pointerdown", (e) => {
    const now = document.activeElement; // a press on the control that has the focus already keeps it
    last = now && now !== document.body && now.contains(e.target) ? now : null;
    used();
  }, true);
  for (const type of ["keydown", "input", "click"]) document.addEventListener(type, used, true);
}
