// The Help page (#/help): the app's own guides in docs/, read inside the app. The text is those Markdown files as
// they are, so people, AI agents and GitHub all read the same words, and nothing is copied that could drift.
// docs/help.md is the start page; a link from one guide to another stays in Help, and any other link opens the
// file on GitHub. The service worker keeps these files for offline use, and the download packs them.

import { MarkdownIt } from "../vendor/vendor.js";

/** The guides Help shows, in the order of its topic list. The first is the start page. */
export const HELP_TOPICS = [
  { name: "help", title: "Start here" },
  { name: "faq", title: "FAQ" },
  { name: "getting-started", title: "Setting it up" },
  { name: "using-commonplace", title: "Using the app" },
  { name: "markdown-support", title: "Markdown" },
  { name: "markdown-and-blocks", title: "Markdown examples" },
  { name: "blocks", title: "Every block" },
  { name: "settings", title: "Settings" },
  { name: "collaboration", title: "Sharing and inboxes" },
  { name: "ai-agents", title: "AI agents" },
  { name: "connector", title: "AI app connector" },
  { name: "example-vaults", title: "Example vaults" },
  { name: "privacy", title: "Privacy" },
];
export const HELP_HOME = HELP_TOPICS[0].name;
const NAMES = new Set(HELP_TOPICS.map((t) => t.name));

/** Where the guides are read when a link leaves Help: the released app's files on GitHub. */
export const SOURCE_URL = "https://github.com/Snowy-Peak-Studios/commonplace-md/blob/main/";

/** The file a guide is kept in, from the app's root. */
export const helpFile = (name) => `docs/${name}.md`;

/** The guide a Help address names, or the start page for an unknown one. */
export const helpTopic = (name) => (NAMES.has(name) ? name : HELP_HOME);

/** The app's address of a guide, and of a heading in it. */
export function helpHref(name = HELP_HOME, heading = "") {
  const page = helpTopic(name) === HELP_HOME ? "#/help" : `#/help/${name}`;
  return heading ? `${page}?h=${encodeURIComponent(heading)}` : page;
}

/**
 * Where a link in a guide leads: `blocks.md#board` and `#a-heading` stay in Help; another file of the repo
 * (`../README.md`, the example vault) opens on GitHub; a full address, or one of the app's own (`#/settings`),
 * stays as it is.
 * Returns { href, external }.
 */
export function helpLink(href, from = HELP_HOME) {
  const raw = String(href ?? "").trim();
  if (!raw) return { href: raw, external: false };
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) return { href: raw, external: /^https?:|^\/\//i.test(raw) };
  // An app address (`#/settings?fields`) works the same from Help.
  if (raw.startsWith("#/")) return { href: raw, external: false };
  if (raw.startsWith("#")) return { href: helpHref(from, decode(raw.slice(1))), external: false };
  const url = new URL(raw, "https://app.invalid/docs/");
  const heading = decode(url.hash.slice(1));
  const guide = url.pathname.match(/^\/docs\/([^/]+)\.md$/);
  if (guide && NAMES.has(guide[1])) return { href: helpHref(guide[1], heading), external: false };
  return { href: SOURCE_URL + url.pathname.slice(1) + url.hash, external: true };
}

/** A picture in a guide (`images/x.png`), from the app's root (`docs/images/x.png`). Full addresses stay. */
export function helpAsset(src) {
  const raw = String(src ?? "").trim();
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("//")) return raw;
  return new URL(raw, "https://app.invalid/docs/").pathname.slice(1);
}

/** The app's own pictures a guide shows (`<img src>` and `![](…)`), from the app's root, for the download. */
export function helpImages(text) {
  const found = [...String(text).matchAll(/<img\b[^>]*\bsrc="([^"]+)"|!\[[^\]]*\]\(([^)\s]+)/g)].map((m) => helpAsset(m[1] ?? m[2]));
  return [...new Set(found.filter((src) => src.startsWith("docs/")).map(decode))];
}

function decode(text) {
  try { return decodeURIComponent(text); } catch { return text; }
}

/**
 * GitHub's id for a heading, so the guides' own `#links` find it: lower case, no punctuation or emoji, spaces
 * as hyphens, and `-1`, `-2` after a repeated one. `seen` counts the ids given so far in the page.
 */
export function helpSlug(text, seen = new Map()) {
  const base = String(text ?? "").trim().toLowerCase().replace(/[\p{Join_Control}\p{Variation_Selector}]|[^\p{L}\p{N}\p{M}\s_-]/gu, "").replace(/\s/g, "-");
  const n = seen.get(base) ?? 0;
  seen.set(base, n + 1);
  return n ? `${base}-${n}` : base;
}

/**
 * The Markdown reader for guides: as GitHub shows them, so a block's example stays its source and doesn't turn
 * into a live block. Mermaid diagrams use the app's diagram box.
 */
export function helpMarkdown() {
  const md = new MarkdownIt({ html: true, linkify: true });
  // As in notes (src/markdown.js): a bare name ending in `.md`, like `Commonplace.md`, is text, not Moldova's web.
  const match = md.linkify.match.bind(md.linkify);
  md.linkify.match = (text) => (match(text) || [])
    .filter((m) => m.schema || /^www\./i.test(m.raw) || !/\.md$/i.test(m.raw.split(/[/?#:]/)[0]));
  const fence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    if (token.info.trim().split(/\s+/)[0].toLowerCase() !== "mermaid") return fence(tokens, idx, options, env, self);
    return `<div class="mermaid-diagram"><pre><code>${md.utils.escapeHtml(token.content)}</code></pre></div>\n`;
  };
  return md;
}

/**
 * A guide's text. The download has it packed (a page from the disk can't fetch); online it comes from the app's
 * own site, or from the service worker's copy when offline.
 */
export async function loadHelp(name, { packed = null, base = null, fetchFn = globalThis.fetch } = {}) {
  const file = helpFile(helpTopic(name));
  if (packed) {
    const data = packed[file];
    if (data == null) throw new Error(`This copy of the app has no ${file}.`);
    return new TextDecoder().decode(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
  }
  let res;
  try {
    res = await fetchFn(new URL(file, base ?? document.baseURI));
  } catch {
    throw new Error("The help didn't load. Check the connection and try again.");
  }
  if (!res.ok) throw new Error(`The help didn't load (${res.status}).`);
  return res.text();
}
