// Markdown preview: wikilinks, embeds, callouts, task checkboxes.
// `env` (passed to render) supplies { resolve(target) -> path|null, href(path, heading), fromPath, depth }.
// Icons, embedded pages, base views and Mermaid diagrams are left as placeholders (`data-icon`, `.embed-page`, `.embed-base`,
// `.mermaid-diagram`) for the app to fill, and so are the blocks in src/blocks/ (each writes its own).

import { MarkdownIt } from "../vendor/vendor.js";
import { BLOCK_FOR_FENCE, blockPlaceholder } from "./blocks/index.js";
export { TOP_TASKS_COUNT, TOP_TASKS_SPRINTS, TOP_TASKS_FIELDS, topTasksOptions } from "./blocks/top-tasks.js";
export { ATTENTION_SHOWS, attentionOptions } from "./blocks/needs-attention.js";
export { boardOptions } from "./blocks/board.js";
export { APP_BLOCKS, appBlockOptions } from "./blocks/task-boxes.js";
import { parseWikilink, isImagePath, mediaKind, prepareForPreview, MENTION, TASK_REF, NOTE_SECTIONS, fenceLanguage, commentHeader, reviewLists, reviewPictures } from "./vault.js";


/** Callout kinds and the icon each shows. */
const CALLOUT_ICONS = {
  abstract: "abstract", summary: "abstract", tldr: "abstract", info: "info", note: "note", todo: "todo",
  tip: "tip", hint: "tip", important: "danger", success: "success", check: "success", done: "success",
  question: "question", help: "question", faq: "question", warning: "warning", caution: "warning",
  attention: "warning", failure: "failure", fail: "failure", missing: "failure", danger: "danger",
  error: "danger", bug: "bug", example: "todo", quote: "quote", cite: "quote", nav: "",
};

function wikilinkRule(state, silent) {
  const { src, pos } = state;
  const embed = src.charCodeAt(pos) === 0x21 /* ! */;
  const start = embed ? pos + 1 : pos;
  if (!src.startsWith("[[", start)) return false;
  const end = src.indexOf("]]", start + 2);
  if (end < 0) return false;
  const inner = src.slice(start + 2, end);
  if (!inner.trim() || inner.includes("\n") || inner.includes("[[")) return false;
  if (!silent) {
    const token = state.push(embed ? "wikiembed" : "wikilink", "", 0);
    token.meta = parseWikilink(inner);
  }
  state.pos = end + 2;
  return true;
}

/**
 * `@login` in text becomes a `mention` token (the app makes it a link to that person's inbox). Not inside a
 * link or code (code spans and fences aren't text tokens), and not in an email address (see `MENTION`).
 */
function mentionRule(state) {
  splitText(state, (s) => s.includes("@"), MENTION, (m) => ({ type: "mention", content: `@${m[2]}`, meta: { login: m[2] } }));
}

/**
 * In a task's sections (```description, ```comments, …), a task ID like `C-42` becomes a `task_ref` token; the app
 * makes it a link to that task when the vault has one, and leaves any other as text (see `TASK_REF`).
 */
function taskRefRule(state) {
  if (!state.env?.inNoteSection) return;
  splitText(state, (s) => /[A-Z][A-Z0-9]*-\d/.test(s), TASK_REF, (m) => ({ type: "task_ref", content: m[2], meta: { id: m[2] } }));
}

/**
 * Splits text tokens (not inside a link; code isn't text) where `re` matches: group 1 stays text, and the rest of
 * the match becomes the token `make(match)` gives ({ type, content, meta }). `quick` skips text that can't match.
 */
function splitText(state, quick, re, make) {
  for (const block of state.tokens) {
    if (block.type !== "inline" || !block.children) continue;
    const out = [];
    let inLink = 0;
    for (const t of block.children) {
      if (t.type === "link_open") inLink++;
      else if (t.type === "link_close") inLink--;
      if (t.type !== "text" || inLink > 0 || !quick(t.content)) { out.push(t); continue; }
      let last = 0;
      for (const m of t.content.matchAll(re)) {
        const at = m.index + m[1].length;
        const { type, content, meta } = make(m);
        if (at > last) out.push(Object.assign(new state.Token("text", "", 0), { content: t.content.slice(last, at) }));
        out.push(Object.assign(new state.Token(type, "", 0), { content, meta }));
        last = at + content.length;
      }
      if (!last) { out.push(t); continue; }
      if (last < t.content.length) out.push(Object.assign(new state.Token("text", "", 0), { content: t.content.slice(last) }));
    }
    block.children = out;
  }
}

/** `> [!kind]+ Title` blockquotes become callouts. Runs before inline parsing, on raw text. */
function calloutRule(state) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== "blockquote_open") continue;
    const inline = tokens[i + 2];
    if (tokens[i + 1]?.type !== "paragraph_open" || inline?.type !== "inline") continue;
    const lines = inline.content.split("\n");
    const m = /^\[!([\w-]+)\]([+-]?)[ \t]*(.*)$/.exec(lines[0]);
    if (!m) continue;
    let depth = 0, j = i;
    for (; j < tokens.length; j++) {
      if (tokens[j].type === "blockquote_open") depth++;
      else if (tokens[j].type === "blockquote_close" && --depth === 0) break;
    }
    const meta = { kind: m[1].toLowerCase(), fold: m[2], title: m[3] };
    tokens[i].type = "callout_open";
    tokens[i].meta = meta;
    if (tokens[j]) { tokens[j].type = "callout_close"; tokens[j].meta = meta; }
    const rest = lines.slice(1).join("\n");
    if (rest.trim()) inline.content = rest;
    else tokens.splice(i + 1, 3);
  }
}

/** `- [ ] task` list items get a checkbox that knows its source line. */
function taskRule(state) {
  const tokens = state.tokens;
  for (let i = 2; i < tokens.length; i++) {
    const inline = tokens[i];
    if (inline.type !== "inline" || tokens[i - 1].type !== "paragraph_open" || tokens[i - 2].type !== "list_item_open") continue;
    const first = inline.children?.[0];
    const m = first?.type === "text" && /^\[([ xX])\](?=\s|$)\s?/.exec(first.content);
    if (!m) continue;
    first.content = first.content.slice(m[0].length);
    const box = new state.Token("html_inline", "", 0);
    const line = inline.map ? inline.map[0] + (state.env.lineOffset ?? 0) : -1;
    box.content = `<input type="checkbox" class="task" data-line="${line}"${m[1] === " " ? "" : " checked"}> `;
    inline.children.unshift(box);
    tokens[i - 2].attrJoin("class", "task-item");
  }
}

/** Headings carry their plain text, so `[[Page#Heading]]` can find them. */
function headingRule(state) {
  const tokens = state.tokens;
  for (let i = 0; i < tokens.length - 1; i++) {
    if (tokens[i].type !== "heading_open") continue;
    const text = (tokens[i + 1].children || []).map((c) => c.content).join("").trim();
    tokens[i].attrSet("data-heading", text);
  }
}

/**
 * With `env.sourceLines`, each block carries the source line it starts on (`data-src-line`), counted from the top of
 * the whole note, so the app can keep Edit and Read on the same part of it (src/align.js).
 */
function sourceLineRule(state) {
  if (!state.env?.sourceLines) return;
  const offset = state.env.lineOffset ?? 0;
  for (const token of state.tokens) {
    if (token.map && token.nesting !== -1 && token.type !== "inline") token.attrSet("data-src-line", String(token.map[0] + offset));
  }
}

/**
 * What follows a picture's name or description after a `|`: a width (`|300` or `|300x200`), and `pixel` for pixel art,
 * which is drawn sharp. Beside `pixel` a width can stand on either side of it: `|pixel|128`, `|128|pixel`.
 */
export function pictureText(text) {
  const parts = String(text).split("|").map((part) => part.replace(/\\$/, "").trim()); // `\|` inside a table
  const size = (part) => /^(\d+)(?:x\d+)?$/.exec(part)?.[1];
  const options = parts.slice(1), rest = options.filter((part) => !/^pixel$/i.test(part)), pixel = rest.length < options.length;
  if (!pixel) return { alt: parts[0], width: (options.length === 1 && size(options[0])) || "", pixel };
  return { alt: [parts[0], ...rest.filter((part) => !size(part))].filter(Boolean).join(" | "), width: rest.map(size).find(Boolean) || "", pixel };
}

/**
 * Draws a loaded picture as pixel art: sharp, and as wide as the whole multiple of its file's width nearest to the
 * width asked for (`data-width`) that fits its place. One that must be smaller than its file stays smooth: leaving
 * pixels out would spoil it. So does a review's small picture.
 */
export function drawPixelArt(img) {
  const own = img.naturalWidth, asked = +img.dataset.width || own;
  if (!own || img.closest('[data-section="review"]')) return;
  let times = asked < own ? 0 : Math.round(asked / own);
  while (times) {
    img.style.width = `${own * times}px`;
    const shown = img.offsetWidth; // less when its place is narrower; 0 while it's folded away, where max-width still holds it in
    if (!shown || shown >= own * times) break;
    times = Math.min(times - 1, Math.floor(shown / own));
  }
  img.classList.toggle("pixel-art", times > 0);
  if (!times) img.style.width = img.dataset.width ? `${asked}px` : "";
}

/** Draws a picture as pixel art as soon as it has loaded. */
export function pixelArt(img) {
  if (img.complete && img.naturalWidth) drawPixelArt(img);
  else img.addEventListener("load", () => drawPixelArt(img), { once: true });
}

export function createMarkdown() {
  const md = new MarkdownIt({ html: true, linkify: true, breaks: true });
  // `.md` is a web domain (Moldova's), so a note's file name like `art.md#heading` would become a link to
  // http://art.md/. A bare address (no `http://`, no `www.`) whose host ends in `.md` stays text.
  const match = md.linkify.match.bind(md.linkify);
  md.linkify.match = (text) => (match(text) || [])
    .filter((m) => m.schema || /^www\./i.test(m.raw) || !/\.md$/i.test(m.raw.split(/[/?#:]/)[0]));
  const esc = md.utils.escapeHtml;
  md.inline.ruler.before("link", "wikilink", wikilinkRule);
  md.core.ruler.after("block", "callouts", calloutRule);
  md.core.ruler.after("inline", "tasks", taskRule);
  md.core.ruler.after("inline", "headings", headingRule);
  md.core.ruler.push("mentions", mentionRule);
  md.core.ruler.push("task_refs", taskRefRule);
  md.renderer.rules.task_ref = (tokens, idx) => `<span class="task-ref" data-task-id="${esc(tokens[idx].meta.id)}">${esc(tokens[idx].meta.id)}</span>`;
  md.core.ruler.after("callouts", "source_lines", sourceLineRule);
  md.renderer.rules.mention = (tokens, idx) => `<span class="mention" data-login="${esc(tokens[idx].meta.login)}">@${esc(tokens[idx].meta.login)}</span>`;

  md.renderer.rules.list_item_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const inline = tokens[idx + 2];
    if (env.inComments && token.level === 1 && inline?.type === "inline" && commentHeader(inline.content)) {
      token.attrJoin("class", "posted-comment");
    }
    return self.renderToken(tokens, idx, options);
  };

  // ![cabin|pixel](cabin.png): the word is an option, not a part of the picture's description.
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx], text = self.renderInlineAsText(token.children, options, env), { alt, width, pixel } = pictureText(text);
    token.attrSet("alt", pixel ? alt : text);
    if (pixel) { token.attrSet("data-pixel", "1"); token.attrSet("data-width", width); }
    return self.renderToken(tokens, idx, options);
  };

  const linkHtml = ({ target, heading, alias }, env) => {
    const path = target ? env.resolve(target) : env.fromPath;
    const text = alias || (target ? (heading ? `${target} › ${heading}` : target) : heading || "");
    return `<a class="wikilink${path ? "" : " missing"}" href="${esc(path ? env.href(path, heading) : "#")}"`
      + ` data-path="${esc(path || "")}" data-heading="${esc(heading || "")}" data-target="${esc(target)}"`
      + `${path ? "" : ' title="No page has this name"'}>${esc(text)}</a>`;
  };

  md.renderer.rules.wikilink = (tokens, idx, _o, env) => linkHtml(tokens[idx].meta, env);

  md.renderer.rules.wikiembed = (tokens, idx, _o, env) => {
    const link = tokens[idx].meta;
    if (isImagePath(link.target)) {
      const path = env.resolve(link.target);
      if (!path) return `<span class="embed-note missing">Missing image: ${esc(link.target)}</span>`;
      const { width, pixel } = pictureText(`|${link.alias || ""}`);
      return `<span class="embed-img" data-path="${esc(path)}" data-width="${width}"${pixel ? ' data-pixel="1"' : ""} data-alt="${esc(link.target)}"></span>`;
    }
    if (mediaKind(link.target)) {
      // Audio or video: the app puts a small player there (`fillMedia`), with the file fetched like an image.
      const path = env.resolve(link.target);
      const kind = mediaKind(link.target);
      if (!path) return `<span class="embed-note missing">Missing ${kind}: ${esc(link.target)}</span>`;
      return `<span class="embed-media" data-path="${esc(path)}" data-kind="${kind}" data-alt="${esc(link.alias || link.target)}"></span>`;
    }
    if (/\.base$/i.test(link.target)) {
      // A base: the app fills the placeholder with its table. Inside an embedded page it stays a link.
      const path = env.resolve(link.target);
      if (!path) return `<span class="embed-note missing">Missing view: ${esc(link.target)}</span>`;
      if (env.depth) return `<span class="embed-note">${linkHtml(link, env)}</span>`;
      return `<span class="embed-base" data-path="${esc(path)}" data-target="${esc(link.target)}"></span>`;
    }
    const path = env.resolve(link.target);
    if (!path || env.depth) return `<span class="embed-note">${linkHtml(link, env)}</span>`;
    return `<span class="embed-page" data-path="${esc(path)}" data-heading="${esc(link.heading || "")}">`
      + `<span class="embed-head">${linkHtml(link, env)}</span><span class="embed-body"></span></span>`;
  };

  md.renderer.rules.callout_open = (tokens, idx, _o, env) => {
    const { kind, fold, title } = tokens[idx].meta;
    const icon = CALLOUT_ICONS[kind] ?? "note";
    const titleHtml = md.renderInline(title || kind[0].toUpperCase() + kind.slice(1), env);
    const head = `${icon ? `<span class="callout-icon" data-icon="${icon}"></span>` : ""}<span class="callout-text">${titleHtml}</span>`;
    const at = lineAttr(tokens[idx]);
    if (fold) return `<details class="callout" data-callout="${esc(kind)}"${at}${fold === "+" ? " open" : ""}><summary class="callout-title">${head}</summary><div class="callout-body">\n`;
    return `<div class="callout" data-callout="${esc(kind)}"${at}><div class="callout-title">${head}</div><div class="callout-body">\n`;
  };
  // A block drawn by its own rule carries its source line on its outer tag too (sourceLineRule).
  const lineAttr = (token) => {
    const line = token.attrGet("data-src-line");
    return line == null ? "" : ` data-src-line="${line}"`;
  };
  const withLine = (html, token) => {
    const at = lineAttr(token);
    return at ? html.replace(/^(\s*<[a-z][\w-]*)/i, `$1${at}`) : html;
  };
  // A ```mermaid block: its code shows until the app draws the diagram from it. Other fences render as before.
  // The source isn't put in an attribute: DOMPurify drops attribute values with `-->` in them, which is Mermaid's arrow.
  // The app's blocks (```top-tasks, ```board, …) are in src/blocks/: each writes its own placeholder.
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const lang = fenceLanguage(token.info);
    // A block from src/blocks/: its placeholder, which the app fills (or its code, if the block says so).
    const block = env.blocksAsCode ? null : BLOCK_FOR_FENCE.get(lang);
    let placeholder = null;
    try {
      placeholder = block && blockPlaceholder(block, token, { lang, esc, md, env });
    } catch (e) { // a short message and its code show instead, and the rest of the note as always
      console.error(e);
      placeholder = `<div><p class="draw-failed"><span>This ${esc(lang)} block couldn't be shown.</span></p><pre><code>${esc(token.content)}</code></pre></div>\n`;
    }
    if (placeholder != null) return withLine(placeholder, token);
    if (token.level === 0 && !env.inNoteSection && Object.hasOwn(NOTE_SECTIONS, lang)) {
      const title = NOTE_SECTIONS[lang];
      const lineOffset = (env.lineOffset ?? 0) + (token.map?.[0] ?? -1) + 1;
      const inComments = lang === "comments";
      // The Review section is rewritten as lists, so its lines aren't the note's: only the section itself has one.
      const sourceLines = env.sourceLines && lang !== "review";
      const body = md.render(lang === "review" ? reviewMarkdown(token.content) : token.content, { ...env, lineOffset, inNoteSection: true, inComments, sourceLines });
      const attrs = `class="note-section" data-section="${lang}" data-heading="${title}"${lineAttr(token)}`;
      if (lang === "work-history") return `<details ${attrs}><summary>${title}</summary>\n${body}</details>\n`;
      const lines = inComments && token.map ? ` data-start="${token.map[0]}" data-close="${token.map[1] - 1}"` : "";
      return `<section ${attrs}${lines}><h2>${title}</h2>\n${body}</section>\n`;
    }
    if (lang !== "mermaid") return withLine(fence(tokens, idx, options, env, self), token);
    return withLine(`<div class="mermaid-diagram"><pre><code>${esc(token.content)}</code></pre></div>\n`, token);
  };

  md.renderer.rules.callout_close = (tokens, idx) => (tokens[idx].meta.fold ? "</div></details>\n" : "</div></div>\n");

  return md;
}




/** Renders a whole note. Returns unsanitized HTML and the raw front matter. */
export function renderNote(md, text, env) {
  const { source, frontMatter } = prepareForPreview(text, (language) => BLOCK_FOR_FENCE.has(language));
  const history = [];
  const body = md.parse(source, env).filter((token) => {
    if (token.level !== 0 || token.type !== "fence" || fenceLanguage(token.info) !== "work-history") return true;
    history.push(token);
    return false;
  });
  return { html: md.renderer.render([...body, ...history], md.options, env), frontMatter };
}



/**
 * A task's ```review block as Markdown for its Review section: *Where to find it* and *Screenshot* when the block has
 * them, then *What changed* and *What to test*, each a list; an empty one of these two says so rather than leave a gap.
 * Then the commit, the test result and the decision when it has them. What was tried comes last. A link to a picture shows the picture. The items stay plain list items, never checkboxes.
 */
function reviewMarkdown(src) {
  const { where, screenshot, tried, changed, test, commit, result, decision } = reviewLists(src);
  const list = (items) => items.length ? items.map((t) => `- ${t}`).join("\n") : "*Not written yet.*";
  const some = (title, items, body) => (items.length ? `**${title}**\n\n${body}\n\n` : "");
  if (![where, screenshot, tried, changed, test, commit, result, decision].some((items) => items.length)) return "*Not written yet: what changed and what to test.*\n";
  // Each link to one of the vault's pictures becomes an embed, from the last, so the places before it stay right.
  const pictures = screenshot.map((t) => reviewPictures(t).reverse()
    .reduce((text, { start }) => (text[start] === "!" ? text : `${text.slice(0, start)}!${text.slice(start)}`), t)).join("\n\n");
  return some("Where to find it", where, where.length === 1 ? where[0] : list(where)) + some("Screenshot", screenshot, pictures)
    + `**What changed**\n\n${list(changed)}\n\n**What to test**\n\n${list(test)}\n\n`
    + [["Commit", commit], ["Test result", result], ["Decision", decision]].map(([title, items]) => some(title, items, items.length === 1 ? items[0] : list(items))).join("")
    + some("What was tried and didn't work", tried, list(tried));
}
