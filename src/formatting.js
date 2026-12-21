// Selection-aware Markdown edits, with no DOM or network access.
import { splitFrontMatter, findNavBlock } from "./vault.js";

export const FORMAT_ACTIONS = [
  { id: "bold", label: "Bold", mark: "B", shortcut: "Mod-b" },
  { id: "italic", label: "Italic", mark: "I", shortcut: "Mod-i" },
  { id: "bullets", label: "Bulleted list", mark: "\u2022" },
  { id: "numbers", label: "Numbered list", mark: "1." },
  { id: "checklist", label: "Checklist", icon: "todo" },
  { id: "quote", label: "Quote", icon: "quote" },
  { id: "code", label: "Code", icon: "code" },
  { id: "link", label: "Web link", icon: "link" },
];

const SAMPLES = { bold: "bold text", italic: "italic text", code: "code", bullets: "List item", numbers: "List item", checklist: "Something to do", quote: "Quote", h1: "Heading", h2: "Heading", h3: "Heading" };
const LIST = /^([-+*]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?/;
const PREFIX = { bullets: /^\s*[-+*][ \t]+(?!\[[ xX]\](?:\s|$))/, numbers: /^\s*\d+[.)][ \t]+/, checklist: /^\s*[-+*][ \t]+\[[ xX]\](?:\s|$)/, quote: /^\s*>[ \t]?/ };

// Recognize complete bold spans, including either nesting order of italic.
// Only matching selection boundaries qualify; partial words keep the normal edit.
function italicBoldChange(text, from, to) {
  for (const bold of ["**", "__"]) {
    for (const italic of ["*", "_", ""]) {
      for (const outerItalic of [true, false]) {
        const open = outerItalic ? italic + bold : bold + italic;
        const close = outerItalic ? bold + italic : italic + bold;
        const boundaries = [0, outerItalic ? italic.length : bold.length, open.length];
        for (const edge of boundaries) {
          const start = from - edge, end = to + edge;
          if (start < 0 || end > text.length) continue;
          const span = text.slice(start, end);
          if (!span.startsWith(open) || !span.endsWith(close) || span.length <= open.length * 2) continue;
          // Keep this shortcut to one simple span. Nested syntax, escaped markers and
          // separate spans need individual selections rather than guessed delimiters.
          const body = span.slice(open.length, -close.length);
          if (/[*_`\\\r\n]/.test(body) || /^\s|\s$/.test(body) || (open.includes("_") && /[\p{L}\p{N}]/u.test((text[start - 1] || "") + (text[end] || ""))) || /[*_]/.test(text[start - 1] || "") || /[*_]/.test(text[end] || "")) continue;
          const mark = italic ? bold : "*" + bold;
          const tail = italic ? bold : bold + "*";
          return { from: start, to: end, insert: mark + body + tail,
            anchor: start + mark.length, head: start + mark.length + body.length };
        }
      }
    }
  }
  return null;
}

/** A single undoable replacement, or null when the selection is not editable note text. */
export function formattingChange(text, from, to, action, { vault = false } = {}) {
  if (!Number.isInteger(from) || !Number.isInteger(to)) return null;
  [from, to] = [Math.max(0, Math.min(from, to, text.length)), Math.min(text.length, Math.max(from, to, 0))];
  const picked = text.slice(from, to);
  let change;
  const replace = (start, end, insert, anchor = start, head = start + insert.length) => ({ from: start, to: end, insert, anchor, head });
  if (action === "bold" || action === "italic" || (action === "code" && !picked.includes("\n"))) {
    const runs = action === "code" ? [...picked.matchAll(/`+/g)].map((m) => m[0].length) : [];
    const mark = action === "bold" ? "**" : action === "italic" ? "*" : "`".repeat(Math.max(1, ...runs.map((n) => n + 1)));
    const n = mark.length;
    const italicBoundary = action !== "italic" || (text[from - n - 1] !== "*" && text[to + n] !== "*");
    const codeWrap = action === "code" && /^(`+)([\s\S]+?)\1$/.exec(picked);
    const italicBold = action === "italic" && italicBoldChange(text, from, to);
    if (italicBold) {
      change = italicBold;
    } else if (action === "italic" && /\*{2}|_{2}/.test(picked)) {
      return null;
    } else if (codeWrap && codeWrap[2] && !codeWrap[2].startsWith("`") && !codeWrap[2].endsWith("`")) {
      change = replace(from, to, codeWrap[2]);
    } else if (picked.length > n * 2 && picked.startsWith(mark) && picked.endsWith(mark)) {
      const inside = picked.slice(n, -n);
      change = replace(from, to, inside);
    } else if (from >= n && text.slice(from - n, from) === mark && text.slice(to, to + n) === mark && italicBoundary) {
      change = replace(from - n, to + n, picked);
    } else {
      const body = picked.trim() || SAMPLES[action];
      const leading = picked.trim() ? picked.slice(0, picked.indexOf(body)) : "";
      const trailing = picked.trim() ? picked.slice(picked.indexOf(body) + body.length) : "";
      const pad = action === "code" && (body.startsWith("`") || body.endsWith("`")) ? " " : "";
      const insert = leading + mark + pad + body + pad + mark + trailing;
      const anchor = from + leading.length + n + pad.length;
      change = replace(from, to, insert, anchor, anchor + body.length);
    }
  } else if (action === "code") {
    const n = Math.max(3, ...[...picked.matchAll(/`+/g)].map((m) => m[0].length + 1));
    const fence = "`".repeat(n), lead = from && text[from - 1] !== "\n" ? "\n" : "", tail = to < text.length && text[to] !== "\n" ? "\n" : "";
    const insert = `${lead}${fence}\n${picked}\n${fence}${tail}`;
    const anchor = from + lead.length + n + 1;
    change = replace(from, to, insert, anchor, anchor + picked.length);
  } else if (action === "link") {
    const url = /^https?:\/\/[^\s]+$/.test(picked) ? picked : "https://example.com";
    const label = url === picked ? "link text" : picked || "link text";
    const insert = `[${label}](${url})`;
    const anchor = from + (url === picked ? 1 : label.length + 3);
    change = replace(from, to, insert, anchor, anchor + (url === picked ? label.length : url.length));
  } else if (["h1", "h2", "h3", "paragraph", "bullets", "numbers", "checklist", "quote"].includes(action)) {
    const start = from === 0 ? 0 : text.lastIndexOf("\n", from - 1) + 1;
    const last = to > from && text[to - 1] === "\n" ? to - 1 : to;
    const next = text.indexOf("\n", last), end = next < 0 ? text.length : next;
    const before = text.slice(start, end), empty = !before && from === to;
    const lines = empty && action !== "paragraph" ? [SAMPLES[action]] : before.split("\n");
    const nonempty = lines.filter((s) => s.trim());
    const remove = !!PREFIX[action] && nonempty.length > 0 && nonempty.every((s) => PREFIX[action].test(s));
    let number = 0;
    const insert = lines.map((line) => {
      if (!line.trim()) return line;
      if (/^h[123]$/.test(action) || action === "paragraph") {
        const body = line.replace(/^ {0,3}#{1,6}(?:[ \t]+|$)/, "");
        return (action === "paragraph" ? "" : "#".repeat(Number(action[1])) + " ") + body;
      }
      if (action === "quote") return remove ? line.replace(/^([ \t]*)>[ \t]?/, "$1") : "> " + line;
      const indent = line.match(/^[ \t]*/)[0], body = line.slice(indent.length).replace(LIST, "");
      if (remove) return indent + body;
      const prefix = action === "bullets" ? "- " : action === "numbers" ? `${++number}. ` : "- [ ] ";
      return indent + prefix + body;
    }).join("\n");
    let anchor = start, head = start + insert.length;
    if (empty && SAMPLES[action]) {
      anchor = start + insert.indexOf(SAMPLES[action]);
      head = anchor + SAMPLES[action].length;
    } else if (from === to) {
      anchor = head = Math.max(start, Math.min(start + insert.length, from + insert.length - before.length));
    }
    change = replace(start, end, insert, anchor, head);
  } else return null;
  const fm = splitFrontMatter(text);
  const nav = vault && findNavBlock(text);
  if (fm && change.from < fm.length) return null;
  if (nav && change.from <= nav.to && change.to >= nav.from) return null;
  return change;
}
