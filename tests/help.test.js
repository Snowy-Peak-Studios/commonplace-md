import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { HELP_TOPICS, HELP_HOME, SOURCE_URL, helpFile, helpTopic, helpHref, helpLink, helpAsset, helpImages, helpSlug, helpMarkdown, loadHelp } from "../src/help.js";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const shell = read("sw.js").match(/^const SHELL = \[\n([\s\S]*?)\n\];$/m)[1].split("\n").map((l) => JSON.parse(l.trim().replace(/,$/, "")));

test("every help topic is a guide in docs/, kept for offline use, and listed on the start page", () => {
  assert.equal(HELP_HOME, "help");
  assert.equal(new Set(HELP_TOPICS.map((t) => t.name)).size, HELP_TOPICS.length);
  const start = read("docs/help.md");
  for (const { name, title } of HELP_TOPICS) {
    assert.ok(title, `${name} has a title`);
    assert.ok(existsSync(new URL(helpFile(name), root)), `${helpFile(name)} exists`);
    assert.ok(shell.includes(helpFile(name)), `sw.js keeps ${helpFile(name)}`);
    if (name !== HELP_HOME) assert.ok(start.includes(`](${name}.md)`), `docs/help.md links ${name}.md`);
  }
  assert.ok(shell.includes("src/help.js"));
});

test("the guides' pictures exist, so the download can copy them", () => {
  for (const { name } of HELP_TOPICS) {
    for (const src of helpImages(read(helpFile(name)))) assert.ok(existsSync(new URL(src, root)), `${src} (in ${name}.md) exists`);
  }
  assert.deepEqual(helpImages('<img src="images/a.png" alt=""> ![b](images/b%20c.png) ![web](https://x.test/y.png) <img src="../icons/icon.svg">'),
    ["docs/images/a.png", "docs/images/b c.png"]);
});

test("the guides' links to each other, and to their own headings, stay in Help", () => {
  for (const { name } of HELP_TOPICS) {
    const md = helpMarkdown();
    const text = read(helpFile(name));
    const seen = new Map();
    const ids = new Set(md.parse(text, {}).flatMap((t, i, all) => (t.type === "heading_open" ? [helpSlug(all[i + 1].content.replace(/[*`[\]]|\(([^)]*)\)/g, ""), seen)] : [])));
    for (const [, href] of text.matchAll(/\]\(((?:[\w-]+\.md)?#(?!\/)[^)\s]+)\)/g)) {
      const [file, heading] = href.split("#");
      const target = file ? file.replace(/\.md$/, "") : name;
      if (!HELP_TOPICS.some((t) => t.name === target)) continue;
      if (target === name) assert.ok(ids.has(decodeURIComponent(heading)), `${name}.md: #${heading} is a heading there`);
    }
  }
});

test("helpHref and helpTopic", () => {
  assert.equal(helpHref(), "#/help");
  assert.equal(helpHref("help", "for-ai-agents"), "#/help?h=for-ai-agents");
  assert.equal(helpHref("blocks", "top-tasks"), "#/help/blocks?h=top-tasks");
  assert.equal(helpTopic("faq"), "faq");
  assert.equal(helpTopic("../secret"), "help", "only the listed guides can be opened");
  assert.equal(helpTopic(undefined), "help");
});

test("helpLink keeps guide links in Help and sends other files to GitHub", () => {
  assert.deepEqual(helpLink("blocks.md#board", "faq"), { href: "#/help/blocks?h=board", external: false });
  assert.deepEqual(helpLink("faq.md"), { href: "#/help/faq", external: false });
  assert.deepEqual(helpLink("help.md"), { href: "#/help", external: false });
  assert.deepEqual(helpLink("#a-local-vault", "getting-started"), { href: "#/help/getting-started?h=a-local-vault", external: false });
  assert.deepEqual(helpLink("#/settings?fields", "settings"), { href: "#/settings?fields", external: false }, "the app's own addresses");
  assert.deepEqual(helpLink("../README.md"), { href: `${SOURCE_URL}README.md`, external: true });
  assert.deepEqual(helpLink("contributing.md#tests"), { href: `${SOURCE_URL}docs/contributing.md#tests`, external: true }, "a guide Help doesn't show");
  assert.deepEqual(helpLink("../example-vault/How%20To/Use%20your%20inbox.md#an-item"),
    { href: `${SOURCE_URL}example-vault/How%20To/Use%20your%20inbox.md#an-item`, external: true });
  assert.deepEqual(helpLink("https://example.com/x"), { href: "https://example.com/x", external: true });
  assert.deepEqual(helpLink("mailto:a@example.com"), { href: "mailto:a@example.com", external: false });
});

test("helpAsset finds a guide's pictures from the app's root", () => {
  assert.equal(helpAsset("images/install-chrome.png"), "docs/images/install-chrome.png");
  assert.equal(helpAsset("../icons/icon.svg"), "icons/icon.svg");
  assert.equal(helpAsset("https://example.com/a.png"), "https://example.com/a.png");
  assert.equal(helpAsset("data:image/png;base64,AA"), "data:image/png;base64,AA");
});

test("helpSlug gives GitHub's heading ids", () => {
  const seen = new Map();
  assert.equal(helpSlug("5. Install it as an app (optional)", seen), "5-install-it-as-an-app-optional");
  assert.equal(helpSlug("Blocks: you choose what a note shows", seen), "blocks-you-choose-what-a-note-shows");
  assert.equal(helpSlug("🗂️ Your vault", seen), "-your-vault");
  assert.equal(helpSlug("Not sure it's for you?", seen), "not-sure-its-for-you");
  assert.equal(helpSlug("Łódź notes", seen), "łódź-notes");
  assert.equal(helpSlug("Setup", seen), "setup");
  assert.equal(helpSlug("Setup", seen), "setup-1");
});

test("a guide shows a block's example as its source, and a diagram in the app's diagram box", () => {
  const html = helpMarkdown().render("# Title\n\n```top-tasks\nrange: 3\n```\n\n```mermaid\nflowchart LR\n  a --> b\n```\n");
  assert.match(html, /<pre><code class="language-top-tasks">range: 3\n<\/code><\/pre>/);
  assert.match(html, /<div class="mermaid-diagram"><pre><code>flowchart LR\n  a --&gt; b\n<\/code><\/pre><\/div>/);
  const text = helpMarkdown().render("These are Commonplace.md's guides; see https://example.com/a.md too.");
  assert.ok(!text.includes('href="http://Commonplace.md'), "a bare .md name stays text");
  assert.ok(text.includes('href="https://example.com/a.md"'), "a full address is still a link");
});

test("loadHelp reads a packed guide, or fetches it from the app's site", async () => {
  const packed = { "docs/faq.md": Buffer.from("# FAQ\n\nŁódź ✓\n").toString("base64") };
  assert.equal(await loadHelp("faq", { packed }), "# FAQ\n\nŁódź ✓\n");
  await assert.rejects(loadHelp("blocks", { packed }), /no docs\/blocks\.md/);
  const asked = [];
  const fetchFn = async (url) => { asked.push(String(url)); return { ok: true, text: async () => "# Help" }; };
  assert.equal(await loadHelp("nope", { base: "https://site.test/app/", fetchFn }), "# Help");
  assert.deepEqual(asked, ["https://site.test/app/docs/help.md"]);
  await assert.rejects(loadHelp("faq", { base: "https://site.test/", fetchFn: async () => ({ ok: false, status: 404 }) }), /didn't load \(404\)/);
  await assert.rejects(loadHelp("faq", { base: "https://site.test/", fetchFn: async () => { throw new TypeError("offline"); } }), /Check the connection/);
});
