// Moving a note to another folder: what its own links and the links to it become, so each still leads to the same page.

import {
  AGENT_HANDLED, HIDDEN_CHARS, SEEN_ASSIGNMENTS, SEEN_MENTIONS, SEEN_RESOLVED,
  fencedBlocks, isImagePath, isMediaPath, joinPath, localOnlyRoot, pictureTarget, prepareForPreview, proseLines, relativeLink, setProps, splitFrontMatter, toLf,
} from "./vault.js";
import { noteProps } from "./bases.js";

const stemOf = (path) => path.slice(path.lastIndexOf("/") + 1).toLowerCase().replace(/\.md$/, "");

/** The relative address of `to` in a note at `from`, both paths from the top of the vault. */
export function relativePath(from, to) {
  const here = from.split("/").slice(0, -1), there = to.split("/");
  let same = 0;
  while (same < here.length && same < there.length - 1 && here[same] === there[same]) same++;
  const path = [...here.slice(same).map(() => ".."), ...there.slice(same)].join("/");
  return /^[^/]*:/.test(path) ? `./${path}` : path; // "a: b.md" would read as a web address
}

// A wikilink, a Markdown link's address (also a picture's), one of `[name]: address`, or an HTML one.
const LINKS = new RegExp([
  /\[\[(?<inner>[^[\]]+)\]\]/,
  /\]\(\s*(?:<(?<angled>[^>]+)>|(?<plain>(?:[^()\s]|\([^()\s]*\))+))/,
  /^ {0,3}(?:> ?)*\[(?!\^)[^\]]+\]:\s*(?:<(?<angledRef>[^>]+)>|(?<plainRef>[^\s<]\S*))(?=\s*$|\s+["'(])/,
  /\s(?:src|href)=(?<quote>["'])(?<html>.*?)\k<quote>/,
].map((r) => r.source).join("|"), "gi");

/** The code spans of a line, as [start, end] pairs. */
function codeSpans(line) {
  const runs = [...line.matchAll(/`+/g)], ends = new Map(), spans = [];
  for (const r of runs) (ends.get(r[0].length) ?? ends.set(r[0].length, []).get(r[0].length)).push(r.index);
  let at = 0;
  for (const r of runs) {
    if (r.index < at || line[r.index - 1] === "\\") continue;
    const same = ends.get(r[0].length);
    while (same.length && same[0] <= r.index) same.shift();
    if (same.length) spans.push([r.index, at = same[0] + r[0].length]);
  }
  return spans;
}

/**
 * What the notes' texts become when the note `from` moves to `to`. `before` and `after` are the vault's `LinkIndex`
 * without and with the move. Returns `(text, path) => { text, links }` for the text of the note that is at `path` now,
 * with how many links changed; a note with none keeps its text exactly. Links in code are left. `folder` is the vault's
 * folder in its repo, for links that lead out of it. Throws when a wikilink can't hold the new path.
 */
export function linkMover({ from, to, before, after, folder = "" }) {
  const top = folder.replace(/^\/+|\/+$/g, "") + "/";
  const movedTo = (path) => (path === from ? to : path);
  const name = stemOf(from);

  /** A wikilink's target (without heading and alias), or null when it can stay. */
  const wikiTarget = (target, path, front) => {
    // Another note's link can only change its meaning when it has the moved note's name.
    if (!target || (path !== from && stemOf(target) !== name)) return null;
    const page = before.resolve(target, path);
    if (!page) return null;
    const now = movedTo(page), at = movedTo(path);
    if (after.resolve(target, at) === now) return null;
    // A name of a page that only one device has stays as it's written: no private folder's name goes into a shared note.
    if (page !== from && localOnlyRoot(now) && localOnlyRoot(now) !== localOnlyRoot(at)) return null;
    // In a property, a quote would end the text around the link.
    if (front && /["'\\]/.test(now)) throw new Error(`A link in a note's properties can't hold the path ${now}: it has a quote or \\ in it.`);
    if (/[[\]|#^]/.test(now) || HIDDEN_CHARS.test(now)) throw new Error(`A link can't hold the path ${now}: it has one of [ ] | # ^ or an invisible character in it.`);
    const short = now.replace(/\.md$/i, "");
    return after.resolve(short, at) === now ? short : now;
  };

  const wikilink = (inner, path, front) => {
    const end = inner.search(/[|#]/), left = end < 0 ? inner : inner.slice(0, end), rest = end < 0 ? "" : inner.slice(end);
    const target = left.replace(/\\$/, "").trim();
    const next = wikiTarget(target, path, front);
    if (next === null) return null;
    const slash = left.endsWith("\\") ? "\\" : ""; // `[[Page\|alias]]` in a table
    return { next: next + slash + rest, plain: !rest && !front && !target.includes("/") ? target : "" };
  };

  const decoded = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

  /** A relative address, or null when it can stay. `known`: only to a file the vault has. */
  const address = (href, path, angled, known) => {
    const raw = href.trim(), at = movedTo(path);
    if (/^(?:#|\/\/|[a-z][a-z\d+.-]*:)/i.test(raw)) return null;
    const [, old, rest] = /^([^#?]*)(.*)$/.exec(raw), rel = decoded(old);
    if (!old) return null; // the note itself
    const beside = joinPath(path, rel);
    // A picture the app finds elsewhere by its name or its path from the top, not beside the note.
    const picture = path === from && (isImagePath(rel) || isMediaPath(rel)) && !(beside && before.has(beside));
    const page = picture && pictureTarget(before, rel, path);
    let next;
    if (page || (picture && beside)) {
      if (!page || pictureTarget(after, rel, at) === movedTo(page)) return null;
      next = relativePath(at, movedTo(page));
    } else if (beside) {
      if ((path !== from && beside !== from) || (known && !before.has(beside))) return null;
      const now = movedTo(beside);
      if (joinPath(at, rel) === now) return null;
      next = old.startsWith("/") ? `/${now}` : relativePath(at, now);
    } else {
      // Out of the vault's folder, to another file of its repo.
      const out = path === from && !known && top !== "/" ? joinPath(top + path, rel) : null;
      if (!out || joinPath(top + at, rel) === out) return null;
      next = relativePath(top + at, out);
    }
    const encoded = angled && !/[<>#?%]/.test(next) ? next : encodeURI(next).replace(/[()#?'<>]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    return encoded + (old.endsWith("/") ? "/" : "") + rest;
  };

  return (text, path) => {
    let links = 0;
    const line = (src, front) => {
      const code = front || !src.includes("`") ? [] : codeSpans(src);
      let span = 0;
      return src.replace(LINKS, (all, ...args) => {
        const g = args.at(-1), offset = args.at(-3);
        while (span < code.length && code[span][1] <= offset) span++;
        if (span < code.length && code[span][0] <= offset) return all;
        if (g.inner !== undefined) {
          const made = wikilink(g.inner, path, front);
          if (!made) return all;
          links++;
          // It shows its page's name as before, not the folder it's in now. An embed has no text, and a bare `|` would split a table's cell.
          const alias = made.plain && src[offset - 1] !== "!" ? (src.replace(/\[\[[^[\]]*\]\]/g, "").includes("|") ? "\\|" : "|") + made.plain : "";
          return `[[${made.next}${alias}]]`;
        }
        if (front) return all;
        const angled = g.angled ?? g.angledRef, plain = g.plain ?? g.plainRef, href = angled ?? plain ?? g.html;
        const next = address(href, path, angled !== undefined, (g.angledRef ?? g.plainRef) !== undefined);
        if (next === null) return all;
        links++;
        const end = all.length - (plain === undefined ? 1 : 0);
        return all.slice(0, end - href.length) + next + all.slice(end);
      });
    };

    const seen = withMovedKeys(text, from, to);
    // Lines at even places, what ended them at odd ones: a file keeps its own line endings.
    const parts = seen.split(/(\r\n?|\n)/);
    const lf = toLf(seen), fm = splitFrontMatter(lf);
    const first = fm ? lf.slice(0, fm.length).split("\n").length - 1 : 0;
    const change = (n, front = false) => { parts[n * 2] = line(parts[n * 2], front); };
    for (let n = 1; n < first; n++) change(n, true);
    let fence = ""; // a code block inside a quote or a callout
    for (const { line: n } of proseLines(prepareForPreview(lf).source.split("\n"))) {
      if (n < first) continue;
      const [, mark = "", info] = /^\s*(?:>\s?)+\s*(?:(?:[-*+]|\d+[.)])\s+)*(?:(`{3,}(?!.*`)|~{3,})(.*))?$/.exec(parts[n * 2]) ?? [];
      if (fence && !/^\s*>/.test(parts[n * 2])) fence = "";
      if (fence) { if (mark.startsWith(fence) && !info.trim()) fence = ""; continue; }
      if (mark) { fence = mark; continue; }
      change(n);
    }
    // The items of a new-tasks box are text with links, though the box is a fence.
    for (const b of fencedBlocks(lf, { sections: true })) if (b.language === "new-tasks") for (let n = b.start + 1; n < b.close; n++) change(n);
    return { text: parts.join(""), links };
  };
}

/** An inbox's lists of what was seen name notes by their path: they follow the note, so nothing seen comes back as new. */
function withMovedKeys(text, from, to) {
  if (!text.includes(from) || !splitFrontMatter(text)) return text;
  const props = noteProps(text), json = `[${JSON.stringify(from)},`;
  const entries = [];
  for (const key of [SEEN_MENTIONS, AGENT_HANDLED, SEEN_ASSIGNMENTS, SEEN_RESOLVED]) {
    const list = Array.isArray(props[key]) ? props[key].map(String) : typeof props[key] === "string" ? [props[key]] : [];
    const moved = list.map((k) => (k.startsWith(`${from}#`) ? to + k.slice(from.length) : k.startsWith(json) ? `[${JSON.stringify(to)},${k.slice(json.length)}` : k));
    if (moved.some((k, i) => k !== list[i])) entries.push([key, moved]);
  }
  const out = entries.length ? setProps(text, entries) : null;
  return out === null ? text : text.includes("\r\n") ? out.replace(/\n/g, "\r\n") : out;
}
