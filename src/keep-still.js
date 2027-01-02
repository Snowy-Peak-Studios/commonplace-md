// Keeps the page still when a note is drawn again, as after a save: a box or a picture that has to load first stays as
// it was until the new one is ready, and then they change places. Without it each list would say "Looking…" for a
// moment, and the page would get shorter and jump. What was folded open or closed stays so too.

// What print.js waits for as well: a box still loading, a picture with no data yet, a diagram not drawn yet. Not a base
// that only waits for its notes' dates: its rows are new already.
const WAITS = ".sk, [data-waits]:not(.base-count), [data-later], .mermaid-diagram:not(.drawn):not(:has(.diagram-error))";
const LONGEST = 8000; // then the new box shows, loading or not
const PASSING = ["folded", "heading-fold-hidden", "has-fold", "fold-block", "waits-behind"]; // classes that come and go

const pictures = (el) => [...(el.matches("img") ? [el] : []), ...el.querySelectorAll("img:not(.cm-editor img)")]; // the comment box has empty ones of its own
const waiting = (el) => el.matches(WAITS) || !!el.querySelector(WAITS) || pictures(el).some((i) => !i.hasAttribute("src") || !i.complete);
/** The parts of a drawn note: what is above its text (the banner, the form), and each block of the text. */
const partsOf = (preview) => [...preview.children].flatMap((el) => (el.matches(".note-body") ? [...el.children] : [el]))
  .filter((el) => !el.hasAttribute("data-stand-in"));

/** Gives each thing a name that is the same after a redraw, with its number among those of the same name. */
function named(list, name) {
  const counts = new Map();
  return list.map((el) => {
    const key = name(el), n = counts.get(key) ?? 0;
    counts.set(key, n + 1);
    return [`${key}#${n}`, el];
  });
}
/** The parts by name. With one block of a kind more or fewer, its number tells nothing: then the total sets them apart. */
function partsByName(preview) {
  const parts = partsOf(preview), totals = new Map();
  for (const el of parts) totals.set(partName(el), (totals.get(partName(el)) ?? 0) + 1);
  return named(parts, (el) => `${partName(el)}|${totals.get(partName(el))}`);
}
/** What a part is, in words that are the same while it loads and after. A paragraph is known by its picture or embedded page. */
const partName = (el) => [el.tagName, el.dataset.section, [...el.classList].find((c) => !PASSING.includes(c)), el.dataset.path, el.dataset.diagramSource,
  ...(el.tagName === "P" ? [el.querySelector("[data-path]")?.dataset.path, el.querySelector("img:not(.embed-page img)")?.alt] : [])].join("|");

const foldsOf = (el) => named([...(el.matches("details") ? [el] : []), ...el.querySelectorAll("details")],
  (d) => `${d.className}|${d.querySelector(":scope > summary")?.textContent.replace(/[\d\s]+/g, " ").trim()}`);
const scrolledOf = (el) => named([...el.querySelectorAll(".base-scroll")], () => "base");

const drawn = new WeakMap(); // a fold -> whether it was open when it was drawn
const held = new WeakMap(); // a preview -> the redraw that still waits for some of its parts

/** A picture that isn't near the screen would wait to be scrolled to; the one it replaces was there already. */
function hurry(el) {
  for (const img of pictures(el)) if (img.loading !== "eager") Object.assign(img, { loading: "eager", decoding: "sync" });
  for (const x of el.querySelectorAll("[data-later]")) x.dispatchEvent(new Event("loadnow"));
}

/**
 * Call it before a note's preview is filled anew, and what it returns right after that, before anything is measured.
 * `changed` is called each time a new part has taken its place.
 */
export function keepStill(preview, changed = () => {}) {
  const last = held.get(preview);
  const before = new Map(partsByName(preview).map(([name, el]) => {
    const pair = last?.pairs.get(el);
    return [name, {
      old: pair?.shown ? pair.old : el, since: pair?.since ?? 0,
      // Only what is on the screen now can stand in. A frame or a player would start anew when it's moved.
      can: !!pair?.shown || (!waiting(el) && el.getClientRects().length > 0 && !el.querySelector("iframe, video, audio")),
      folds: new Map([...pair?.folds ?? [], ...foldsOf(el).map(([key, d]) => [key, { open: d.open, drawn: drawn.get(d) }])]),
      scrolled: pair?.scrolled ?? new Map(scrolledOf(el).map(([key, x]) => [key, x.scrollLeft])),
    }];
  }));
  last?.stop();

  return () => {
    const pairs = new Map(), now = Date.now();
    const take = (el, was) => {
      for (const [key, d] of foldsOf(el)) {
        if (drawn.has(d)) continue; // done already
        const fold = was?.folds.get(key), now = d.open;
        drawn.set(d, now);
        if (fold && (fold.drawn ?? now) === now) d.open = fold.open; // the note itself may say something else now: then that counts
      }
      for (const [key, x] of scrolledOf(el)) if (was?.scrolled.get(key)) x.scrollLeft = was.scrolled.get(key);
    };
    for (const [name, el] of partsByName(preview)) {
      const was = before.get(name);
      take(el, was);
      if (!was || !waiting(el)) continue;
      const pair = { ...was, since: was.since || now, shown: false };
      // A box with a place to type in keeps it in use: that one isn't covered.
      if (was.can && !el.matches("form") && !el.querySelector("form, .cm-editor") && !el.hidden) {
        hurry(el);
        was.old.inert = true;
        was.old.setAttribute("data-stand-in", "");
        for (const x of [was.old, ...was.old.querySelectorAll("[data-src-line]")]) x.removeAttribute("data-src-line"); // the new one has its place beside the editor
        el.before(was.old);
        for (const [key, x] of scrolledOf(was.old)) x.scrollLeft = was.scrolled.get(key) ?? 0;
        el.classList.add("waits-behind");
        pair.shown = true;
      }
      pairs.set(el, pair);
    }
    if (!pairs.size) return;

    const check = () => {
      for (const [el, pair] of pairs) {
        if (pair.shown) hurry(el); // an embedded page's pictures come after its text
        if (el.isConnected && waiting(el) && Date.now() - pair.since < LONGEST) continue;
        pairs.delete(el);
        el.classList.remove("waits-behind");
        if (pair.shown) pair.old.remove();
        take(el, pair);
        changed();
      }
      if (!pairs.size) stop();
    };
    const watch = new MutationObserver(check), timer = setInterval(check, 1000);
    const stop = () => {
      watch.disconnect();
      clearInterval(timer);
      for (const type of ["load", "error"]) preview.removeEventListener(type, check, true);
      held.delete(preview);
    };
    held.set(preview, { pairs, stop });
    watch.observe(preview, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "src", "data-waits", "data-later"] });
    for (const type of ["load", "error"]) preview.addEventListener(type, check, true);
    check();
  };
}
