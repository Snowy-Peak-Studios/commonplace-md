// Vault rules: wikilinks, link resolution, front matter, the generated navigation box and note templates.
// No DOM and no network here, so tests can run it in Node.
import { isPaused, isPausedStatus, epicPaused } from "./task-pause.js";

const FRONT_MATTER = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
const NAV_START = /^%% nav:.*%%[ \t]*$/m;
const NAV_END = /^%% \/nav %%[ \t]*$/m;
const IMAGE = /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i;

export const toLf = (text) => text.replace(/\r\n?/g, "\n");
/** Whether two texts differ in no more than their line endings. */
export const sameText = (a, b) => a === b || toLf(a) === toLf(b);
export const isImagePath = (path) => IMAGE.test(path);
const IMAGE_TYPES = new Map([
  ["image/png", "png"], ["image/jpeg", "jpg"], ["image/gif", "gif"], ["image/webp", "webp"],
  ["image/svg+xml", "svg"], ["image/bmp", "bmp"], ["image/avif", "avif"],
]);
export const IMAGE_ACCEPT = [...IMAGE_TYPES.keys(), ...[...IMAGE_TYPES.values(), "jpeg"].map((ext) => "." + ext)].join(",");
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Audio and video the app plays inside a note. GitHub sends a file's bytes untyped, so the name gives the type.
const MEDIA_TYPES = new Map([
  ["mp3", "audio/mpeg"], ["m4a", "audio/mp4"], ["aac", "audio/aac"], ["wav", "audio/wav"], ["ogg", "audio/ogg"],
  ["oga", "audio/ogg"], ["opus", "audio/ogg"], ["flac", "audio/flac"], ["weba", "audio/webm"],
  ["mp4", "video/mp4"], ["m4v", "video/mp4"], ["webm", "video/webm"], ["ogv", "video/ogg"], ["mov", "video/quicktime"],
]);
// A file picked or dropped without a name ending: its type gives one.
const MEDIA_EXTENSIONS = new Map([
  ["audio/mpeg", "mp3"], ["audio/mp3", "mp3"], ["audio/mp4", "m4a"], ["audio/x-m4a", "m4a"], ["audio/aac", "aac"],
  ["audio/wav", "wav"], ["audio/x-wav", "wav"], ["audio/wave", "wav"], ["audio/ogg", "ogg"], ["audio/flac", "flac"],
  ["audio/x-flac", "flac"], ["audio/webm", "weba"], ["video/mp4", "mp4"], ["video/webm", "webm"], ["video/ogg", "ogv"],
  ["video/quicktime", "mov"],
]);
const extensionOf = (path) => (/\.([a-z0-9]+)$/i.exec(path)?.[1] || "").toLowerCase();
/** The MIME type of an audio or video file by its name (`audio/mpeg`), or "" for any other file. */
export const mediaType = (path) => MEDIA_TYPES.get(extensionOf(path)) || "";
/** "audio", "video" or "". */
export const mediaKind = (path) => mediaType(path).split("/")[0];
export const isMediaPath = (path) => !!mediaType(path);
/** A picked, pasted or dropped File the app can keep as audio or video. */
export const isMediaFile = (file) => isMediaPath(file.name || "") || MEDIA_EXTENSIONS.has(file.type);
export const MEDIA_ACCEPT = ["audio/*", "video/*", ...[...MEDIA_TYPES.keys()].map((ext) => "." + ext)].join(",");
const MAX_MEDIA_BYTES = 25 * 1024 * 1024;
/** A picked, pasted or dropped PDF: kept as it is, with a link to it. */
export const isPdfFile = ({ name = "", type = "" }) => (/^application\/(x-)?pdf$/.test(type) ? !isImagePath(name) && !isMediaPath(name)
  : /\.pdf$/i.test(name) && (!type || type === "application/octet-stream"));
export const PDF_ACCEPT = "application/pdf,.pdf";

/** Pick a safe, vault-wide unique basename so the inserted wikilink resolves from any note. */
export function imageAttachment(file, notePath, settings, paths, now = new Date(), key = crypto.randomUUID()) {
  const extension = IMAGE_TYPES.get(file.type) ?? ((!file.type || file.type === "application/octet-stream")
    && isImagePath(file.name) ? file.name.split(".").at(-1).toLowerCase() : "");
  if (!extension) throw new Error("Choose a PNG, JPEG, GIF, WebP, SVG, BMP or AVIF image.");
  if (!file.size) throw new Error("This image is empty.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("This image is over 10 MiB. Resize it before adding it.");
  const { name, path } = attachmentName(file.name, extension, "image", notePath, settings, paths, now, key);
  return { name, path, link: `![[${name}]]` };
}

/** An audio or video file, named like an image and embedded the same way: `![[name.mp3]]` shows a player. */
export function mediaAttachment(file, notePath, settings, paths, now = new Date(), key = crypto.randomUUID()) {
  const extension = isMediaPath(file.name) ? extensionOf(file.name) : MEDIA_EXTENSIONS.get(file.type) || "";
  if (!extension) throw new Error("Choose an audio or video file: MP3, M4A, WAV, OGG, FLAC, MP4, WebM or MOV.");
  if (!file.size) throw new Error("This file is empty.");
  if (file.size > MAX_MEDIA_BYTES) throw new Error("This file is over 25 MiB. Choose a shorter or smaller recording.");
  const { name, path } = attachmentName(file.name, extension, "media", notePath, settings, paths, now, key);
  return { name, path, link: `![[${name}]]` };
}

/** A safe name in the Attachments folder (or the note's), unique in the whole vault. */
function attachmentName(fileName, extension, fallback, notePath, settings, paths, now, key) {
  const directory = plainFolder(settings) || notePath.split("/").slice(0, -1).join("/");
  if (directory && directory.split("/").some((part) => !part || part.startsWith(".") || part.includes("\\") || /[<>:"|?*\x00-\x1f]/.test(part)
    || /[. ]$/.test(part))) throw new Error("Choose a valid Attachments folder in Settings.");
  const dot = fileName.lastIndexOf(".");
  // Accents are dropped (Hören: Horen), not turned into dashes.
  const stem = (dot > 0 ? fileName.slice(0, dot) : fileName).normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "").slice(0, 60) || fallback;
  const date = now.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const base = `${stem}-${date}-${key.slice(0, 8)}`;
  const used = new Set([...paths].map((path) => path.split("/").at(-1).toLowerCase()));
  let name = `${base}.${extension}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}-${n}.${extension}`;
  return { name, path: directory ? `${directory}/${name}` : name };
}

/** A capture accepts images and other files, with a stable vault-wide name that survives moving its item. */
export function captureAttachment(file, notePath, settings, paths, now = new Date(), key = crypto.randomUUID()) {
  if (IMAGE_TYPES.has(file.type) || ((!file.type || file.type === "application/octet-stream") && isImagePath(file.name))) {
    return imageAttachment(file, notePath, settings, paths, now, key);
  }
  if (isMediaFile(file) && file.size <= MAX_MEDIA_BYTES) return mediaAttachment(file, notePath, settings, paths, now, key);
  if (!file.size) throw new Error("This file is empty.");
  const pdf = isPdfFile(file);
  if (file.size > (pdf ? MAX_MEDIA_BYTES : MAX_IMAGE_BYTES)) throw new Error(`This ${pdf ? "PDF is over 25" : "file is over 10"} MiB. Choose a smaller file.`);
  const extension = pdf ? "pdf" : /\.([a-z0-9]{1,16})$/i.exec(file.name)?.[1].toLowerCase() || "bin";
  // Reuse the folder and safe-name rules, comparing the final extension for collision detection.
  const converted = [...paths].map((path) => path.toLowerCase().endsWith("." + extension) ? path.slice(0, -extension.length) + "png" : path);
  const stem = file.name.replace(/\.[^.]*$/, "") || "file";
  const base = imageAttachment({ name: stem + ".png", type: "image/png", size: 1 }, notePath, settings, converted, now, key);
  const name = base.name.replace(/\.png$/, "." + extension);
  const path = base.path.replace(/\.png$/, "." + extension);
  // Nothing in the name may end the link, start a hidden comment (%%) or turn the text around.
  const label = (file.name || name).replace(/[\[\]|\p{Cc}\p{Cf}]|%(?=%)/gu, " ").trim() || name;
  return { name, path, link: `[[${name}|${label}]]` };
}

/** Append an attachment to the line containing the cursor, keeping every other capture item intact. */
export function captureAttachmentText(text, at, link) {
  text = toLf(text);
  at = Math.max(0, Math.min(text.length, Number.isFinite(at) ? at : text.length));
  const next = text.indexOf("\n", at);
  const end = next < 0 ? text.length : next;
  const start = text.lastIndexOf("\n", at - 1) + 1;
  const insert = (text.slice(start, end).trim() ? " " : "") + link;
  return { text: text.slice(0, end) + insert + text.slice(end), cursor: end + insert.length };
}

const blankOut = (s) => s.replace(/[^\n]/g, "");

/** Splits `[[target#heading|alias]]` (the part inside the brackets). */
export function parseWikilink(inner) {
  const bar = inner.indexOf("|");
  let left = bar >= 0 ? inner.slice(0, bar) : inner;
  const alias = bar >= 0 ? inner.slice(bar + 1).trim() : "";
  left = left.replace(/\\$/, ""); // `[[Page\|alias]]` inside a table
  const hash = left.indexOf("#");
  const target = (hash >= 0 ? left.slice(0, hash) : left).trim();
  const heading = hash >= 0 ? left.slice(hash + 1).trim() : "";
  return { target, heading: heading || null, alias: alias || null };
}

/** Finds the generated navigation box: from the `%% nav: ... %%` line to the end of the `%% /nav %%` line. */
export function findNavBlock(text) {
  const from = text.search(NAV_START);
  if (from < 0) return null;
  const rest = text.slice(from);
  const endLine = rest.search(NAV_END);
  if (endLine < 0) return null;
  const lineEnd = text.indexOf("\n", from + endLine);
  return { from, to: lineEnd < 0 ? text.length : lineEnd };
}

/** The YAML front matter, if the note starts with one. */
export function splitFrontMatter(text) {
  const m = FRONT_MATTER.exec(toLf(text));
  return m ? { raw: m[1], length: m[0].length } : null;
}

/** The width of the spaces and tabs a line starts with. */
function indentOf(line) {
  let width = 0;
  for (const c of line) {
    if (c === " ") width++;
    else if (c === "\t") width += 4 - (width % 4);
    else break;
  }
  return width;
}

/** The quote marks a line starts with (`> > `), at most `most` of them. */
function quoteMarks(line, most = Infinity) {
  let length = 0, depth = 0;
  for (let mark; depth < most && (mark = /^ {0,3}>[ \t]?/.exec(line.slice(length))); depth++) length += mark[0].length;
  return { length, depth };
}

const LIST_ITEM = /^[ \t]*(?:[-*+]|\d{1,9}[.)])(?:[ \t]+|$)/;
const FENCE = /^[ \t]*(`{3,}|~{3,})(.*)$/;
const HEADING = /^[ \t]*#{1,6}(?:[ \t]|$)/;
const RULE = /^[ \t]*(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const UNDERLINE = /^[ \t]*(?:=+|-+)[ \t]*$/; // makes the line above a heading
const CALLOUT_TITLE = /^[ \t]*\[![\w-]+\]/;
const TABLE_RULE = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/; // the line under a table's head, trimmed
const MAX_NESTING = 100; // as deep as markdown-it goes
// Where a paragraph stops, so a code span does too: an empty line, a fence, a heading, a list item or a rule (or a quote).
const PARAGRAPH_END = /\n(?=[ \t>]*(?:\n|$|`{3}|~{3}|#{1,6}[ \t]|[-*+][ \t]|\d{1,9}[.)][ \t]|(?:=+|-+)[ \t]*(?:\n|$)|(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})(?:\n|$)))/g;
const QUOTE_START = /\n(?= {0,3}>)/;

/**
 * Empties the `%% comments %%` and keeps the line breaks. Code is left as written: fenced (a Mermaid diagram too,
 * also in a quote or a list), indented, and between backticks. Note sections and the blocks `isBlock(language)`
 * knows aren't code, so comments in them go. Whichever starts first wins: a comment may hold a fence.
 */
function hideComments(src, isBlock) {
  if (!src.includes("%%")) return src;
  let out = "", at = 0, quotes = 0, blank = true, indented = false;
  let lists = []; // where the text of each open list item starts
  let block = ""; // the fence of the section or block we are in
  const lineEnd = (from) => { const end = src.indexOf("\n", from); return end < 0 ? src.length : end; };
  let bare = true; // the line has no text left so far
  const copyTo = (to) => { const text = src.slice(at, to); if (bare && text.trim()) bare = false; out += text; at = to; };

  const closes = (fence, marker) => marker && fence && fence[1][0] === marker[0] && fence[1].length >= marker.length && !fence[2].trim();

  // The end of the fenced code that starts on the line at `at`: past its closing fence, or where what it's in ends.
  const codeEnd = (marker, inner) => {
    let end = lineEnd(at);
    while (end < src.length) {
      const next = lineEnd(end + 1), line = src.slice(end + 1, next), { length, depth } = quoteMarks(line, quotes);
      const rest = line.slice(length), fence = FENCE.exec(rest);
      if (depth < quotes || (rest.trim() && indentOf(rest) < inner) || closes(fence, block)) return end;
      end = next;
      if (closes(fence, marker) && indentOf(rest) - inner < 4) return end;
    }
    return end;
  };

  let single = false, table = false, stop = 0; // a code span stays in this line, which ends at `stop`; in this table cell

  // A line that starts outside code and comments. True when all of it was code or a fence.
  const startLine = () => {
    const end = lineEnd(at), line = src.slice(at, end), { length, depth } = quoteMarks(line);
    let rest = line.slice(length);
    const open = !blank && !indented && depth >= quotes; // a paragraph this line can go on with
    if (depth !== quotes) { if (depth > quotes) blank = true; quotes = depth; lists = []; indented = single = table = false; }
    if (!rest.trim()) { blank = true; single = table = false; return false; }
    let indent = indentOf(rest);
    const fence = FENCE.exec(rest);
    if (closes(fence, block)) {
      block = ""; lists = []; blank = true; indented = single = table = false;
      copyTo(end);
      return true;
    }
    const rule = RULE.test(rest), starts = fence || rule || LIST_ITEM.test(rest) || HEADING.test(rest);
    if (starts) single = table = false;
    if (blank || starts) while (lists.length && lists.at(-1) > indent) lists.pop();
    let inner = lists.at(-1) ?? 0;
    if (indent - inner >= 4 && (blank || indented)) { blank = false; indented = true; copyTo(end); return true; }
    if (rule || (open && !blank && UNDERLINE.test(rest))) { blank = true; indented = single = table = false; return false; }
    blank = indented = false;
    // The list items this line starts ("- 1. text"), up to its text.
    for (let item; lists.length < MAX_NESTING && indent - inner < 4 && (item = LIST_ITEM.exec(rest)); ) {
      rest = " ".repeat(indentOf(item[0].replace(/\S/g, " "))) + rest.slice(item[0].length);
      indent = indentOf(rest);
      lists.push(inner = indent);
    }
    const [, marker, info] = FENCE.exec(rest) ?? [];
    if (!marker || indent - inner >= 4 || (marker[0] === "`" && info.includes("`"))) {
      blank = HEADING.test(rest); // no paragraph is open after a heading
      if (!table && rest.includes("|")) {
        const below = src.slice(end + 1, lineEnd(end + 1)), columns = below.slice(quoteMarks(below, quotes).length);
        table = columns.includes("|") && TABLE_RULE.test(columns.trim());
      }
      single = blank || table || (quotes > 0 && CALLOUT_TITLE.test(rest));
      stop = end;
      return false;
    }
    const language = fenceLanguage(info);
    if (!block && (isBlock(language) || (!quotes && !lists.length && Object.hasOwn(NOTE_SECTIONS, language)))) {
      block = marker; lists = []; blank = true;
      copyTo(end);
    } else {
      copyTo(codeEnd(marker, inner));
      blank = true;
    }
    return true;
  };

  // The code span that opens with `ticks` at `at`: where it ends, or -1. The paragraph is read once for all of them.
  let paragraph = "", from = 0, unmatched = new Set();
  const spanEnd = (ticks) => {
    if (at >= from + paragraph.length) {
      const next = table ? /(?<!\\)\|/g : PARAGRAPH_END;
      next.lastIndex = from = at;
      const end = single && !table ? stop : next.exec(src)?.index ?? src.length;
      paragraph = src.slice(at, single ? Math.min(end, stop) : end);
      if (!quotes) paragraph = paragraph.split(QUOTE_START, 1)[0];
      unmatched = new Set();
    }
    if (unmatched.has(ticks.length)) return -1;
    const runs = /`+/g;
    runs.lastIndex = at - from + ticks.length;
    for (let run; (run = runs.exec(paragraph)); ) if (run[0].length === ticks.length) return from + runs.lastIndex;
    unmatched.add(ticks.length);
    return -1;
  };

  const special = /[\n\\]|`+|%%/g;
  let fresh = true;
  while (at < src.length) {
    if (fresh) { fresh = false; if (startLine()) continue; }
    special.lastIndex = at;
    const found = special.exec(src);
    copyTo(found?.index ?? src.length);
    if (!found) break;
    if (found[0] === "\n") {
      if (bare) blank = true; // only a comment was there
      copyTo(at + 1);
      fresh = bare = true;
    } else if (found[0] === "\\") {
      copyTo(at + (src[at + 1] === "`" ? 2 : 1));
    } else if (found[0][0] === "`") {
      const end = spanEnd(found[0]);
      copyTo(end < 0 ? at + found[0].length : end);
    } else {
      const end = src.indexOf("%%", at + 2);
      if (end < 0) { copyTo(src.length); break; }
      const hidden = blankOut(src.slice(at, end + 2));
      if (hidden) single = table = false; // it went over a line break
      out += hidden;
      at = end + 2;
    }
  }
  return out;
}

/**
 * Turns a note into what the Markdown renderer shows. Every line keeps its line number, so a
 * rendered checkbox can point back at its source line: the front matter and comments become
 * empty lines, and the navigation box becomes a collapsed `[!nav]` callout. `isBlock(language)` tells which
 * fences the app draws itself (src/blocks/): they aren't code, so comments in them are hidden too.
 */
export function prepareForPreview(text, isBlock = () => false) {
  let src = toLf(text);
  const fm = FRONT_MATTER.exec(src);
  if (fm) src = blankOut(fm[0]) + src.slice(fm[0].length);
  const lines = src.split("\n");
  src = hideComments(src, isBlock);
  if (NAV_START.test(lines.join("\n"))) {
    // The box's first and last line are comments; ones that are still there are an example in code.
    const kept = src.split("\n");
    const from = lines.findIndex((l, i) => NAV_START.test(l) && kept[i] !== l);
    const to = from < 0 ? -1 : lines.findIndex((l, i) => i > from && NAV_END.test(l) && kept[i] !== l);
    if (to > 0) {
      const box = lines.slice(from, to + 1);
      box[0] = box[box.length - 1] = "";
      const first = box.findIndex((l) => /^> \[!/.test(l));
      if (first >= 0) box[first] = box[first].replace(/^> \[![\w-]+\][+-]?/, "> [!nav]-");
      src = hideComments([...lines.slice(0, from), ...box, ...lines.slice(to + 1)].join("\n"), isBlock);
    }
  }
  return { source: src, frontMatter: fm ? fm[1] : null };
}

export const NOTE_SECTIONS = Object.freeze({
  description: "Description",
  "acceptance-criteria": "Acceptance Criteria",
  review: "Review",
  comments: "Comments",
  "work-history": "Work History",
  "task-history": "Task history",
});

export const fenceLanguage = (info) => info.trim().split(/\s+/, 1)[0].toLowerCase();

/**
 * Actual fences with zero-based lines in the complete LF-normalized note. Frontmatter and code
 * examples are opaque. An unclosed block ends at lines.length. With sections enabled, named prose
 * sections are also traversed, so blocks inside them retain their original positions.
 */
export function fencedBlocks(text, { sections = false } = {}) {
  const src = toLf(String(text ?? "")), lines = src.split("\n");
  const fm = splitFrontMatter(src);
  const first = fm ? src.slice(0, fm.length).split("\n").length - 1 : 0;
  const blocks = [];
  let open = null, section = null;
  const finish = (block, close, closed) => blocks.push({
    language: fenceLanguage(block.info), info: block.info.trim(), start: block.start,
    close, closed, body: lines.slice(block.start + 1, close).join("\n"), section: block.section,
  });
  for (let i = first; i < lines.length; i++) {
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    const closes = (block) => mark && mark[1][0] === block.marker[0]
      && mark[1].length >= block.marker.length && !mark[2].trim();
    if (open) {
      if (closes(open)) { finish(open, i, true); open = null; }
    } else if (section && closes(section)) {
      finish(section, i, true); section = null;
    } else if (mark && !(mark[1][0] === "`" && mark[2].includes("`"))) {
      const block = { marker: mark[1], info: mark[2], start: i, section: section ? fenceLanguage(section.info) : "" };
      if (sections && !section && Object.hasOwn(NOTE_SECTIONS, fenceLanguage(mark[2]))) section = block;
      else open = block;
    }
  }
  if (open) finish(open, lines.length, false);
  if (section) finish(section, lines.length, false);
  return blocks.sort((a, b) => a.start - b.start);
}

/** Markdown prose and section boundaries, with their original line numbers. Code fences keep their contents out. */
export function* proseLines(lines) {
  let section = "", sectionFence = "", codeFence = "";
  for (const [line, text] of lines.entries()) {
    const match = /^([ \t]*)(`{3,}|~{3,})(.*)$/.exec(text);
    const standalone = match && /^ {0,3}$/.test(match[1]);
    const marker = match?.[2] ?? "";
    const info = match?.[3].trim() ?? "";
    const closes = (fence) => fence && marker[0] === fence[0] && marker.length >= fence.length && !info;
    if (standalone && closes(sectionFence)) {
      section = sectionFence = codeFence = "";
      yield { line, text: "", section, boundary: true };
    } else if (codeFence) {
      if (closes(codeFence)) codeFence = "";
    } else if (marker && (marker[0] === "~" || !info.includes("`"))) {
      const name = fenceLanguage(info);
      if (!section && standalone && Object.hasOwn(NOTE_SECTIONS, name)) {
        section = name;
        sectionFence = marker;
        yield { line, text: "", section, boundary: true };
      } else {
        codeFence = marker;
      }
    } else {
      yield { line, text, section };
    }
  }
}

/** An embed belongs in the note body when the editor's cursor starts in its properties. */
export function imageInsertion(text, at, link) {
  const front = splitFrontMatter(text);
  if (!front || at > front.length) {
    const heading = (at === 0 || text[at - 1] === "\n") && /^#{1,6}[ \t]/.test(text.slice(at));
    return { at, insert: heading ? link + "\n\n" : link };
  }
  const newline = text[front.length - 1] === "\n" ? "" : "\n";
  return { at: front.length, insert: `${newline}${link}\n` };
}

/** Every `[[link]]` and `![[embed]]` outside code, as written. */
export function findWikilinks(text) {
  const lines = prepareForPreview(text).source.split("\n");
  const src = [...proseLines(lines)].map((line) => line.text).join("\n").replace(/`[^`\n]*`/g, "");
  const out = [];
  for (const m of src.matchAll(/(!?)\[\[([^\]\n]+)\]\]/g)) out.push({ embed: m[1] === "!", raw: m[0], ...parseWikilink(m[2]) });
  return out;
}

/** Finds pages: a bare name matches a file name anywhere in the vault. */
export class LinkIndex {
  constructor(paths) {
    this.paths = paths;
    this.exact = new Map();
    this.byName = new Map();
    this.byStem = new Map();
    const add = (map, key, p) => (map.get(key) || map.set(key, []).get(key)).push(p);
    for (const p of paths) {
      const lower = p.toLowerCase();
      this.exact.set(lower, p);
      const name = lower.slice(lower.lastIndexOf("/") + 1);
      add(this.byName, name, p);
      if (name.endsWith(".md")) add(this.byStem, name.slice(0, -3), p);
    }
  }

  has(path) {
    return this.exact.has(path.toLowerCase());
  }

  /** The path a link target leads to, or null. An empty target is the page itself. */
  resolve(target, fromPath = "") {
    const t = target.trim().replace(/^\/+/, "").toLowerCase();
    if (!t) return fromPath || null;
    const direct = this.exact.get(t) || this.exact.get(t + ".md");
    if (direct) return direct;
    if (t.includes("/")) {
      return pick(this.paths.filter((p) => {
        const l = p.toLowerCase();
        return l.endsWith("/" + t) || l.endsWith("/" + t + ".md");
      }), fromPath);
    }
    return pick(this.byStem.get(t) || this.byName.get(t) || [], fromPath);
  }
}

const dirOf = (p) => p.slice(0, p.lastIndexOf("/") + 1);

function pick(candidates, fromPath) {
  if (candidates.length <= 1) return candidates[0] || null;
  const here = dirOf(fromPath);
  const local = candidates.find((p) => dirOf(p) === here);
  if (local) return local;
  return [...candidates].sort((a, b) => a.split("/").length - b.split("/").length || a.length - b.length)[0];
}

/** Control and invisible characters: a name with one looks like another name. */
export const HIDDEN_CHARS = /[\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/u;
const FORBIDDEN_TITLE = /[*"\\/<>:|?#^[\]]/;

/** Why a title can't be a note's file name (or a folder's name), or null when it can. */
export function titleProblem(title, what = "title") {
  if (!title.trim()) return `The ${what} is empty.`;
  if (FORBIDDEN_TITLE.test(title)) return `A ${what} can't contain * " \\ / < > : | ? # ^ [ ]`;
  if (title.startsWith(".")) return `A ${what} can't start with a dot.`;
  return null;
}

/** Every folder that has a file in it, at any depth, by name; the top level isn't one. */
export function foldersOf(paths) {
  const dirs = new Set();
  for (const path of paths) for (let at = path.indexOf("/"); at > 0; at = path.indexOf("/", at + 1)) dirs.add(path.slice(0, at));
  return [...dirs].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
}

/**
 * Why a new folder can't be called `name` inside `parent` ("" is the top level), or null when it can. A folder or a file
 * there with the name in other capitals counts too: Windows and macOS would make them one. `shared` is a vault on
 * GitHub: a `_local_only` folder made there would be sent there, though its notes are meant to stay on one device.
 */
export function folderProblem(name, parent, paths, { shared = false } = {}) {
  const problem = titleProblem(name, "folder name");
  if (problem) return problem;
  if (HIDDEN_CHARS.test(name)) return "A folder name can't contain a tab or an invisible character.";
  if (name.endsWith(".")) return "A folder name can't end with a dot."; // Windows drops it
  // Windows keeps the device names for itself; a vault in a folder leaves node_modules out of its list.
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(name) || /^node_modules$/i.test(name)) return `A folder can't be called ${name}.`;
  const path = (parent ? parent + "/" : "") + name, same = (s) => s.normalize("NFC").toLowerCase(), lower = same(path);
  if (shared && localOnlyRoot(path + "/")) return "Not here: a _local_only folder is for notes that stay on one device, and this vault is on GitHub.";
  const all = [...paths];
  const there = foldersOf(all).find((d) => same(d) === lower);
  if (there) return `The folder ${there} already exists.`;
  const file = all.find((p) => same(p) === lower);
  return file ? `A file called ${file} already exists.` : null;
}

/** How a new Markdown note starts when its repo has no note template. */
export const defaultNote = (title) => `# ${title.trim()}\n\n`;

/**
 * Where a plain Markdown link in a note leads when it's a relative link to another file, as GitHub reads it:
 * `[Add a vault](Add%20a%20vault.md#the-steps)` from `How To/Start.md` is `{ path: "How To/Add a vault.md",
 * address: "the-steps" }`, the address being the one GitHub gives the heading. A leading `/` starts at the top of the vault. A link to a heading on the same page,
 * `[Goals](#goals)`, leads to that page (`#` alone to its top). Null for a web or mail address, an address in the
 * app (`#/...`), or a path that climbs above the top.
 */
export function relativeLink(href, fromPath = "") {
  const raw = String(href ?? "").trim();
  if (!raw || raw.startsWith("#/") || raw.startsWith("//") || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const at = raw.indexOf("#");
  const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const address = at < 0 ? null : decode(raw.slice(at + 1)).trim() || null;
  if (!at) return fromPath ? { path: fromPath, address } : null;
  const path = joinPath(fromPath, decode((at < 0 ? raw : raw.slice(0, at)).split("?")[0]));
  return path ? { path, address } : null;
}

/**
 * A link to one file on GitHub, `https://github.com/owner/repo/blob/main/Notes/A%20page.md#goals`, as
 * { owner, repo, rest: "main/Notes/A page.md", address: "goals", url }, or null for any other address. A branch's name
 * can hold slashes, so where it ends only shows beside a vault (`sharedFile`). A link to lines of a file (`#L10`)
 * is null too: the app shows a page, not its lines.
 */
export function githubFileLink(href) {
  let u;
  try { u = new URL(String(href ?? "").trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || !/^(www\.)?github\.com$/.test(u.host) || u.username || u.password) return null;
  const segs = [];
  for (const seg of u.pathname.split("/").slice(1)) {
    let s;
    try { s = decodeURIComponent(seg); } catch { return null; }
    if (!s || s === "." || s === ".." || s.includes("\\") || HIDDEN_CHARS.test(s)) return null;
    segs.push(s);
  }
  const [owner, repo, kind, ...rest] = segs;
  if (![owner, repo].every((s) => /^[\w.-]+$/.test(s ?? ""))) return null; // GitHub's own names: they're shown on a page
  if ((kind !== "blob" && kind !== "raw") || rest.length < 2 || rest.join("/").split("/").some((s) => !s || s === "." || s === "..")) return null;
  let address = u.hash.slice(1);
  try { address = decodeURIComponent(address); } catch { /* as written */ }
  if (/^L\d+/.test(address)) return null;
  return { owner, repo, rest: rest.join("/"), address: address || null, url: `https://github.com${u.pathname}${u.search}${u.hash}` };
}

/**
 * The vault on this device that has the file of a `githubFileLink`: { repo, path, address }, the path inside the vault.
 * Only one that reads the same repo and branch and whose folder holds the file; `current` first, then the one with the
 * deepest folder. Without one, { why }: "repo" (no vault here reads that repo), "branch" (only on another branch, a
 * version or a commit), "folder" (outside the vault's folder) or "local" (in a folder that stays on a device), with
 * the `repo` that came nearest.
 */
export function sharedFile(link, repos, current = null) {
  const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();
  const mine = repos.filter((r) => !r.local && r.owner && same(r.owner, link.owner) && same(r.repo, link.repo));
  if (!mine.length) return { why: "repo" };
  mine.sort((a, b) => (b === current) - (a === current) || String(b.folder ?? "").length - String(a.folder ?? "").length);
  const onBranch = mine.filter((r) => link.rest.startsWith(`${r.branch || "main"}/`));
  if (!onBranch.length) return { why: "branch", repo: mine[0] };
  for (const repo of onBranch) {
    const full = link.rest.slice((repo.branch || "main").length + 1), folder = String(repo.folder ?? "").replace(/^\/+|\/+$/g, "");
    if (folder && !full.startsWith(folder + "/")) continue;
    const path = folder ? full.slice(folder.length + 1) : full;
    return localOnlyRoot(path) ? { why: "local", repo } : { repo, path, address: link.address };
  }
  return { why: "folder", repo: onBranch[0] };
}

/**
 * The app's address for a file on GitHub, the same on every device: `#/open/github.com/owner/repo/blob/main/A%20page.md`,
 * with `?h=%23goals` for a heading and `q` for what GitHub has after a `?`. It names the repo and not a vault's ID, which can differ between devices.
 */
export function sharedHash(url) {
  const u = new URL(url);
  const more = [["h", u.hash], ["q", u.search]].filter(([, v]) => v.length > 1).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return `#/open/github.com${u.pathname}` + (more.length ? `?${more.join("&")}` : "");
}

/** The GitHub address in such an address of the app: `parts` after `#/open/`, decoded, its heading and its `q`. */
export const sharedUrl = (parts, heading = null, search = null) => `https://${parts.map(encodeURIComponent).join("/")}${search?.startsWith("?") ? search : ""}${heading?.startsWith("#") ? heading : heading ? `#${encodeURIComponent(heading)}` : ""}`;

/** The path a relative `target` in the file at `fromPath` means, `.` and `..` worked out; null above the top, or for the top itself. */
export function joinPath(fromPath, target) {
  const parts = target.startsWith("/") ? [] : String(fromPath).split("/").slice(0, -1);
  for (const seg of target.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg !== "..") parts.push(seg);
    else if (!parts.length) return null;
    else parts.pop();
  }
  return parts.join("/") || null;
}

/** The vault's file a picture's or recording's address in a note means: beside the note, as GitHub reads it, else as a wikilink finds it. */
export function pictureTarget(index, rel, fromPath) {
  const beside = joinPath(fromPath, rel);
  return beside && index.has(beside) ? index.resolve(beside) : index.resolve(rel, fromPath);
}

/** The folder name whose notes stay on this device: Git ignores it, so other people and devices never have them. */
export const LOCAL_ONLY = "_local_only";

/**
 * The local-only folder a path is in (`Drafts/_local_only/`), the first `_local_only` folder on its way, in any
 * case, at any depth. Null for a path outside one.
 */
export function localOnlyRoot(path) {
  const parts = String(path ?? "").replace(/^\/+/, "").split("/");
  const at = parts.slice(0, -1).findIndex((p) => p.toLowerCase() === LOCAL_ONLY);
  return at < 0 ? null : parts.slice(0, at + 1).join("/").toLowerCase() + "/";
}

/** Every plain Markdown link and image, `[text](href)` and `![alt](href)`, outside code, with its address as written. */
export function findMarkdownLinks(text) {
  const lines = prepareForPreview(text).source.split("\n");
  const src = [...proseLines(lines)].map((line) => line.text).join("\n").replace(/`[^`\n]*`/g, "");
  const out = [];
  for (const m of src.matchAll(/(!?)\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|([^)\s]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g)) {
    out.push({ embed: m[1] === "!", raw: m[0], href: m[2] ?? m[3] });
  }
  return out;
}

/**
 * The links in a note at `fromPath` that lead into a local-only folder other than its own: wikilinks, embeds and
 * Markdown links (relative, from the top with `/`, or encoded), also to a file that isn't there, since on another
 * device it never is. `resolve(target, fromPath)` finds a wikilink's page (`LinkIndex.resolve`). A note inside a
 * `_local_only` folder may link anywhere within that same folder. [{ raw, target, embed, line }], `line` from 1.
 */
export function localOnlyLinks(text, fromPath, resolve = () => null) {
  return localOnlyFrom(linkCandidates(text, fromPath), fromPath, resolve);
}

/**
 * A note's links, read once from its text, for `localOnlyFrom`: [{ raw, embed, line, target }] where `target` is a
 * wikilink's target as written, or [{ ..., path }] for a Markdown link's relative path. Kept per file by the app.
 */
export function linkCandidates(text, fromPath) {
  const lines = toLf(String(text ?? "")).split("\n");
  const lineOf = (raw) => lines.findIndex((l) => l.includes(raw)) + 1 || null;
  const out = [];
  for (const l of findWikilinks(text)) if (l.target) out.push({ raw: l.raw, embed: l.embed, line: lineOf(l.raw), target: l.target });
  for (const l of findMarkdownLinks(text)) {
    const rel = l.href.startsWith("#") ? null : relativeLink(l.href, fromPath); // not a link to its own heading
    if (rel) out.push({ raw: l.raw, embed: l.embed, line: lineOf(l.raw), path: rel.path });
  }
  return out;
}

/** The candidates (`linkCandidates`) that lead into a local-only folder other than the note's own: `localOnlyLinks`. */
export function localOnlyFrom(candidates, fromPath, resolve = () => null) {
  const own = localOnlyRoot(fromPath);
  const out = [];
  for (const c of candidates) {
    const target = c.path ?? resolve(c.target, fromPath) ?? c.target.trim().replace(/^\/+/, "");
    const root = localOnlyRoot(target);
    if (root && root !== own && !out.some((o) => o.raw === c.raw)) out.push({ raw: c.raw, target, embed: c.embed, line: c.line });
  }
  return out;
}

/** The blocks a task's page shows its boxes in, and a sprint's: the app adds no box a note doesn't ask for. */
export const TASK_BLOCKS = ["subtasks", "relations", "commits"];
export const SPRINT_BLOCKS = ["sprint"];
/** A task's ```assets block: the files and assets it expects to occupy. Not added to new tasks by itself. */
export const ASSET_BLOCKS = ["assets"];
/** A ```rating block: the note's stars (its `rating` property), on any note that has one. No block, no stars. */
export const RATING_BLOCKS = ["rating"];

/**
 * The assets a task's ```assets block lists, one per line, from the repo's root: `Source/Game/Player.cpp`,
 * `Content/Maps/` (a folder ends with `/`), with an optional note after ` # `. A leading `- ` or `* `, backticks,
 * quotes, `./` and `/` are dropped, `\` becomes `/`, and an empty line or one starting with `#` is skipped. The
 * same path twice (in any case) is listed once. `repo:` and `branch:` lines are options (see `assetOptions`), not
 * paths. [{ path, folder, note }].
 */
export function assetList(src) {
  const out = [], seen = new Set();
  for (const raw of toLf(String(src ?? "")).split("\n")) {
    let line = raw.trim().replace(/^[-*+][ \t]+/, "");
    if (!line || line.startsWith("#") || ASSET_OPTION.test(line)) continue;
    let note = "";
    const at = line.search(/[ \t]#[ \t]/);
    if (at >= 0) { note = line.slice(at).replace(/^[ \t]#[ \t]*/, "").trim(); line = line.slice(0, at).trim(); }
    const path = line.replace(/^[`"']+|[`"']+$/g, "").replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "").replace(/\/{2,}/g, "/");
    if (!path || path === "." || path.split("/").includes("..")) continue;
    const folder = path.endsWith("/");
    const clean = folder ? path.replace(/\/+$/, "") : path;
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push({ path: clean, folder, note });
  }
  return out;
}

const ASSET_OPTION = /^(repo|branch)[ \t]*:/i;

/**
 * An ```assets block's options: `repo: owner/name` when its paths are in another GitHub repo than the vault's (a
 * vault of notes about an app's code, say), and `branch: dev` for that repo's branch (left out: its default one).
 * An odd `repo` is left out. { repo, branch }, each "" when not set.
 */
export function assetOptions(src) {
  const out = { repo: "", branch: "" };
  for (const raw of toLf(String(src ?? "")).split("\n")) {
    const m = raw.trim().replace(/^[-*+][ \t]+/, "").match(/^(repo|branch)[ \t]*:[ \t]*(.*?)[ \t]*$/i);
    if (!m) continue;
    const v = m[2].replace(/^[`"']+|[`"']+$/g, "").trim();
    if (m[1].toLowerCase() === "repo") out.repo = /^[\w.-]+\/[\w.-]+$/.test(v) ? v : "";
    else out.branch = v;
  }
  return out;
}

/** The labels a ```review block's lists start under (any case, a colon after). */
const REVIEW_LABELS = { where: "where", "where to find it": "where", screenshot: "screenshot", screenshots: "screenshot",
  tried: "tried", "what was tried": "tried", changed: "changed", "what changed": "changed", test: "test", "to test": "test", "what to test": "test",
  commit: "commit", commits: "commit", result: "result", results: "result", "test result": "result", "test results": "result", decision: "decision" };

/** The newer lists, whose labels start their line. */
const PROOF = ["commit", "result", "decision"];

/**
 * A task's review summary, from the first ```review block in its text: { where, screenshot, tried, changed, test,
 * commit, result, decision }, each a list of short lines, written for whoever reviews the task. The block says `changed:` and `test:` (or
 * `what changed:`, `to test:`), and may say `where:` (where to find the work), `screenshot:` and `tried:` (what was tried
 * and didn't work), `commit:` (the version that was tested), `result:` (how the test went) and `decision:` (who accepted
 * it), in any order, each followed by `- ` items; a line indented under an item goes on with it, and text
 * after a label is an item too.
 * Null when the task has no such block, so an older task says its summary is missing instead of making one up.
 *
 *     ```review
 *     where: Inbox.md, the For review rows
 *     screenshot: ![[For review rows.png]]
 *     changed:
 *     - The inbox's For review rows show what changed and what to test.
 *     test:
 *     - Open your Inbox: a task in Testing shows both lists.
 *     ```
 */
export function taskReview(text) {
  const block = fencedBlocks(text).find((block) => block.language === "review");
  return block ? reviewLists(block.body) : null;
}

/** The lists of a ```review block's contents (`taskReview`). */
export function reviewLists(src) {
  const out = { where: [], screenshot: [], tried: [], changed: [], test: [], commit: [], result: [], decision: [] };
  let list = null, open = false;
  for (const raw of toLf(src).split("\n")) {
    const label = /^ {0,3}([A-Za-z ]{1,40}?)[ \t]*:[ \t]*(.*)$/.exec(raw);
    const kind = label && REVIEW_LABELS[label[1].trim().toLowerCase()];
    if (kind && !(open && raw[0] === " " && PROOF.includes(kind))) { // a wrapped line may begin with one of these words
      list = out[kind];
      open = !!label[2].trim();
      if (open) list.push(label[2].trim());
      continue;
    }
    if (!list || !raw.trim()) { open = false; continue; }
    const item = /^ {0,3}[-*+][ \t]+(?:\[[ xX]\][ \t]+)?(.*)$/.exec(raw);
    if (item) { open = !!item[1].trim(); if (open) list.push(item[1].trim()); }
    else if (open && /^[ \t]+\S/.test(raw)) list[list.length - 1] += " " + raw.trim();
    else { list.push(raw.trim()); open = true; }
  }
  return out;
}

/** Whether a task has a ```review block that holds no test result. A task without the block isn't asked for one. */
export function lacksResult(text) {
  const review = taskReview(text);
  return !!review && !review.result.length;
}

/** Whether its review has a `result:` line that is still empty: a task finished like that shows it. Older blocks have no such line. */
export function emptyResult(text) {
  const block = fencedBlocks(text).find((b) => b.language === "review");
  return !!block && /^(?:test )?results?[ \t]*:/im.test(block.body) && !reviewLists(block.body).result.length;
}

/** The note's text with `line` in its review's `decision:` line, when that is there and has nothing yet; else as it was. */
export function withDecision(text, line) {
  const src = toLf(String(text ?? "")), block = fencedBlocks(src).find((b) => b.language === "review");
  if (!block || reviewLists(block.body).decision.length) return text;
  const lines = src.split("\n");
  const at = lines.findIndex((l, i) => i > block.start && i < block.close && /^decision[ \t]*:[ \t]*$/i.test(l));
  if (at < 0) return text;
  lines[at] = `${lines[at].trimEnd()} ${line.replace(/\s+/g, " ").trim()}`;
  return lines.join("\n");
}

const PICTURE_LINK = /!?(?:\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]|\[[^\[\]]*\]\((?:<([^>]+)>|((?:[^()\s]|\([^()\s]*\))+))(?:\s[^)]*)?\))/g;

/**
 * The vault's pictures a `screenshot:` item names, as embeds or links in either form: `![[a.png]]`, `[[a.png]]`,
 * `![](a.png)` or `[a](a.png)`, each { path, start, end } with its place in the item. Other links, a picture on the web
 * and words such as *not applicable* are none.
 */
export function reviewPictures(item) {
  return [...item.matchAll(PICTURE_LINK)].map((m) => {
    let path = (m[1] ?? m[2] ?? m[3]).trim();
    if (m[1] === undefined) {
      if (/^([a-z][a-z\d+.-]*:|\/\/)/i.test(path)) return null;
      try { path = decodeURIComponent(path); } catch { /* as it's written */ }
    }
    return isImagePath(path) ? { path, start: m.index, end: m.index + m[0].length } : null;
  }).filter(Boolean);
}

/**
 * A task's planned assets, from the first ```assets block in its text: { repo, branch, items } with `repo` in lower
 * case ("" for the vault's own repo) and `items` from `assetList`. Null when the task has no such block.
 */
export function taskAssets(text) {
  const src = blockContents(text, "assets")[0];
  if (src == null) return null;
  const o = assetOptions(src);
  return { repo: o.repo.toLowerCase(), branch: o.branch, items: assetList(src) };
}

/**
 * Whether a task occupies its assets now: it's in progress, or it's claimed (it has an assignee) and not handed to
 * review, put off or finished. So a task claimed for an agent that hasn't started yet counts, and handing a task to
 * Testing, pausing it (Paused, or the older Waiting), finishing it or unclaiming it releases its assets. "In progress" is the status
 * called In Progress (any case); a setup without one uses its second status (the one after the first, like Doing).
 * Review is Testing, Review or In Review. Epics never occupy.
 */
export function occupies(props, setup = null) {
  const status = String(props?.[fieldProp(setup, "status")] ?? "").trim().toLowerCase();
  if (isEpic({ props }) || isPausedStatus(status)) return false;
  if (status === workingStatus(setup)) return true;
  const claimed = !blank(props?.[fieldProp(setup, "assignee")]);
  return claimed && !/^(testing|review|in review|waiting)$/.test(status) && !isDoneStatus(status, setup);
}

/** The status of a task being worked on, in small letters: In Progress, or the setup's own word for it. */
function workingStatus(setup) {
  const values = (setup?.fields.find((f) => f.key === "status")?.values ?? []).map((v) => String(v).trim().toLowerCase());
  return !values.length || values.includes("in progress") ? "in progress" : values[1] ?? "in progress";
}

/** Whether an agent has this task in progress: its assignee names one, as in `Ann Example (Claude)`. */
export const agentWorks = (props, setup = null) => !isEpic({ props })
  && String(props?.[fieldProp(setup, "status")] ?? "").trim().toLowerCase() === workingStatus(setup)
  && !!splitAssignee(props?.[fieldProp(setup, "assignee")]).agent;

/** Two assets overlap: the same path (in any case, as on Windows), or one is a folder that holds the other. */
export function assetsOverlap(a, b) {
  const x = a.path.toLowerCase(), y = b.path.toLowerCase();
  return x === y || (a.folder && y.startsWith(x + "/")) || (b.folder && x.startsWith(y + "/"));
}

/**
 * The assets occupied now, from tasks [{ path, props, assets }] (`assets` from `taskAssets`): one row per path and
 * repo, the earliest first by path, with every occupying task whose assets overlap it (a folder and a file in it
 * too). `conflict` is true when more than one task is on it. Assets in different repos never overlap.
 * [{ repo, path, folder, tasks, conflict }].
 */
export function occupiedAssets(tasks, setup = null) {
  const rows = new Map();
  const active = tasks.filter((t) => t.assets?.items.length && occupies(t.props, setup));
  for (const t of active) {
    for (const a of t.assets.items) {
      const key = `${t.assets.repo}\n${a.path.toLowerCase()}`;
      if (!rows.has(key)) rows.set(key, { repo: t.assets.repo, path: a.path, folder: a.folder });
    }
  }
  return [...rows.values()].map((r) => {
    const on = active.filter((t) => t.assets.repo === r.repo && t.assets.items.some((a) => assetsOverlap(r, a)));
    return { ...r, tasks: on, conflict: on.length > 1 };
  }).sort((a, b) => a.repo.localeCompare(b.repo) || a.path.localeCompare(b.path, undefined, { sensitivity: "base" }));
}

/**
 * The conflicts for one task (`task`: { path, assets }): each of its assets that another task occupies now, with those
 * tasks. Its own status doesn't count, so a task still To Do is warned before anyone claims it. [{ asset, tasks }].
 */
export function assetConflicts(task, tasks, setup = null) {
  const mine = task?.assets;
  if (!mine?.items.length) return [];
  const others = tasks.filter((t) => t.path !== task.path && t.assets?.repo === mine.repo && occupies(t.props, setup));
  return mine.items
    .map((asset) => ({ asset, tasks: others.filter((t) => t.assets.items.some((b) => assetsOverlap(asset, b))) }))
    .filter((c) => c.tasks.length);
}

/** Whether the note has a fenced block of this name: ```name (or ~~~name) on a line of its own. */
export function hasBlock(text, name) {
  return fencedBlocks(text).some((block) => block.info.toLowerCase() === name.toLowerCase());
}

/** Contents of closed, actual blocks whose whole info string is this name, in source order. */
export function blockContents(text, name) {
  return fencedBlocks(text).filter((block) => block.closed && block.info.toLowerCase() === name.toLowerCase())
    .map((block) => block.body);
}

/**
 * The note with these blocks written in, each an empty fence, under its first `# ` heading (else at the
 * top of its body). A note that already has any of them keeps what it has: it chose its own.
 */
export function withBlocks(text, names) {
  const src = toLf(text);
  if (!names.length || names.some((n) => hasBlock(src, n))) return src;
  const blocks = names.map((n) => `\`\`\`${n}\n\`\`\``).join("\n\n");
  const start = splitFrontMatter(src)?.length ?? 0;
  const head = /^# .*$/m.exec(src.slice(start));
  const at = head ? start + head.index + head[0].length : start;
  const rest = src.slice(at).replace(/^\n+/, "");
  return `${src.slice(0, at)}${head ? "\n\n" : ""}${blocks}\n${rest ? `\n${rest}` : ""}`;
}

/** Blank tasks get the default layout. A custom template keeps its body and any boxes it placed. */
export function withTaskLayout(text) {
  const src = toLf(text);
  const body = src.slice(splitFrontMatter(src)?.length ?? 0).trim();
  if (body && !/^#[ \t]+[^\n]+$/.test(body)) return withBlocks(src, TASK_BLOCKS);
  const order = ["subtasks", "relations", "description", "acceptance-criteria", "comments", "task-history"];
  const blocks = order.map((name) => `\`\`\`${name}\n\`\`\``).join("\n\n");
  return [src.trimEnd(), blocks].filter(Boolean).join("\n\n") + "\n";
}

/** A note template with `{{title}}` and `{{date}}` (YYYY-MM-DD) filled in; any other `{{...}}` stays as written. */
export function fillTemplate(text, { title = "", date = "" } = {}) {
  const values = { title: title.trim(), date };
  return toLf(text).replace(/\{\{\s*(title|date)\s*\}\}/gi, (_, k) => values[k.toLowerCase()]);
}

/**
 * The place under a note's title (its first `# ` heading outside code; without one, the top of its body), and under the
 * navigation box when that comes next: `from` is its first line, `to` the first line after it with text.
 */
function underTitle(text) {
  const lines = text.split("\n"), lineOf = (at) => text.slice(0, at).split("\n").length - 1;
  const top = lineOf(splitFrontMatter(text)?.length ?? 0);
  const code = fencedBlocks(text);
  let from = lines.findIndex((line, i) => i >= top && /^#[ \t]/.test(line) && !code.some((b) => i > b.start && i < b.close)) + 1 || top;
  const nav = findNavBlock(text);
  if (nav && lineOf(nav.from) >= from && lines.slice(from, lineOf(nav.from)).every((line) => !line.trim())) from = lineOf(nav.to) + 1;
  let to = from;
  while (to < lines.length && !lines[to].trim()) to++;
  return { lines, from, to };
}

/**
 * A new note with an empty line under its title to type on. Text that comes next, from a note template, stays a
 * paragraph of its own: there's an empty line on both sides. A block needs only the one line.
 */
export function withWritingRoom(text) {
  if (text && !text.endsWith("\n")) text += "\n"; // also ends properties that are all there is
  const { lines, from, to } = underTitle(text);
  const needed = to === lines.length || /^ {0,3}(`{3,}|~{3,})/.test(lines[to]) ? 1 : from ? 3 : 2;
  lines.splice(to, 0, ...Array(Math.max(0, needed - (to - from))).fill(""));
  return lines.join("\n");
}

/** Where typing starts in a new note: on its empty line under the title, after a blank one when there's room. */
export function writingStart(text) {
  const { lines, from, to } = underTitle(text);
  const line = from + (to - from > (to === lines.length ? 1 : 2) ? 1 : 0);
  return Math.min(text.length, lines.slice(0, line).join("\n").length + (line ? 1 : 0));
}

/** A date as YYYY-MM-DD, in local time. */
export const isoDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The notes that can be someone's inbox: the repo's Inbox page and the `.md` files directly in its
 * inboxes folder (not deeper: `Local/` there holds inboxes kept off GitHub).
 */
export function inboxCandidates(paths, inbox = "", inboxes = "") {
  const folder = inboxes.replace(/^\/+|\/+$/g, "");
  const prefix = folder ? folder + "/" : null;
  return paths.filter((p) => p === inbox || (prefix && p.startsWith(prefix) && p.toLowerCase().endsWith(".md")
    && !p.slice(prefix.length).includes("/")));
}

/** Whether a note is someone's inbox: the repo's Inbox page, or a note directly in its inboxes folder. */
export const isInboxPath = (path, inbox = "", inboxes = "") => inboxCandidates([path], inbox, inboxes).length > 0;

/**
 * The signed-in person's own inbox: the note whose `github` property is their GitHub login (any case),
 * from [{ path, props }]; the repo's Inbox page when none is.
 */
export function ownInboxPath(notes, login, fallback = "") {
  const who = String(login ?? "").trim().toLowerCase();
  if (!who) return fallback;
  const mine = notes.find((n) => String(n.props?.github ?? "").trim().toLowerCase() === who);
  return mine ? mine.path : fallback;
}

// ================================================================
// New tasks: a ```new-tasks block's items, sorted into tasks by agents
// ================================================================

/**
 * A ```new-tasks block's content: its `owner:` line (whose items they are) and its items, one per other
 * non-empty line, without a leading list mark or checkbox (`- `, `* `, `1. `, `- [ ] `). `lines` has each item's
 * line in the content (from 0), so the box can change it.
 */
export function newTasksBlock(src) {
  const out = { owner: "", items: [], lines: [] };
  String(src ?? "").split("\n").forEach((line, n) => {
    const m = line.match(/^\s*owner\s*:\s*(.*?)\s*$/i);
    if (m) { out.owner = m[1].replace(/^["']|["']$/g, "").trim(); return; }
    const item = line.replace(ITEM_MARK, "").trim();
    if (item) { out.items.push(item); out.lines.push(n); }
  });
  return out;
}

/** A new-tasks item's leading list mark and checkbox, if it has them. */
const ITEM_MARK = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/;

/**
 * The note with the ```new-tasks item on line `line` (from 0) changed to `now`, keeping its list mark and
 * checkbox, or taken out when `now` is empty. Nothing changes unless that line still holds the item `was`
 * (the note may have changed since the box was drawn).
 */
export function editNewTask(text, line, was, now) {
  const lines = toLf(text).split("\n");
  if (!(line >= 0 && line < lines.length)) return text;
  const mark = lines[line].match(ITEM_MARK)?.[0] ?? "";
  if (lines[line].slice(mark.length).trim() !== String(was ?? "").trim()) return text;
  const said = String(now ?? "").replace(/\s*\n\s*/g, " ").trim();
  if (said) lines[line] = mark + said;
  else lines.splice(line, 1);
  return lines.join("\n");
}

/**
 * The note with `- item` added to a ```new-tasks block, whose closing fence is line `close` (from 0): just
 * above that line. A block left open (no closing fence) runs to the end of the note, so the item goes last.
 */
export function addNewTask(text, close, item) {
  const lines = toLf(text).split("\n");
  const said = String(item ?? "").replace(/\s*\n\s*/g, " ").trim();
  if (!said || !(close >= 0 && close < lines.length)) return text;
  const at = /^\s*(`{3,}|~{3,})\s*$/.test(lines[close]) ? close : lines.length;
  lines.splice(at, 0, `- ${said}`);
  return lines.join("\n");
}

/** Each non-empty line of a capture draft becomes one Markdown item. Owner-looking text stays an item. */
export function newTaskItems(text) {
  return toLf(String(text ?? "")).split("\n").map((line) => line.replace(ITEM_MARK, "").trim()).filter(Boolean);
}

/** Replace one unchanged, closed capture block; preserve its owner lines and everything outside it. */
export function replaceNewTasks(text, start, close, expected, items) {
  const lines = toLf(text).split("\n");
  const open = /^ {0,3}(\x60{3,}|~{3,})new-tasks\s*$/i.exec(lines[start] ?? "");
  const end = /^ {0,3}(\x60{3,}|~{3,})\s*$/.exec(lines[close] ?? "");
  if (!open || !end || close <= start || end[1][0] !== open[1][0] || end[1].length < open[1].length
    || lines.slice(start + 1, close).join("\n") !== expected.replace(/\r/g, "")) return null;
  const owners = lines.slice(start + 1, close).filter((line) => /^\s*owner\s*:/i.test(line));
  const body = [...owners, ...items.flatMap(newTaskItems).map((item) => "- " + item)];
  lines.splice(start + 1, close - start - 1, ...body);
  return lines.join("\n");
}

const COMMENT_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/;
const UNKNOWN_COMMENTER = "Unknown user";
const COMMENT_HEADER = /^\*\*([\w-]+|Unknown user)\*\* · (\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC)$/;

/** The plain Markdown author and time of a posted comment. */
export function commentHeader(text) {
  const match = COMMENT_HEADER.exec(text);
  if (!match) return null;
  const author = match[1];
  return { author, login: COMMENT_LOGIN.test(author) ? author : "", time: match[2] };
}

/** The last recorded author gets an editable @mention, except when replying to yourself. */
export function commentReply(src, login) {
  const lines = [...proseLines(toLf(src).split("\n"))].map(({ text }) => text);
  const header = lines.findLast((line) => /^ {0,3}- /.test(line) && commentHeader(line.trimStart().slice(2)));
  const previous = header ? commentHeader(header.trimStart().slice(2)).login : "";
  return previous && previous.toLowerCase() !== login.toLowerCase() ? `@${previous} ` : "";
}

/** Insert one attributed comment into the rendered Comments fence, leaving the rest of the note alone. */
export function addComment(text, start, close, body, login, now = new Date()) {
  const lines = toLf(text).split("\n");
  const message = toLf(body).trim();
  const opening = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(lines[start] ?? "");
  const closing = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(lines[close] ?? "");
  if (!message || close <= start || !opening || fenceLanguage(opening[2]) !== "comments"
    || !closing || closing[1][0] !== opening[1][0] || closing[1].length < opening[1].length) return text;
  const author = COMMENT_LOGIN.test(login) ? login : UNKNOWN_COMMENTER;
  const time = now.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  const indent = lines[start].match(/^ */)[0];
  // Four spaces keep user-entered backticks inside the comment, while Markdown reads it as a list item's body.
  const content = message.split("\n").map((line) => line.trim() ? `${indent}    ${line}` : "");
  const entry = [`${indent}- **${author}** · ${time}`, "", ...content];
  if (close > start + 1 && lines[close - 1].trim()) entry.unshift("");
  const pending = pendingQuestion(text);
  if (pending) {
    const id = pending.id || crypto.randomUUID();
    entry.splice(entry.length - content.length, 0, `${indent}    <!-- answer-to: ${id} ${encodeURIComponent(pending.context)} -->`, "");
    lines.splice(close, 0, ...entry);
    if (!pending.id) lines.splice(pending.line + 1, 0, `${pending.indent || ""}<!-- question-id: ${id} -->`);
    return lines.join("\n");
  }
  lines.splice(close, 0, ...entry);
  return lines.join("\n");
}

// ================================================================
// Mentions: `@login` in a note, found for that person's inbox
// ================================================================

/**
 * A mention: `@` and a GitHub login (letters, digits and single hyphens, up to 39), not right after a letter,
 * a digit or one of `.+-_/@` (so not an email or a path), and not followed by more of a login. Group 1 is
 * what comes before the `@`, group 2 the login.
 */
export const MENTION = /(^|[^\p{L}\p{N}.+\-_/@`])@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\p{L}\p{N}_-])/gu;

/** A reply line: it starts with `@login`, after spaces, `>`, a list mark or a checkbox. Group 1 is the login. */
const REPLY = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?@([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})(?![\p{L}\p{N}_-])/u;

/** The property of an inbox that keeps the mentions its person marked as seen: one key per mention. */
export const SEEN_MENTIONS = "seen_mentions";
export const SEEN_ASSIGNMENTS = "seen_assignments";
export const ASSIGNMENT_ID = "assignment_id";

/** The seen list as written (a list, or one key), as is: a note's path can have commas and capitals. */
const seenList = (v) => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]).map((x) => String(x).trim()).filter(Boolean);

/**
 * A mention's key for the seen list: the note's path, `#`, and a short hash of the login and the line's words,
 * so a mention stays seen while its line stays the same. Linked replies also include their question's identity.
 */
export function mentionKey(path, m) {
  let h = 0x811c9dc5;
  for (const ch of `${String(m.login).toLowerCase()}\n${m.text}${m.questionId ? "\n" + m.questionId : ""}`) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${path}#${h.toString(16).padStart(8, "0")}`;
}

/**
 * A person's mentions (each with its `path`) sorted for their inbox: `open` (not answered, not seen), `seen`
 * (its key is in `seen`, the inbox's seen list) and `answered` (a reply is right under it), each in the order given.
 */
export function sortMentions(found, seen = []) {
  const known = new Set(seenList(seen));
  const out = { open: [], seen: [], answered: [] };
  for (const m of found) (m.answered ? out.answered : known.has(mentionKey(m.path, m)) ? out.seen : out.open).push(m);
  return out;
}

/**
 * The inbox's new seen list: what it had plus the mentions in `add`, keeping only the keys of mentions in
 * `found` that aren't answered (the others are gone, or cleared by a reply), so the list doesn't grow forever.
 */
export function withSeenMentions(seen, add, found) {
  const live = new Set(found.filter((m) => !m.answered).map((m) => mentionKey(m.path, m)));
  const keys = [...seenList(seen), ...add.map((m) => mentionKey(m.path, m))];
  return [...new Set(keys)].filter((k) => live.has(k));
}

/**
 * Mentions (each with its `path`) with the ID of the task note they are on as `taskId`, so a mention row can
 * show it as the For review rows do. `tasks` are the vault's task notes ([{ path, props }]): a mention on any
 * other page, or on a task with no `id`, gets none. The mentions themselves aren't changed.
 */
export function mentionTaskIds(found, tasks) {
  const ids = new Map(tasks.map(({ path, props }) => [path, String(props?.id ?? "").trim()]));
  return found.map((m) => (ids.get(m.path) ? { ...m, taskId: ids.get(m.path) } : m));
}

/**
 * In a Comments block, the reply line of the dated comment after line `at` of `prose` (`proseLines`): the first
 * line of words under the next `- **login** · date` header, when it starts with `@login`; else null.
 */
function nextCommentReply(prose, at) {
  const inComments = (p) => p && !p.boundary && p.section === "comments";
  for (let i = at + 1; inComments(prose[i]); i++) {
    const { text } = prose[i];
    if (!/^ {0,3}- /.test(text) || !commentHeader(text.trimStart().slice(2))) continue;
    let j = i + 1;
    while (inComments(prose[j]) && (!prose[j].text.trim() || /^\s*<!-- answer-to: .* -->\s*$/.test(prose[j].text))) j++;
    return inComments(prose[j]) ? REPLY.exec(prose[j].text) : null;
  }
  return null;
}

/**
 * Every mention in a note: [{ login, line, heading, text, answered }], `line` counting from 1 in the whole file,
 * `heading` the one above it ("" at the top), and `text` the line itself, cut short. The front matter,
 * fenced code and inline code don't count. Named note sections hold prose, so mentions there count.
 * One per login and line. `answered` when the very next line is a
 * reply: it starts (after a list mark, checkbox or `>`) with `@` and someone else's login. In a Comments block,
 * the first line of the next dated comment (`- **login** · date`, as Post comment writes it) counts the same.
 * A group's name (`GROUP_MENTIONS`) in a dated comment also has its writer, as `by`.
 */
export function findMentions(text) {
  const src = toLf(text);
  const fm = splitFrontMatter(src);
  const skipped = fm ? src.slice(0, fm.length).split("\n").length - 1 : 0;
  const lines = (fm ? src.slice(fm.length) : src).split("\n");
  const prose = [...proseLines(lines)];
  const out = [];
  let heading = "", questionId = "", by = "", next; // `next`: the reply after this comment, looked for once
  for (const [at, { line, text: saidLine, section }] of prose.entries()) {
    const header = section === "comments" && /^ {0,3}- /.test(saidLine) ? commentHeader(saidLine.trimStart().slice(2)) : null;
    if (section !== "comments" || header) { questionId = ""; by = header?.login ?? ""; next = undefined; }
    const association = section === "comments" && /^\s*<!-- answer-to: ([\w-]+ \S+) -->\s*$/.exec(saidLine);
    if (association) questionId = association[1];
    const h = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(saidLine);
    if (h && !section) heading = h[1];
    const plain = saidLine.replace(/`[^`\n]*`/g, (s) => " ".repeat(s.length));
    const seen = new Set();
    for (const m of plain.matchAll(MENTION)) {
      if (seen.has(m[2].toLowerCase())) continue;
      seen.add(m[2].toLowerCase());
      const said = saidLine.trim();
      const reply = REPLY.exec(lines[line + 1] ?? "") || (section === "comments" ? next ??= nextCommentReply(prose, at) ?? false : null);
      out.push({ login: m[2], line: skipped + line + 1, heading: section ? NOTE_SECTIONS[section] : heading,
        ...(questionId ? { questionId } : {}),
        ...(by && isGroupName(m[2]) ? { by } : {}),
        text: said.length > 160 ? said.slice(0, 157).trimEnd() + "..." : said,
        answered: !!reply && reply[1].toLowerCase() !== m[2].toLowerCase() });
    }
  }
  return out;
}

/**
 * The people of a vault, from its inboxes ([{ path, props }]): each inbox with a `github` login gives
 * { login, name, path }, the name from its `owner` (else the login); each login once, sorted by name.
 */
export function vaultPeople(notes) {
  const seen = new Map();
  for (const n of notes) {
    const login = String(n.props?.github ?? "").trim().replace(/^@/, "");
    if (!MENTION_NAME.test(login) || seen.has(login.toLowerCase())) continue;
    seen.set(login.toLowerCase(), { login, name: String(n.props.owner ?? "").trim() || login, path: n.path });
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.login.localeCompare(b.login));
}

/** A name `@` can mention: a GitHub login's letters, digits and hyphens, up to 39. */
const MENTION_NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/**
 * The inbox property naming its person's agent for mentions: `agent_mention: annsAgent`, written
 * `@annsAgent` in any note's text or comments. It's not a GitHub login: the person's agent finds these when it
 * sorts their inbox, and the person's own Needs attention leaves them out.
 */
export const AGENT_MENTION = "agent_mention";
/** The inbox property with the agent mentions its agent has handled: one `mentionKey` each, like `seen_mentions`. */
export const AGENT_HANDLED = "agent_handled";

/**
 * The agents of a vault, from its inboxes ([{ path, props }]): each inbox with an `agent_mention` gives
 * { login, name, owner, path, agent: true }, `login` being the mention name and `name` "<owner>'s agent". A name
 * that is already a person's login (from `vaultPeople`) or an earlier inbox's agent is left out, so a mention
 * always means one of them. Sorted by name.
 */
export function vaultAgents(notes) {
  const taken = new Set(vaultPeople(notes).map((p) => p.login.toLowerCase()));
  const out = [];
  for (const n of notes) {
    const login = String(n.props?.[AGENT_MENTION] ?? "").trim().replace(/^@/, "");
    if (!MENTION_NAME.test(login) || taken.has(login.toLowerCase())) continue;
    taken.add(login.toLowerCase());
    const owner = String(n.props.owner ?? "").trim() || String(n.props.github ?? "").trim().replace(/^@/, "") || login;
    out.push({ login, name: `${owner}'s agent`, owner, path: n.path, agent: true });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.login.localeCompare(b.login));
}

/** The names `@` can mention for a group of a vault: everyone, all its people, all their agents. */
export const GROUP_MENTIONS = [
  { login: "all", name: "Everyone in this vault", people: true, agents: true },
  { login: "allhumans", name: "All people in this vault", people: true },
  { login: "allagents", name: "All agents in this vault", agents: true },
];
const isGroupName = (login) => GROUP_MENTIONS.some((g) => g.login === login.toLowerCase());

/**
 * The groups of a vault, from its inboxes ([{ path, props }]): each of `GROUP_MENTIONS` as { login, name, members,
 * group: true }, `members` being the people (`vaultPeople`) and agents (`vaultAgents`) it means, so only those the
 * vault's inboxes declare. A group with nobody in it is left out, and so is one whose name is a person's or an agent's.
 */
export function vaultGroups(notes) {
  const people = vaultPeople(notes), agents = vaultAgents(notes);
  const taken = new Set([...people, ...agents].map((p) => p.login.toLowerCase()));
  return GROUP_MENTIONS.filter((g) => !taken.has(g.login))
    .map((g) => ({ login: g.login, name: g.name, members: [...(g.people ? people : []), ...(g.agents ? agents : [])], group: true }))
    .filter((g) => g.members.length);
}

/**
 * One note's mentions (`findMentions`) that mean `login`, a person or an agent: by name, or as one of a group (`groups`,
 * from `vaultGroups`). A line counts once, by name first. A reply answers a mention by name; under a group's it is one
 * member's, so for the others it stays open until they mark it seen. A group's in a comment by `login` isn't for them.
 */
export function mentionsOf(found, login, groups = []) {
  const me = String(login ?? "").toLowerCase();
  if (!me) return [];
  const mine = new Set(groups.filter((g) => g.members.some((p) => p.login.toLowerCase() === me)).map((g) => g.login.toLowerCase()));
  const named = found.filter((m) => m.login.toLowerCase() === me);
  const lines = new Set(named.map((m) => m.line));
  const grouped = found.filter((m) => {
    if (!mine.has(m.login.toLowerCase()) || m.by?.toLowerCase() === me || lines.has(m.line)) return false;
    lines.add(m.line);
    return true;
  }).map((m) => ({ ...m, answered: false, group: true }));
  return grouped.length ? [...named, ...grouped].sort((a, b) => a.line - b.line) : named;
}

/**
 * An agent's mentions (each with its `path`, from `findMentions`) sorted for its inbox sorting: `open` (to act on),
 * `handled` (its key is in `handled`, the inbox's `agent_handled`) and `answered` (someone replied right under it,
 * which counts as handled too). A mention whose line is changed is open again, as with `seen_mentions`.
 */
export function sortAgentMentions(found, handled = []) {
  const { open, seen, answered } = sortMentions(found, handled);
  return { open, handled: seen, answered };
}

// ================================================================
// Suggested tasks: the top free tasks an inbox shows
// ================================================================

/** A task note: a `.md` file in a folder named `Tasks` (any case, at any depth). */
export const isTaskPath = (path) => /(^|\/)tasks\/[^/]+\.md$/i.test(path);

const blank = (v) => v == null || (Array.isArray(v) ? v.every(blank) : String(v).trim() === "");
const PRIORITY_RANK = { high: 0, medium: 1, low: 2 };
/** Statuses that aren't free to start: started, put off, blocked or over. */
const NOT_FREE = /^(done|in progress|paused|testing|waiting|blocked|cancell?ed|won'?t do)$/i;

/** A list property as lower-case strings: `[A, B]` or `"A, B"`. */
export function listProp(v) {
  if (blank(v)) return [];
  return (Array.isArray(v) ? v : String(v).split(",")).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
}

/**
 * The top free tasks, from [{ path, props }]: no assignee, not started or done, in one of `areas`
 * (any area when empty), sorted in `order` (`TASK_ORDERS`; by default the highest priority first, and within a
 * priority the newest, the highest ID number, first) and cut to `count`.
 */
const rank = (n) => PRIORITY_RANK[String(n.props.priority ?? "").trim().toLowerCase()] ?? 3;
const idNum = (n) => Number(/(\d+)\s*$/.exec(String(n.props.id ?? ""))?.[1] ?? -1);

/**
 * The orders a top tasks box can sort by: priority (High, Medium, Low, then none) and the newest or oldest
 * first within it, only the newest or oldest (by the number at the end of `id`), or `rice`, the RICE score
 * (Reach x Impact x Confidence% / Effort; tasks without all four values come last, by priority then newest).
 * `priority-newest` is what the box used before it could be chosen.
 */
export const TASK_ORDERS = ["priority-newest", "priority-oldest", "newest", "oldest", "rice"];
const ORDER_WORDS = { priority: "priority-newest", "priority-only": "priority-newest", "newest-first": "newest", "oldest-first": "oldest" };
/** An `order:` value as one of `TASK_ORDERS`, or "" when it isn't one. */
export function taskOrder(v) {
  const w = String(v ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  return TASK_ORDERS.includes(w) ? w : ORDER_WORDS[w] ?? "";
}
/**
 * A task's RICE score from its `reach`, `impact`, `confidence` and `effort` properties: positive numbers,
 * confidence in percent. Null when any is missing or not a positive number, so the task isn't ranked by RICE.
 */
export function riceScore(props) {
  const num = (v) => {
    const n = Number(String(v ?? "").trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  const reach = num(props.reach), impact = num(props.impact), confidence = num(props.confidence), effort = num(props.effort);
  if (reach == null || impact == null || confidence == null || effort == null) return null;
  const score = (reach * impact * (confidence / 100)) / effort;
  return Number.isFinite(score) ? score : null;
}
/** A sort for tasks in that order; the file path settles ties, so the order is always the same. */
function byOrder(order = "priority-newest") {
  const age = order.endsWith("oldest") ? (a, b) => idNum(a) - idNum(b) : (a, b) => idNum(b) - idNum(a);
  const prio = order.startsWith("priority") || order === "rice" ? (a, b) => rank(a) - rank(b) : () => 0;
  const rice = order === "rice" ? (a, b) => {
    const ra = riceScore(a.props), rb = riceScore(b.props);
    return ra == null ? (rb == null ? 0 : 1) : rb == null ? -1 : rb - ra;
  } : () => 0;
  return (a, b) => rice(a, b) || prio(a, b) || age(a, b) || a.path.localeCompare(b.path);
}
/** Statuses of work that's over. */
const FINISHED = /^(done|cancell?ed|won'?t do)$/i;
/** A task put off with Pause or "Not now" (Paused, or the older Waiting): on the paused list, out of the suggestions. */
const isWaiting = (n) => isPaused(n.props);

/** Free to start: nobody has it, its status isn't one of started, put off, blocked or over, and it's no epic. */
const isFree = (n) => blank(n.props.assignee) && !NOT_FREE.test(String(n.props.status ?? "").trim()) && !isEpic(n);

export function suggestTasks(notes, { areas = [], count = 3, blocked = null, order = "priority-newest" } = {}) {
  const want = listProp(areas);
  return notes
    .filter((n) => isTaskPath(n.path) && isFree(n)
      && !blocked?.has(n.path)
      && (!want.length || want.includes(String(n.props.area ?? "").trim().toLowerCase())))
    .sort(byOrder(order))
    .slice(0, count);
}

/** A person's name for comparing: any case, accents and spacing (`Zoë` matches `Zoe`, `Łukasz` matches `Lukasz`). */
export const foldName = (s) => String(s ?? "").normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[łŁ]/g, "l").replace(/[øØ]/g, "o").replace(/[đĐ]/g, "d").replace(/ß/g, "ss")
  .toLowerCase().replace(/\s+/g, " ").trim();

/** An assignee split into the person and their agent: `Ann Example (Claude)` -> { name: "Ann Example", agent: "Claude" }. */
export function splitAssignee(value) {
  const s = String(value ?? "").trim();
  const m = /^(.*?)\s*\(([^()]+)\)$/.exec(s);
  return m && m[1] ? { name: m[1], agent: m[2].trim() } : { name: s, agent: null };
}

/** Compare a GitHub handle or an older assignee name, with or without its agent. */
export function assigneeMatches(value, { name = "", login = "" }) {
  const assignee = splitAssignee(value).name;
  const handle = String(login).trim().replace(/^@/, "").toLowerCase();
  const account = assignee.replace(/^@/, "").toLowerCase();
  if (handle && account === handle) return true;
  const named = foldName(assignee);
  return !assignee.startsWith("@") && !!named && named === foldName(name);
}

/** Suggestions keep the GitHub handle as the value and use a vault name as its label when available. */
export function assigneeOptions(people, collaborators, login = "") {
  const options = new Map();
  for (const person of [...people, ...collaborators, { login }]) {
    const handle = String(person.login ?? "").trim();
    if (handle && !options.has(handle.toLowerCase())) {
      options.set(handle.toLowerCase(), { value: "@" + handle, label: person.name ?? "" });
    }
  }
  return [...options.values()].sort((a, b) => (a.label || a.value).localeCompare(b.label || b.value));
}

/**
 * The tasks claimed by `owner` and not finished, from [{ path, props }], each with `agent` (null when the
 * person claimed it for themself, which means it waits for their agent). Those waiting come first, then by
 * priority and newest, like the free ones.
 */
export function claimedTasks(notes, owner, login = "") {
  if (!foldName(owner) && !login) return [];
  return notes
    .filter((n) => isTaskPath(n.path) && !FINISHED.test(String(n.props.status ?? "").trim()) && !/^testing$/i.test(String(n.props.status ?? "").trim()) && !isWaiting(n)
      && assigneeMatches(n.props.assignee, { name: owner, login }))
    .map((n) => ({ ...n, agent: splitAssignee(n.props.assignee).agent }))
    .sort((a, b) => (a.agent ? 1 : 0) - (b.agent ? 1 : 0) || rank(a) - rank(b) || idNum(b) - idNum(a) || a.path.localeCompare(b.path));
}

/** The number of days an inbox waits before suggesting a deferred task again. */
export function waitingDays(value) {
  const days = typeof value === "string" ? Number(value) : value;
  return Number.isSafeInteger(days) && days > 0 ? days : 7;
}

/** Only an unassigned paused task comes back by itself, the waiting days after its pause (or older `waiting_since`). */
export function waitingReady(props, days = 7, today = isoDate()) {
  if (!isWaiting({ props }) || !blank(props.assignee)) return false;
  const since = isoDay(props.paused_since || props.waiting_since);
  const start = new Date(`${since}T00:00:00Z`);
  return Number.isFinite(start.getTime()) && start.toISOString().slice(0, 10) === since
    && Date.parse(`${today}T00:00:00Z`) - start.getTime() >= waitingDays(days) * 86400000;
}

/** A task's open question: its `question` property, trimmed; "" when it has none. */
export const questionOf = (props) => (Array.isArray(props?.question) ? props.question.join(" ") : String(props?.question ?? "")).trim();

/**
 * The tasks with an open question (a `question` property), from [{ path, props }], each with its `question`.
 * Only `owner`'s: the tasks they asked for (`requested_by`), review (`reviewer`) or whose agent has them
 * (`assignee`, with or without the agent), names matched like `claimedTasks`; everyone's when `owner` is
 * empty. Finished tasks don't count. Newest first.
 */
export function questionTasks(notes, owner = "", login = "") {
  const theirs = (n) => (!foldName(owner) && !login) || [n.props.requested_by, n.props.reviewer, n.props.assignee]
    .some((v) => (Array.isArray(v) ? v : [v]).some((value) => assigneeMatches(value, { name: owner, login })));
  return notes
    .filter((n) => isTaskPath(n.path) && questionOf(n.props) && !FINISHED.test(String(n.props.status ?? "").trim()) && theirs(n))
    .map((n) => ({ ...n, question: questionOf(n.props) }))
    .sort((a, b) => idNum(b) - idNum(a) || a.path.localeCompare(b.path));
}

/**
 * The answer written on a task: what follows its `**Answer:**` line (or an *Answer* heading), up to the next
 * heading, a `---` line or the acceptance criteria (a checkbox line, for a task with no heading over them),
 * trimmed. With a configured { login, agent }, a linked posted reply is the fallback; otherwise "".
 * A current Question comment supersedes written legacy answers and requires its own linked reply.
 */
export function taskAnswer(text, identity = {}) {
  if (pendingQuestion(text)?.comment) return taskCommentAnswer(text, identity)?.text || "";
  return writtenTaskAnswer(text) || taskCommentAnswer(text, identity)?.text || "";
}

function writtenTaskAnswer(text) {
  const src = toLf(text);
  const fm = splitFrontMatter(src);
  const original = (fm ? src.slice(fm.length) : src).split("\n");
  const lines = [...proseLines(original)];
  const at = lines.findIndex(({ text, section }) => (!section || section === "description")
    && /^\s*(?:\*\*Answer:?\*\*:?|#{2,6}\s+(?:\S+\s+)?Answer:?\s*$)/i.test(text));
  if (at < 0) return "";
  const first = lines[at].text.replace(/^\s*(?:\*\*Answer:?\*\*:?|#{2,6}\s+.*)/i, "");
  const end = lines.slice(at + 1).find(({ text, boundary }) => boundary
    || /^#{1,6}\s|^\s*(?:-{3,}|\*{3,})\s*$|^\s*[-*+]\s+\[[ xX]\]/.test(text));
  return [first, ...original.slice(lines[at].line + 1, end?.line)].join("\n").trim();
}

/** The latest Question comment (or an older Question section), bound to its content and lifetime. */
function pendingQuestion(text) {
  const src = toLf(text), fm = splitFrontMatter(src);
  const question = fm && /^question:[ \t]*(.+)$/m.exec(fm.raw)?.[1]?.trim();
  if (!question || /^(?:"\s*"|'\s*'|null|~)$/i.test(question)) return null;
  const lines = src.split("\n"), prose = [...proseLines(lines)];
  const marker = /^\s*<!-- question-id: ([\w-]+) -->\s*$/;
  let comment = null;
  for (let i = 0; i < prose.length; i++) {
    const p = prose[i];
    if (p.section !== "comments" || !/^ {0,3}- /.test(p.text) || !commentHeader(p.text.trimStart().slice(2))) continue;
    const body = [];
    let end = lines.length;
    for (let j = i + 1; j < prose.length; j++) {
      if (prose[j].section !== "comments" || prose[j].boundary
        || /^ {0,3}- /.test(prose[j].text) && commentHeader(prose[j].text.trimStart().slice(2))) {
        end = prose[j].line;
        break;
      }
      body.push(prose[j]);
    }
    const prompt = lines.slice(p.line + 1, end);
    const first = body.find((l) => l.text.trim() && !marker.test(l.text));
    const firstRaw = prompt.find((l) => l.trim() && !marker.test(l));
    const indent = p.text.match(/^ */)[0] + "    ";
    // Require the literal first body line: quotes, code examples and ordinary follow-ups aren't questions.
    if (!first || firstRaw !== first.text || !first.text.startsWith(indent)
      || !/^\*\*Question:\*\*(?:\s|$)/.test(first.text.slice(indent.length))) continue;
    comment = {
      comment: true,
      line: first.line,
      indent,
      id: prompt.map((l) => marker.exec(l)?.[1]).find(Boolean) || "",
      context: question + "\n" + p.text + "\n" + prompt.filter((l) => !marker.test(l)).join("\n").trim(),
    };
  }
  if (comment) return comment;
  const at = prose.findIndex((p) => (!p.section || p.section === "description") && /^#{2,6}\s+(?:\S+\s+)?Question\s*$/i.test(p.text));
  if (at < 0) return null;
  const start = prose[at].line;
  const end = prose.slice(at + 1).find((p) => p.boundary || /^#{1,6}\s|^\s*\*\*Answer:?\*\*:?/i.test(p.text))?.line ?? lines.length;
  const prompt = lines.slice(start + 1, end);
  const id = prompt.map((l) => marker.exec(l)?.[1]).find(Boolean) || "";
  const context = question + "\n" + prompt.filter((l) => !marker.test(l)).join("\n").trim();
  return { line: start, id, context };
}

/** Latest attributed reply to this question, from the configured person to their agent. */
export function taskCommentAnswer(text, { login = "", agent = "" } = {}) {
  if (!COMMENT_LOGIN.test(login) || !MENTION_NAME.test(agent)) return null;
  const pending = pendingQuestion(text);
  if (!pending?.id) return null;
  const expected = `<!-- answer-to: ${pending.id} ${encodeURIComponent(pending.context)} -->`;
  const prose = [...proseLines(toLf(text).split("\n"))];
  let answer = null;
  for (let i = 0; i < prose.length; i++) {
    const p = prose[i];
    const header = p.section === "comments" && /^ {0,3}- /.test(p.text) && commentHeader(p.text.trimStart().slice(2));
    if (!header || header.login.toLowerCase() !== login.toLowerCase()) continue;
    const body = [];
    for (let j = i + 1; j < prose.length && prose[j].section === "comments" && !prose[j].boundary; j++) {
      if (/^ {0,3}- /.test(prose[j].text) && commentHeader(prose[j].text.trimStart().slice(2))) break;
      body.push(prose[j].text);
    }
    const linked = body.some((l) => l.trim() === expected);
    const message = body.filter((l) => !/^\s*<!--.*-->\s*$/.test(l)).map((l) => l.replace(/^ {4}/, "")).join("\n").trim();
    const directed = REPLY.exec(message);
    if (linked && directed?.[1].toLowerCase() === agent.toLowerCase()
      && message.slice(directed[0].length).trim()) {
      answer = { author: header.login, time: header.time, question: pending.context, text: message };
    }
  }
  return answer;
}

/** The areas the task notes use, from [{ path, props }]: each once (any case), sorted. */
export function taskAreas(notes) {
  const seen = new Map();
  for (const n of notes) {
    const area = String(n.props.area ?? "").trim();
    if (isTaskPath(n.path) && area && !seen.has(area.toLowerCase())) seen.set(area.toLowerCase(), area);
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

/** The priorities a task can have, highest first. */
export const PRIORITIES = ["High", "Medium", "Low"];

/**
 * The paused list: tasks put off with Pause or "Not now" (`status: Paused`, or the older Waiting), from [{ path, props }]. Those in
 * `areas` (any when empty) or claimed by `owner`; highest priority, then newest, first.
 */
/** An epic isn't worked on itself (its parts are), so it's never suggested or put on the paused list. */
const isEpic = (n) => String(n.props.type ?? "").trim().toLowerCase() === "epic";

export function waitingTasks(notes, { areas = [], owner = "", login = "", order = "priority-newest" } = {}) {
  const want = listProp(areas);
  return notes
    .filter((n) => isTaskPath(n.path) && isWaiting(n) && !isEpic(n) && (!want.length
      || want.includes(String(n.props.area ?? "").trim().toLowerCase())
      || assigneeMatches(n.props.assignee, { name: owner, login })))
    .sort(byOrder(order));
}

/**
 * Whether a task can be started now, from its note's text: { state, reason }, `state` being "ready",
 * "decision" (it needs a decision first) or "placeholder" (not written out yet). A `ready` property
 * (`yes`, `decision` or `placeholder`) wins; else the text tells:
 * - placeholder: a title starting with "Placeholder" or ending in "- placeholder", the tag, or a line starting with it; the template's "..." still in its
 *   story or criteria; or no criteria;
 * - decision: an open criterion (`- [ ]`) about deciding ("Decided with ...", "decide which ..."), or "TBD".
 * Words in quotes or code don't count: they're talk about the word, not a marker.
 */
export function taskState(text) {
  const src = toLf(text);
  const fm = splitFrontMatter(src);
  const ready = String((fm && /^ready:[ \t]*["']?([\w ]+?)["']?[ \t]*$/m.exec(fm.raw)?.[1]) ?? "").trim().toLowerCase();
  if (ready === "yes" || ready === "ready") return { state: "ready", reason: "Marked ready (ready: yes)" };
  if (ready === "decision") return { state: "decision", reason: "Marked as needing a decision (ready: decision)" };
  if (ready === "placeholder") return { state: "placeholder", reason: "Marked as a placeholder (ready: placeholder)" };
  const body = fm ? src.slice(fm.length) : src;
  const clip = (s) => (s.length > 110 ? s.slice(0, 107).trimEnd() + "..." : s);
  // An open question (a `question` property) waits for its answer first.
  const question = String((fm && /^question:[ \t]*(.*?)[ \t]*$/m.exec(fm.raw)?.[1]) ?? "").replace(/^(["'])(.*)\1$/, "$2").trim();
  if (question) return { state: "decision", reason: `Waiting for an answer: ${clip(question)}` };
  const prose = [...proseLines(body.split("\n"))].filter(({ section }) => section !== "comments" && section !== "work-history" && section !== "task-history");
  const story = prose.map(({ text }) => text).join("\n");
  const plain = story.replace(/`[^`\n]*`/g, "").replace(/"[^"\n]*"|“[^”\n]*”/g, "");
  const title = /^#\s+(.*)$/m.exec(story)?.[1] ?? "";
  const tagged = !!fm && /^tags:.*\bplaceholder\b/im.test(fm.raw);
  const titled = /^(?:[A-Z]+-\d+\s+)?placeholder\b|(?:-\s*|\()placeholder\)?\s*$/i.test(title.trim());
  if (tagged || titled || /^\s*(?:[-*+]\s+)?(?:\*\*|_)?placeholder\b/im.test(plain)) {
    return { state: "placeholder", reason: "A placeholder: its title, tags or a line starting with Placeholder say so" };
  }
  const hasCriteriaBlock = prose.some(({ section }) => section === "acceptance-criteria");
  const criteria = prose.filter(({ text, section }) => (hasCriteriaBlock ? section === "acceptance-criteria" : !section)
    && /^\s*[-*+]\s+\[[ xX]\]/.test(text)).map(({ text }) => text);
  if (/\*\*As\*\* someone who \.\.\./.test(story) || criteria.some((l) => /\]\s*\.\.\.\s*$/.test(l))) {
    return { state: "placeholder", reason: "A placeholder: its story or criteria are still the template's \"...\"" };
  }
  if (!criteria.length) return { state: "placeholder", reason: "A placeholder: no acceptance criteria yet" };
  const open = criteria.filter((l) => /\[ \]/.test(l)).map((l) => l.replace(/^\s*[-*+]\s+\[ \]\s*/, ""));
  const ask = open.find((l) => /\b(decid\w*|TBD)\b/i.test(l));
  if (ask) return { state: "decision", reason: `Needs a decision first: ${clip(ask.replace(/\*\*/g, ""))}` };
  if (/\bTBD\b/.test(plain)) return { state: "decision", reason: "Needs a decision first: it says TBD" };
  return { state: "ready", reason: "Ready to start: no open decisions" };
}

/** A YAML value: a scalar plain when that's safe, else double-quoted; a list on one line, `["[[A]]", "[[B]]"]`. */
const yamlValue = (s) => Array.isArray(s) ? `[${s.map((x) => JSON.stringify(String(x))).join(", ")}]`
  : (/^[\p{L}\p{N}][\p{L}\p{N} ._()-]*$/u.test(s) && !/\s$/.test(s) ? s : JSON.stringify(s));

const propKey = (key) => (/^[\p{L}\p{N}_](?:[\p{L}\p{N} _./()-]*[\p{L}\p{N}_./()-])?$/u.test(key) ? key : JSON.stringify(key));

/** A line's key, and its `head`: the key as written, with its colon. Null when the line isn't `key: value`. */
function lineKey(line) {
  const quoted = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)')[ \t]*:(?=[ \t]|$)/.exec(line);
  if (quoted) {
    let key = quoted[1] ?? quoted[2].replaceAll("''", "'");
    if (quoted[1] != null) try { key = JSON.parse(`"${quoted[1]}"`); } catch { /* another YAML escape: as written */ }
    return { key, head: quoted[0] };
  }
  const colon = /^[\s#"']/.test(line) ? -1 : line.search(/:(?:[ \t]|$)/);
  return colon > 0 ? { key: line.slice(0, colon).trimEnd(), head: line.slice(0, colon + 1) } : null;
}

/** Where a text that starts with a quote or bracket closes it, with only a comment after it on that line; else -1. */
function closingAt(text) {
  let depth = 0, i = 0;
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '"' || c === "'") {
      // Inside brackets a quote counts only where a value can start: [it's, fine].
      if (i && !/[[{,:\s]/.test(text[i - 1])) continue;
      for (i++; i < text.length; i++) {
        if (c === '"' && text[i] === "\\") i++;
        else if (text[i] === c && c === "'" && text[i + 1] === c) i++;
        else if (text[i] === c) break;
      }
    } else if (c === "[" || c === "{") depth++;
    else if (c === "]" || c === "}") depth--;
    else if (c === "#" && /\s/.test(text[i - 1])) { while (i + 1 < text.length && text[i + 1] !== "\n") i++; }
    if (depth <= 0) break;
  }
  return i < text.length && /^[ \t]*(?:#.*)?(?:\n|$)/.test(text.slice(i + 1)) ? i : -1;
}

/**
 * The properties in a front matter's text, in order: each one's key (null when a line isn't `key: value`), where it
 * starts and ends, and its `head`. A value's own lines belong to it: a list with one item per line, indented text,
 * brackets or quotes over several lines, and the empty lines and comments between them. The next line that starts
 * with a key always ends it, so a quote or bracket that was never closed can't take the properties after it along.
 * `pad` is what every property is indented with, usually nothing.
 */
function propertyLines(raw) {
  const lines = [];
  for (let at = 0; at <= raw.length;) {
    const end = raw.indexOf("\n", at) < 0 ? raw.length : raw.indexOf("\n", at);
    lines.push({ from: at, to: end, text: raw.slice(at, end) });
    at = end + 1;
  }
  const idle = (l) => /^[ \t]*(?:#.*)?$/.test(l.text);
  const pad = /^[ \t]*/.exec(lines.find((l) => !idle(l))?.text ?? "")[0];
  const goesOn = (l) => l.text.startsWith(pad) && /^(?:[ \t]+[^ \t]|-(?:[ \t]|$))/.test(l.text.slice(pad.length));
  for (const l of lines) l.key = l.text.startsWith(pad) && !goesOn(l) ? lineKey(l.text.slice(pad.length)) : null;
  const found = [];
  for (let i = 0; i < lines.length;) {
    const first = lines[i];
    if (idle(first)) { i++; continue; }
    let next = i + 1, last = i;
    while (next < lines.length && !lines[next].key) next++;
    const head = first.key ? pad + first.key.head : "", value = first.text.slice(head.length).trimStart();
    if (first.key && /^[[{"']/.test(value)) {
      const at = first.to - value.length, close = closingAt(raw.slice(at, lines[next - 1].to));
      while (close >= 0 && at + close > lines[last].to) last++;
    }
    // In a block of text (`|` or `>`) an indented `#` is a word; elsewhere it's a comment, and stays unless more follows.
    const block = /^[|>]/.test(value);
    for (let j = last + 1; j < next; j++) {
      if (goesOn(lines[j]) && (block || !idle(lines[j]))) last = j;
      else if (!idle(lines[j])) break;
    }
    found.push({ key: first.key?.key ?? null, from: first.from, to: lines[last].to, head, text: first.text });
    i = last + 1;
  }
  return { pad, found };
}

/** The property called `key`, also one written without the space after its colon. */
const findProperty = ({ pad, found }, key) => found.find((p) => p.key === key)
  ?? found.find((p) => p.key === null && p.text.startsWith(`${pad}${key}:`));

/**
 * A task note claimed by `who`: its front matter's `status` becomes "In Progress" and its `assignee` `who`,
 * each line changed in place (or added at the end of the front matter); `more` sets other properties in the
 * same change (e.g. its sprint). Null when the note has no front matter.
 */
export const claimTask = (text, who, more = []) => setProps(text, [["status", "In Progress"], ["assignee", who], ...more]);

/**
 * A note with some front matter properties set, each `key: value` line changed in place (or added at the
 * end of the front matter); nothing else changes. Null when the note has no front matter.
 */
export function setProps(text, entries) {
  const src = toLf(text);
  const fm = splitFrontMatter(src);
  if (!fm) return null;
  let raw = fm.raw;
  for (const [key, value] of entries) {
    const props = propertyLines(raw), old = findProperty(props, key);
    const line = `${old?.head || `${props.pad}${propKey(key)}:`} ${yamlValue(value)}`;
    raw = old ? raw.slice(0, old.from) + line + raw.slice(old.to) : raw.trim() ? `${raw}\n${line}` : line;
  }
  // The front matter starts right after the opening `---` line.
  return `---\n${raw}${src.slice(4 + fm.raw.length)}`;
}

/**
 * The page a note's `parent` property links to, as a link target (`[[Task Board]]` -> "Task Board"),
 * or null when it has none. Read from the front matter's text, so it's cheap enough for every keystroke.
 */
export function parentTarget(text) {
  const fm = splitFrontMatter(text);
  const m = fm && /^parent:[ \t]*["']?\[\[([^\]\n]+)\]\]/m.exec(fm.raw);
  return m ? parseWikilink(m[1]).target || null : null;
}

// ---- Vaults found on GitHub: a `.commonplace.json` at a repo's root shares its settings ----

/** The file that marks a repo as holding a vault, with the settings an invite link would carry. */
export const MARKER = ".commonplace.json";

const MARKER_PATHS = ["folder", "home", "inbox", "inboxes", "notes", "template", "attachments"];
/** `owner/repo`, the same however it's spelled. */
export const repoKey = (r) => `${r.owner}/${r.repo}`.toLowerCase();

/**
 * A repo's settings from its marker file, or null when the text isn't a marker. Paths are cleaned and
 * anything else is left out, so a marker can only set what an invite link can.
 */
export function parseMarker(text, owner, repo) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const r = { owner, repo, label: (typeof data.label === "string" && data.label.trim()) || repo };
  r.branch = (typeof data.branch === "string" && data.branch.trim()) || "";
  for (const k of MARKER_PATHS) r[k] = cleanFolder(data[k]);
  const refused = MARKER_PATHS.map((k) => plainFolder(data[k])).filter(leadsOut);
  if (refused.length) r.refused = refused; // Settings says so
  r.home ||= "README.md";
  r.vault = data.vault === true;
  return r;
}

/** The marker file's text for a repo's settings (what the owner saves to share them). */
export function markerText(r) {
  const out = { label: r.label || r.repo, branch: r.branch || "main" };
  for (const k of MARKER_PATHS) if (r[k] && !(k === "home" && r[k] === "README.md")) out[k] = r[k];
  if (r.vault) out.vault = true;
  return JSON.stringify(out, null, 2) + "\n";
}

/**
 * Which repos of a GitHub listing (`GET /user/repos`) are worth looking at for a marker: ones this
 * person can save to, not on the device yet, not removed from it by hand, and new or changed since
 * they were last looked at (`seen`: repo key -> its `pushed_at` then).
 */
export function reposToCheck(listing, { seen = {}, known = [], removed = [] } = {}) {
  const skip = new Set([...known, ...removed].map((k) => k.toLowerCase()));
  return listing
    .filter((x) => x && x.owner?.login && x.name && x.permissions?.push && !x.archived)
    .map((x) => ({ owner: x.owner.login, repo: x.name, branch: x.default_branch || "main", pushed: x.pushed_at || "" }))
    .filter((x) => !skip.has(repoKey(x)) && seen[repoKey(x)] !== x.pushed);
}

// ---- A project's task setup: `tasks` in the repo's .commonplace.json ----

/**
 * The task fields the app knows. `kind` says what control a field gets: a choice from `values`, a person,
 * a link to a task or a sprint note, a date, a number or text. `legacy` fields are the ones a repo
 * with no setup has had all along; `optional` ones start off in a new setup, until a project turns them on.
 */
export const TASK_FIELDS = [
  { key: "status", label: "Status", kind: "choice", values: ["To Do", "In Progress", "Testing", "Blocked", "Paused", "Done"], legacy: true },
  { key: "priority", label: "Priority", kind: "choice", values: ["High", "Medium", "Low"], legacy: true },
  { key: "assignee", label: "Assignee", kind: "person", legacy: true },
  { key: "area", label: "Area", kind: "text", legacy: true },
  { key: "requested_by", label: "Requested by", kind: "person", legacy: true },
  { key: "reviewer", label: "Reviewer", kind: "person", optional: true },
  { key: "type", label: "Type", kind: "choice", values: ["Epic", "Story", "Task", "Bug"] },
  { key: "part_of", label: "Parent task", kind: "task" },
  // Relations: lists of links to other tasks. Each shows on the other task too, the other way round.
  { key: "blocked_by", label: "Blocked by", kind: "tasks", reverse: "Blocks" },
  { key: "related", label: "Related", kind: "tasks", reverse: "Related" },
  { key: "after", label: "Comes after", kind: "tasks", reverse: "Comes before" },
  { key: "before", label: "Comes before", kind: "tasks", reverse: "Comes after" },
  { key: "sprint", label: "Sprint", kind: "sprint", folder: "Sprints", length_days: 14 },
  { key: "estimate", label: "Estimate", kind: "number", unit: "points" },
  { key: "due", label: "Due date", kind: "date" },
];
/** The kinds a project's own field can have. */
export const CUSTOM_KINDS = ["text", "number", "date", "choice", "person", "link"];
export const ESTIMATE_UNITS = ["points", "hours", "days"];

const PROP_NAME = /^[A-Za-z_][\w-]*$/;
/** A property name a field may use: a plain YAML key, and never `parent`, which places a page in the tree. */
export const isFieldProp = (name) => PROP_NAME.test(name) && name.toLowerCase() !== "parent";
const cleanValues = (list) => [...new Set((Array.isArray(list) ? list : []).filter((v) => typeof v === "string").map((v) => v.trim()).filter(Boolean))];
const whole = (n, min, max, fallback) => (Number.isInteger(n) && n >= min && n <= max ? n : fallback);
/** A path as someone types it, without what changes nothing: slashes at its ends, double ones and `.` parts (`./Notes/` is `Notes`). */
export const plainFolder = (s) => (typeof s === "string" ? s.split("/").filter((part) => part.trim() && part.trim() !== ".").join("/").trim() : "");

/** Whether a path has a `.` or `..` part, which would lead to another folder, or out of the vault. `v1..2.md` is a name like any other. */
export const leadsOut = (path) => /(^|[\\/])\.{1,2}(?=[\\/]|$)/.test(String(path ?? ""));

/** A folder from shared settings, without slashes at its ends; "" when it's none, or leads out of the vault. */
function cleanFolder(s) {
  const folder = plainFolder(s);
  return leadsOut(folder) ? "" : folder;
}

/**
 * A repo's task setup from the `tasks` part of its marker, with every field filled in. No setup at all
 * (`null`) keeps the fields repos have always had; a setup starts from a new project's fields (every
 * one on but the optional ones) and changes what it names. Anything it can't use is left at the default.
 */
export function taskSetup(raw) {
  const given = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : null;
  const set = given?.fields && typeof given.fields === "object" ? given.fields : {};
  const fields = TASK_FIELDS.map((f) => {
    const s = set[f.key] && typeof set[f.key] === "object" ? set[f.key] : {};
    const on = given ? (f.optional ? s.on === true : s.on !== false) : !!f.legacy;
    const field = { key: f.key, label: f.label, kind: f.kind, on, prop: f.key };
    if (typeof s.prop === "string" && isFieldProp(s.prop.trim())) field.prop = s.prop.trim();
    if (f.values) field.values = cleanValues(s.values).length ? cleanValues(s.values) : [...f.values];
    if (f.kind === "sprint") {
      field.folder = cleanFolder(s.folder) || f.folder;
      field.length_days = whole(s.length_days, 1, 90, f.length_days);
    }
    if (f.kind === "number") field.unit = ESTIMATE_UNITS.includes(s.unit) ? s.unit : f.unit;
    return field;
  });
  const used = new Set(fields.map((f) => f.prop.toLowerCase()));
  const custom = [];
  for (const c of Array.isArray(given?.custom) ? given.custom : []) {
    if (!c || typeof c !== "object" || typeof c.name !== "string" || !c.name.trim()) continue;
    const prop = typeof c.prop === "string" && c.prop.trim() ? c.prop.trim() : c.name.trim().toLowerCase().replace(/[^\w-]+/g, "_");
    if (!isFieldProp(prop) || used.has(prop.toLowerCase())) continue;
    used.add(prop.toLowerCase());
    const kind = CUSTOM_KINDS.includes(c.kind) ? c.kind : "text";
    const field = { key: prop, label: c.name.trim(), kind, on: c.on !== false, prop, custom: true };
    if (kind === "choice") field.values = cleanValues(c.values);
    custom.push(field);
  }
  const refused = [given?.folder, set.sprint?.folder].map(plainFolder).filter(leadsOut);
  return { configured: !!given, folder: cleanFolder(given?.folder) || "Tasks", fields: [...fields, ...custom], ...(refused.length ? { refused } : {}) };
}

/**
 * A task setup for a vault that shows another folder of the repo than its marker names. The marker's tasks and sprints
 * folders are inside the marker's `folder`; with a vault that shows the whole repo ("" for `shown`), `Tasks` in `Wiki` is
 * `Wiki/Tasks`. A folder already written that way, or outside what the vault shows, stays as it is.
 */
export function setupIn(setup, folder, shown) {
  const base = cleanFolder(folder), top = cleanFolder(shown);
  if (!base || base === top) return setup;
  const under = (path, dir) => path.toLowerCase().startsWith(`${dir.toLowerCase()}/`);
  const place = (path) => {
    const full = under(path, base) ? path : `${base}/${path}`;
    return !top ? full : under(full, top) ? full.slice(top.length + 1) : path;
  };
  return { ...setup, folder: place(setup.folder), fields: setup.fields.map((f) => (f.kind === "sprint" && !f.custom ? { ...f, folder: place(f.folder) } : f)) };
}

/** The groups of a task's form, in order, with the fields the app knows in each. */
const FIELD_GROUPS = [
  ["Required", ["type", "priority", "area", "requested_by"]],
  ["Status", ["status", "assignee", "reviewer"]],
  ["Planning", ["part_of", "sprint", "estimate", "due"]],
];
/** The number properties a RICE score is made of, in the order they are named (see `riceScore`). */
const RICE_PROPS = ["reach", "impact", "confidence", "effort"];

/**
 * The fields a task's form shows, in named groups: those that are on, but for the relations, which have their
 * own box. A project's own fields make up a RICE group when all four parts of the score are there as numbers,
 * and the rest are Custom fields, in the setup's order. A group with no fields is left out.
 */
export function taskFieldGroups(setup) {
  const shown = setup.fields.filter((f) => f.on && f.kind !== "tasks");
  const own = shown.filter((f) => f.custom);
  const parts = RICE_PROPS.map((p) => own.find((f) => f.prop === p && f.kind === "number"));
  const rice = parts.every(Boolean) ? parts : [];
  const known = FIELD_GROUPS.map(([name, keys]) => ({ name, fields: keys.map((k) => shown.find((f) => !f.custom && f.key === k)).filter(Boolean) }));
  const placed = new Set([...known.flatMap((g) => g.fields), ...rice]);
  return [...known, { name: "RICE", fields: rice }, { name: "Custom fields", fields: shown.filter((f) => !placed.has(f)) }]
    .filter((g) => g.fields.length);
}

/** What a setup saves as the `tasks` part of the marker: every field, so the file reads on its own. */
export function taskSetupJson(setup) {
  const fields = {};
  const custom = [];
  for (const f of setup.fields) {
    if (f.custom) {
      const c = { name: f.label, prop: f.prop, kind: f.kind };
      if (!f.on) c.on = false;
      if (f.kind === "choice") c.values = [...(f.values || [])];
      custom.push(c);
      continue;
    }
    const s = { on: !!f.on };
    if (f.prop !== f.key) s.prop = f.prop;
    if (f.values) s.values = [...f.values];
    if (f.kind === "sprint") { s.folder = f.folder; s.length_days = f.length_days; }
    if (f.kind === "number") s.unit = f.unit;
    fields[f.key] = s;
  }
  const out = { folder: setup.folder || "Tasks", fields };
  if (custom.length) out.custom = custom;
  return out;
}

/** What's wrong with a setup, in words, or "" when nothing is: e.g. two fields writing the same property. */
export function taskSetupProblem(setup) {
  const seen = new Map();
  const out = [setup.folder, ...setup.fields.map((f) => f.folder)].find(leadsOut);
  if (out) return `${out} can't be a folder here: a path with .. in it can lead out of the vault.`;
  for (const f of setup.fields) {
    if (!isFieldProp(f.prop)) {
      return `${f.label}: "${f.prop}" can't be a property name. Use letters, digits, _ and -, not starting with a digit${
        f.prop.toLowerCase() === "parent" ? ", and not parent, which places a page in the tree" : ""}.`;
    }
    const k = f.prop.toLowerCase();
    if (seen.has(k)) return `${seen.get(k)} and ${f.label} both use the property ${f.prop}.`;
    seen.set(k, f.label);
    if (f.on && f.kind === "choice" && !(f.values || []).length) return `${f.label} needs at least one value to choose from.`;
  }
  return "";
}

/**
 * The marker file's new text, keeping what's already in it: `repo` (when given) replaces the shared repo
 * settings, `tasks` (when given) the task setup, and anything else in the file stays.
 */
export function mergeMarker(existing, { repo = null, tasks } = {}) {
  let out = {};
  try {
    const data = JSON.parse(existing || "");
    if (data && typeof data === "object" && !Array.isArray(data)) out = data;
  } catch { /* not there yet, or not JSON: start again */ }
  if (repo) {
    for (const k of ["label", "branch", "vault", ...MARKER_PATHS]) delete out[k];
    const rest = out;
    out = { ...JSON.parse(markerText(repo)), ...rest };
  }
  if (tasks !== undefined) out.tasks = tasks;
  return JSON.stringify(out, null, 2) + "\n";
}

/**
 * Whether a note is a task under a setup: a Markdown note in its tasks folder (or deeper). A repo with
 * no setup keeps the old rule: a note in any `Tasks` folder.
 */
export function isSetupTask(setup, path) {
  if (!/\.md$/i.test(path)) return false;
  if (!setup?.configured) return isTaskPath(path);
  return path.toLowerCase().startsWith(`${setup.folder.toLowerCase()}/`);
}

/** The note's text with these properties set, adding front matter when it has none. `keep` leaves set ones alone. */
export function withProps(text, entries, { keep = false } = {}) {
  const src = toLf(text);
  const fm = splitFrontMatter(src);
  if (!fm) return entries.length ? `---\n${entries.map(([k, v]) => `${propKey(k)}: ${yamlValue(v)}`).join("\n")}\n---\n${src}` : src;
  const has = keep && propertyLines(fm.raw);
  const todo = keep ? entries.filter(([k]) => !findProperty(has, k)) : entries;
  return todo.length ? setProps(src, todo) : src;
}

/** A link field's value as a page name: `[[Name|alias]]` -> "Name". */
export const linkName = (v) => {
  const s = String(v ?? "").trim();
  const m = /^\[\[([^\]|#]+)(?:[#|][^\]]*)?\]\]$/.exec(s);
  return (m ? m[1] : s).trim();
};

/** What a field's control saves: link kinds become `[[Name]]` (a list of them for relations), numbers stay digits, empty stays empty. */
export function fieldValue(field, input) {
  if (field.kind === "tasks") return [...new Set((Array.isArray(input) ? input : [input]).map(linkName).filter(Boolean))].map((x) => `[[${x}]]`);
  const s = String(input ?? "").trim();
  if (!s) return "";
  if (["task", "sprint", "link"].includes(field.kind)) return `[[${linkName(s)}]]`;
  if (field.kind === "number") return Number.isFinite(Number(s)) ? String(Number(s)) : null;
  if (field.kind === "date") return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  return s;
}

/**
 * The properties a new task starts with: every field that's on, empty, except the choices, which start
 * at their first value; Priority at its middle one and Type at "Task" when it has one, so a new task
 * isn't the highest priority or an epic. Relations are left out until a task has some.
 */
export function newTaskProps(setup) {
  return setup.fields.filter((f) => f.on && f.kind !== "tasks").map((f) => {
    if (f.kind !== "choice" || !f.values?.length) return [f.prop, ""];
    if (f.key === "priority") return [f.prop, f.values[Math.floor((f.values.length - 1) / 2)]];
    if (f.key === "type") return [f.prop, f.values.find((v) => v.toLowerCase() === "task") || f.values[0]];
    return [f.prop, f.values[0]];
  });
}

/**
 * A new task's reviewer, when the setup has Reviewer on and the note doesn't name one yet: the person who
 * asked for it (its Requested by), else `who`, the person making it. The note's text, changed or not.
 */
export function withReviewer(setup, text, who = "") {
  const field = setup?.fields.find((f) => f.key === "reviewer" && f.on);
  if (!field) return text;
  // One plain line each (`reviewer: ""`, `requested_by: Ann`), read without a YAML parser.
  const props = propertyLines(splitFrontMatter(toLf(text))?.raw ?? "");
  const line = (prop) => {
    const p = findProperty(props, prop);
    const value = p ? p.text.slice(p.head.length || props.pad.length + prop.length + 1) : "";
    return value.trim().replace(/^(["'])(.*)\1$/, "$2").trim();
  };
  if (line(field.prop)) return text;
  const reviewer = line(fieldProp(setup, "requested_by")) || String(who ?? "").trim();
  return reviewer ? withProps(text, [[field.prop, reviewer]]) : text;
}

// ---- a page's contents and subpages ----

/** The block names that list a page's headings (```toc) and the pages under it (```subpages). */
export const PAGE_LIST_BLOCKS = ["toc", "subpages"];

/**
 * How deep a ```toc or ```subpages block goes, from its options (`depth:`): for toc, the smallest heading it
 * shows, 2 (`##`) to 6, default 3; for subpages, how many levels of pages under this one, 1 to 3, default 1.
 * Null when `depth` is not one of those.
 */
export function pageListDepth(kind, options) {
  const [min, max, fallback] = kind === "toc" ? [2, 6, 3] : [1, 3, 1];
  const raw = options?.depth;
  if (raw == null || String(raw).trim() === "") return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/**
 * A page's table of contents from its headings in order (`{ name, level }`, level 1 to 6): the `##` to
 * `depth` ones, nested under the heading above them. The page's title (`#`) is left out.
 */
export function tocTree(headings, depth = 3) {
  const root = { level: 1, children: [] };
  const stack = [root];
  for (const { name, level } of headings) {
    if (!(level >= 2 && level <= depth) || !String(name ?? "").trim()) continue;
    while (stack.length > 1 && stack.at(-1).level >= level) stack.pop();
    const node = { name, level, children: [] };
    stack.at(-1).children.push(node);
    stack.push(node);
  }
  return root.children;
}

/**
 * The pages whose `parent` property leads to `path`, by name, each with its own subpages down to `depth`
 * levels: `[{ path, children }]`. Pages with an `order` number come first, smallest first; the rest follow by
 * name. `resolve(target, from)` finds a link's page; `skip(path)` leaves pages out (a project's tasks, which
 * the board lists). A page shows once, even when parents loop.
 */
export function subpagesOf(notes, path, { resolve, skip = () => false, depth = 1 } = {}) {
  const under = new Map();
  const order = new Map();
  for (const n of notes) {
    if (skip(n.path)) continue;
    const target = linkTarget(n.props?.parent);
    const to = target ? resolve(target, n.path) : null;
    if (!to || to === n.path) continue;
    if (!under.has(to)) under.set(to, []);
    under.get(to).push(n.path);
    const o = n.props?.order;
    if (!blank(o) && Number.isFinite(Number(o))) order.set(n.path, Number(o));
  }
  const name = (p) => p.split("/").pop().replace(/\.md$/i, "");
  const rank = (p) => order.get(p) ?? Infinity;
  const seen = new Set([path]);
  const walk = (at, left) => {
    const kids = (under.get(at) || []).filter((p) => !seen.has(p))
      .sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1) || name(a).localeCompare(name(b)) || a.localeCompare(b));
    kids.forEach((p) => seen.add(p));
    return kids.map((p) => ({ path: p, children: left > 1 ? walk(p, left - 1) : [] }));
  };
  return walk(path, depth);
}

// ---- parent tasks and subtasks ----

/** The property a field of the setup is kept in (its key when there's no setup): `fieldProp(setup, "part_of")`. */
export const fieldProp = (setup, key) => setup?.fields.find((f) => f.key === key)?.prop || key;

/** The page a link property leads to, as a link target: `[[Epic]]` -> "Epic"; a list uses its first link. */
export function linkTarget(v) {
  const first = Array.isArray(v) ? v.find((x) => !blank(x)) : v;
  return blank(first) ? "" : linkName(first);
}

/** The project's successful completion state, shared by reviews and sprint capacity. */
export function finishedTaskStatus(setup = null) {
  return String(setup?.fields.find((f) => f.key === "status")?.values?.at(-1) || "Done").trim() || "Done";
}

/** Whether a status means the work is finished with success (not cancelled): only that one needs a test result. */
export const isFinishedStatus = (status, setup = null) => String(status ?? "").trim().toLowerCase() === finishedTaskStatus(setup).toLowerCase();

/** Whether a status means the work is over: Done, Cancelled, Won't do, or the last of the setup's statuses. */
export function isDoneStatus(status, setup = null) {
  const s = String(status ?? "").trim();
  if (!s) return false;
  return FINISHED.test(s) || s.toLowerCase() === finishedTaskStatus(setup).toLowerCase();
}

/**
 * The tasks under one task, from [{ path, props }]: the notes whose parent property (`prop`) links to
 * `path`, through `resolve(target, fromPath)`. The open ones first, then by ID and name; with how many are done.
 */
export function subtasksOf(notes, path, { prop = "part_of", resolve, setup = null } = {}) {
  const status = fieldProp(setup, "status");
  const tasks = notes
    .filter((n) => n.path !== path && linkTarget(n.props[prop]) && resolve(linkTarget(n.props[prop]), n.path) === path)
    .map((n) => ({ path: n.path, id: String(n.props.id ?? "").trim(), status: epicPaused(notes, n.path, { statusKey: status, typeKey: fieldProp(setup, "type"), parentKey: prop, resolve, done: value => isDoneStatus(value, setup), target: linkTarget }) ? "Paused" : String(n.props[status] ?? "").trim(), done: isDoneStatus(n.props[status], setup) }))
    .sort((a, b) => a.done - b.done || a.id.localeCompare(b.id, undefined, { numeric: true }) || a.path.localeCompare(b.path));
  return { tasks, done: tasks.filter((t) => t.done).length, total: tasks.length };
}

// ---- relations between tasks: blocked by, related, comes after, comes before ----

/**
 * The pages a list property links to, as link targets: `["[[A]]", "[[B]]"]` -> ["A", "B"]. One link, links
 * in a line of text, or a plain name count too; so does `[[A]]` left unquoted, which YAML reads as a list in a list.
 */
export function linkList(v) {
  if (blank(v)) return [];
  const items = Array.isArray(v) ? v.map(String) : [...String(v).matchAll(/\[\[[^\]]+\]\]/g)].map((m) => m[0]);
  if (!Array.isArray(v) && !items.length) items.push(String(v));
  return [...new Set(items.filter((x) => !blank(x)).map(linkName).filter(Boolean))];
}

/**
 * The relation fields that are on, in their order, each with its property and how it reads from the
 * other task (`reverse`): Blocked by / Blocks, Related, Comes after / Comes before. All four with no setup.
 */
export function relationFields(setup = null) {
  return TASK_FIELDS.filter((f) => f.kind === "tasks").map((f) => {
    const s = setup?.fields.find((x) => x.key === f.key);
    return { key: f.key, label: f.label, reverse: f.reverse, prop: s?.prop || f.key, on: s ? !!s.on : true };
  }).filter((f) => f.on);
}

/**
 * A task's relations both ways, from [{ path, props }]: its own links (from `props`, its properties now) and
 * the other tasks' links to it, which read the other way round (B blocked by A shows on A as "Blocks").
 * Groups [{ label, tasks }] in a fixed order, each task once ({ path, name, id, status, done, own, key });
 * `own` ones are in this task's own property `key` (`name` as written there), so they can be taken out here.
 * A link to no page keeps its name, with no path, and comes last.
 */
export function taskRelations(notes, path, props, { setup = null, resolve }) {
  const statusProp = fieldProp(setup, "status");
  const byPath = new Map(notes.map((n) => [n.path, n]));
  const groups = new Map();
  const add = (label, item) => {
    if (!groups.has(label)) groups.set(label, []);
    const list = groups.get(label);
    const same = list.find((x) => (item.path ? x.path === item.path : !x.path && x.name.toLowerCase() === item.name.toLowerCase()));
    if (!same) list.push(item);
    else if (item.own && !same.own) Object.assign(same, { own: true, key: item.key, name: item.name });
  };
  const about = (p) => {
    const n = byPath.get(p);
    return { id: String(n?.props.id ?? "").trim(), status: String(n?.props[statusProp] ?? "").trim(), done: isDoneStatus(n?.props[statusProp], setup) };
  };
  const fields = relationFields(setup);
  for (const f of fields) {
    for (const name of linkList(props?.[f.prop])) {
      const p = resolve(name, path);
      if (p === path) continue;
      add(f.label, p ? { path: p, name, ...about(p), own: true, key: f.key } : { path: null, name, id: "", status: "", done: false, own: true, key: f.key });
    }
    for (const n of notes) {
      if (n.path === path || !linkList(n.props[f.prop]).some((t) => resolve(t, n.path) === path)) continue;
      add(f.reverse, { path: n.path, name: "", ...about(n.path), own: false, key: f.key });
    }
  }
  const order = ["Blocked by", "Blocks", "Comes after", "Comes before", "Related"];
  return order.filter((l) => groups.get(l)?.length).map((label) => ({
    label,
    tasks: groups.get(label).sort((a, b) => !a.path - !b.path || a.done - b.done || a.id.localeCompare(b.id, undefined, { numeric: true }) || (a.path || a.name).localeCompare(b.path || b.name)),
  }));
}

/**
 * The tasks that wait on an open task, from [{ path, props }]: their Blocked by links a task that isn't done.
 * A link to no task doesn't block. Empty when the setup has Blocked by off.
 */
export function blockedTasks(notes, { setup = null, resolve }) {
  const field = relationFields(setup).find((f) => f.key === "blocked_by");
  if (!field) return new Set();
  const statusProp = fieldProp(setup, "status");
  const byPath = new Map(notes.map((n) => [n.path, n]));
  const out = new Set();
  for (const n of notes) {
    const open = linkList(n.props[field.prop]).some((t) => {
      const other = byPath.get(resolve(t, n.path));
      return other && other.path !== n.path && !isDoneStatus(other.props[statusProp], setup);
    });
    if (open) out.add(n.path);
  }
  return out;
}

/**
 * What can start and what waits, from every task's [{ path, props }], by the vault's own field names:
 * - `ready`: the tasks free to start, by the same rules as `suggestTasks`, that no open task blocks; each with `unblocks`,
 *   the open tasks whose Blocked by names it. The most of those first, then by priority and newest.
 * - `waiting`: the open tasks with an open blocker, each with `waits`, those blockers. By priority and newest.
 * - `circles`: groups of tasks that block each other, so none of them can start.
 * Every task is { path, id, status, assignee, priority }, with `missing`: the names in its Blocked by that lead to no task.
 * They don't block. Null when Blocked by is off in the setup.
 * `unread`: paths of tasks that nothing is known of. They're in neither list, but a task that names one waits for it,
 * as { unread: true }: it may be open.
 */
export function readyTasks(all, { setup = null, resolve, unread = [] }) {
  const field = relationFields(setup).find((f) => f.key === "blocked_by");
  if (!field) return null;
  const key = Object.fromEntries(["status", "assignee", "type", "priority"].map((k) => [k, fieldProp(setup, k)]));
  const text = (v) => String((Array.isArray(v) ? v.find((x) => !blank(x)) : v) ?? "").trim();
  /** A task's own fields as text; null for a value that can't be written as text: nobody knows then if it's taken. */
  const about = (n) => {
    try { return { id: text(n.props.id), names: linkList(n.props[field.prop]), ...Object.fromEntries(Object.entries(key).map(([k, prop]) => [k, text(n.props[prop])])) }; } catch { return null; }
  };
  const dark = new Set(unread);
  const notes = [...all.filter((n) => !dark.has(n.path)), ...[...dark].map((path) => ({ path, props: {} }))];
  const tasks = new Map();
  for (const n of notes) {
    const fields = about(n);
    if (fields && isDoneStatus(fields.status, setup)) continue;
    tasks.set(n.path, { path: n.path, waits: [], unblocks: [], missing: [], unread: !fields || dark.has(n.path), ...(fields ?? about({ props: {} })) });
  }
  const known = new Set(notes.map((n) => n.path));
  for (const n of notes) {
    const task = tasks.get(n.path);
    for (const name of task?.names ?? []) {
      const to = resolve(name, n.path);
      if (!known.has(to)) task.missing.push(name);
      else if (to !== n.path && tasks.has(to) && !task.waits.includes(tasks.get(to))) {
        task.waits.push(tasks.get(to));
        tasks.get(to).unblocks.push(task);
      }
    }
  }
  const order = byOrder();
  const sort = (list) => list.map((t) => ({ t, path: t.path, props: t })).sort(order).map((x) => x.t);
  const open = sort([...tasks.values()]);
  for (const t of open) for (const list of ["waits", "unblocks"]) t[list] = sort(t[list]);
  return {
    // `occupies` knows a setup's own word for In Progress, like Doing.
    ready: open.filter((t) => !t.unread && !t.waits.length && isFree({ props: t }) && !occupies({ [key.status]: t.status }, setup))
      .sort((a, b) => b.unblocks.length - a.unblocks.length),
    waiting: open.filter((t) => t.waits.length),
    circles: blockCircles(open),
  };
}

/** The groups of tasks that wait for each other, each in the order its members are in `tasks`. */
function blockCircles(tasks) {
  // Take away what can come free, one after another; what's left is in a circle or waits for one.
  const open = new Map(tasks.map((t) => [t, t.waits.length]));
  const free = tasks.filter((t) => !t.waits.length);
  for (let t; (t = free.pop());) {
    open.delete(t);
    for (const next of t.unblocks) {
      open.set(next, open.get(next) - 1);
      if (!open.get(next)) free.push(next);
    }
  }
  const reach = (from, way) => {
    const seen = new Set(), todo = [from];
    for (let t; (t = todo.pop());) for (const next of t[way]) if (open.has(next) && !seen.has(next)) { seen.add(next); todo.push(next); }
    return seen;
  };
  const circles = [], done = new Set();
  for (const t of tasks) {
    if (!open.has(t) || done.has(t)) continue;
    const before = reach(t, "waits");
    if (!before.has(t)) continue;
    const after = reach(t, "unblocks"), circle = tasks.filter((x) => before.has(x) && after.has(x));
    for (const x of circle) done.add(x);
    circles.push(circle);
  }
  return circles;
}

/**
 * Why `parentPath` can't be `path`'s parent, or "" when it can: a task can't be its own parent, nor sit
 * under one of its own subtasks (at any depth), which would make a loop.
 */
export function parentProblem(notes, path, parentPath, { prop = "part_of", resolve } = {}) {
  if (!parentPath) return "";
  const name = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  if (parentPath === path) return "A task can't be its own parent.";
  const parentOf = new Map(notes.map((n) => [n.path, linkTarget(n.props[prop]) ? resolve(linkTarget(n.props[prop]), n.path) : null]));
  const seen = new Set();
  for (let p = parentOf.get(parentPath); p && !seen.has(p); p = parentOf.get(p)) {
    if (p === path) return `${name(parentPath)} is already under ${name(path)}, so it can't be its parent.`;
    seen.add(p);
  }
  return "";
}

/** The task a parent picker's text means: an ID (`C-12`, any case) or a task's name; null when none. */
export function findTask(notes, input) {
  const s = linkName(input).toLowerCase();
  if (!s) return null;
  const name = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "").toLowerCase();
  return notes.find((n) => String(n.props.id ?? "").trim().toLowerCase() === s)
    || notes.find((n) => name(n.path) === s)
    || notes.find((n) => { const id = String(n.props.id ?? "").trim().toLowerCase(); return id && s.startsWith(id + " ") && name(n.path) === s.slice(id.length + 1); })
    || null;
}

// ---- task IDs in text: links and the picker ----

/**
 * A task ID in text, like `C-42` or `T-45`: a capital letter (then up to nine capitals or digits), a hyphen and a
 * number; not right after a letter, a digit or one of `-_/#.@`, and not followed by more of a word. Group 1 is what
 * comes before the ID, group 2 the ID.
 */
export const TASK_REF = /(^|[^\p{L}\p{N}\-_/#.@`])([A-Z][A-Z0-9]{0,9}-\d+)(?![\p{L}\p{N}_]|-[\p{L}\p{N}])/gu;

/** Every task that has an ID, as [{ id, path, name }] (`name` is the note's file name, what `[[...]]` links to), newest ID first. */
export function taskIds(notes) {
  return (notes || [])
    .map((n) => ({ id: String(n.props?.id ?? "").trim(), path: n.path, name: n.path.slice(n.path.lastIndexOf("/") + 1).replace(/\.md$/i, "") }))
    .filter((t) => /^[A-Z][A-Z0-9]{0,9}-\d+$/.test(t.id))
    .sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
}

/**
 * The tasks a picker offers for `typed`, an ID's prefix and what follows it: `C-` offers every `C-` task, `C-12` those
 * whose ID starts with `C-12`, `C-link` (or `C-link-task`) those whose name has each word. At most `limit`, newest
 * first. Null when no task's ID has that prefix, so `UTF-8` or `e-mail` opens nothing.
 */
export function matchTaskRefs(tasks, typed, limit = 30) {
  const m = /^([A-Z][A-Z0-9]*-)(.*)$/s.exec(typed);
  if (!m) return null;
  const [, prefix, rest] = m;
  const own = tasks.filter((t) => t.id.startsWith(prefix) && /^\d+$/.test(t.id.slice(prefix.length)));
  if (!own.length) return null;
  const q = rest.toLowerCase();
  const words = q.split("-").filter(Boolean);
  const found = /^\d+$/.test(q) ? own.filter((t) => t.id.slice(prefix.length).startsWith(q))
    : own.filter((t) => words.every((w) => t.name.toLowerCase().includes(w)));
  return found.slice(0, limit);
}

/** Each task's ID by its path (a Map), from `taskIds`' list: what the file list shows before a task's name. */
export const taskIdsByPath = (tasks) => new Map((tasks || []).map((t) => [t.path, t.id]));

/**
 * How well a task's ID answers a search in the file list, ignoring case: 2 when it's the whole ID (`t-3`), 1 when the
 * ID starts with it (`t-`, `T-1` for T-12), 0 when not, or when there's no ID.
 */
export function taskIdMatch(id, query) {
  const q = String(query ?? "").trim().toLowerCase();
  const own = String(id ?? "").toLowerCase();
  if (!q || !own) return 0;
  return own === q ? 2 : own.startsWith(q) ? 1 : 0;
}

// ---- sprints ----

/** A date property as `YYYY-MM-DD`: YAML gives a Date, JSON a string; "" when it isn't one. */
export function isoDay(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return /^\d{4}-\d\d-\d\d/.exec(String(v ?? "").trim())?.[0] ?? "";
}

/**
 * A file's address on GitHub, from a repo ({ owner, repo, branch }) and its path in the repo: each part of the branch
 * and the path encoded, the slashes kept, so spaces, `#` and letters like `ł` work. The branch is `main` when empty.
 */
export function githubFileUrl({ owner, repo, branch }, path) {
  const segs = (s) => String(s).split("/").filter(Boolean).map(encodeURIComponent).join("/");
  return `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/blob/${segs(branch || "main")}/${segs(path)}`;
}

/** `YYYY-MM-DD` plus some days. */
export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * How far a sprint is in time on `today` (all `YYYY-MM-DD`, both days counted): `days` long, `day` is today's
 * number in it, `left` the days still to go with today, and `share` the part of it gone by (0 on the first
 * morning, 1 once it ended). Before it starts, `day` is 0 and `startsIn` says in how many days. Null without
 * both dates, or when the end comes before the start.
 */
export function sprintTime(start, end, today) {
  const at = (d) => Date.parse(`${d}T00:00:00Z`) / 86400000;
  if (!start || !end || !today || at(end) < at(start)) return null;
  const days = at(end) - at(start) + 1;
  if (at(today) < at(start)) return { days, day: 0, left: days, share: 0, startsIn: at(start) - at(today) };
  const day = Math.min(days + 1, at(today) - at(start) + 1);
  return { days, day: Math.min(day, days), left: Math.max(0, days - day + 1), share: Math.min(1, (day - 1) / days), startsIn: 0 };
}

const noteName = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");

/**
 * The sprint notes, from [{ path, props }] with `start`, `end` and `goal`, the latest start first,
 * each with where it stands on `today`: "now", "next" (the first one after today), "later" or "past".
 */
export function sprints(notes, today) {
  const list = notes.map((n) => ({ path: n.path, name: noteName(n.path), start: isoDay(n.props.start), end: isoDay(n.props.end),
    goal: String(n.props.goal ?? "").trim() }))
    .sort((a, b) => (b.start || "").localeCompare(a.start || "") || b.name.localeCompare(a.name, undefined, { numeric: true }));
  const now = (s) => s.start && s.start <= today && (!s.end || s.end >= today);
  const next = list.filter((s) => s.start > today).at(-1);
  return list.map((s) => ({ ...s, when: now(s) ? "now" : s === next ? "next" : s.start > today ? "later" : "past" }));
}

/**
 * The sprint a ```sprint block's `sprint:` line names, from `sprints()`: `current` (or `now`) is the one going on
 * today, `next` the next one to start, else a sprint's name or `[[link]]` (any case; `resolve` turns a link into
 * a path, when given). Null when there's none.
 */
export function pickSprint(list, said, resolve = null) {
  const s = linkName(said).toLowerCase();
  if (!s) return null;
  if (s === "current" || s === "now") return list.find((x) => x.when === "now") ?? null;
  if (s === "next") return list.find((x) => x.when === "next") ?? null;
  const path = resolve?.(linkName(said));
  return list.find((x) => x.path === path) ?? list.find((x) => x.name.toLowerCase() === s) ?? null;
}

/** The sprint picker's order: the current sprint, the next one, then the rest, the latest first. */
export function sprintChoices(list) {
  const rank = { now: 0, next: 1 };
  return [...list].sort((a, b) => (rank[a.when] ?? 2) - (rank[b.when] ?? 2));
}

/**
 * The sprint after `last` (the latest one): its name counts on ("Sprint 12" -> "Sprint 13"), it starts the
 * day after `last` ends (or today, if that's later) and lasts `days`.
 */
export function nextSprint(last, days, today) {
  const m = /^(.*?)(\d+)$/.exec(last?.name ?? "");
  const name = m ? `${m[1]}${Number(m[2]) + 1}` : last ? `${last.name} 2` : "Sprint 1";
  const after = last?.end ? addDays(last.end, 1) : "";
  const start = after > today ? after : today;
  return { name, start, end: addDays(start, Math.max(1, days) - 1) };
}

/**
 * The average completed work in the three most recent ended sprints, or fewer when that's all the vault has.
 * Estimates are used only when every completed task in those sprints has one; otherwise the unit is tasks.
 */
export function sprintCapacity(sprintNotes, tasks, { today, sprintProp = "sprint", statusProp = "status", estimateProp = "estimate", resolve, setup = null } = {}) {
  const past = sprints(sprintNotes, today).filter((s) => s.end && s.end < today)
    .sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start) || a.path.localeCompare(b.path)).slice(0, 3);
  const finalStatus = finishedTaskStatus(setup).toLowerCase();
  const doneBySprint = past.map((s) => ({ sprint: s, tasks: tasks.filter((n) => {
    const target = linkTarget(n.props[sprintProp]);
    const done = String(n.props[statusProp] ?? "").trim().toLowerCase();
    return target && resolve(target, n.path) === s.path && done === finalStatus;
  }) }));
  const completed = doneBySprint.flatMap((x) => x.tasks);
  const hasEstimates = completed.length > 0 && completed.every((n) => !blank(n.props[estimateProp]) && Number.isFinite(Number(n.props[estimateProp])));
  const unit = hasEstimates ? (setup?.fields.find((f) => f.key === "estimate")?.unit || "points") : "tasks";
  const value = (n) => hasEstimates ? Number(n.props[estimateProp]) : 1;
  const samples = doneBySprint.map(({ sprint, tasks: done }) => ({ name: sprint.name, value: done.reduce((sum, n) => sum + value(n), 0) }));
  return samples.length ? { unit, samples, average: samples.reduce((sum, x) => sum + x.value, 0) / samples.length } : null;
}

/** Starting unassigned work assigns the current person; existing ownership and epics stay intact. */
export function workAssigneeProps(props, { setup = null, person = "" } = {}) {
  const field = setup?.fields.find((f) => f.key === "assignee"), prop = fieldProp(setup, "assignee");
  if (!String(person).trim() || (setup?.configured && !field?.on) || !blank(props[prop])
    || String(props[fieldProp(setup, "status")] ?? "").trim().toLowerCase() !== "in progress"
    || String(props[fieldProp(setup, "type")] ?? "").trim().toLowerCase() === "epic") return [];
  return [[prop, String(person).trim()]];
}

/** Property edits for work happening now. Completed work and epics keep their history. */
export function workSprintProps(props, { setup = null, current = null } = {}) {
  const field = setup?.fields.find((f) => f.key === "sprint");
  if (!current || (setup?.configured && !field?.on)
    || String(props[fieldProp(setup, "status")] ?? "").trim().toLowerCase() !== "in progress"
    || String(props[fieldProp(setup, "type")] ?? "").trim().toLowerCase() === "epic") return [];
  const prop = field?.prop || "sprint", value = `[[${current.name}]]`;
  return linkName(props[prop]) === current.name ? [] : [[prop, value]];
}

/** The free, oldest-first backlog tasks to offer for a sprint, with the capacity-fit suggestions preselected. */
export function sprintBacklogPlan(tasks, { capacity = null, sprintProp = "sprint", statusProp = "status", assigneeProp = "assignee", typeProp = "type", priorityProp = "priority", estimateProp = "estimate", setup = null, carried = [] } = {}) {
  const configured = setup?.fields.find((f) => f.key === "priority")?.values?.map((v) => String(v).toLowerCase());
  const rankOf = (n) => {
    const priority = String(n.props[priorityProp] ?? "").trim().toLowerCase();
    return configured?.length ? (configured.indexOf(priority) < 0 ? configured.length : configured.indexOf(priority))
      : rank({ props: { priority } });
  };
  const candidates = tasks.filter((n) => blank(n.props[sprintProp]) && blank(n.props[assigneeProp])
    && !NOT_FREE.test(String(n.props[statusProp] ?? "").trim()) && !isDoneStatus(n.props[statusProp], setup)
    && String(n.props[typeProp] ?? "").trim().toLowerCase() !== "epic")
    .sort((a, b) => {
      return rankOf(a) - rankOf(b) || idNum(a) - idNum(b) || a.path.localeCompare(b.path);
    });
  if (!capacity) return candidates.map((note) => ({ ...note, recommended: false }));
  const cost = (n) => capacity.unit !== "tasks" && !blank(n.props[estimateProp]) && Number.isFinite(Number(n.props[estimateProp]))
    ? Number(n.props[estimateProp]) : 1;
  let used = carried.reduce((sum, n) => sum + cost(n), 0);
  return candidates.map((note) => {
    const size = cost(note);
    const recommended = used + size <= capacity.average;
    if (recommended) used += size;
    return { ...note, recommended, planCost: size };
  });
}

/**
 * The top tasks to start when sprints are in use, from [{ path, props }]: the free tasks (as `suggestTasks`
 * picks them) whose sprint property (`prop`) links to the current sprint's note (`now`, a path); when it has
 * none left, a few from the next sprint's (`next`), each with `nextSprint: true`. Null when there's neither
 * a current nor a next sprint, so the top tasks are picked from all tasks, as without sprints.
 */
export function sprintSuggestions(notes, { areas = [], count = 3, prop = "sprint", now = null, next = null, resolve, blocked = null, order }) {
  if (!now && !next) return null;
  const inSprint = (path) => (n) => !!linkTarget(n.props[prop]) && resolve(linkTarget(n.props[prop]), n.path) === path;
  const current = now ? suggestTasks(notes.filter(inSprint(now)), { areas, count, blocked, order }) : [];
  if (current.length || !next) return current;
  return suggestTasks(notes.filter(inSprint(next)), { areas, count, blocked, order }).map((n) => ({ ...n, nextSprint: true }));
}

/**
 * A sprint note's `capacity`, how much each person can take in it, as { people: [{ name, capacity }], bad }: a list
 * (`["Alex 8", "Sam 5"]`; an entry's last word is the number, and `Alex: 8` works too), one such text (several split
 * by commas) or a map (`Alex: 8`). `bad` has the entries that can't be read, or that name someone again, as written.
 * Null when there's none.
 */
export function capacityEntries(value) {
  const people = [], bad = [];
  const add = (who, size, written) => {
    const name = splitAssignee(who).name, n = typeof size === "object" ? "" : String(size ?? "").trim();
    if (!name || !/^\d+(\.\d+)?$/.test(n) || people.some((p) => assigneeMatches(name, { name: p.name, login: p.name }))) bad.push(written);
    else people.push({ name, capacity: Number(n) });
  };
  const read = (v) => {
    if (blank(v)) return;
    if (typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      for (const [who, size] of Object.entries(v)) add(who, size, `${who}: ${size !== null && typeof size === "object" ? JSON.stringify(size) : size ?? ""}`.trim());
      return;
    }
    const text = (v instanceof Date ? isoDay(v) : typeof v === "object" ? JSON.stringify(v) : String(v)).trim();
    const m = /^(.*?)\s*[:\s]\s*(\S+)$/.exec(text);
    add(m?.[1], m?.[2], text);
  };
  (Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [value]).forEach(read);
  return people.length || bad.length ? { people, bad } : null;
}

/**
 * Each person's planned estimate against their capacity (`given`, from `capacityEntries`), for a sprint's `tasks`
 * ([{ assignee, points }]): the people with a capacity in its order, then the others who have tasks, with a null
 * capacity. `over` is how much more than the capacity is planned (0 when it fits or there's none). As in the sprint's
 * other sums, a task without an estimate adds nothing (`unestimated` counts them), and an assignee is one person:
 * a task with several counts for that group, not for each of them. Tasks nobody has are left out.
 */
function sprintLoad(tasks, given) {
  const people = given.people.map((p) => ({ ...p, planned: 0, tasks: 0, unestimated: 0 }));
  for (const t of tasks) {
    const name = splitAssignee(t.assignee).name.replace(/,(?=\S)/g, ", "); // a list of people comes as "Ann,Bo"
    if (!name) continue;
    let p = people.find((x) => assigneeMatches(name, { name: x.name, login: x.name }));
    if (!p) people.push(p = { name, capacity: null, planned: 0, tasks: 0, unestimated: 0 });
    p.tasks++;
    if (t.points == null) p.unestimated++;
    else p.planned += t.points;
  }
  const round = (n) => Number(n.toFixed(2)); // 0.1 + 0.2 isn't over 0.3
  return people.map((p) => ({ ...p, planned: round(p.planned), over: p.capacity == null ? 0 : Math.max(0, round(p.planned - p.capacity)) }));
}

/**
 * A sprint's tasks: those whose sprint property links to it, grouped by status in the setup's order (others
 * after), with how many are done and, when estimates are on, how much of the estimate. With an `owner`
 * ({ name, login }, either may be empty), `mine` says the same for that person's tasks (their agent's too);
 * null without one. With the sprint note's `capacity`, `load` is { unit, people, bad }: each person's planned
 * estimate against it (`sprintLoad`) and the entries that can't be read; null without one.
 */
export function sprintTasks(notes, path, { setup = null, resolve, owner = null, capacity = null }) {
  const prop = fieldProp(setup, "sprint");
  const statusProp = fieldProp(setup, "status");
  const assigneeProp = fieldProp(setup, "assignee");
  const estimate = setup?.fields.find((f) => f.key === "estimate");
  const order = (setup?.fields.find((f) => f.key === "status")?.values ?? []).map((v) => v.toLowerCase());
  const tasks = notes
    .filter((n) => linkTarget(n.props[prop]) && resolve(linkTarget(n.props[prop]), n.path) === path)
    .map((n) => {
      const points = Number(n.props[estimate?.prop ?? "estimate"]);
      return { path: n.path, id: String(n.props.id ?? "").trim(), status: String(n.props[statusProp] ?? "").trim(),
        assignee: String(n.props[assigneeProp] ?? "").trim(), done: isDoneStatus(n.props[statusProp], setup), points: Number.isFinite(points) && !blank(n.props[estimate?.prop ?? "estimate"]) ? points : null };
    })
    .sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }) || a.path.localeCompare(b.path));
  const groups = [];
  for (const t of tasks) {
    let g = groups.find((x) => x.status.toLowerCase() === t.status.toLowerCase());
    if (!g) groups.push(g = { status: t.status, tasks: [] });
    g.tasks.push(t);
  }
  const at = (s) => { const i = order.indexOf(s.toLowerCase()); return i < 0 ? order.length + (s ? 0 : 1) : i; };
  groups.sort((a, b) => at(a.status) - at(b.status));
  const paused = tasks.filter(t => isPausedStatus(t.status));
  const active = tasks.filter(t => !isPausedStatus(t.status));
  const sum = (list) => list.reduce((n, t) => n + (t.points ?? 0), 0);
  const hasPoints = active.some((t) => t.points != null);
  const unit = estimate?.unit ?? "points";
  const ownerSet = !!owner && (!!foldName(owner.name) || !!String(owner.login ?? "").trim());
  const given = capacityEntries(capacity);
  const own = ownerSet ? active.filter((t) => assigneeMatches(t.assignee, owner)) : [];
  return {
    groups, paused: paused.length, total: active.length, done: active.filter((t) => t.done).length,
    points: hasPoints ? { done: sum(active.filter((t) => t.done)), total: sum(active), unit } : null,
    open: active.filter((t) => !t.done),
    load: given ? { unit, people: sprintLoad(active, given), bad: given.bad } : null,
    mine: ownerSet ? {
      total: own.length, done: own.filter((t) => t.done).length,
      points: own.some((t) => t.points != null) ? { done: sum(own.filter((t) => t.done)), total: sum(own), unit } : null,
    } : null,
  };
}

// ---- a task's commits ----

const COMMIT_LINK = /^\[([^\]]*)\]\((https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/commit\/([0-9a-f]{7,40}))\)\s*(.*)$/i;
const COMMIT_URL = /^(https:\/\/github\.com\/([^/\s]+\/[^/\s]+)\/commit\/([0-9a-f]{7,40}))\s*(.*)$/i;

/**
 * A task's `commits` property as a list, the newest first: each line is
 * `[abc1234](https://github.com/owner/repo/commit/<sha>) the first line of the message` (as the Task
 * commits Action writes them, oldest first), or a bare commit address. Anything else is left out.
 * Resolves to [{ short, url, repo, title }], with `repo` in lower case.
 */
export function taskCommitLinks(value) {
  const list = Array.isArray(value) ? value : value == null || value === "" ? [] : [value];
  const out = [];
  for (const v of list) {
    const s = String(v ?? "").trim();
    let m = COMMIT_LINK.exec(s);
    if (m) { out.push({ short: m[4].slice(0, 7), url: m[2], repo: m[3].toLowerCase(), title: m[5].trim() }); continue; }
    m = COMMIT_URL.exec(s);
    if (m) out.push({ short: m[3].slice(0, 7), url: m[1], repo: m[2].toLowerCase(), title: m[4].trim() });
  }
  return out.reverse();
}


/** Group cards using the same property names as the project's task fields. */
export function boardColumns(notes, options, setup, { sprint = null, resolve, identity = null } = {}) {
  const statuses = options.columns.length ? options.columns : setup.fields.find((field) => field.key === "status").values;
  const columns = statuses.map((status) => ({ status, cards: [] }));
  const byStatus = new Map(columns.map((column) => [column.status.toLowerCase(), column]));
  const keys = Object.fromEntries(["status", "priority", "area", "assignee", "type", "sprint"]
    .map((key) => [key, fieldProp(setup, key)]));
  const areas = options.areas.map(foldName);
  const types = options.types.map(foldName);
  const who = options.assignee;
  const term = (value) => String(value ?? "").trim();
  for (const { path, props } of notes) {
    const status = term(props[keys.status]);
    const column = byStatus.get(status.toLowerCase());
    const type = foldName(props[keys.type]);
    if (!column || type === "epic" || (types.length && !types.includes(type))) continue;
    const rawArea = props[keys.area];
    const area = (Array.isArray(rawArea) ? rawArea : term(rawArea).split(",")).map(linkName).filter(Boolean);
    const assignee = term(props[keys.assignee]);
    if (areas.length && !area.some((value) => areas.includes(foldName(value)))) continue;
    if (who && !assigneeMatches(assignee, { name: who, login: who })) continue;
    if (identity && !assigneeMatches(assignee, identity)) continue;
    if (options.sprint && (!sprint || resolve?.(linkTarget(props[keys.sprint]), path) !== sprint.path)) continue;
    column.cards.push({ path, status, id: term(props.id), priority: term(props[keys.priority]), assignee, area });
  }
  return columns;
}


/** Visible lanes, including an explicit empty lane; area cards may occur in more than one row. */
export function boardLanes(columns, notes, mode, setup, resolve) {
  if (!mode) return [{ key: "", label: "", value: "", columns }];
  const field = mode === "epic" ? "part_of" : mode;
  const prop = fieldProp(setup, field), type = fieldProp(setup, "type");
  const byPath = new Map(notes.map(n => [n.path, n]));
  const lanes = new Map();
  const add = (value, label = value) => {
    const key = String(value).toLowerCase();
    if (!lanes.has(key)) lanes.set(key, { key, label, value, columns: columns.map(c => ({ status: c.status, cards: [] })) });
    return lanes.get(key);
  };
  if (mode === "epic") {
    for (const n of notes) if (String(n.props[type] ?? "").trim().toLowerCase() === "epic") add(n.path, [n.props.id, n.path.split("/").at(-1).replace(/\.md$/i, "")].filter(Boolean).join(" "));
  } else if (mode === "area" || mode === "type") {
    for (const value of setup.fields.find(f => f.key === mode)?.values ?? []) if (mode !== "type" || value.toLowerCase() !== "epic") add(value);
  }
  const none = add("", "No " + mode);
  for (const [i, column] of columns.entries()) for (const card of column.cards) {
    const props = byPath.get(card.path)?.props ?? {};
    const laneCard = { ...card, laneRaw: props[prop] };
    let values;
    if (mode === "epic") {
      const seen = new Set([card.path]); let from = card.path, target = linkTarget(props[prop]), epic = "";
      while (target) {
        const path = resolve?.(target, from), parent = byPath.get(path);
        if (!parent || seen.has(path)) break;
        seen.add(path);
        if (String(parent.props[type] ?? "").trim().toLowerCase() === "epic") { epic = path; break; }
        from = path; target = linkTarget(parent.props[prop]);
      }
      values = epic ? [epic] : [];
    } else values = mode === "area" ? card.area : [String(props[prop] ?? "").trim()].filter(Boolean);
    for (const value of new Map(values.map(v => String(v).trim()).filter(Boolean).map(v=>[v.toLowerCase(),v])).values()) add(value).columns[i].cards.push(laneCard);
    if (!values.length) none.columns[i].cards.push(laneCard);
  }
  return [...lanes.values()].sort((a,b) => !a.key ? 1 : !b.key ? -1 : a.label.localeCompare(b.label));
}

/** Moving an area replaces its source value; the empty lane clears the field. */
export function boardLaneEdits(card, mode, from, to, setup, notes, resolve) {
  if (!mode || from.key === to.key) return [];
  const prop = fieldProp(setup, mode === "epic" ? "part_of" : mode);
  let value = to.value;
  if (mode === "area") {
    const kept = card.area.filter(a => a.toLowerCase() !== from.value.toLowerCase());
    value = to.value ? [...new Map([...kept, to.value].map(v=>[v.toLowerCase(),v])).values()] : [];
  } else if (mode === "epic" && value) {
    const target = notes.find(n => n.path === value);
    if (!target || String(target.props[fieldProp(setup,"type")] ?? "").trim().toLowerCase() !== "epic") throw Error("The target epic is no longer available.");
    const problem = parentProblem(notes, card.path, value, { prop, resolve });
    if (problem) throw Error(problem);
    value = `[[${value.replace(/\.md$/i, "")}]]`;
  }
  return [[prop, value]];
}

/** A ```delivery-plan block's options, one per line: rows, sprints, past, areas, unplanned. */
export function deliveryPlanOptions(src) {
  const options = { rows: "epic", sprints: 4, past: 1, areas: [], unplanned: false };
  const seen = new Set();
  for (const line of String(src ?? "").split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const m = /^\s*([a-z]+)\s*:\s*(.*?)\s*$/i.exec(line);
    const key = m?.[1].toLowerCase();
    if (!m || !["rows", "sprints", "past", "areas", "unplanned"].includes(key)) throw Error("Use rows, sprints, past, areas or unplanned in a delivery-plan block.");
    if (seen.has(key)) throw Error(`The delivery-plan option ${key} is repeated.`);
    seen.add(key);
    const value = m[2];
    if (key === "rows") {
      if (!["epic", "area"].includes(value.toLowerCase())) throw Error("Rows must be epic or area.");
      options.rows = value.toLowerCase();
    } else if (key === "sprints" || key === "past") {
      const n = Number(value), [low, high] = key === "sprints" ? [1, 12] : [0, 12];
      if (!/^\d+$/.test(value) || n < low || n > high) throw Error(key === "sprints" ? "Sprints must be a whole number from 1 to 12." : "Past must be a whole number from 0 to 12.");
      options[key] = n;
    } else if (key === "areas") {
      const areas = new Map();
      for (const v of value.split(",").map((x) => x.trim()).filter(Boolean)) if (!areas.has(foldName(v))) areas.set(foldName(v), v);
      options.areas = [...areas.values()];
    } else {
      if (!/^(yes|no|show|hide)$/i.test(value)) throw Error("Unplanned must be yes or no.");
      options.unplanned = /^(yes|show)$/i.test(value);
    }
  }
  return options;
}

/**
 * A delivery plan: the sprints in view as columns, oldest first, and one row per epic (or area) with the tasks each
 * sprint holds. `sprintList` is from `sprints()`. A task is in the sprint its sprint property links to; one with no
 * sprint but a due date is in the dated sprint that holds that day. A card is flagged when a task in its `blocked_by`
 * is open and lands in a later sprint (or in none). Epics are rows, not cards. Sprints without a start date are left
 * out of the timeline; `undated` counts them. `hidden` counts the planned tasks outside the sprints in view.
 */
export function deliveryPlan(notes, sprintList, options, setup, { resolve, today }) {
  const key = Object.fromEntries(["status", "assignee", "area", "type", "part_of", "sprint", "due", "blocked_by"]
    .map((k) => [k, fieldProp(setup, k)]));
  const term = (v) => String(v ?? "").trim();
  const dated = sprintList.filter((s) => s.start)
    .sort((a, b) => a.start.localeCompare(b.start) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const order = new Map(dated.map((s, i) => [s.path, i]));
  const byPath = new Map(notes.map((n) => [n.path, n]));
  const isEpic = (n) => foldName(n?.props[key.type]) === "epic";
  // Where a task lands: its sprint link, else the dated sprint holding its due day.
  const lands = (n) => {
    const target = linkTarget(n.props[key.sprint]);
    if (target) {
      const path = resolve?.(target, n.path);
      const linked = dated.find((s) => s.path === path) ?? dated.find((s) => s.name.toLowerCase() === linkName(target).toLowerCase());
      if (linked) return { sprint: linked, via: "sprint" };
      if (sprintList.some((s) => s.path === path)) return { sprint: null, via: "undated" };
    }
    const due = isoDay(n.props[key.due]);
    const holder = due ? dated.find((s) => s.start <= due && (s.end || s.start) >= due) : null;
    return holder ? { sprint: holder, via: "due", due } : { sprint: null, via: "" };
  };
  const anchor = Math.max(0, [dated.findIndex((s) => s.when === "now"), dated.findIndex((s) => s.when === "next")].find((i) => i >= 0) ?? dated.length - 1);
  const first = Math.max(0, Math.min(anchor - options.past, dated.length - options.sprints));
  const columns = dated.slice(first, first + options.sprints).map((s) => ({ ...s, release: s.end || "" }));
  const shown = new Set(columns.map((s) => s.path));
  if (options.unplanned) columns.push({ path: "", name: "Unplanned", start: "", end: "", goal: "", when: "", release: "" });
  const areaOf = (n) => {
    const raw = n.props[key.area];
    return (Array.isArray(raw) ? raw : term(raw).split(",")).map(linkName).filter(Boolean);
  };
  const wanted = options.areas.map(foldName);
  const epicOf = (n) => {
    const seen = new Set([n.path]);
    let from = n.path, target = linkTarget(n.props[key.part_of]);
    while (target) {
      const path = resolve?.(target, from), parent = byPath.get(path);
      if (!parent || seen.has(path)) return "";
      if (isEpic(parent)) return path;
      seen.add(path); from = path; target = linkTarget(parent.props[key.part_of]);
    }
    return "";
  };
  const rows = new Map();
  const row = (value, label) => {
    const k = value.toLowerCase();
    if (!rows.has(k)) rows.set(k, { key: k, label, value, cells: columns.map(() => []) });
    return rows.get(k);
  };
  let hidden = 0;
  for (const n of notes) {
    if (isEpic(n)) continue;
    const area = areaOf(n);
    if (wanted.length && !area.some((a) => wanted.includes(foldName(a)))) continue;
    const status = term(n.props[key.status]), done = isDoneStatus(status, setup);
    const where = lands(n);
    const column = where.sprint ? (shown.has(where.sprint.path) ? columns.findIndex((c) => c.path === where.sprint.path) : -1)
      : options.unplanned && !done && where.via !== "undated" ? columns.length - 1 : -1;
    if (column < 0) { if (where.sprint) hidden++; continue; }
    const at = where.sprint ? order.get(where.sprint.path) : Infinity;
    const blockers = [];
    for (const target of (Array.isArray(n.props[key.blocked_by]) ? n.props[key.blocked_by] : [n.props[key.blocked_by]]).map(linkTarget).filter(Boolean)) {
      const blocker = byPath.get(resolve?.(target, n.path));
      if (!blocker || isDoneStatus(blocker.props[key.status], setup)) continue;
      const there = lands(blocker), when = there.sprint ? order.get(there.sprint.path) : Infinity;
      if (when > at || (when === Infinity && at !== Infinity)) blockers.push({ path: blocker.path, id: term(blocker.props.id), sprint: there.sprint?.name ?? "" });
    }
    const card = { path: n.path, id: term(n.props.id), status, assignee: term(n.props[key.assignee]), done,
      sprint: where.sprint?.path ?? "", sprintRaw: n.props[key.sprint] ?? "", via: where.via, due: where.due ?? "", blockers };
    const values = options.rows === "epic" ? [epicOf(n)].filter(Boolean) : area;
    for (const value of new Map(values.map((v) => [v.toLowerCase(), v])).values()) {
      const epic = byPath.get(value);
      row(value, options.rows === "epic" ? [term(epic?.props.id), noteName(value)].filter(Boolean).join(" ") : value).cells[column].push(card);
    }
    if (!values.length) row("", options.rows === "epic" ? "No epic" : "No area").cells[column].push(card);
  }
  const rank = (c) => (c.done ? 1 : 0);
  for (const r of rows.values()) for (const cell of r.cells) cell.sort((a, b) => rank(a) - rank(b) || idNum({ props: { id: a.id } }) - idNum({ props: { id: b.id } }) || a.path.localeCompare(b.path));
  return {
    columns, hidden, undated: sprintList.length - dated.length, today,
    rows: [...rows.values()].sort((a, b) => !a.key ? 1 : !b.key ? -1 : a.label.localeCompare(b.label, undefined, { numeric: true })),
  };
}

/**
 * The edit that moves a delivery-plan card to another sprint (`target` a sprint from the plan, or the Unplanned
 * column, whose path is empty). Work in progress stays in the current sprint: saving it puts it back there anyway.
 */
export function deliveryMoveEdits(card, target, setup, current = null) {
  if ((target?.path ?? "") === card.sprint) return [];
  if (foldName(card.status) === "in progress" && current && target?.path !== current.path)
    throw Error(`${card.id || "This task"} is in progress, so it stays in ${current.name}. Change its status first to plan it elsewhere.`);
  return [[fieldProp(setup, "sprint"), target?.path ? `[[${target.name}]]` : ""]];
}

/** Tasks waiting for this person's review. A declared reviewer takes precedence over the assignee. */
export function reviewTasks(notes, setup, identity, statuses = ["Testing"]) {
  const status = fieldProp(setup, "status"), type = fieldProp(setup, "type");
  const reviewer = fieldProp(setup, "reviewer"), assignee = fieldProp(setup, "assignee");
  const waiting = new Set(statuses.map(foldName).filter(Boolean));
  const matches = (value) => (Array.isArray(value) ? value : [value]).some((v) => {
    const person = splitAssignee(v).name;
    return !/^[^@\s]+@[^@\s]+$/.test(person) && assigneeMatches(person, identity);
  });
  return notes.filter(({ props }) => {
    const declared = props[reviewer];
    const hasReviewer = (Array.isArray(declared) ? declared : [declared]).some((v) => String(v ?? "").trim());
    return waiting.has(foldName(props[status])) && !isDoneStatus(props[status], setup)
      && foldName(props[type]) !== "epic" && matches(hasReviewer ? declared : props[assignee]);
  }).sort((a, b) => idNum(b) - idNum(a) || a.path.localeCompare(b.path)).map(({ path, props }) => ({
    path, id: props.id, status: String(props[status] ?? ""),
  }));
}

/** Only the status edit for a task this person can still review; null when it moved. */
export function reviewDoneProps(note, setup, identity, statuses = ["Testing"]) {
  if (!reviewTasks([note], setup, identity, statuses).length) return null;
  const done = finishedTaskStatus(setup);
  return [[fieldProp(setup, "status"), done]];
}

/** The open tasks assigned to the person's GitHub login or vault name. */
export function assignmentTasks(notes, setup, identity) {
  const key = fieldProp(setup, "assignee");
  const status = fieldProp(setup, "status");
  const type = fieldProp(setup, "type");
  return notes.filter(({ props }) => {
    const assignee = splitAssignee(props[key]).name;
    return !/^[^@\s]+@[^@\s]+$/.test(assignee) && assigneeMatches(assignee, identity)
      && !isDoneStatus(props[status], setup) && foldName(props[type]) !== "epic";
  }).sort((a, b) => idNum(b) - idNum(a) || a.path.localeCompare(b.path)).map(({ path, props }) => ({
    path, id: props.id,
    key: JSON.stringify([path, props[key], props[ASSIGNMENT_ID] ?? ""]),
  }));
}

export function sortAssignments(tasks, seen) {
  const known = new Set(seenList(seen));
  const out = { open: [], seen: [] };
  for (const task of tasks) (known.has(task.key) ? out.seen : out.open).push(task);
  return out;
}

export function withSeenAssignments(seen, add, tasks) {
  const known = new Set([...seenList(seen), ...add.map((task) => task.key)]);
  return tasks.map((task) => task.key).filter((key) => known.has(key));
}

/**
 * The inbox property with the seen items **Resolve all** resolved, which leaves them out of the Seen fold. They stay in `seen_mentions`
 * and `seen_assignments` too, so they never come back as new, and the Inbox dot and the overview don't count them.
 */
export const SEEN_RESOLVED = "seen_resolved";

/** The seen mentions and assignments still shown under Seen: those whose key isn't in the resolved list. */
export function shownSeen({ mentions = [], assignments = [] }, resolved) {
  const gone = new Set(seenList(resolved));
  return {
    mentions: mentions.filter((m) => !gone.has(mentionKey(m.path, m))),
    assignments: assignments.filter((t) => !gone.has(t.key)),
  };
}

/**
 * The inbox's lists after **Resolve all**, as [property, value] entries: each seen list the box read (`found`, the
 * mentions, or `tasks`, the assignments; null when the box didn't read that kind, so it's left as it was) keeps
 * only what still exists, and every seen item is resolved. The resolved list keeps only keys still seen.
 */
export function resolveAllSeen(props, { found = null, tasks = null }) {
  const mentions = found ? withSeenMentions(props[SEEN_MENTIONS], [], found) : seenList(props[SEEN_MENTIONS]);
  const assignments = tasks ? withSeenAssignments(props[SEEN_ASSIGNMENTS], [], tasks) : seenList(props[SEEN_ASSIGNMENTS]);
  return [
    ...(found ? [[SEEN_MENTIONS, mentions]] : []),
    ...(tasks ? [[SEEN_ASSIGNMENTS, assignments]] : []),
    [SEEN_RESOLVED, [...new Set([...mentions, ...assignments])]],
  ];
}

/** The resolved list kept to the keys still in one of the seen lists, so it never outgrows them. */
export function keptResolved(resolved, seenMentions, seenAssignments) {
  const seen = new Set([...seenList(seenMentions), ...seenList(seenAssignments)]);
  return seenList(resolved).filter((k) => seen.has(k));
}

// ---- tags and star ratings on any note ----

/** A note's tags, from its `tags` (or `tag`) property only: a list or a comma/space separated text, `#` left out. */
export function noteTags(props) {
  const raw = props?.tags ?? props?.tag;
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/[,\s]+/) : [];
  return [...new Set(list.filter((t) => t != null && t !== "").map((t) => String(t).trim().replace(/^#/, "")).filter(Boolean))];
}

/** Tags are the same tag whatever their case. */
export const tagKey = (tag) => String(tag).replace(/^#/, "").trim().toLowerCase();

export const RATING_MAX = 5;

/** A note's star rating, 0 to 5, from its `rating` property; null when it has none (or it isn't a whole number in range). */
export function noteRating(props) {
  const raw = props?.rating;
  if (raw == null || raw === "") return null;
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\s*\d+\s*$/.test(raw) ? Number(raw) : NaN;
  return Number.isInteger(n) && n >= 0 && n <= RATING_MAX ? n : null;
}

/** The note without this property; the rest stays as it is. */
function withoutProp(text, key) {
  const src = toLf(text), fm = splitFrontMatter(src);
  const old = fm && findProperty(propertyLines(fm.raw), key);
  if (!old) return src;
  const raw = (fm.raw.slice(0, old.from) + fm.raw.slice(old.to + 1)).replace(/\n$/, "");
  return `---\n${raw}${src.slice(4 + fm.raw.length)}`;
}

/**
 * The note with its `banner` property set (src/banner.js), or taken out with `null`. Properties that held nothing else go
 * too, so that a note with none before is again as it was.
 */
export function withBanner(text, value) {
  if (value !== null) return withProps(text, [["banner", value]]);
  const next = withoutProp(text, "banner"), fm = splitFrontMatter(next);
  return next !== toLf(text) && fm && !fm.raw.trim() ? next.slice(fm.length) : next;
}

/** The note with `rating: n` in its front matter (made when it has none); `null` takes the rating out. */
export function withRating(text, n) {
  const src = toLf(text);
  if (n == null) return withoutProp(src, "rating");
  if (!Number.isInteger(n) || n < 0 || n > RATING_MAX) throw new Error(`A rating is 0 to ${RATING_MAX} stars.`);
  return withProps(src, [["rating", String(n)]]);
}

/** Every tag in these notes ([{ path, props }]) with how many notes have it: the most used first, then by name. */
export function tagCounts(notes) {
  const counts = new Map();
  for (const n of notes) {
    for (const tag of noteTags(n.props)) {
      const key = tagKey(tag);
      const seen = counts.get(key);
      if (seen) seen.count++;
      else counts.set(key, { tag, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/**
 * The notes with every tag in `tags` and a rating that passes `stars`: null for any, "unrated" for none, or a number
 * for at least that many stars. The best rated first (unrated last), then by name.
 */
export function findNotes(notes, { tags = [], stars = null } = {}) {
  const want = tags.map(tagKey);
  const name = (p) => p.slice(p.lastIndexOf("/") + 1).replace(/\.md$/i, "");
  return notes
    .map((n) => ({ ...n, tags: noteTags(n.props), rating: noteRating(n.props) }))
    .filter((n) => {
      const have = new Set(n.tags.map(tagKey));
      if (!want.every((t) => have.has(t))) return false;
      if (stars === "unrated") return n.rating == null;
      if (typeof stars === "number") return n.rating != null && n.rating >= stars;
      return true;
    })
    .sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1) || name(a.path).localeCompare(name(b.path)));
}

/** The Find page's filter in its address: `tag=` (each picked tag) and `stars=` (1 to 5, or "unrated"). */
export function findParams(params) {
  const tags = [...new Set(params.getAll("tag").map((t) => t.replace(/^#/, "").trim()).filter(Boolean))];
  const s = params.get("stars");
  const stars = s === "unrated" ? "unrated" : /^[1-5]$/.test(s ?? "") ? Number(s) : null;
  return { tags, stars };
}

/** The address of the Find page for a vault, with a filter. */
export function findHref(repoId, { tags = [], stars = null } = {}) {
  const q = new URLSearchParams();
  if (repoId) q.set("vault", repoId);
  for (const t of tags) q.append("tag", t);
  if (stars != null) q.set("stars", String(stars));
  const s = q.toString();
  return `#/find${s ? `?${s}` : ""}`;
}

/** The Backlog page's filter in its address: `status=` (each picked status) and `done=1` to list finished tasks too. */
export function backlogParams(params) {
  const statuses = [...new Set(params.getAll("status").map((s) => s.trim()).filter(Boolean))];
  return { statuses, done: params.get("done") === "1" };
}

/** The address of the Backlog page for a vault, with a filter. */
export function backlogHref(repoId, { statuses = [], done = false } = {}) {
  const q = new URLSearchParams();
  if (repoId) q.set("vault", repoId);
  for (const s of statuses) q.append("status", s);
  if (done) q.set("done", "1");
  const s = q.toString();
  return `#/backlog${s ? `?${s}` : ""}`;
}

/**
 * Every task of a vault for the Backlog page, from [{ path, props }] (the tasks folder's notes):
 * [{ path, name, id, status, priority, assignee, area, type, sprint, done }]. Finished tasks only with `done`;
 * `statuses` keeps those statuses (any case); `q` keeps the tasks whose name, ID, assignee, area or type has it.
 * Sorted by status in the setup's order (unknown ones after, no status last), then by priority in the setup's
 * order, then the newest first (the highest ID number), then by name. An older Waiting sorts as Paused.
 */
export function backlogTasks(notes, setup = null, { statuses = [], done = false, q = "" } = {}) {
  const text = (v) => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean).join(", ") : String(v ?? "").trim());
  const values = (key) => (setup?.fields.find((f) => f.key === key)?.values ?? TASK_FIELDS.find((f) => f.key === key).values)
    .map((v) => v.toLowerCase());
  const statusOrder = values("status"), priorityOrder = values("priority");
  const rank = (order, v) => {
    if (!v) return order.length + 1;
    const i = order.indexOf(v.toLowerCase());
    return i < 0 ? order.length : i;
  };
  const pausedAt = statusOrder.indexOf("paused");
  const statusRank = (v) => (pausedAt >= 0 && /^waiting$/i.test(v) ? pausedAt : rank(statusOrder, v));
  const number = (id) => Number(/(\d+)\s*$/.exec(id)?.[1] ?? -1);
  const want = new Set(statuses.map((s) => s.toLowerCase()));
  const needle = q.trim().toLowerCase();
  return notes
    .map((n) => {
      const prop = (key) => text(n.props?.[fieldProp(setup, key)]);
      const status = prop("status");
      return {
        path: n.path, name: n.path.slice(n.path.lastIndexOf("/") + 1).replace(/\.md$/i, ""), id: text(n.props?.id),
        status, priority: prop("priority"), assignee: prop("assignee"), area: prop("area"), type: prop("type"),
        sprint: linkName(prop("sprint")), done: isDoneStatus(status, setup),
      };
    })
    .filter((t) => (done || !t.done)
      && (!want.size || want.has(t.status.toLowerCase()))
      && (!needle || [t.name, t.id, t.assignee, t.area, t.type].some((v) => v.toLowerCase().includes(needle))))
    .sort((a, b) => statusRank(a.status) - statusRank(b.status)
      || rank(priorityOrder, a.priority) - rank(priorityOrder, b.priority)
      || number(b.id) - number(a.id)
      || a.name.localeCompare(b.name));
}
