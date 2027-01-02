// Which notes, tasks and decisions may matter for a task, found by the words they share with it. Words found more of the
// right notes than the task's links, epic or area did. They still miss some, so these are suggestions for a person to
// check, never everything a task needs. Each is a link with its reason, not the note's text: an agent opens what it needs.

import { fencedBlocks, parseWikilink, splitFrontMatter, toLf } from "../src/vault.js";

export const PAGES = 5, TASKS = 5, DECISIONS = 3;
/**
 * A decision is one short entry, so a few shared words happen by chance. It needs this many, and a fit worth a few of the
 * rarest words, or it's left out: a wrong decision misleads more than a missing one.
 */
const DECISION_WORDS = 3, DECISION_RARE_WORDS = 3.5;
/** A word of the task's own name says more about it than one from its text. */
const NAME_WEIGHT = 2;
/** Blocks about the work done, not about what a task is for. */
const WORK_BLOCKS = new Set(["task-history", "work-history", "commits", "comments", "review", "assets"]);

/** English words that say nothing about a subject. In other languages, and for the rest, how many notes have a word decides. */
const FILLER = new Set(("about above after again all also and any anything are ask asks because been before being below between both but can come could did does doesn done each else ever every few first for "
  + "from get gets give gives goes had has have here how into isn its just know less like made make makes making many may more most much must need needs never new not now off old once one ones only other our out over own "
  + "same say says see seen set she should show shows some still such take than that the their them then there these they thing things this those three through too two under until use used uses using very "
  + "want wants was way well were what when where which while who why will with without would yes you your").split(" "));

const nameOf = (path) => path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/i, "");
const count = (words) => words.reduce((m, w) => m.set(w, (m.get(w) ?? 0) + 1), new Map());

/** The words of a text, lower case: three letters or more, in any language. IDs and numbers say nothing about a subject. */
export const wordsOf = (src) => String(src ?? "").toLowerCase().match(/\p{L}[\p{L}\p{M}]{2,}/gu) ?? [];

/** A note's own text, without its properties and the blocks about work done; `heads` are its headings outside blocks. */
function readable(src) {
  const all = toLf(src), lines = all.split("\n"), fm = splitFrontMatter(all);
  const first = fm ? all.slice(0, fm.length).split("\n").length - 1 : 0, heads = [], inBlock = new Set();
  for (let i = 0; i < first; i++) lines[i] = "";
  for (const b of fencedBlocks(all)) {
    const drop = WORK_BLOCKS.has(b.language);
    for (let i = b.start; i <= Math.min(b.close, lines.length - 1); i++) {
      inBlock.add(i);
      if (drop || i === b.start || i === b.close) lines[i] = "";
    }
  }
  lines.forEach((l, i) => { const m = !inBlock.has(i) && /^(#{1,6})\s+(\S.*)$/.exec(l); if (m) heads.push({ line: i, level: m[1].length, title: m[2].trim().replace(/\s#+$/, "").trim() }); });
  return { lines, heads, inBlock };
}

/** The parts of a note between its headings: [{ title, from, lines }], `title` empty before the first heading or under the note's own title. */
function sections({ lines, heads }) {
  const marks = [{ line: -1, title: "" }, ...heads.map((h) => (h.level === 1 ? { ...h, title: "" } : h))];
  return marks.map((h, i) => ({ title: h.title, from: h.line + 1, lines: lines.slice(h.line + 1, marks[i + 1]?.line ?? lines.length) }));
}

/** The single decisions in a decisions note: each first-level list item with its lines, or a whole section without a list. */
function entries(note) {
  const found = [];
  for (const s of sections(note)) {
    let item = null, listed = false;
    s.lines.forEach((l, i) => {
      if (/^([-*+]|\d+[.)])\s+\S/.test(l) && !note.inBlock.has(s.from + i)) { listed = true; found.push(item = { title: s.title, text: l.replace(/^\S+\s+/, "") }); }
      else if (item && /^\s+\S/.test(l)) item.text += "\n" + l.trim();
      else if (l.trim()) item = null;
    });
    if (!listed && s.title && s.lines.some((l) => l.trim())) found.push({ title: s.title, text: `${s.title}\n${s.lines.join("\n")}` });
  }
  return found;
}

/** Longer than this, a heading isn't used in a link, and only the start of a line is read for its label. */
const LONG = 200;
const plain = (s) => s.slice(0, LONG * 2).replace(/!?\[\[([^\]|]*\|)?([^\]]*)\]\]/g, "$2").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[*_`~]+/g, "").replace(/\s+/g, " ").trim();
const short = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** A wikilink to a note: its name, or its path when another note has the same name. */
function linkTo(path, names, heading = "", label = "") {
  const name = nameOf(path), target = names.get(name.toLowerCase()) > 1 ? path.replace(/\.md$/i, "") : name;
  const h = heading.length > LONG ? "" : plain(heading), safe = (s) => !/[[\]|#^]/.test(s);
  return `[[${target}${h && safe(h) ? `#${h}` : ""}${label && safe(label) ? `|${label}` : ""}]]`;
}

/** The notes a text already links to, as lower-case names and paths without `.md`. */
const linked = (src) => new Set([...toLf(src).matchAll(/\[\[([^[\]\n]+)\]\]/g)].map((m) => parseWikilink(m[1]).target.replace(/\.md$/i, "").toLowerCase()));
export const isLinked = (path, links) => links.has(nameOf(path).toLowerCase()) || links.has(path.replace(/\.md$/i, "").toLowerCase());

/**
 * Suggestions for `task` among `notes` ([{ path, text, props }]): { pages, tasks, decisions }, best first. `isTask(path)`
 * tells tasks from pages. Notes the task links already are left out, and so are those `skip(path)` names.
 */
export function relatedNotes(task, notes, { isTask, skip = () => false }) {
  const names = count(notes.map((n) => nameOf(n.path).toLowerCase()));
  const mine = new Set([...wordsOf(nameOf(task.path)), ...wordsOf(readable(task.text).lines.join("\n"))]);
  // The whole links as written (`\"` inside a property's quotes is `"`): a decision is one entry of a note with many.
  const had = linked(task.text), whole = new Set([...toLf(task.text).matchAll(/\[\[[^[\]\n]+\]\]/g)].map((m) => m[0].replace(/\\(["\\])/g, "$1"))), all = [], inName = new Set(wordsOf(nameOf(task.path)));
  for (const n of notes) {
    if (n.path === task.path || skip(n.path)) continue;
    const note = readable(n.text), name = wordsOf(nameOf(n.path)), words = [...name, ...name, ...name, ...wordsOf(note.lines.join("\n"))];
    all.push({ n, note, has: count(words), size: words.length });
  }
  const inNotes = new Map([...mine].map((w) => [w, all.filter((x) => x.has.has(w)).length]));
  // A word that many of the notes have ("the", "task") is no reason.
  const telling = [...mine].filter((w) => !FILLER.has(w) && inNotes.get(w) && inNotes.get(w) <= Math.max(2, all.length / 4));
  const weight = new Map(telling.map((w) => [w, Math.log(1 + (all.length - inNotes.get(w) + 0.5) / (inNotes.get(w) + 0.5)) * (inName.has(w) ? NAME_WEIGHT : 1)]));
  const usual = all.reduce((sum, x) => sum + x.size, 0) / (all.length || 1) || 1;
  /** How well some words fit the task (BM25), and the words that say so, the most telling first. */
  const fit = (has, size, mean) => {
    const shared = telling.filter((w) => has.has(w)).map((w) => [w, weight.get(w) * has.get(w) * 2.2 / (has.get(w) + 1.2 * (0.25 + 0.75 * size / mean))]);
    shared.sort((a, b) => b[1] - a[1]);
    return { score: shared.reduce((sum, [, s]) => sum + s, 0), shared: shared.map(([w]) => w) };
  };
  const best = (list, most) => list.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, most).map(({ score, ...x }) => x);

  const pages = [], tasks = [], decisions = [];
  for (const { n, note, has, size } of all) {
    const task = isTask(n.path);
    // A note about one decision, with no list or parts, is a page like any other.
    const list = !task && /\bdecisions?\b/i.test(nameOf(n.path)) ? entries(note).map((e) => ({ ...e, words: wordsOf(e.text) })) : [];
    if (list.length) {
      const mean = list.reduce((sum, e) => sum + e.words.length, 0) / (list.length || 1) || 1;
      for (const e of list) {
        const { score, shared } = fit(count(e.words), e.words.length, mean);
        if (shared.length < DECISION_WORDS || score < DECISION_RARE_WORDS * Math.log(1 + all.length)) continue;
        const line = plain(e.text.split("\n")[0]), label = short(plain(/^\*\*(.+?)\*\*/.exec(e.text.slice(0, LONG * 2))?.[1] ?? line), 80);
        const link = linkTo(n.path, names, e.title, label);
        if (!whole.has(link)) decisions.push({ link, path: n.path, decision: short(line, 200), shared: shared.slice(0, 5), score });
      }
      continue;
    }
    if (isLinked(n.path, had)) continue;
    const { score, shared } = fit(has, size, usual);
    if (shared.length < 2) continue;
    if (task) { tasks.push({ link: linkTo(n.path, names), path: n.path, shared: shared.slice(0, 5), score }); continue; }
    // The part of the page that fits best, so the agent doesn't have to read all of it.
    const parts = sections(note).map((s) => ({ title: s.title, words: [...wordsOf(s.title), ...wordsOf(s.lines.join("\n"))] }));
    const mean = parts.reduce((sum, s) => sum + s.words.length, 0) / parts.length || 1;
    const part = parts.map((s) => ({ title: s.title, score: fit(count(s.words), s.words.length, mean).score })).sort((a, b) => b.score - a.score)[0];
    pages.push({ link: linkTo(n.path, names, part?.title ?? ""), path: n.path, shared: shared.slice(0, 5), score });
  }
  return { pages: best(pages, PAGES), tasks: best(tasks, TASKS), decisions: best(decisions, DECISIONS) };
}

/**
 * The links to keep for a task, from what a person chose: wikilinks, names or paths, each with `#heading` and `|label` if
 * wanted. One that leads to no note, or to more than one, stops everything, so nothing is saved by half.
 */
export function chosenLinks(chosen, notes) {
  const links = [];
  for (const raw of chosen) {
    const said = String(raw ?? "").trim(), whole = /^\[\[([^[\]\n]+)\]\]$/.exec(said);
    if (!said) continue;
    if (!whole && /[[\]\n]/.test(said)) throw Error(`${short(said, 80)} isn't one link, name or path.`);
    const { target, heading, alias } = parseWikilink(whole ? whole[1] : said);
    const want = target.replace(/\\/g, "/").replace(/\.md$/i, "").toLowerCase();
    const byPath = notes.filter((n) => n.path.replace(/\.md$/i, "").toLowerCase() === want);
    const hits = byPath.length ? byPath : notes.filter((n) => nameOf(n.path).toLowerCase() === want);
    if (!want || !hits.length) throw Error(`No note ${short(said, 80)} in this vault.`);
    if (hits.length > 1) throw Error(`More than one note is called ${target}: give its path.`);
    const names = count(notes.map((n) => nameOf(n.path).toLowerCase())), plainLink = linkTo(hits[0].path, names);
    links.push(`${plainLink.slice(0, -2)}${heading ? `#${heading}` : ""}${alias ? `|${alias}` : ""}]]`);
  }
  return [...new Set(links)];
}
