import { test } from "node:test";
import assert from "node:assert/strict";
import { createMarkdown, renderNote, topTasksOptions, attentionOptions, appBlockOptions, boardOptions, drawPixelArt } from "../src/markdown.js";
import { LinkIndex } from "../src/vault.js";

const md = createMarkdown();
const idx = new LinkIndex(["Home.md", "Notes/Inbox.md", "Attachments/pic.png", "Attachments/Lektion 3.mp3", "Attachments/clip.mp4", "Task Board.md", "Bases/Task Board.base"]);
const env = {
  fromPath: "Notes/Inbox.md",
  resolve: (t) => idx.resolve(t, "Notes/Inbox.md"),
  href: (p, h) => `#/vault/${p}${h ? "?h=" + h : ""}`,
};
const render = (text) => renderNote(md, text, env).html;

test("headings and every fenced block render stable fold targets", () => {
  const html = render("# Title\n\n## Section\n\n```sprint\nsprint: current\n```\n\n```text\nexample\n```");
  assert.match(html, /<h1 data-heading="Title">Title<\/h1>/);
  assert.match(html, /<h2 data-heading="Section">Section<\/h2>/);
  assert.match(html, /class="app-block" data-block="sprint"/);
  assert.match(html, /<pre><code class="language-text">example/);
});

test("wikilinks become links, and missing ones are marked", () => {
  const html = render("See [[Home]], [[Task Board#Goals|the goals]] and [[Nowhere]].");
  assert.match(html, /<a class="wikilink" href="#\/vault\/Home.md"[^>]*>Home<\/a>/);
  assert.match(html, /data-heading="Goals"[^>]*>the goals<\/a>/);
  assert.match(html, /class="wikilink missing"[^>]*>Nowhere<\/a>/);
});

test("image embeds, .base views and page embeds", () => {
  const html = render("![[pic.png|300]]\n\n![[Task Board.base]]\n\n![[Task Board#Goals]]");
  assert.match(html, /class="embed-img" data-path="Attachments\/pic.png" data-width="300"/);
  assert.match(html, /<span class="embed-base" data-path="Bases\/Task Board.base" data-target="Task Board.base"><\/span>/);
  assert.match(render("![[Nowhere.base]]"), /<span class="embed-note missing">Missing view: Nowhere.base<\/span>/);
  // Inside an embedded page a base stays a link.
  assert.match(renderNote(md, "![[Task Board.base]]", { ...env, depth: 1 }).html, /<span class="embed-note"><a class="wikilink" href="#\/vault\/Bases\/Task Board.base"/);
  assert.match(html, /<span class="embed-page" data-path="Task Board.md" data-heading="Goals"><span class="embed-head"><a class="wikilink"/);
  // Inside an embedded page, embeds stay links, so pages can't embed each other forever.
  assert.match(renderNote(md, "![[Task Board]]", { ...env, depth: 1 }).html, /<span class="embed-note"><a class="wikilink"/);
});

test("|pixel marks a picture as pixel art, with or without a width; other pictures keep their text", () => {
  const embed = (alias) => render(`![[pic.png${alias}]]`).match(/<span class="embed-img"[^>]*>/)[0];
  assert.match(embed("|pixel"), /data-width="" data-pixel="1" data-alt="pic.png"/);
  for (const alias of ["|pixel|128", "|128|pixel", "|PIXEL | 128x64", "|A cabin|pixel|128"]) assert.match(embed(alias), /data-width="128" data-pixel="1" data-alt="pic.png"/, alias);
  assert.match(embed("|300"), /data-width="300" data-alt/);
  assert.match(embed("|A cabin|300"), /data-width="" data-alt/);
  assert.match(embed("|pixels"), /data-width="" data-alt/);
  assert.match(render("| a |\n| --- |\n| ![[pic.png\\|128\\|pixel]] |"), /data-width="128" data-pixel="1"/);
  assert.match(render("![cabin|pixel](cabin.png)"), /<img src="cabin.png" alt="cabin" data-pixel="1" data-width="">/);
  assert.match(render('![A "red" cabin|pixel|64](cabin.png "Title")'), /<img src="cabin.png" alt="A &quot;red&quot; cabin" title="Title" data-pixel="1" data-width="64">/);
  assert.match(render("![pixel](cabin.png)"), /<img src="cabin.png" alt="pixel">/);
  assert.match(render("![a|300](cabin.png)"), /<img src="cabin.png" alt="a\|300">/);
});

test("pixel art is as wide as a whole multiple of its file that fits its place, and smooth when it must be smaller", () => {
  // A picture `own` wide in a place `room` wide (0: folded away), and what drawPixelArt makes of it.
  const draw = (own, asked, room, review = false) => {
    const classes = new Set(), img = {
      naturalWidth: own, dataset: { width: asked }, style: { width: "" }, closest: () => review,
      get offsetWidth() { return Math.min(room, parseFloat(this.style.width) || own); },
      classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
    };
    drawPixelArt(img);
    return [img.style.width, classes.has("pixel-art")];
  };
  assert.deepEqual(draw(16, "128", 600), ["128px", true]);
  assert.deepEqual(draw(16, "130", 600), ["128px", true]);
  assert.deepEqual(draw(16, "5000", 600), ["592px", true]);
  assert.deepEqual(draw(16, "", 600), ["16px", true]);
  assert.deepEqual(draw(16, "128", 0), ["128px", true], "folded away");
  assert.deepEqual(draw(64, "32", 600), ["32px", false]);
  assert.deepEqual(draw(1400, "", 600), ["", false]);
  assert.deepEqual(draw(16, "128", 11), ["128px", false]);
  assert.deepEqual(draw(0, "100", 600), ["", false], "not a picture with a size");
  assert.deepEqual(draw(16, "128", 600, true), ["", false], "a review's picture");
});

test("audio and video embeds become player placeholders, with a name from the alias", () => {
  assert.match(render("![[Lektion 3.mp3]]"), /<span class="embed-media" data-path="Attachments\/Lektion 3.mp3" data-kind="audio" data-alt="Lektion 3.mp3"><\/span>/);
  assert.match(render("![[clip.mp4|The clip]]"), /<span class="embed-media" data-path="Attachments\/clip.mp4" data-kind="video" data-alt="The clip"><\/span>/);
  assert.match(render("![[gone.ogg]]"), /<span class="embed-note missing">Missing audio: gone.ogg<\/span>/);
  // A plain link to a recording stays a link.
  assert.match(render("[[Lektion 3.mp3]]"), /<a class="wikilink" href="#\/vault\/Attachments\/Lektion 3.mp3"/);
});

test("callouts render as boxes, foldable ones as details", () => {
  const html = render("> [!info] Heads up\n> body text\n\n> [!abstract]- Closed\n> hidden\n\n> [!tip]+\n> open");
  assert.match(html, /<div class="callout" data-callout="info"><div class="callout-title"><span class="callout-icon" data-icon="info"><\/span><span class="callout-text">Heads up<\/span>/);
  assert.match(html, /<p>body text<\/p>/);
  assert.match(html, /<details class="callout" data-callout="abstract"><summary/);
  assert.match(html, /<details class="callout" data-callout="tip" open><summary[^]*<span class="callout-text">Tip<\/span>/);
  assert.doesNotMatch(html, /blockquote/);
});

test("the nav box shows folded and its links work", () => {
  const html = render('---\nparent: "[[Home]]"\n---\n\n%% nav: x %%\n> [!abstract]+ 🧭 [[Home]] › Inbox\n%% /nav %%\n\n# Inbox\n');
  assert.match(html, /<details class="callout" data-callout="nav"><summary/);
  assert.match(html, /🧭 <a class="wikilink" href="#\/vault\/Home.md"/);
  assert.doesNotMatch(html, /%%|parent:/);
});

test("double percent signs stay in a Mermaid diagram and in code, and comments around them are hidden", () => {
  const html = render("%% hidden %%\n\n```mermaid\n%%{init: {'theme': 'dark'}}%%\ngraph TD\n```\n\nUse `%% note %%` here.\n\n```\n%% kept %%\n```\n");
  assert.match(html, /<div class="mermaid-diagram"[^>]*><pre><code>%%\{init: /);
  assert.match(html, /<code>%% note %%<\/code>/);
  assert.match(html, /%% kept %%/);
  assert.doesNotMatch(html, /hidden/);
});

test("task checkboxes point at their source line", () => {
  const html = render("---\na: 1\n---\n# T\n\n- [ ] first\n- [x] second\n");
  assert.match(html, /<input type="checkbox" class="task" data-line="5"> first/);
  assert.match(html, /<input type="checkbox" class="task" data-line="6" checked> second/);
});

test("task sections render Markdown, keep original checkbox lines and move folded history to the end", () => {
  const note = [
    "---", "id: T-1", "---", "# Task",
    "```work-history", "- [ ] Recorded change", "```",
    "```description", "**Use** [[Home]].", "```",
    "```ACCEPTANCE-CRITERIA", "- [ ] Verify a save", "```",
    "~~~comments", "Ask @alex.", "~~~", "Plain note text.",
  ].join("\n");
  const html = render(note);
  assert.match(html, /data-section="description" data-heading="Description"><h2>Description<\/h2>/);
  assert.match(html, /<strong>Use<\/strong> <a class="wikilink"/);
  assert.match(html, /data-section="acceptance-criteria"[^>]*><h2>Acceptance Criteria<\/h2>[\s\S]*data-line="11"> Verify a save/);
  assert.match(html, /data-section="comments"[\s\S]*data-login="alex"/);
  assert.match(html, /Plain note text\.<\/p>\n<details class="note-section" data-section="work-history" data-heading="Work History"><summary>Work History<\/summary>[\s\S]*data-line="5"> Recorded change/);
  const code = render("~~~markdown\n```comments\n@alex\n```\n~~~");
  assert.doesNotMatch(code, /class="(note-section|mention)"/);
});

test("posted comments carry source lines and a distinct list style while their content stays Markdown", () => {
  const note = "```comments\nEarlier note.\n\n- **alice** · 2026-11-17 11:22 UTC\n\n    Thanks @bob.\n```\n";
  const html = render(note);
  assert.match(html, /data-section="comments" data-heading="Comments" data-start="0" data-close="6"/);
  assert.match(html, /<li class="posted-comment">\s*<p><strong>alice<\/strong> · 2026-11-17 11:22 UTC<\/p>/);
  assert.match(html, /Thanks <span class="mention" data-login="bob"/);
  assert.match(html, /<p>Earlier note\.<\/p>/);
});

test("headings carry their text for [[Page#Heading]] links", () => {
  assert.match(render("## 🆕 New tasks"), /<h2 data-heading="🆕 New tasks">/);
});

test("a mermaid block becomes a diagram placeholder holding its source; other fences are unchanged", () => {
  const src = 'graph TB\n  A["Run <br> start"] --> B & C\n';
  const html = render("```mermaid\n" + src + "```\n");
  const escaped = 'graph TB\n  A[&quot;Run &lt;br&gt; start&quot;] --&gt; B &amp; C\n';
  assert.equal(html, `<div class="mermaid-diagram"><pre><code>${escaped}</code></pre></div>\n`);
  assert.equal(render("```js\nconst a = 1 < 2;\n```\n"), '<pre><code class="language-js">const a = 1 &lt; 2;\n</code></pre>\n');
});

test("a top-tasks block becomes a placeholder with all its options, holding its source", () => {
  const src = "range: 5\nareas: Features, Docs\norder: oldest\nsprint: current-only\nowner: Ana Lee\nfields: parent, state\n";
  assert.equal(render("```top-tasks\n" + src + "```\n"),
    '<div class="top-tasks-block" data-areas="Features, Docs" data-count="5" data-order="oldest" data-sprint="current-only" data-owner="Ana Lee"'
    + ' data-fields="parent,state">'
    + `<pre><code>${src}</code></pre></div>\n`);
  assert.equal(render("```top-tasks\n```\n"),
    '<div class="top-tasks-block" data-areas="" data-count="3" data-count-default="1" data-order="priority-newest" data-order-default="1"'
    + ' data-sprint="off" data-owner="" data-fields="state,priority,area" data-fields-default="1"><pre><code></code></pre></div>\n');
  assert.match(render('```Top-Tasks\nareas: ["A&B"]\nowner: "<b>"\n```\n'), /data-areas="A&amp;B".*data-owner="&lt;b&gt;"/);
});

test("a top-tasks block's options: range (or count) from 1 to 20, areas, order, sprint and owner; other lines ignored", () => {
  const none = { areas: [], count: 3, countSet: false, order: "priority-newest", orderSet: false, sprint: "off", owner: "",
    fields: ["state", "priority", "area"], fieldsSet: false };
  assert.deepEqual(topTasksOptions(""), none);
  assert.deepEqual(topTasksOptions("Areas: [Features, 'Docs']\nRANGE: 7"), { ...none, areas: ["Features", "Docs"], count: 7, countSet: true });
  assert.deepEqual(topTasksOptions("count: 7"), { ...none, count: 7, countSet: true }, "older blocks say count");
  assert.deepEqual(topTasksOptions("range: 0\nnote: hi"), { ...none, count: 1, countSet: true });
  assert.deepEqual(topTasksOptions("range: 99"), { ...none, count: 20, countSet: true });
  assert.deepEqual(topTasksOptions("range: five\nareas:"), none);
  for (const [said, mode] of [["current-only", "current-only"], ["Current only", "current-only"], ["current", "current-only"],
    ["current-then-next", "current-then-next"], ["current and next", "current-then-next"], ["off", "off"], ["none", "off"], ["soon", "off"]]) {
    assert.equal(topTasksOptions(`sprint: ${said}`).sprint, mode, said);
  }
  assert.equal(topTasksOptions("owner: 'Zoë Ng'").owner, "Zoë Ng");
  assert.equal(topTasksOptions("owner:").owner, "");
  assert.deepEqual(topTasksOptions("order: Newest first"), { ...none, order: "newest", orderSet: true });
  assert.deepEqual(topTasksOptions("order: by due date"), none, "an order it doesn't know is the default, and not set");
});

test("a top-tasks block's fields: in the order written, lower case, each once; name and claim are always there", () => {
  assert.deepEqual(topTasksOptions("fields: Parent, state, PRIORITY, area").fields, ["parent", "state", "priority", "area"]);
  assert.deepEqual(topTasksOptions("fields: [parent, 'sprint', parent]"), { ...topTasksOptions(""), fields: ["parent", "sprint"], fieldsSet: true });
  assert.deepEqual(topTasksOptions("fields: name, claim, assignee").fields, ["assignee"]);
  assert.deepEqual(topTasksOptions("fields:"), { ...topTasksOptions(""), fields: [], fieldsSet: true }, "an empty line shows the names only");
  assert.equal(topTasksOptions("range: 2").fieldsSet, false);
});

test("a base block becomes a placeholder holding its view's source as code", () => {
  const src = 'filters:\n  and:\n    - file.inFolder("Tasks")\n    - status != "Done" && x > 1\nviews:\n  - type: table\n';
  assert.equal(render("```base\n" + src + "```\n"),
    '<div class="base-block"><pre><code>filters:\n  and:\n    - file.inFolder(&quot;Tasks&quot;)\n    - status != &quot;Done&quot; &amp;&amp; x &gt; 1\nviews:\n  - type: table\n</code></pre></div>\n');
  assert.equal(render("```Base\n```\n"), '<div class="base-block"><pre><code></code></pre></div>\n');
});

test("a task's and a sprint's blocks become placeholders that keep their code", () => {
  for (const name of ["subtasks", "relations", "commits", "sprint"]) {
    assert.equal(render("```" + name + "\n```\n"), `<div class="app-block" data-block="${name}"><pre><code>${name}</code></pre></div>\n`);
  }
  assert.equal(render("```subtasks\nsome: thing\n```\n"), '<div class="app-block" data-block="subtasks"><pre><code>some: thing\n</code></pre></div>\n');
  assert.equal(render("```commits\ntask: \"[[A & B]]\"\n```\n"),
    '<div class="app-block" data-block="commits" data-task="[[A &amp; B]]"><pre><code>task: &quot;[[A &amp; B]]&quot;\n</code></pre></div>\n');
});

test("a task's block options: task names another task by its ID, name or link; other lines are ignored", () => {
  const none = { task: "", sprint: "", show: "", owner: "", login: "" };
  assert.deepEqual(appBlockOptions(""), none);
  assert.deepEqual(appBlockOptions("Task: T-12\nnote: hi"), { ...none, task: "T-12" });
  assert.deepEqual(appBlockOptions("task: '[[Get set up]]'"), { ...none, task: "[[Get set up]]" });
  assert.deepEqual(appBlockOptions("task:"), none);
  assert.deepEqual(appBlockOptions("Sprint: current"), { ...none, sprint: "current" });
  assert.equal(render("```sprint\nsprint: next\n```\n"),
    '<div class="app-block" data-block="sprint" data-sprint="next"><pre><code>sprint: next\n</code></pre></div>\n');
});

test("an occupied block becomes a placeholder that keeps its options", () => {
  assert.equal(render("```occupied\nshow: conflicts\n```\n"), '<div class="occupied-block"><pre><code>show: conflicts\n</code></pre></div>\n');
  assert.equal(render("```Occupied\n```\n"), '<div class="occupied-block"><pre><code>occupied</code></pre></div>\n');
});

test("an assets block becomes a placeholder holding its lines, with no options read, and says when it's empty", () => {
  assert.equal(render("```assets\nSource/A.cpp\ntask: not an option\n```\n"),
    '<div class="app-block" data-block="assets"><pre><code>Source/A.cpp\ntask: not an option\n</code></pre></div>\n');
  assert.equal(render("```assets\n```\n"), '<div class="app-block" data-block="assets" data-empty="1"><pre><code>assets</code></pre></div>\n');
});

test("a sprint block's show, owner and login: progress only, and whose share it counts", () => {
  const none = { task: "", sprint: "", show: "", owner: "", login: "" };
  assert.deepEqual(appBlockOptions("sprint: current\nShow: Progress\nowner: 'Ana Lee'\nlogin: @ana-gh"),
    { ...none, sprint: "current", show: "progress", owner: "Ana Lee", login: "ana-gh" });
  assert.equal(appBlockOptions("show: all").show, "", "anything but progress shows it all");
  assert.equal(appBlockOptions("show: tasks").show, "");
  assert.equal(render("```sprint\nsprint: current\nshow: progress\nowner: A & B\n```\n"),
    '<div class="app-block" data-block="sprint" data-sprint="current" data-show="progress" data-owner="A &amp; B">'
    + '<pre><code>sprint: current\nshow: progress\nowner: A &amp; B\n</code></pre></div>\n');
  assert.equal(render("```subtasks\nshow: progress\nowner: Ana\n```\n"),
    '<div class="app-block" data-block="subtasks"><pre><code>show: progress\nowner: Ana\n</code></pre></div>\n', "only a sprint block takes them");
});

test("a needs-attention block becomes a placeholder with what it shows, its owner and login, holding its source", () => {
  assert.equal(render("```needs-attention\nshow: questions\nowner: Ana Lee\nlogin: ana\n```\n"),
    '<div class="attention-block" data-owner="Ana Lee" data-login="ana" data-show="questions"><pre><code>show: questions\nowner: Ana Lee\nlogin: ana\n</code></pre></div>\n');
  assert.equal(render("```Needs-Attention\n```\n"),
    '<div class="attention-block" data-owner="" data-login="" data-show="questions,mentions" data-show-default="1"><pre><code>needs-attention</code></pre></div>\n');
  assert.match(render('```needs-attention\nowner: "<b>"\n```\n'), /data-owner="&lt;b&gt;"/);
});

test("a needs-attention block's options: show (both, or one), owner and login; other lines ignored", () => {
  const both = ["questions", "mentions"];
  assert.deepEqual(attentionOptions(""), { owner: "", login: "", show: both, showSet: false, reviewStatuses: ["Testing"] });
  assert.deepEqual(attentionOptions("range: 3\n  Owner :  'Bo Park' \nlogin: @bo-p\n"), { owner: "Bo Park", login: "bo-p", show: both, showSet: false, reviewStatuses: ["Testing"] });
  assert.deepEqual(attentionOptions("show: mentions").show, ["mentions"]);
  assert.deepEqual(attentionOptions("show: [Mention]").show, ["mentions"]);
  assert.deepEqual(attentionOptions("show: mentions, questions"), { owner: "", login: "", show: both, showSet: true, reviewStatuses: ["Testing"] }, "always questions first");
  assert.deepEqual(attentionOptions("show: both").show, both);
  assert.deepEqual(attentionOptions("show: all").show, ["reviews", "questions", "mentions", "assignments"]);
  assert.deepEqual(attentionOptions("show: assignment").show, ["assignments"]);
  assert.deepEqual(attentionOptions("show: nothing known"), { owner: "", login: "", show: both, showSet: false, reviewStatuses: ["Testing"] });
});

test("@login becomes a mention, but not in code, a link or an email", () => {
  assert.equal(render("Ask @Ann-Lee, not ann@example.com or `@code`.\n"),
    '<p>Ask <span class="mention" data-login="Ann-Lee">@Ann-Lee</span>, not <a href="mailto:ann@example.com">ann@example.com</a> or <code>@code</code>.</p>\n');
  assert.equal(render("[see @bob](https://example.com) and **@bob**\n"),
    '<p><a href="https://example.com">see @bob</a> and <strong><span class="mention" data-login="bob">@bob</span></strong></p>\n');
  assert.match(render("## Ask @bob\n"), /data-heading="Ask @bob"/);
});

test("a file name ending in .md stays text, while web addresses still become links", () => {
  assert.equal(md.renderInline("Tasks/A README with art.md#9ef43fbd, Notes.md and notes.md/x", env),
    "Tasks/A README with art.md#9ef43fbd, Notes.md and notes.md/x");
  const html = md.renderInline("example.com, www.site.md, https://site.md/a.md and ann@mail.md", env);
  assert.match(html, /<a href="http:\/\/example.com">example.com<\/a>/);
  assert.match(html, /<a href="http:\/\/www.site.md">www.site.md<\/a>/);
  assert.match(html, /<a href="https:\/\/site.md\/a.md">https:\/\/site.md\/a.md<\/a>/);
  assert.match(html, /<a href="mailto:ann@mail.md">ann@mail.md<\/a>/);
});

test("a new-tasks block is a box with its items rendered, its owner, and its closing fence's line", () => {
  const html = render("Intro\n\n```new-tasks\nowner: Ana Lee\n- Read [[Home]]\n- [ ] **Bold** one\n```\n");
  assert.match(html, /^<p>Intro<\/p>\n<section class="newtasks" aria-label="New tasks" data-owner="Ana Lee" data-start="2" data-close="6">/);
  assert.match(html, /<small class="muted">For Ana Lee · 2 items · Your agent turns them into tasks<\/small>/);
  assert.match(html, /<ul class="newtasks-list"><li data-line="4" data-item="Read \[\[Home\]\]"><span class="newtasks-text">Read <a [^>]*class="wikilink[^"]*"[^>]*>Home<\/a><\/span><\/li>/);
  assert.match(html, /<li data-line="5" data-item="\*\*Bold\*\* one"><span class="newtasks-text"><strong>Bold<\/strong> one<\/span><\/li><\/ul><\/section>/);
  const none = render("```new-tasks\n```\n");
  assert.match(none, /No owner: line, so no agent sorts these/);
  assert.match(none, /<li class="muted">Nothing yet\.<\/li>/);
});


test("board reads its options in order and renders the source as text", () => {
  assert.deepEqual(boardOptions("columns: Done, To Do, done\nareas: UI, Docs\nassignee: Pat\nsprint: next\ntype: Bug"), {
    columns: ["Done", "To Do"], areas: ["UI", "Docs"], assignee: "Pat", sprint: "next", types: ["Bug"],
  });
  assert.deepEqual(boardOptions(""), { columns: [], areas: [], assignee: "", sprint: "", types: [] });
  assert.match(render("```board\nareas: <script>\n```"), /class="board-block"><pre><code>areas: &lt;script&gt;/);
});

test("reviews are optional, first in all, and retain custom multiword review statuses", () => {
  assert.deepEqual(attentionOptions("show: reviews\nreview-statuses: [Testing, Needs review]").reviewStatuses, ["Testing", "Needs review"]);
  assert.deepEqual(attentionOptions("show: review").show, ["reviews"]);
  assert.deepEqual(attentionOptions("review-statuses: ").reviewStatuses, ["Testing"]);
  assert.match(render("```needs-attention\nshow: reviews\nreview-statuses: Needs review\nowner: Ana Lee\n```"), /data-review-statuses="\[&quot;Needs review&quot;\]"/);
});

test("overview fences remain escaped inert placeholders before explicit host approval", () => {
  assert.match(render("```inbox-overview\ncontext: <script>\n```"), /class="inbox-overview-block"><pre><code>context: &lt;script&gt;/);
  assert.doesNotMatch(render("````markdown\n```inbox-overview\nsources: []\n```\n````"), /class="inbox-overview-block"/);
});

test("AI history charts require an explicit fence and preserve escaped source options", () => {
  assert.doesNotMatch(render("AI work history"), /ai-time-block/);
  assert.match(render("```ai-work-time\ngroup: area-type\n```"), /class="ai-time-block"/);
  const html = render("```ai-work-time\ngroup: <script>\n```");
  assert.match(html, /&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>/);
});

test("toc and subpages fences become placeholders for the app, with escaped source", () => {
  assert.match(render("```toc\n```"), /<div class="page-list-block" data-kind="toc"><pre><code>toc<\/code>/);
  assert.match(render("```Subpages\ndepth: 2\n```"), /data-kind="subpages"><pre><code>depth: 2/);
  assert.doesNotMatch(render("```toc\ndepth: <script>\n```"), /<script>/);
});

test("a task's ```review block renders as its Review section, both lists, empty ones said", () => {
  const html = render(["# Task", "```review", "changed:", "- The **inbox** shows it.", "test:", "- [ ] Open [[Home]]", "```"].join("\n"));
  assert.match(html, /data-section="review" data-heading="Review"><h2>Review<\/h2>/);
  assert.match(html, /<strong>What changed<\/strong>[\s\S]*<li>The <strong>inbox<\/strong> shows it\.<\/li>/);
  assert.match(html, /<strong>What to test<\/strong>[\s\S]*<li>Open <a class="wikilink"/);
  assert.doesNotMatch(html, /type="checkbox"/, "checks are plain items, not boxes to tick");
  assert.doesNotMatch(html, /Where to find it|Screenshot|tried/, "parts the block doesn't have aren't mentioned");
  const empty = render("```review\nchanged:\n- Only this\n```");
  assert.match(empty, /What to test<\/strong><\/p>\n<p><em>Not written yet\.<\/em>/);
});

test("a review's Where to find it and Screenshot come first; a link to a picture shows it, not applicable stays words", () => {
  const html = render("```review\nchanged:\n- A\ntest:\n- B\ntried:\n- C\nscreenshot: [[shot.png]]\nwhere:\n- One\n- Two\n```");
  const order = ["Where to find it", "Screenshot", "What changed", "What to test", "What was tried and didn't work"].map((t) => html.replaceAll("&#39;", "'").replaceAll("’", "'").indexOf(`<strong>${t}`));
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), String(order));
  assert.match(html, /<strong>Screenshot<\/strong><\/p>\n<p><span class="embed-(img|note missing)"/, "a link shows the picture");
  for (const item of ["![[shot.png]]", "[[shot.png]]", "In dark: [[shot.png]]"])
    assert.match(render("```review\nscreenshot: " + item + "\n```"), /<p>(In dark: )?<span class="embed-(img|note missing)"[^\[]*<\/p>/, item);
  assert.match(render("```review\nscreenshot: not applicable\n```"), /<strong>Screenshot<\/strong><\/p>\n<p>not applicable<\/p>/);
  const two = render("```review\nscreenshot: [the task](https://example.com/p.png) ![[a.png]] [[b.png]]\n```");
  assert.equal(two.match(/class="embed-(img|note missing)"/g).length, 2, "every picture of a line");
  assert.doesNotMatch(two, /<img/, "a link to the web stays a link");
  assert.match(two, /<a href="https:\/\/example\.com\/p\.png"/);
  assert.match(render("```review\nwhere:\nscreenshot:\nchanged:\ntest:\n```"), /<h2>Review<\/h2>\s*<p><em>Not written yet: what changed and what to test\.<\/em><\/p>/);
  assert.match(render("```review\nwhere: Open [[Home]]\n```"), /<strong>Where to find it<\/strong><\/p>\n<p>Open <a class="wikilink"/);
});

test("a ```rating block is an app block the app fills with the note's stars; a note without one has none", () => {
  assert.match(render("# Soup\n\n```rating\n```\n"), /<div class="app-block" data-block="rating"><pre><code>rating<\/code><\/pre><\/div>/);
  assert.doesNotMatch(render("---\nrating: 4\n---\n# Soup\n"), /data-block="rating"/, "a rating property alone draws no stars");
});

test("a ```local-only-links block is a box the app fills", () => {
  assert.match(render("```local-only-links\n```\n"), /<div class="local-only-block"><pre><code>local-only-links<\/code><\/pre><\/div>/);
});

test("task IDs in a task's sections are marked for links; elsewhere, in code and in links they stay text", () => {
  const note = "Plain C-7 here.\n\n```description\nSee C-12, T-3 and (C-1234). Not UTF-8x, C-12a, a-C-4, #C-5 or `C-6`; [C-8](https://x.test).\n```\n\n```comments\n- **alice** · 2026-12-09 10:00 UTC\n\n    Done after C-9.\n```\n";
  const html = render(note);
  const ids = [...html.matchAll(/<span class="task-ref" data-task-id="([^"]+)">([^<]+)<\/span>/g)].map((m) => (assert.equal(m[1], m[2]), m[1]));
  assert.deepEqual(ids, ["C-12", "T-3", "C-1234", "C-9"]);
  assert.match(html, /<p>Plain C-7 here\.<\/p>/);
  assert.match(html, /<code>C-6<\/code>/);
});
