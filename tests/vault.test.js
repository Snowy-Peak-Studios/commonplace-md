import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LinkIndex, parseWikilink, findNavBlock, prepareForPreview, findWikilinks, imageAttachment, imageInsertion, defaultNote, fillTemplate, withWritingRoom, writingStart, isoDate, titleProblem, foldersOf, folderProblem, splitFrontMatter,
  inboxCandidates, isInboxPath, ownInboxPath, MARKER, parseMarker, markerText, reposToCheck, repoKey,
  leadsOut, TASK_FIELDS, taskSetup, taskSetupJson, taskSetupProblem, isFieldProp, mergeMarker,
  isSetupTask, withProps, linkName, fieldValue, newTaskProps, withReviewer,
  fieldProp, linkTarget, isDoneStatus, finishedTaskStatus, subtasksOf, parentProblem, findTask, TASK_REF, taskIds, matchTaskRefs, taskIdsByPath, taskIdMatch,
  isoDay, addDays, sprintTime, githubFileUrl, sprints, sprintChoices, nextSprint, sprintCapacity, sprintBacklogPlan, workSprintProps, workAssigneeProps, sprintTasks, capacityEntries, sprintSuggestions, taskCommitLinks,
  linkList, relationFields, taskRelations, blockedTasks, setProps, suggestTasks,
  pageListDepth, tocTree, subpagesOf,
  hasBlock, withBlocks, withTaskLayout, addComment, commentReply, blockContents, TASK_BLOCKS, SPRINT_BLOCKS, taskOrder, relativeLink, githubFileLink, sharedFile, sharedHash, sharedUrl, linkCandidates, boardColumns, assigneeOptions, assigneeMatches, assignmentTasks, reviewTasks, reviewDoneProps, sortAssignments, withSeenAssignments,
} from "../src/vault.js";
import { noteProps } from "../src/bases.js";

const NOTE = [
  "---",
  'parent: "[[Task Board]]"',
  "status: Done",
  "---",
  "",
  "# Bigger cover images",
  "",
  "%% nav: made by a script, don't edit it by hand %%",
  "> [!abstract]+ 🧭 [[Home]] › [[Task Board]] › Bigger cover images",
  ">",
  "> **On this page**",
  "> - [[#Notes|Notes]]",
  "%% /nav %%",
  "",
  "Some text with [[Missing page]] and `[[in code]]`.",
  "",
  "- [ ] a task",
  "",
].join("\n");

test("wikilinks split into target, heading and alias", () => {
  assert.deepEqual(parseWikilink("Page"), { target: "Page", heading: null, alias: null });
  assert.deepEqual(parseWikilink("Page#Heading|shown"), { target: "Page", heading: "Heading", alias: "shown" });
  assert.deepEqual(parseWikilink("#Notes|Notes"), { target: "", heading: "Notes", alias: "Notes" });
  assert.deepEqual(parseWikilink("folder/Page\\|alias"), { target: "folder/Page", heading: null, alias: "alias" });
});

test("a bare name finds the page anywhere", () => {
  const idx = new LinkIndex(["Home.md", "Notes/Inbox.md", "Guides/Setup.md", "Attachments/a b.png", "Bases/Task Board.base", "Notes/Old/Setup.md"]);
  assert.equal(idx.resolve("Inbox"), "Notes/Inbox.md");
  assert.equal(idx.resolve("inbox"), "Notes/Inbox.md");
  assert.equal(idx.resolve("Notes/Inbox"), "Notes/Inbox.md");
  assert.equal(idx.resolve("Notes/Inbox.md"), "Notes/Inbox.md");
  assert.equal(idx.resolve("a b.png"), "Attachments/a b.png");
  assert.equal(idx.resolve("Task Board.base"), "Bases/Task Board.base");
  assert.equal(idx.resolve("Nowhere"), null);
  assert.equal(idx.resolve("", "Home.md"), "Home.md");
  // Two pages with one name: the one in the linking page's folder wins, else the shallowest.
  assert.equal(idx.resolve("Setup", "Notes/Old/Ideas.md"), "Notes/Old/Setup.md");
  assert.equal(idx.resolve("Setup", "Home.md"), "Guides/Setup.md");
});

test("the navigation box is found from its first to its last line", () => {
  const nav = findNavBlock(NOTE);
  const block = NOTE.slice(nav.from, nav.to);
  assert.ok(block.startsWith("%% nav:"));
  assert.ok(block.endsWith("%% /nav %%"));
  assert.equal(findNavBlock("# no nav\n"), null);
});

test("comments are hidden, but in code the signs and the text between them stay", () => {
  const shown = (text, isBlock) => prepareForPreview(text, isBlock).source;
  const stays = (text, isBlock) => assert.equal(shown(text, isBlock), text);
  // Fenced: a Mermaid setting and its comments, tildes, a longer fence, one left open.
  stays("```mermaid\n%%{init: {'theme': 'dark'}}%%\ngraph TD\n%% a note %%\nA --> B\n```");
  stays("~~~\n%% a %%\n```\n%% b %%\n~~~");
  stays("````\n```\n%% a %%\n```\n%% b %%\n````");
  stays("```js\nlet a = 5 %% 3; // %%");
  // In a list, a quote or a callout.
  stays("- item\n\n  ```\n  %% a %%\n  ```");
  stays("1. ```\n   %% a %%\n   ```");
  stays("> [!note]\n> ```\n> %% a %%\n> ```");
  // Indented, and between backticks (also two, and over a line break).
  stays("Text\n***\n    %% after a rule %%");
  stays("Text\n\n    %% a %%\n\n    %% b %%");
  stays("Between `%% nav: ... %%` and ``%% a ` b %%``, or `%% over\nlines %%`.");
  // Outside code they go, and every line stays in its place.
  assert.equal(shown("a %% b %% c"), "a  c");
  assert.equal(shown("a\n%% b\n\nc %%\nd"), "a\n\n\n\nd");
  assert.equal(shown("```\n%% a %%\n```\n%% b %%\n`c` %% d %%"), "```\n%% a %%\n```\n\n`c` ");
  assert.equal(shown("- item\n    %% under a list item %%"), "- item\n    ");
  assert.equal(shown("> ```\n> code\n\n%% the quote ended %%"), "> ```\n> code\n\n");
  assert.equal(shown("one \\` %% a %% `"), "one \\`  `");
  assert.equal(shown("one ` tick\n\n%% a %%\n\nanother ` tick"), "one ` tick\n\n\n\nanother ` tick");
  // Two stray backticks in different cells, headings, callout parts or beside a rule aren't code.
  assert.equal(shown("| a | b |\n|---|---|\n| ` | tick %% x %% |\n| b | ` |"), "| a | b |\n|---|---|\n| ` | tick  |\n| b | ` |");
  stays("| a |\n|---|\n| `%% x %%` |");
  for (const next of ["```\nx\n```", "# Head", "- item", "> quote"]) stays("| a | b |\n|---|---|\n| c | d |\n" + next + "\n\nUse `x | %% k %%` here");
  stays("| a | b |\n|---|---|\n| c | d |\n```\nx\n```\nUse `x | %% k %%` here");
  stays("```description\n| a | b |\n|---|---|\n| c | d |\n```\nUse `x | %% k %%` here");
  for (const rule of ["---", "===", "***", "_ _ _"]) assert.equal(shown("The ` key\n" + rule + "\n%% x %% and `"), "The ` key\n" + rule + "\n and `");
  assert.equal(shown("# The ` key\n%% x %% and `"), "# The ` key\n and `");
  assert.equal(shown("> [!note] The ` key\n> %% x %% and `"), "> [!note] The ` key\n>  and `");
  // Very long input neither fails nor takes long.
  assert.equal(shown("a " + "`".repeat(40000) + " %% x %%").length, 40003);
  assert.ok(shown("%% x %%\na | b\n|-" + " ".repeat(50000) + "x").endsWith(" x"));
  assert.ok(shown("%% x %%\n" + "- ".repeat(20000)).endsWith("- - "));
  // A comment may hold code: it starts first, so all of it goes.
  assert.equal(shown("%%\n```\nold\n```\n%%\nnew"), "\n\n\n\n\nnew");
  // One pair of signs with no end is text.
  stays("100%% sure");
  // Sections and the app's own blocks aren't code: comments in them go, their code stays.
  assert.equal(shown("```description\na %% b %%\n~~~\n%% c %%\n~~~\n```\n%% d %%"), "```description\na \n~~~\n%% c %%\n~~~\n```\n");
  assert.equal(shown("```description\n~~~\n%% c %%\n```\n%% d %%"), "```description\n~~~\n%% c %%\n```\n");
  assert.equal(shown("```new-tasks\n- a %% b %%\n```", (name) => name === "new-tasks"), "```new-tasks\n- a \n```");
});

test("a navigation box shown as an example in a code block stays as written", () => {
  const example = "```\n%% nav: x %%\n> [!abstract]+ [[Home]]\n%% /nav %%\n```\n";
  assert.equal(prepareForPreview(example).source, example);
  const box = "%% nav: x %%\n> [!abstract]+ [[Home]]\n%% /nav %%", folded = "\n> [!nav]- [[Home]]\n";
  assert.equal(prepareForPreview(example + box).source, example + folded);
  assert.equal(prepareForPreview("%%\n```\n%%\n" + box).source, "\n\n\n" + folded, "a fence in a comment isn't one");
});

test("the preview keeps every line number and folds the nav box", () => {
  const { source, frontMatter } = prepareForPreview(NOTE);
  assert.equal(source.split("\n").length, NOTE.split("\n").length);
  assert.equal(frontMatter, 'parent: "[[Task Board]]"\nstatus: Done');
  assert.ok(source.includes("> [!nav]- 🧭 [[Home]]"));
  assert.ok(!source.includes("%%"));
  const taskLine = NOTE.split("\n").findIndex((l) => l.startsWith("- [ ]"));
  assert.equal(source.split("\n")[taskLine], "- [ ] a task");
});

test("links outside code are listed", () => {
  const targets = findWikilinks(NOTE).map((l) => l.target);
  assert.deepEqual(targets, ["Home", "Task Board", "", "Missing page"]);
});

test("typing in a new note starts under its title, apart from a template's own text", () => {
  const nav = "%% nav: made by a script %%\n[[Home]]\n%% /nav %%";
  // The template's text, and the new note's; `|` marks where typing starts.
  for (const [template, note] of [
    ["# Idea\n\n", "# Idea\n\n|"], // the app's own new note
    ["# Idea\n", "# Idea\n|"],
    ["# Idea", "# Idea\n|"],
    ['---\nparent: "[[Home]]"\n---\n\n# Idea\n\n', '---\nparent: "[[Home]]"\n---\n\n# Idea\n\n|'],
    ["---\n# a comment\nparent: x\n---\n# Idea\n", "---\n# a comment\nparent: x\n---\n# Idea\n|"],
    ["# Idea\nText.\n", "# Idea\n\n|\n\nText.\n"],
    ["# Idea\n\nText.\n", "# Idea\n\n|\n\nText.\n"],
    ["# Idea\n\n\n\nText.\n", "# Idea\n\n|\n\nText.\n"],
    ["# Idea\n\n---\n", "# Idea\n\n|\n\n---\n"],
    ["# Idea\n \t\n\n\nText.\n", "# Idea\n \t\n|\n\nText.\n"],
    ["#\tIdea\n\nText.\n", "#\tIdea\n\n|\n\nText.\n"],
    ["# Idea\n\n```subtasks\n```\n", "# Idea\n|\n```subtasks\n```\n"],
    ["# Idea\n```subtasks\n```\n", "# Idea\n|\n```subtasks\n```\n"],
    [`# Idea\n${nav}\n`, `# Idea\n${nav}\n|`],
    [`# Idea\n${nav}`, `# Idea\n${nav}\n|`],
    [`# Idea\n\n${nav}\n\nText.\n`, `# Idea\n\n${nav}\n\n|\n\nText.\n`],
    [`# Idea\n\nText.\n\n${nav}\n`, `# Idea\n\n|\n\nText.\n\n${nav}\n`],
    ["---\nparent: x\n---\nNo title.\n", "---\nparent: x\n---\n\n|\n\nNo title.\n"],
    ["```bash\n# install\nnpm i\n```\n", "|\n```bash\n# install\nnpm i\n```\n"],
    ["No title.\n", "|\n\nNo title.\n"],
    ["---\nparent: x\n---", "---\nparent: x\n---\n|"],
    ["", "|"],
  ]) {
    const made = withWritingRoom(template), at = writingStart(made);
    assert.equal(`${made.slice(0, at)}|${made.slice(at)}`, note);
    assert.equal(withWritingRoom(made), made, "room is made once");
  }
});

test("a new note starts from the repo's template, or with its title", () => {
  assert.equal(defaultNote(" Idea "), "# Idea\n\n");
  const template = '---\r\nparent: "[[Notes]]"\r\ncreated: {{date}}\r\n---\r\n\r\n# {{title}}\r\n\r\n{{ Title }} on {{DATE}}, {{other}} stays\r\n';
  assert.equal(fillTemplate(template, { title: " Idea ", date: "2026-01-02" }),
    '---\nparent: "[[Notes]]"\ncreated: 2026-01-02\n---\n\n# Idea\n\nIdea on 2026-01-02, {{other}} stays\n', "LF, every {{title}} and {{date}}, any case");
  assert.equal(fillTemplate("no placeholders\n", { title: "x", date: "y" }), "no placeholders\n");
  assert.equal(fillTemplate("# {{title}} $& $1", { title: "A $1 b", date: "" }), "# A $1 b $& $1", "no replacement patterns");
  assert.equal(isoDate(new Date(2026, 0, 2, 23, 59)), "2026-01-02", "local date, zero-padded");
  assert.equal(titleProblem("Fine title"), null);
  assert.ok(titleProblem("a/b"));
  assert.ok(titleProblem("what?"));
  assert.ok(titleProblem("  "));
});

test("front matter is found only at the very top", () => {
  assert.equal(splitFrontMatter(NOTE).raw, 'parent: "[[Task Board]]"\nstatus: Done');
  assert.equal(splitFrontMatter("# Title\n---\na: 1\n---\n"), null);
});

test("the inboxes: the Inbox page and the notes directly in the inboxes folder", () => {
  const paths = ["Notes/Inbox.md", "Notes/Idea.md", "Notes/Inboxes/Ben Example.md", "Notes/Inboxes/Local/Cat.md",
    "Notes/Inboxes/picture.png", "Notes/InboxesOld/Bob.md", "Home.md"];
  assert.deepEqual(inboxCandidates(paths, "Notes/Inbox.md", "Notes/Inboxes"), ["Notes/Inbox.md", "Notes/Inboxes/Ben Example.md"]);
  assert.deepEqual(inboxCandidates(paths, "Notes/Inbox.md", "/Notes/Inboxes/"), ["Notes/Inbox.md", "Notes/Inboxes/Ben Example.md"]);
  assert.deepEqual(inboxCandidates(paths, "Notes/Inbox.md", ""), ["Notes/Inbox.md"], "no inboxes folder: only the Inbox page");
  assert.deepEqual(inboxCandidates(paths, "", ""), []);
  // One note: is it an inbox? (Its Properties start closed.)
  assert.equal(isInboxPath("Notes/Inbox.md", "Notes/Inbox.md", "Notes/Inboxes"), true);
  assert.equal(isInboxPath("Notes/Inboxes/Ben Example.md", "Notes/Inbox.md", "Notes/Inboxes"), true);
  assert.equal(isInboxPath("Notes/Inboxes/Local/Ben.md", "Notes/Inbox.md", "Notes/Inboxes"), false);
  assert.equal(isInboxPath("Notes/Plan.md", "Notes/Inbox.md", "Notes/Inboxes"), false);
  assert.equal(isInboxPath("Notes/Inbox.md", "", ""), false);
});

test("the Inbox button opens the inbox whose github property is the signed-in login", () => {
  const notes = [
    { path: "Notes/Inbox.md", props: { owner: "Ann Example", github: "ann-example" } },
    { path: "Notes/Inboxes/Ben Example.md", props: { owner: "Ben Example", github: "Ben-Example" } },
    { path: "Notes/Inboxes/Empty.md", props: { owner: "Nobody", github: "" } },
    { path: "Notes/Inboxes/None.md", props: {} },
  ];
  assert.equal(ownInboxPath(notes, "ben-example", "Notes/Inbox.md"), "Notes/Inboxes/Ben Example.md", "any case");
  assert.equal(ownInboxPath(notes, "ann-example", "Notes/Inbox.md"), "Notes/Inbox.md");
  assert.equal(ownInboxPath(notes, "someone-else", "Notes/Inbox.md"), "Notes/Inbox.md", "no match: the repo's Inbox page");
  assert.equal(ownInboxPath(notes, "", "Notes/Inbox.md"), "Notes/Inbox.md", "not signed in: the repo's Inbox page");
  assert.equal(ownInboxPath([{ path: "Notes/Inboxes/N.md", props: { github: 1234 } }], "1234", ""), "Notes/Inboxes/N.md", "a login YAML reads as a number");
});

test("suggested tasks: free ones in a Tasks folder, highest priority, then newest", async () => {
  const { suggestTasks, isTaskPath } = await import("../src/vault.js");
  const t = (path, props) => ({ path, props });
  const notes = [
    t("Tasks/Old high.md", { id: "T-02", priority: "High", status: "To Do", assignee: "", area: "Docs" }),
    t("Tasks/New high.md", { id: "T-10", priority: "High", status: "To Do", assignee: "", area: "Features" }),
    t("Tasks/Taken.md", { id: "T-11", priority: "High", status: "To Do", assignee: "Bo Example", area: "Features" }),
    t("Tasks/Done.md", { id: "T-12", priority: "High", status: "Done", assignee: "", area: "Features" }),
    t("Tasks/Started.md", { id: "T-13", priority: "High", status: "In Progress", assignee: null, area: "Features" }),
    t("Tasks/Medium.md", { id: "T-20", priority: "Medium", status: "To Do", assignee: "", area: "Art" }),
    t("Tasks/Low.md", { id: "T-30", priority: "Low", area: "Features" }),
    t("Notes/Not a task.md", { priority: "High", status: "To Do" }),
    t("Tasks/Epic.md", { id: "T-40", priority: "High", status: "To Do", assignee: "", area: "Features", type: "Epic" }),
  ];
  assert.deepEqual(suggestTasks(notes).map((n) => n.path), ["Tasks/New high.md", "Tasks/Old high.md", "Tasks/Medium.md"], "an epic is never suggested");
  assert.deepEqual(suggestTasks(notes, { areas: ["features", "Docs"] }).map((n) => n.path),
    ["Tasks/New high.md", "Tasks/Old high.md", "Tasks/Low.md"]);
  assert.deepEqual(suggestTasks(notes, { areas: "Art" }).map((n) => n.path), ["Tasks/Medium.md"]);
  assert.equal(suggestTasks(notes, { count: 1 }).length, 1);
  const inOrder = (order) => suggestTasks(notes, { order }).map((n) => n.path);
  assert.deepEqual(inOrder("priority-newest"), ["Tasks/New high.md", "Tasks/Old high.md", "Tasks/Medium.md"]);
  assert.deepEqual(inOrder("priority-oldest"), ["Tasks/Old high.md", "Tasks/New high.md", "Tasks/Medium.md"]);
  assert.deepEqual(inOrder("newest"), ["Tasks/Low.md", "Tasks/Medium.md", "Tasks/New high.md"], "priority isn't counted");
  assert.deepEqual(inOrder("oldest"), ["Tasks/Old high.md", "Tasks/New high.md", "Tasks/Medium.md"]);
  assert.ok(isTaskPath("Wiki/Tasks/A.md") && isTaskPath("tasks/a.md"));
  assert.ok(!isTaskPath("Tasks/Deeper/A.md") && !isTaskPath("MyTasks/A.md") && !isTaskPath("Tasks/a.csv"));
});

test("suggested tasks: the rice order ranks scored tasks first, by score", async () => {
  const { suggestTasks, riceScore, taskOrder } = await import("../src/vault.js");
  const t = (path, props) => ({ path, props: { id: "T-1", status: "To Do", assignee: "", ...props } });
  const notes = [
    t("Tasks/Unscored high.md", { id: "T-30", priority: "High", reach: "", area: "Features" }),
    t("Tasks/Big.md", { id: "T-10", priority: "Low", area: "Features", reach: 500, impact: 3, confidence: 80, effort: 2 }),
    t("Tasks/Small.md", { id: "T-20", priority: "Medium", area: "Features", reach: 100, impact: 1, confidence: 50, effort: 5 }),
    t("Tasks/Unscored low.md", { id: "T-40", priority: "Low", area: "Features" }),
  ];
  assert.equal(taskOrder("rice"), "rice");
  assert.equal(taskOrder("RICE"), "rice");
  assert.equal(riceScore({ reach: 500, impact: 3, confidence: 80, effort: 2 }), 600);
  assert.equal(riceScore({ reach: 100, impact: 1, confidence: 50, effort: 5 }), 10);
  assert.equal(riceScore({ reach: "500", impact: "3", confidence: "80", effort: "2" }), 600, "numbers as text count");
  assert.equal(riceScore({ reach: 500, impact: 3, confidence: 80 }), null, "a missing value means no score");
  assert.equal(riceScore({ reach: 500, impact: 3, confidence: 80, effort: 0 }), null, "zero effort means no score");
  assert.equal(riceScore({ reach: 500, impact: 3, confidence: 80, effort: "lots" }), null, "a non-number means no score");
  assert.deepEqual(suggestTasks(notes, { order: "rice", count: 10 }).map((n) => n.path),
    ["Tasks/Big.md", "Tasks/Small.md", "Tasks/Unscored high.md", "Tasks/Unscored low.md"],
    "scored first by score, then unscored by priority and newest");
  assert.deepEqual(suggestTasks([notes[0], notes[3]], { order: "rice" }).map((n) => n.path),
    ["Tasks/Unscored high.md", "Tasks/Unscored low.md"], "unscored tasks keep the priority order");
});

test("blocked and testing tasks are never suggested, with or without sprints", async () => {
  const { suggestTasks, sprintSuggestions } = await import("../src/vault.js");
  const t = (path, status) => ({ path, props: { status, assignee: "", priority: "High", sprint: "[[Sprint 1]]" } });
  const notes = [t("Tasks/Blocked.md", "Blocked"), t("Tasks/Shouting.md", " BLOCKED "), t("Tasks/Testing.md", " Testing "), t("Tasks/Free.md", "To Do")];
  assert.deepEqual(suggestTasks(notes).map((n) => n.path), ["Tasks/Free.md"]);
  assert.deepEqual(sprintSuggestions(notes, { now: "Sprints/Sprint 1.md", resolve: (x) => `Sprints/${x}.md` }).map((n) => n.path), ["Tasks/Free.md"]);
});

test("claiming a task sets its status and assignee in place", async () => {
  const { claimTask } = await import("../src/vault.js");
  const text = '---\nid: T-18\nstatus: To Do\nassignee: ""\npriority: Medium\n---\n\n# Top three\n\nassignee: in the body stays\n';
  assert.equal(claimTask(text, "Ann Example"),
    "---\nid: T-18\nstatus: In Progress\nassignee: Ann Example\npriority: Medium\n---\n\n# Top three\n\nassignee: in the body stays\n");
  assert.equal(claimTask("---\nid: T-1\n---\nbody", "Bo: art"), '---\nid: T-1\nstatus: In Progress\nassignee: "Bo: art"\n---\nbody');
  assert.equal(claimTask("---\r\nstatus: To Do\r\n---\r\n", "Ann Example (Claude)"), "---\nstatus: In Progress\nassignee: Ann Example (Claude)\n---\n");
  assert.equal(claimTask("# no front matter", "x"), null);
});

test("the parent property gives the page above", async () => {
  const { parentTarget } = await import("../src/vault.js");
  assert.equal(parentTarget('---\nparent: "[[Task Board]]"\nstatus: To Do\n---\n# A'), "Task Board");
  assert.equal(parentTarget("---\nparent: '[[Notes/Home#Top|home]]'\n---\n"), "Notes/Home");
  assert.equal(parentTarget("---\nparent: [[Home]]\n---\n"), "Home");
  assert.equal(parentTarget("---\nstatus: To Do\n---\nparent: \"[[Home]]\" in the body"), null);
  assert.equal(parentTarget("---\nparent: Home\n---\n"), null);
  assert.equal(parentTarget("# no front matter"), null);
});

test("claimed tasks: the owner's own, waiting ones first, any spelling of the name", async () => {
  const { claimedTasks, splitAssignee, foldName } = await import("../src/vault.js");
  assert.deepEqual(splitAssignee("Ann Example (Claude)"), { name: "Ann Example", agent: "Claude" });
  assert.deepEqual(splitAssignee(" Ann Example "), { name: "Ann Example", agent: null });
  assert.deepEqual(splitAssignee(""), { name: "", agent: null });
  assert.equal(foldName("  Zoë  Łukasz-Ørsted "), foldName("zoe lukasz-orsted"));
  const t = (path, props) => ({ path, props });
  const notes = [
    t("Tasks/Agent on it.md", { id: "T-9", priority: "High", status: "In Progress", assignee: "Zoë Example (Claude)" }),
    t("Tasks/Waiting low.md", { id: "T-3", priority: "Low", status: "In Progress", assignee: "Zoe Example" }),
    t("Tasks/Waiting high.md", { id: "T-2", priority: "High", status: "In Progress", assignee: "zoe example" }),
    t("Tasks/Done.md", { id: "T-8", priority: "High", status: "Done", assignee: "Zoe Example" }),
    t("Tasks/Someone else.md", { id: "T-7", priority: "High", status: "In Progress", assignee: "Bo Example" }),
    t("Notes/Not a task.md", { status: "In Progress", assignee: "Zoe Example" }),
  ];
  assert.deepEqual(claimedTasks(notes, "Zoe Example").map((n) => [n.path, n.agent]),
    [["Tasks/Waiting high.md", null], ["Tasks/Waiting low.md", null], ["Tasks/Agent on it.md", "Claude"]]);
  assert.deepEqual(claimedTasks(notes, ""), []);
});

test("setting a task's properties changes only those lines", async () => {
  const { setProps, taskAreas } = await import("../src/vault.js");
  const text = "---\nid: T-5\nstatus: To Do\npriority: Medium\narea: Notes\n---\n\n# A\n\npriority: in the body stays\n";
  assert.equal(setProps(text, [["priority", "High"]]), text.replace("priority: Medium", "priority: High"));
  assert.equal(setProps(text, [["area", "Two words"]]), text.replace("area: Notes", "area: Two words"));
  assert.equal(setProps("---\nid: T-1\n---\n", [["area", "Docs: art"]]), '---\nid: T-1\narea: "Docs: art"\n---\n');
  assert.equal(setProps("no front matter", [["area", "x"]]), null);
  const t = (path, area) => ({ path, props: { area } });
  assert.deepEqual(taskAreas([t("Tasks/a.md", "Notes"), t("Tasks/b.md", "notes"), t("Tasks/c.md", " Art "), t("Tasks/d.md", ""), t("Notes/x.md", "Other")]), ["Art", "Notes"]);
});

test("only dated, unassigned deferrals return after the inbox's waiting period", async () => {
  const { waitingDays, waitingReady } = await import("../src/vault.js");
  const task = { status: "Waiting", assignee: "", waiting_since: new Date("2026-11-10T00:00:00Z") };
  assert.equal(waitingDays(undefined), 7);
  assert.equal(waitingDays("3"), 3);
  for (const value of [null, "", true, 0, -4, 1.5, "tomorrow"]) assert.equal(waitingDays(value), 7);
  assert.equal(waitingReady(task, 7, "2026-11-16"), false);
  assert.equal(waitingReady(task, 7, "2026-11-17"), true);
  assert.equal(waitingReady({ ...task, waiting_since: "2026-11-10" }, 3, "2026-11-13"), true);
  for (const waiting_since of [undefined, "", "soon", "2026-02-30", "2026-12-01"]) {
    assert.equal(waitingReady({ ...task, waiting_since }, 7, "2026-11-17"), false);
  }
  assert.equal(waitingReady({ ...task, assignee: "Ann Example" }, 7, "2026-11-17"), false);
  assert.equal(waitingReady({ ...task, status: "Blocked" }, 7, "2026-11-17"), false);
  // a Paused task is the same state, dated by its pause start.
  const paused = { status: "Paused", assignee: "", paused_since: "2026-11-10T18:30:00.000Z" };
  assert.equal(waitingReady(paused, 7, "2026-11-16"), false);
  assert.equal(waitingReady(paused, 7, "2026-11-17"), true);
  assert.equal(waitingReady({ ...paused, assignee: "Ann Example" }, 7, "2026-11-17"), false, "a claimed paused task waits for Resume");
});

test("Not now: waiting tasks leave the suggestions and the claimed ones, and make the waiting list", async () => {
  const { suggestTasks, claimedTasks, waitingTasks } = await import("../src/vault.js");
  const t = (path, props) => ({ path, props });
  const notes = [
    t("Tasks/Free.md", { id: "T-1", priority: "Low", status: "To Do", assignee: "", area: "Docs" }),
    t("Tasks/Put off.md", { id: "T-2", priority: "High", status: "Waiting", assignee: "", area: "Docs" }),
    t("Tasks/Put off, other area.md", { id: "T-3", priority: "High", status: "waiting", assignee: "", area: "Art" }),
    t("Tasks/Mine, put off.md", { id: "T-4", priority: "Medium", status: "Waiting", assignee: "Ann Example", area: "Art" }),
    t("Tasks/Mine.md", { id: "T-5", priority: "Medium", status: "In Progress", assignee: "Ann Example", area: "Docs" }),
    t("Tasks/Mine, paused.md", { id: "T-6", priority: "Low", status: "Paused", assignee: "Ann Example", area: "Docs" }),
  ];
  assert.deepEqual(suggestTasks(notes).map((n) => n.path), ["Tasks/Free.md"]);
  assert.deepEqual(claimedTasks(notes, "Ann Example").map((n) => n.path), ["Tasks/Mine.md"]);
  assert.deepEqual(waitingTasks(notes).map((n) => n.path), ["Tasks/Put off, other area.md", "Tasks/Put off.md", "Tasks/Mine, put off.md", "Tasks/Mine, paused.md"]);
  assert.deepEqual(waitingTasks(notes, { areas: ["Docs"], owner: "Ann Example" }).map((n) => n.path), ["Tasks/Put off.md", "Tasks/Mine, put off.md", "Tasks/Mine, paused.md"]);
  assert.deepEqual(waitingTasks(notes, { order: "oldest" }).map((n) => n.path), ["Tasks/Put off.md", "Tasks/Put off, other area.md", "Tasks/Mine, put off.md", "Tasks/Mine, paused.md"]);
});

test("a task's state: ready, needs a decision, or a placeholder", async () => {
  const { taskState } = await import("../src/vault.js");
  const note = (body, fm = "id: T-1") => `---\n${fm}\n---\n\n# A task\n\n${body}`;
  const story = "**As** a reader, **I want** a thing, **so that** it helps.\n\n## Acceptance criteria\n\n";
  assert.equal(taskState(note(story + "- [ ] It works\n- [x] Done bit\n")).state, "ready");
  const d = taskState(note(story + "- [ ] Decided with **Ann** which kinds matter first\n- [ ] Built\n"));
  assert.equal(d.state, "decision");
  assert.equal(d.reason, "Needs a decision first: Decided with Ann which kinds matter first");
  assert.equal(taskState(note(story + "- [x] Decided with Ann: yes\n- [ ] Built\n")).state, "ready");
  assert.equal(taskState(note(story + "- [ ] Built\n\nThe size is TBD.\n")).state, "decision");
  assert.equal(taskState(note(story + "- [ ] Built\n\nPlaceholder: to be written.\n")).state, "placeholder");
  assert.equal(taskState(note(story + "- [ ] Built\n", "id: T-1\ntags: [task, placeholder]")).state, "placeholder");
  assert.equal(taskState(`---\nid: T-1\n---\n\n# T-1 Placeholder for the shop\n\n${story}- [ ] Built\n`).state, "placeholder");
  assert.equal(taskState(`---\nid: T-1\n---\n\n# A shop - placeholder\n\n${story}- [ ] Built\n`).state, "placeholder");
  assert.equal(taskState(`---\nid: T-1\n---\n\n# Ready, needs a decision or placeholder - its state\n\n${story}- [ ] Built\n`).state, "ready");
  // Talk about the words isn't a marker: quoted, in code, or in the middle of a line.
  assert.equal(taskState(note(story + "- [ ] Built\n\n- From the inbox: \"(TBD, placeholder, or other)\" and `TBD`\n- Uses the placeholder logo\n")).state, "ready");
  assert.equal(taskState(note("**As** someone who ..., **I want** ...\n\n- [ ] ...\n")).state, "placeholder");
  assert.equal(taskState(note("Just an idea.")).state, "placeholder");
  assert.equal(taskState(note("Just an idea.", "id: T-1\nready: yes")).state, "ready");
  assert.equal(taskState(note(story + "- [ ] Built\n", "id: T-1\nready: decision")).state, "decision");
});


test("images get dated safe names that resolve from the note and avoid collisions across the vault", () => {
  const now = new Date("2026-11-17T12:03:04Z");
  const image = { name: "My |[screenshot].PNG", type: "image/png", size: 128 };
  const base = "My-screenshot-2026-11-17-12-03-04-deadbeef";
  const used = ["Elsewhere/" + base.toUpperCase() + ".PNG"];
  const upload = imageAttachment(image, "Notes/A note.md", "/Attachments/", used, now, "deadbeeff00d");
  assert.equal(upload.path, "Attachments/" + base + "-2.png");
  assert.equal(upload.link, `![[${base}-2.png]]`);
  assert.equal(new LinkIndex([...used, upload.path]).resolve(upload.name, "Notes/A note.md"), upload.path);
  assert.equal(imageAttachment({...image, name: ""}, "Notes/A note.md", "", [], now, "deadbeef").path,
    "Notes/image-2026-11-17-12-03-04-deadbeef.png");
  assert.equal(imageAttachment({...image, name: "Photo.JPEG", type: ""}, "Home.md", "", [], now, "deadbeef").path,
    "Photo-2026-11-17-12-03-04-deadbeef.jpeg");
  assert.throws(() => imageAttachment(image, "Home.md", "../elsewhere", []), /valid Attachments folder/);
  assert.throws(() => imageAttachment({...image, size: 10 * 1024 * 1024 + 1}, "Home.md", "", []), /10 MiB/);
  assert.throws(() => imageAttachment({...image, type: "text/plain"}, "Home.md", "", []), /Choose a PNG/);
});

test("audio and video files are told by their name, and get image-like attachment names and embeds", async () => {
  const { mediaAttachment, mediaKind, mediaType, isMediaPath, isMediaFile, captureAttachment } = await import("../src/vault.js");
  assert.equal(mediaKind("Attachments/Lektion 3.MP3"), "audio");
  assert.equal(mediaType("a.m4a"), "audio/mp4");
  assert.equal(mediaKind("clip.webm"), "video");
  assert.equal(mediaType("clip.mov"), "video/quicktime");
  assert.equal(isMediaPath("notes.md"), false);
  assert.equal(isMediaPath("picture.png"), false);
  assert.equal(isMediaFile({ name: "", type: "audio/mpeg" }), true);
  const now = new Date("2026-11-23T12:00:00Z");
  const audio = { name: "Lektion 3 (Hören).mp3", type: "audio/mpeg", size: 2048 };
  const upload = mediaAttachment(audio, "Notes/German.md", "Attachments", [], now, "deadbeef");
  assert.equal(upload.path, "Attachments/Lektion-3-Horen-2026-11-23-12-00-00-deadbeef.mp3");
  assert.equal(upload.link, "![[Lektion-3-Horen-2026-11-23-12-00-00-deadbeef.mp3]]");
  // No name ending: the type gives one. No Attachments folder: next to the note.
  assert.equal(mediaAttachment({ name: "", type: "video/webm", size: 9 }, "Notes/German.md", "", [], now, "deadbeef").path,
    "Notes/media-2026-11-23-12-00-00-deadbeef.webm");
  assert.throws(() => mediaAttachment({ ...audio, size: 25 * 1024 * 1024 + 1 }, "Home.md", "", []), /25 MiB/);
  assert.throws(() => mediaAttachment({ ...audio, size: 0 }, "Home.md", "", []), /empty/);
  assert.throws(() => mediaAttachment({ name: "notes.txt", type: "text/plain", size: 3 }, "Home.md", "", []), /audio or video/);
  // A capture's recording is embedded, so it plays in the note.
  assert.equal(captureAttachment(audio, "Notes/Inbox.md", "Attachments", [], now, "deadbeef").link, upload.link);
});

test("an image inserts at the cursor or after the note's properties", () => {
  const link = "![[picture.png]]";
  const front = "---\nowner: Alex\n---";
  const note = front + "\n\n# Note\n";
  assert.deepEqual(imageInsertion(note, 5, link), { at: front.length + 1, insert: link + "\n" });
  assert.deepEqual(imageInsertion(front, front.length, link), { at: front.length, insert: "\n" + link + "\n" });
  assert.deepEqual(imageInsertion(note, note.length, link), { at: note.length, insert: link });
  assert.deepEqual(imageInsertion("# Title", 0, link), { at: 0, insert: link + "\n\n" });
});

test("a vault's marker file round-trips its settings", () => {
  assert.equal(MARKER, ".commonplace.json");
  const r = { owner: "Org", repo: "Game", label: "The game", branch: "dev", folder: "Wiki", home: "Home.md",
    inbox: "Notes/Inbox.md", inboxes: "Notes/Inboxes", notes: "Notes", template: "Templates/Note.md", attachments: "Attachments", vault: true };
  const back = parseMarker(markerText(r), "Org", "Game");
  assert.deepEqual(back, r);
});

test("a marker keeps only what an invite link can set, with defaults", () => {
  const r = parseMarker('{"folder": "/Wiki/", "token": "x", "vault": "yes", "home": 3}', "o", "notes");
  assert.deepEqual(r, { owner: "o", repo: "notes", label: "notes", branch: "", folder: "Wiki", home: "README.md",
    inbox: "", inboxes: "", notes: "", template: "", attachments: "", vault: false });
  assert.equal(parseMarker("not json", "o", "r"), null);
  assert.equal(parseMarker("[1]", "o", "r"), null);
  assert.equal(parseMarker("null", "o", "r"), null);
  assert.equal(markerText({ repo: "r", home: "README.md" }), '{\n  "label": "r",\n  "branch": "main"\n}\n');
});

test("only new or changed repos this person can save to are looked at", () => {
  const repo = (owner, name, pushed, push = true, extra = {}) => ({ owner: { login: owner }, name, pushed_at: pushed, permissions: { push }, ...extra });
  const listing = [
    repo("Org", "Known", "1"), repo("Org", "ReadOnly", "1", false), repo("Org", "Same", "1"), repo("Org", "Changed", "2"),
    repo("Org", "New", "1"), repo("Org", "Gone", "1"), repo("Org", "Old", "1", true, { archived: true }), null, { name: "x" },
  ];
  const got = reposToCheck(listing, { seen: { "org/same": "1", "org/changed": "1" }, known: ["org/known"], removed: ["ORG/gone"] });
  assert.deepEqual(got.map(repoKey), ["org/changed", "org/new"]);
  assert.deepEqual(got[1], { owner: "Org", repo: "New", branch: "main", pushed: "1" });
  assert.equal(reposToCheck([repo("o", "r", "1", true, { default_branch: "dev" })])[0].branch, "dev");
});

test("a repo with no task setup keeps the fields it always had", () => {
  const s = taskSetup(null);
  assert.equal(s.configured, false);
  assert.equal(s.folder, "Tasks");
  assert.deepEqual(s.fields.filter((f) => f.on).map((f) => f.key), ["status", "priority", "assignee", "area", "requested_by"]);
  assert.deepEqual(s.fields.find((f) => f.key === "status").values, ["To Do", "In Progress", "Testing", "Blocked", "Paused", "Done"]);
});

test("a task setup starts from a new project's fields and changes what it names", () => {
  const s = taskSetup({ folder: "/Work/", fields: {
    type: { values: ["Feature", " Bug ", "Bug", 3, ""] }, area: { on: false }, part_of: { prop: "epic" },
    sprint: { folder: "Plan/Sprints/", length_days: 7 }, estimate: { unit: "hours" }, due: { prop: "parent" },
  }, custom: [{ name: "Component", kind: "choice", values: ["App"] }, { name: "status" }, { name: "" }, { name: "Notes", kind: "bogus", on: false }] });
  assert.equal(s.configured, true);
  assert.equal(s.folder, "Work");
  const f = Object.fromEntries(s.fields.map((x) => [x.key, x]));
  assert.equal(f.type.on, true);
  assert.deepEqual(f.type.values, ["Feature", "Bug"]);
  assert.equal(f.area.on, false);
  assert.equal(f.part_of.prop, "epic");
  assert.equal(f.due.prop, "due", "parent is never a field's property");
  assert.equal(f.sprint.folder, "Plan/Sprints");
  assert.equal(f.sprint.length_days, 7);
  assert.equal(f.estimate.unit, "hours");
  assert.deepEqual([f.component.label, f.component.kind, f.component.values, f.component.custom], ["Component", "choice", ["App"], true]);
  assert.deepEqual([f.notes.kind, f.notes.on], ["text", false]);
  assert.deepEqual([f.reviewer.kind, f.reviewer.on], ["person", false], "Reviewer starts off in a new setup");
  assert.equal(taskSetup({ fields: { reviewer: { on: true } } }).fields.find((x) => x.key === "reviewer").on, true);
  assert.equal(taskSetup(null).fields.find((x) => x.key === "reviewer").on, false);
  assert.equal(s.fields.filter((x) => x.custom).length, 2, "a field named like a built-in one, or with no name, is left out");
  assert.equal(taskSetup({ fields: { sprint: { length_days: 0 } } }).fields.find((x) => x.key === "sprint").length_days, 14);
});

test("a task setup round-trips through its JSON, and problems are named", () => {
  const s = taskSetup({ fields: { part_of: { prop: "epic" }, due: { on: false } }, custom: [{ name: "Component", kind: "choice", values: ["App", "Docs"] }] });
  const json = taskSetupJson(s);
  assert.deepEqual(json.fields.part_of, { on: true, prop: "epic" });
  assert.deepEqual(json.fields.sprint, { on: true, folder: "Sprints", length_days: 14 });
  assert.deepEqual(json.fields.reviewer, { on: false });
  assert.deepEqual(json.custom, [{ name: "Component", prop: "component", kind: "choice", values: ["App", "Docs"] }]);
  assert.deepEqual(taskSetup(JSON.parse(JSON.stringify(json))), s);
  assert.equal(taskSetupProblem(s), "");
  const clash = { ...s, fields: s.fields.map((f) => (f.key === "due" ? { ...f, prop: "Epic" } : f)) };
  assert.match(taskSetupProblem(clash), /Parent task and Due date both use the property Epic/);
  const parent = { ...s, fields: s.fields.map((f) => (f.key === "part_of" ? { ...f, prop: "parent" } : f)) };
  assert.match(taskSetupProblem(parent), /not parent/);
  const empty = { ...s, fields: s.fields.map((f) => (f.key === "type" ? { ...f, values: [] } : f)) };
  assert.match(taskSetupProblem(empty), /Type needs at least one value/);
  assert.equal(isFieldProp("part_of"), true);
  assert.equal(isFieldProp("2x"), false);
  assert.equal(TASK_FIELDS.length, 15);
});

test("the marker keeps the task setup when the repo settings are shared again, and the other way round", () => {
  const r = { owner: "o", repo: "notes", label: "Notes", branch: "main", folder: "Wiki", home: "Home.md", vault: true };
  const tasks = taskSetupJson(taskSetup({}));
  const first = mergeMarker(null, { repo: r });
  assert.deepEqual(JSON.parse(first), JSON.parse(markerText(r)));
  const withTasks = mergeMarker(first, { tasks });
  assert.deepEqual(JSON.parse(withTasks).tasks, tasks);
  assert.equal(JSON.parse(withTasks).folder, "Wiki");
  const shared = JSON.parse(mergeMarker(withTasks + "", { repo: { ...r, folder: "", label: "New" } }));
  assert.deepEqual(shared.tasks, tasks, "sharing the repo settings keeps the task setup");
  assert.equal(shared.label, "New");
  assert.equal("folder" in shared, false, "a setting cleared on the device is cleared in the file");
  assert.deepEqual(Object.keys(shared).slice(0, 2), ["label", "branch"]);
  assert.deepEqual(parseMarker(mergeMarker("{ broken", { tasks }), "o", "r").label, "r");
});

test("a task is a note in the setup's tasks folder, or in any Tasks folder with no setup", () => {
  const setup = taskSetup({ folder: "Work/Items" });
  assert.equal(isSetupTask(setup, "Work/Items/Fix it.md"), true);
  assert.equal(isSetupTask(setup, "work/items/Sub/Fix it.md"), true);
  assert.equal(isSetupTask(setup, "Work/Items/data.csv"), false);
  assert.equal(isSetupTask(setup, "Tasks/Fix it.md"), false);
  assert.equal(isSetupTask(taskSetup(null), "Notes/Tasks/Fix it.md"), true);
  assert.equal(isSetupTask(null, "Home.md"), false);
});

test("a field's value is written into the front matter, which is added when missing", () => {
  assert.equal(withProps("# Hi\n", [["status", "To Do"], ["due", ""]]), '---\nstatus: To Do\ndue: ""\n---\n# Hi\n');
  const note = "---\nstatus: To Do\n---\n# Hi\n";
  assert.equal(withProps(note, [["status", "Done"]]), "---\nstatus: Done\n---\n# Hi\n");
  assert.equal(withProps(note, [["status", "Done"], ["type", "Bug"]], { keep: true }), "---\nstatus: To Do\ntype: Bug\n---\n# Hi\n");
  assert.equal(withProps(note, [["status", "Done"]], { keep: true }), note);
  assert.equal(withProps(note, [["part_of", "[[Big one]]"]]), '---\nstatus: To Do\npart_of: "[[Big one]]"\n---\n# Hi\n');
});

test("each kind of field saves its value its own way", () => {
  const f = (kind) => ({ kind });
  assert.equal(fieldValue(f("task"), "Big one"), "[[Big one]]");
  assert.equal(fieldValue(f("sprint"), "[[Sprint 3|now]]"), "[[Sprint 3]]");
  assert.equal(fieldValue(f("number"), " 5.0 "), "5");
  assert.equal(fieldValue(f("number"), "lots"), null);
  assert.equal(fieldValue(f("date"), "2026-12-01"), "2026-12-01");
  assert.equal(fieldValue(f("date"), "soon"), null);
  assert.equal(fieldValue(f("choice"), ""), "");
  assert.equal(linkName("[[Sprint 3#Goal]]"), "Sprint 3");
  assert.equal(linkName("plain"), "plain");
});

test("a new task starts with the fields that are on", () => {
  const props = newTaskProps(taskSetup({ fields: { due: { on: false } }, custom: [{ name: "Size", kind: "choice", values: ["S", "M"] }] }));
  assert.deepEqual(props, [["status", "To Do"], ["priority", "Medium"], ["assignee", ""], ["area", ""], ["requested_by", ""],
    ["type", "Task"], ["part_of", ""], ["sprint", ""], ["estimate", ""], ["size", "S"]]);
  const withRev = newTaskProps(taskSetup({ fields: { reviewer: { on: true } } }));
  assert.deepEqual(withRev.slice(4, 6), [["requested_by", ""], ["reviewer", ""]]);
});

test("a new task's reviewer is who asked for it, else who makes it, and only when Reviewer is on", () => {
  const on = taskSetup({ fields: { reviewer: { on: true } } });
  const note = (rev, asked) => `---\nrequested_by: ${asked}\nreviewer: ${rev}\n---\n# Hi\n`;
  assert.equal(withReviewer(on, note('""', "Ann Smith"), "bob"), note('Ann Smith', "Ann Smith"));
  assert.equal(withReviewer(on, note('""', '""'), "bob"), note("bob", '""'));
  assert.equal(withReviewer(on, note("Cy", "Ann"), "bob"), note("Cy", "Ann"), "a reviewer the template sets stays");
  assert.equal(withReviewer(on, note('""', '""'), ""), note('""', '""'));
  assert.equal(withReviewer(taskSetup({}), note('""', "Ann"), "bob"), note('""', "Ann"), "off: nothing changes");
  const renamed = taskSetup({ fields: { reviewer: { on: true, prop: "approver" }, requested_by: { prop: "asked_by" } } });
  assert.equal(withReviewer(renamed, "---\nasked_by: 'Zoë'\n---\n", ""), "---\nasked_by: 'Zoë'\napprover: Zoë\n---\n");
});

// ---- parent tasks and subtasks ----

const TASKS = [
  { path: "Tasks/Launch.md", props: { id: "T-1", type: "Epic", status: "In Progress" } },
  { path: "Tasks/Write the docs.md", props: { id: "T-10", status: "Done", part_of: "[[Launch]]" } },
  { path: "Tasks/Fix the build.md", props: { id: "T-2", status: "In Progress", part_of: "[[Launch|the launch]]" } },
  { path: "Tasks/Pick a name.md", props: { id: "T-3", status: "To Do", part_of: ["[[Launch]]"] } },
  { path: "Tasks/Name ideas.md", props: { id: "T-4", status: "Cancelled", part_of: "[[Pick a name]]" } },
  { path: "Tasks/Unrelated.md", props: { id: "T-5", status: "To Do", part_of: "" } },
];
const taskIndex = new LinkIndex(TASKS.map((n) => n.path));
const resolveTask = (t, from) => taskIndex.resolve(t, from);

test("a task's subtasks: the open ones first, by ID, and how many are done", () => {
  const s = subtasksOf(TASKS, "Tasks/Launch.md", { resolve: resolveTask });
  assert.deepEqual(s.tasks.map((t) => t.id), ["T-2", "T-3", "T-10"]);
  assert.deepEqual([s.done, s.total], [1, 3]);
  assert.equal(s.tasks[2].status, "Done");
  assert.deepEqual(subtasksOf(TASKS, "Tasks/Pick a name.md", { resolve: resolveTask }).done, 1);
  assert.equal(subtasksOf(TASKS, "Tasks/Unrelated.md", { resolve: resolveTask }).total, 0);
});

test("the setup's own names: a renamed parent property, and its last status counts as done", () => {
  const setup = taskSetup({ fields: { part_of: { prop: "epic" }, status: { values: ["Open", "Shipped"] } } });
  assert.equal(fieldProp(setup, "part_of"), "epic");
  assert.equal(fieldProp(null, "part_of"), "part_of");
  const notes = [{ path: "Tasks/A.md", props: { epic: "[[B]]", status: "Shipped" } }, { path: "Tasks/B.md", props: {} }];
  const s = subtasksOf(notes, "Tasks/B.md", { prop: "epic", resolve: (t) => new LinkIndex(notes.map((n) => n.path)).resolve(t), setup });
  assert.deepEqual([s.done, s.total], [1, 1]);
  assert.ok(isDoneStatus("won't do") && isDoneStatus("Done") && !isDoneStatus("Waiting") && !isDoneStatus(""));
  assert.equal(linkTarget(["", "[[X#h]]"]), "X");
});

test("a parent can't be the task itself, or one of its subtasks at any depth", () => {
  const opts = { resolve: resolveTask };
  assert.equal(parentProblem(TASKS, "Tasks/Launch.md", "Tasks/Launch.md", opts), "A task can't be its own parent.");
  assert.match(parentProblem(TASKS, "Tasks/Launch.md", "Tasks/Pick a name.md", opts), /Pick a name is already under Launch/);
  assert.match(parentProblem(TASKS, "Tasks/Launch.md", "Tasks/Name ideas.md", opts), /Name ideas is already under Launch/);
  assert.equal(parentProblem(TASKS, "Tasks/Pick a name.md", "Tasks/Unrelated.md", opts), "");
  assert.equal(parentProblem(TASKS, "Tasks/Name ideas.md", "Tasks/Launch.md", opts), "");
  assert.equal(parentProblem(TASKS, "Tasks/Launch.md", "", opts), "");
  // A loop already in the notes doesn't hang it.
  const loop = [{ path: "Tasks/A.md", props: { part_of: "[[B]]" } }, { path: "Tasks/B.md", props: { part_of: "[[A]]" } }, { path: "Tasks/C.md", props: {} }];
  const idx = new LinkIndex(loop.map((n) => n.path));
  assert.equal(parentProblem(loop, "Tasks/C.md", "Tasks/A.md", { resolve: (t) => idx.resolve(t) }), "");
});

test("the parent picker takes an ID, a name, or the ID and name its list shows", () => {
  assert.equal(findTask(TASKS, "t-3")?.path, "Tasks/Pick a name.md");
  assert.equal(findTask(TASKS, "Fix the build")?.path, "Tasks/Fix the build.md");
  assert.equal(findTask(TASKS, "[[Launch]]")?.path, "Tasks/Launch.md");
  assert.equal(findTask(TASKS, "T-10 Write the docs")?.path, "Tasks/Write the docs.md");
  assert.equal(findTask(TASKS, "Nothing like it"), null);
  assert.equal(findTask(TASKS, " "), null);
});

// ---- sprints ----

const SPRINTS = [
  { path: "Sprints/Sprint 1.md", props: { start: new Date("2026-11-02T00:00:00Z"), end: new Date("2026-11-15T00:00:00Z"), goal: "Get going" } },
  { path: "Sprints/Sprint 3.md", props: { start: "2026-11-30", end: "2026-12-13" } },
  { path: "Sprints/Sprint 2.md", props: { start: "2026-11-16", end: "2026-11-29" } },
  { path: "Sprints/Sprint 0.md", props: { start: "2026-10-19", end: "2026-11-01" } },
];

test("dates as days, whether YAML made them dates or JSON strings", () => {
  assert.equal(isoDay(new Date("2026-11-02T00:00:00Z")), "2026-11-02");
  assert.equal(isoDay("2026-11-02"), "2026-11-02");
  assert.equal(isoDay("soon"), "");
  assert.equal(addDays("2026-11-30", 1), "2026-12-01");
  assert.equal(addDays("2026-12-31", 14), "2027-01-14");
});

test("sprints: the latest first, and which is now and next", () => {
  const list = sprints(SPRINTS, "2026-11-14");
  assert.deepEqual(list.map((s) => `${s.name} ${s.when}`), ["Sprint 3 later", "Sprint 2 next", "Sprint 1 now", "Sprint 0 past"]);
  assert.equal(list[2].goal, "Get going");
  assert.equal(list[2].end, "2026-11-15");
  assert.deepEqual(sprintChoices(list).map((s) => s.name), ["Sprint 1", "Sprint 2", "Sprint 3", "Sprint 0"]);
  assert.equal(sprints(SPRINTS, "2026-11-15").find((s) => s.when === "now").name, "Sprint 1");
  assert.equal(sprints(SPRINTS, "2026-11-16").find((s) => s.when === "now").name, "Sprint 2");
});

test("a sprint block's sprint: current, next, a name or a link", async () => {
  const { pickSprint } = await import("../src/vault.js");
  const list = sprints(SPRINTS, "2026-11-14");
  const name = (said, resolve) => pickSprint(list, said, resolve)?.name ?? null;
  assert.equal(name("current"), "Sprint 1");
  assert.equal(name("Now"), "Sprint 1");
  assert.equal(name("next"), "Sprint 2");
  assert.equal(name("sprint 3"), "Sprint 3");
  assert.equal(name("[[Sprint 0]]"), "Sprint 0");
  assert.equal(name("[[S0]]", (t) => (t === "S0" ? list[3].path : null)), "Sprint 0", "a link is found by where it leads");
  assert.equal(name("Sprint 9"), null);
  assert.equal(name(""), null);
  assert.equal(pickSprint(sprints(SPRINTS, "2030-01-01"), "current"), null, "no sprint going on");
  assert.equal(pickSprint(sprints(SPRINTS, "2030-01-01"), "next"), null);
});

test("the next sprint counts on, starts after the last ends (or today), and lasts the setup's length", () => {
  const last = sprints(SPRINTS, "2026-11-14")[0];
  assert.deepEqual(nextSprint(last, 14, "2026-11-14"), { name: "Sprint 4", start: "2026-12-14", end: "2026-12-27" });
  assert.deepEqual(nextSprint(last, 7, "2027-01-05"), { name: "Sprint 4", start: "2027-01-05", end: "2027-01-11" });
  assert.deepEqual(nextSprint({ name: "Autumn", end: "" }, 14, "2026-11-14"), { name: "Autumn 2", start: "2026-11-14", end: "2026-11-27" });
  assert.equal(nextSprint(null, 14, "2026-11-14").name, "Sprint 1");
});

test("sprint capacity averages completed work from the three latest ended sprints", () => {
  const sprintNotes = [
    { path: "Sprints/Sprint 1.md", props: { start: "2026-01-01", end: "2026-01-14" } },
    { path: "Sprints/Sprint 2.md", props: { start: "2026-01-15", end: "2026-01-28" } },
    { path: "Sprints/Sprint 3.md", props: { start: "2026-01-29", end: "2026-02-11" } },
    { path: "Sprints/Sprint 4.md", props: { start: "2026-02-12", end: "2026-02-25" } },
    { path: "Sprints/Sprint 5.md", props: { start: "2026-03-15", end: "2026-03-28" } },
  ];
  const tasks = [
    { path: "Tasks/Old.md", props: { sprint: "[[Sprint 1]]", status: "Done", estimate: 99 } },
    { path: "Tasks/Two.md", props: { sprint: "[[Sprint 2]]", status: "Done", estimate: 10 } },
    { path: "Tasks/Three.md", props: { sprint: "[[Sprint 3]]", status: "Done", estimate: 12 } },
    { path: "Tasks/Four.md", props: { sprint: "[[Sprint 4]]", status: "Done", estimate: 14 } },
    { path: "Tasks/Cancelled.md", props: { sprint: "[[Sprint 4]]", status: "Cancelled", estimate: 90 } },
    { path: "Tasks/Still open.md", props: { sprint: "[[Sprint 4]]", status: "To Do", estimate: 80 } },
  ];
  const resolve = (target) => `Sprints/${target}.md`;
  assert.deepEqual(sprintCapacity(sprintNotes, tasks, { today: "2026-03-15", resolve }), {
    unit: "points", average: 12,
    samples: [{ name: "Sprint 4", value: 14 }, { name: "Sprint 3", value: 12 }, { name: "Sprint 2", value: 10 }],
  });
  assert.equal(sprintCapacity(sprintNotes, tasks, { today: "2026-01-10", resolve }), null, "no ended sprint yet");
});

test("sprint capacity falls back to task counts when completed tasks lack estimates", () => {
  const sprintNotes = [
    { path: "Sprints/Sprint 1.md", props: { start: "2026-01-01", end: "2026-01-07" } },
    { path: "Sprints/Sprint 2.md", props: { start: "2026-01-08", end: "2026-01-14" } },
  ];
  const tasks = [
    { path: "Tasks/A.md", props: { sprint: "[[Sprint 1]]", status: "Done", estimate: 5 } },
    { path: "Tasks/B.md", props: { sprint: "[[Sprint 2]]", status: "Done" } },
    { path: "Tasks/C.md", props: { sprint: "[[Sprint 2]]", status: "Done" } },
  ];
  assert.deepEqual(sprintCapacity(sprintNotes, tasks, { today: "2026-01-16", resolve: (target) => `Sprints/${target}.md` }), {
    unit: "tasks", average: 1.5,
    samples: [{ name: "Sprint 2", value: 2 }, { name: "Sprint 1", value: 1 }],
  });
});

test("the sprint planner picks free backlog tasks by priority then age within remaining capacity", () => {
  const capacity = { unit: "points", average: 5 };
  const carried = [{ path: "Tasks/Carry.md", props: { estimate: 2 } }];
  const tasks = [
    { path: "Tasks/High.md", props: { id: "C-1", priority: "High", estimate: 4 } },
    { path: "Tasks/Medium old.md", props: { id: "C-2", priority: "Medium", estimate: 2 } },
    { path: "Tasks/Medium newer.md", props: { id: "C-3", priority: "Medium", estimate: 1 } },
    { path: "Tasks/Low.md", props: { id: "C-4", priority: "Low", estimate: 1 } },
    { path: "Tasks/Assigned.md", props: { assignee: "Ann" } },
    { path: "Tasks/Blocked.md", props: { status: "Blocked" } },
    { path: "Tasks/Waiting.md", props: { status: "Waiting" } },
    { path: "Tasks/Done.md", props: { status: "Done" } },
    { path: "Tasks/Epic.md", props: { type: "Epic" } },
    { path: "Tasks/Already planned.md", props: { sprint: "[[Sprint 9]]" } },
  ];
  assert.deepEqual(sprintBacklogPlan(tasks, { capacity, carried }).map(({ path, recommended }) => [path, recommended]), [
    ["Tasks/High.md", false], ["Tasks/Medium old.md", true], ["Tasks/Medium newer.md", true], ["Tasks/Low.md", false],
  ]);
  assert.ok(sprintBacklogPlan(tasks, { capacity: null, carried }).every((task) => !task.recommended), "no history preselects nothing");
});

test("a sprint's tasks by status in the setup's order, with how many are done and how many points", () => {
  const notes = [
    { path: "Tasks/A.md", props: { id: "T-2", sprint: "[[Sprint 1]]", status: "Done", estimate: 3 } },
    { path: "Tasks/B.md", props: { id: "T-1", sprint: "[[Sprint 1]]", status: "In Progress", estimate: "5" } },
    { path: "Tasks/C.md", props: { id: "T-3", sprint: "[[Sprint 1]]", status: "To Do" } },
    { path: "Tasks/D.md", props: { id: "T-4", sprint: "[[Sprint 2]]", status: "To Do", estimate: 8 } },
    { path: "Tasks/E.md", props: { id: "T-5", sprint: "[[Sprint 1]]", status: "On hold", estimate: 1 } },
  ];
  const idx = new LinkIndex([...notes.map((n) => n.path), ...SPRINTS.map((n) => n.path)]);
  const setup = taskSetup({});
  const s = sprintTasks(notes, "Sprints/Sprint 1.md", { setup, resolve: (t) => idx.resolve(t) });
  assert.deepEqual(s.groups.map((g) => `${g.status}: ${g.tasks.map((t) => t.id).join(" ")}`), ["To Do: T-3", "In Progress: T-1", "Done: T-2", "On hold: T-5"]);
  assert.deepEqual([s.done, s.total], [1, 4]);
  assert.deepEqual(s.points, { done: 3, total: 9, unit: "points" });
  assert.deepEqual(s.open.map((t) => t.id), ["T-1", "T-3", "T-5"]);
  assert.equal(sprintTasks(notes.slice(2, 3), "Sprints/Sprint 1.md", { setup, resolve: (t) => idx.resolve(t) }).points, null);
  assert.equal(s.mine, null, "no owner, no share");
});

test("a sprint's tasks count one person's share: by name (with or without their agent) or GitHub login", () => {
  const notes = [
    { path: "Tasks/A.md", props: { id: "T-1", sprint: "[[Sprint 1]]", status: "Done", estimate: 3, assignee: "Ana Lée" } },
    { path: "Tasks/B.md", props: { id: "T-2", sprint: "[[Sprint 1]]", status: "In Progress", estimate: 2, assignee: "Ana Lee (Claude)" } },
    { path: "Tasks/C.md", props: { id: "T-3", sprint: "[[Sprint 1]]", status: "To Do", assignee: "@ana-gh" } },
    { path: "Tasks/D.md", props: { id: "T-4", sprint: "[[Sprint 1]]", status: "To Do", assignee: "Bo" } },
    { path: "Tasks/E.md", props: { id: "T-5", sprint: "[[Sprint 2]]", status: "To Do", assignee: "Ana Lee" } },
  ];
  const idx = new LinkIndex([...notes.map((n) => n.path), ...SPRINTS.map((n) => n.path)]);
  const setup = taskSetup({});
  const resolve = (t) => idx.resolve(t);
  const of = (owner) => sprintTasks(notes, "Sprints/Sprint 1.md", { setup, resolve, owner }).mine;
  assert.deepEqual(of({ name: "Ana Lee" }), { total: 2, done: 1, points: { done: 3, total: 5, unit: "points" } });
  assert.deepEqual(of({ name: "Ana Lee", login: "ana-gh" }), { total: 3, done: 1, points: { done: 3, total: 5, unit: "points" } });
  assert.deepEqual(of({ name: "", login: "@ana-gh" }), { total: 1, done: 0, points: null });
  assert.deepEqual(of({ name: "Cy" }), { total: 0, done: 0, points: null });
  assert.equal(of({ name: " ", login: "" }), null);
});

test("a sprint's capacity: a list, a text or a map, with the entries that can't be read named", () => {
  const read = (yaml) => capacityEntries(noteProps(`---\n${yaml}\n---\n`).capacity);
  const both = { people: [{ name: "Alex", capacity: 8 }, { name: "Sam Lee", capacity: 5.5 }], bad: [] };
  for (const yaml of ['capacity: ["Alex 8", "Sam Lee 5.5"]', "capacity:\n  - Alex 8\n  - Sam Lee: 5.5", 'capacity: ["Alex: 8", "Sam Lee (Claude) 5.5"]',
    "capacity: Alex 8, Sam Lee 5.5", 'capacity:\n  Alex: 8\n  Sam Lee: "5.5"']) assert.deepEqual(read(yaml), both, yaml);
  assert.deepEqual(read('capacity: ["@alex-gh 0"]'), { people: [{ name: "@alex-gh", capacity: 0 }], bad: [] });
  for (const yaml of ["goal: None", "capacity:", 'capacity: ""', "capacity: []", "capacity: {}"]) assert.equal(read(yaml), null, yaml);
  assert.deepEqual(read('capacity: ["Alex 8", "Sam", "Kim lots", "Bo -2", 7, "alex 3", [1, 2], 2026-11-02, "", null]'),
    { people: [{ name: "Alex", capacity: 8 }], bad: ["Sam", "Kim lots", "Bo -2", "7", "alex 3", "[1,2]", "2026-11-02"] });
  assert.deepEqual(read("capacity:\n  Alex:\n  Sam: [1]\n  Bo: true"), { people: [], bad: ["Alex:", "Sam: [1]", "Bo: true"] });
  assert.deepEqual(read("capacity: 8"), { people: [], bad: ["8"] });
});

test("a sprint's planned estimate against each person's capacity", () => {
  const task = (id, assignee, estimate, more = {}) => ({ path: `Tasks/${id}.md`, props: { id, sprint: "[[Sprint 1]]", status: "To Do", assignee, estimate, ...more } });
  const notes = [
    task("T-1", "Zoë Example", 5), task("T-2", "zoe example (Claude)", 5, { status: "Done" }), task("T-3", "Zoe Example", 9, { status: "Paused" }),
    task("T-4", "Sam", 0.1), task("T-5", "Sam", 0.2), task("T-6", "Sam", ""),
    task("T-7", "@kim-gh", 2), task("T-8", "Bo", 3), task("T-9", ["Sam", "Bo"], 4), task("T-10", "", 7), task("T-11", "Sam", 8, { sprint: "[[Sprint 2]]" }),
  ];
  const idx = new LinkIndex([...notes.map((n) => n.path), ...SPRINTS.map((n) => n.path)]);
  const of = (capacity, list = notes) => sprintTasks(list, "Sprints/Sprint 1.md", { setup: taskSetup({}), resolve: (t) => idx.resolve(t), capacity }).load;
  const load = of(["Zoe Example 8", "Sam 0.3", "@Kim-GH 2", "Ann 5", "Oops"]);
  assert.deepEqual(load.people.map((p) => [p.name, p.planned, p.capacity, p.over, p.tasks, p.unestimated]), [
    ["Zoe Example", 10, 8, 2, 2, 0], ["Sam", 0.3, 0.3, 0, 3, 1], ["@Kim-GH", 2, 2, 0, 1, 0], ["Ann", 0, 5, 0, 0, 0],
    ["Bo", 3, null, 0, 1, 0], ["Sam, Bo", 4, null, 0, 1, 0],
  ]);
  assert.deepEqual([load.unit, load.bad], ["points", ["Oops"]]);
  assert.deepEqual(of(["Ann 5"], []).people.map((p) => [p.name, p.planned, p.over]), [["Ann", 0, 0]], "an empty sprint still shows who can take work");
  assert.equal(of(undefined), null, "no capacity, no list");
});

test("top tasks with sprints: the current sprint's free ones, else the next sprint's, marked", () => {
  const t = (path, props) => ({ path, props: { status: "To Do", assignee: "", priority: "Medium", area: "Docs", ...props } });
  const notes = [
    t("Tasks/Now high.md", { id: "T-1", sprint: "[[Sprint 1]]", priority: "High" }),
    t("Tasks/Now taken.md", { id: "T-2", sprint: "[[Sprint 1]]", assignee: "Ann Example" }),
    t("Tasks/Now art.md", { id: "T-3", sprint: "[[Sprint 1]]", area: "Art" }),
    t("Tasks/Next.md", { id: "T-4", sprint: "[[Sprint 2]]" }),
    t("Tasks/No sprint.md", { id: "T-5", priority: "High" }),
  ];
  const idx = new LinkIndex([...notes.map((n) => n.path), ...SPRINTS.map((n) => n.path)]);
  const opts = { resolve: (x) => idx.resolve(x), now: "Sprints/Sprint 1.md", next: "Sprints/Sprint 2.md" };
  const paths = (list) => list.map((n) => `${n.path}${n.nextSprint ? " (next)" : ""}`);
  assert.deepEqual(paths(sprintSuggestions(notes, opts)), ["Tasks/Now high.md", "Tasks/Now art.md"]);
  assert.deepEqual(paths(sprintSuggestions(notes, { ...opts, areas: ["Docs"] })), ["Tasks/Now high.md"]);
  assert.deepEqual(paths(sprintSuggestions(notes, { ...opts, areas: ["Features"] })), [], "the next sprint has none in the area either");
  const used = notes.map((n) => (n.props.sprint === "[[Sprint 1]]" ? { ...n, props: { ...n.props, status: "In Progress" } } : n));
  assert.deepEqual(paths(sprintSuggestions(used, opts)), ["Tasks/Next.md (next)"], "none left now: the next sprint's");
  assert.deepEqual(paths(sprintSuggestions(used, { ...opts, now: null })), ["Tasks/Next.md (next)"], "no sprint running: the next one's");
  assert.deepEqual(sprintSuggestions(used, { ...opts, next: null }), [], "none left and no next sprint");
  assert.equal(sprintSuggestions(notes, { ...opts, now: null, next: null }), null, "no sprints: picked as before");
  const custom = notes.map((n) => ({ ...n, props: { ...n.props, iteration: n.props.sprint, sprint: "" } }));
  assert.deepEqual(paths(sprintSuggestions(custom, { ...opts, prop: "iteration" })), ["Tasks/Now high.md", "Tasks/Now art.md"]);
});

test("claiming a task from the next sprint moves it into the current one, in the same change", async () => {
  const { claimTask } = await import("../src/vault.js");
  assert.equal(claimTask('---\nid: T-4\nstatus: To Do\nassignee: ""\nsprint: "[[Sprint 2]]"\n---\n', "Ann Example", [["sprint", "[[Sprint 1]]"]]),
    '---\nid: T-4\nstatus: In Progress\nassignee: Ann Example\nsprint: "[[Sprint 1]]"\n---\n');
});

test("a task's commits, from its commits property, the newest first", () => {
  const a = "a".repeat(40);
  const b = "b".repeat(40);
  assert.deepEqual(taskCommitLinks([
    `[aaaaaaa](https://github.com/Me/Vault/commit/${a}) T-5: older`,
    `https://github.com/me/app/commit/${b}`,
    "not a commit",
    "[x](https://example.com/commit/abcdef1) elsewhere",
    null,
  ]), [
    { short: "bbbbbbb", url: `https://github.com/me/app/commit/${b}`, repo: "me/app", title: "" },
    { short: "aaaaaaa", url: `https://github.com/Me/Vault/commit/${a}`, repo: "me/vault", title: "T-5: older" },
  ]);
  assert.deepEqual(taskCommitLinks(`[aaaaaaa](https://github.com/me/vault/commit/${a}) one (with brackets) [and more]`).map((c) => c.title),
    ["one (with brackets) [and more]"]);
  assert.deepEqual(taskCommitLinks(undefined), []);
  assert.deepEqual(taskCommitLinks(""), []);
});

// ---- relations ----

const REL = [
  { path: "Tasks/A.md", props: { id: "T-1", status: "To Do", blocked_by: ["[[B]]"], related: "[[C]]" } },
  { path: "Tasks/B.md", props: { id: "T-2", status: "In Progress", after: [["C"]] } },
  { path: "Tasks/C.md", props: { id: "T-3", status: "Done", before: ["[[A]]", "[[Nowhere]]"] } },
  { path: "Tasks/D.md", props: { id: "T-4", status: "To Do", blocked_by: "[[C]]" } },
];
const relResolve = (t) => REL.find((n) => n.path === `Tasks/${t}.md`)?.path ?? null;

test("a relation property is a list of links, however it's written", () => {
  assert.deepEqual(linkList(["[[A]]", "[[B|the B]]", "[[A]]"]), ["A", "B"]);
  assert.deepEqual(linkList([["A"]]), ["A"], "[[A]] unquoted is a list in a list in YAML");
  assert.deepEqual(linkList("[[A]], [[B]]"), ["A", "B"]);
  assert.deepEqual(linkList("A"), ["A"]);
  assert.deepEqual(linkList(""), []);
  assert.deepEqual(linkList(undefined), []);
  assert.deepEqual(relationFields(null).map((f) => f.key), ["blocked_by", "related", "after", "before"]);
  assert.deepEqual(relationFields(taskSetup({})).map((f) => f.prop), ["blocked_by", "related", "after", "before"], "on in a new setup");
  assert.deepEqual(relationFields(taskSetup(null)), [], "off in a repo with no setup, like the other newer fields");
  assert.deepEqual(relationFields(taskSetup({ fields: { related: { on: false }, after: { prop: "follows" } } })).map((f) => f.prop), ["blocked_by", "follows", "before"]);
  assert.deepEqual(newTaskProps(taskSetup({})).map(([k]) => k).filter((k) => ["blocked_by", "related", "after", "before"].includes(k)), [],
    "a new task gets no empty relation lines");
  assert.deepEqual(fieldValue({ kind: "tasks" }, ["B", "[[C]]", "B", ""]), ["[[B]]", "[[C]]"]);
});

test("a list property is saved on one line, and replaces a list written one item per line", () => {
  const note = '---\nid: T-1\nblocked_by:\n  - "[[B]]"\n- "[[C]]"\nstatus: To Do\n---\nText\n';
  assert.equal(setProps(note, [["blocked_by", ["[[B]]", "[[D]]"]]]), '---\nid: T-1\nblocked_by: ["[[B]]", "[[D]]"]\nstatus: To Do\n---\nText\n');
  assert.equal(setProps(note, [["blocked_by", []]]), "---\nid: T-1\nblocked_by: []\nstatus: To Do\n---\nText\n");
  assert.equal(setProps("---\nid: T-1\n---\n", [["related", ["[[A]]"]]]), '---\nid: T-1\nrelated: ["[[A]]"]\n---\n');
});

test("a task shows its relations both ways", () => {
  const groups = (path) => Object.fromEntries(taskRelations(REL, path, REL.find((n) => n.path === path).props, { resolve: relResolve })
    .map((g) => [g.label, g.tasks.map((t) => `${t.path ?? t.name}${t.own ? "" : " (theirs)"}`)]));
  assert.deepEqual(groups("Tasks/A.md"), { "Blocked by": ["Tasks/B.md"], "Comes after": ["Tasks/C.md (theirs)"], Related: ["Tasks/C.md"] });
  assert.deepEqual(groups("Tasks/B.md"), { Blocks: ["Tasks/A.md (theirs)"], "Comes after": ["Tasks/C.md"] });
  assert.deepEqual(groups("Tasks/C.md"), { Blocks: ["Tasks/D.md (theirs)"], "Comes before": ["Tasks/A.md", "Tasks/B.md (theirs)", "Nowhere"], Related: ["Tasks/A.md (theirs)"] });
  const c = taskRelations(REL, "Tasks/A.md", REL[0].props, { resolve: relResolve });
  assert.deepEqual(c[0].tasks[0], { path: "Tasks/B.md", name: "B", id: "T-2", status: "In Progress", done: false, own: true, key: "blocked_by" });
  const off = taskSetup({ fields: { related: { on: false } } });
  assert.equal(taskRelations(REL, "Tasks/A.md", REL[0].props, { setup: off, resolve: relResolve }).some((g) => g.label === "Related"), false);
});

test("a task blocked by an open task isn't a top task", () => {
  const blocked = blockedTasks(REL, { resolve: relResolve });
  assert.deepEqual([...blocked], ["Tasks/A.md"], "D is blocked only by C, which is done");
  assert.deepEqual(suggestTasks(REL, { blocked }).map((n) => n.path), ["Tasks/D.md"]);
  assert.deepEqual([...blockedTasks(REL, { setup: taskSetup({ fields: { blocked_by: { on: false } } }), resolve: relResolve })], []);
});

test("a note's blocks: found on a line of their own, in ``` or ~~~ fences", () => {
  assert.equal(hasBlock("# A\n\n```subtasks\n```\n", "subtasks"), true);
  assert.equal(hasBlock("# A\r\n\r\n~~~ Commits \r\n~~~\r\n", "commits"), true);
  assert.equal(hasBlock("# A\n\n```subtasks-old\n```\n", "subtasks"), false);
  assert.equal(hasBlock("Write ```subtasks to show them.", "subtasks"), false);
});

test("a new task gets its blocks under its title, unless it already has any", () => {
  const blocks = "```subtasks\n```\n\n```relations\n```\n\n```commits\n```\n";
  assert.equal(withBlocks(defaultNote("Do it"), TASK_BLOCKS), `# Do it\n\n${blocks}`);
  assert.equal(withBlocks("---\nid: T-1\n---\n# Do it\n\n**As** me\n", TASK_BLOCKS), `---\nid: T-1\n---\n# Do it\n\n${blocks}\n**As** me\n`);
  assert.equal(withBlocks("---\nid: T-1\n---\nNo title\n", TASK_BLOCKS), `---\nid: T-1\n---\n${blocks}\nNo title\n`);
  assert.equal(withBlocks("", SPRINT_BLOCKS), "```sprint\n```\n");
  const own = "# Do it\n\nText\n\n```commits\n```\n";
  assert.equal(withBlocks(own, TASK_BLOCKS), own, "the template chose its own blocks");
  assert.equal(withBlocks("# A\r\nB\r\n", SPRINT_BLOCKS), "# A\n\n```sprint\n```\n\nB\n", "LF");
});

test("blank tasks put commits below comments and keep custom templates' layouts", () => {
  const base = "---\nid: T-1\n---\n\n# A task\n";
  const draft = withTaskLayout(base);
  assert.ok(draft.startsWith(base + "\n"));
  assert.deepEqual([...draft.matchAll(/^```([a-z-]+)$/gm)].map((m) => m[1]),
    ["subtasks", "relations", "description", "acceptance-criteria", "comments", "task-history"]);
  const custom = base + "\n## Purpose\n\nCustom text.\n";
  assert.equal(withTaskLayout(custom), withBlocks(custom, TASK_BLOCKS));
  assert.equal(withTaskLayout(custom + "\n```commits\n```\n"), custom + "\n```commits\n```\n");
  assert.equal(withTaskLayout(draft), draft);
});

test("a top tasks order: the four orders, a few other ways to say them, else none", () => {
  for (const o of ["priority-newest", "priority-oldest", "newest", "oldest", "rice"]) assert.equal(taskOrder(o), o);
  assert.equal(taskOrder("Priority"), "priority-newest");
  assert.equal(taskOrder("priority only"), "priority-newest");
  assert.equal(taskOrder("Newest first"), "newest");
  assert.equal(taskOrder("oldest_first"), "oldest");
  assert.equal(taskOrder("by due date"), "");
  assert.equal(taskOrder(undefined), "");
});

test("a plain Markdown link to another file in the repo, read as GitHub reads it", () => {
  assert.deepEqual(relativeLink("Add%20a%20vault.md", "How To/Start.md"), { path: "How To/Add a vault.md", address: null });
  assert.deepEqual(relativeLink("../Guide.md#callouts", "How To/Start.md"), { path: "Guide.md", address: "callouts" });
  assert.deepEqual(relativeLink("./Sub/Page.md#the-first-steps", "How To/Start.md"), { path: "How To/Sub/Page.md", address: "the-first-steps" });
  assert.deepEqual(relativeLink("/Tasks/Get%20set%20up.md", "How To/Start.md"), { path: "Tasks/Get set up.md", address: null }, "from the top");
  assert.deepEqual(relativeLink("Data/Reading list.csv", "Home.md"), { path: "Data/Reading list.csv", address: null });
  assert.deepEqual(relativeLink("#the-first-steps", "How To/Start.md"), { path: "How To/Start.md", address: "the-first-steps" }, "the same page");
  assert.deepEqual(relativeLink("#", "How To/Start.md"), { path: "How To/Start.md", address: null }, "its top");
  assert.equal(relativeLink("#heading"), null);
  assert.deepEqual(linkCandidates("[Goals](#goals) and [Guide](Guide.md#goals)", "Start.md").map((l) => l.path), ["Guide.md"], "a page's own headings aren't links out of it");
  for (const href of ["https://example.com/a.md", "mailto:a@example.com", "#/settings?fields", "//cdn/x.md", "../../Out.md", "", null]) {
    assert.equal(relativeLink(href, "How To/Start.md"), null, String(href));
  }
});

test("the tasks with an open question, for their person: asked for, reviewing, or their agent has it; newest first", async () => {
  const { questionTasks, questionOf } = await import("../src/vault.js");
  const n = (path, props) => ({ path, props });
  const notes = [
    n("Tasks/A.md", { id: "T-1", question: "Books only?", requested_by: "Ann Lee" }),
    n("Tasks/B.md", { id: "T-2", question: "  ", requested_by: "Ann Lee" }),
    n("Tasks/C.md", { id: "T-3", question: "Which colour?", reviewer: "Bob" }),
    n("Tasks/D.md", { id: "T-4", question: "Done anyway?", requested_by: "Ann Lee", status: "Done" }),
    n("Tasks/E.md", { id: "T-5", question: "Where is it kept?", assignee: "Ánn Lee (Claude)" }),
    n("Notes/F.md", { id: "T-6", question: "Not a task", requested_by: "Ann Lee" }),
    n("Tasks/G.md", { id: "T-7", question: "Whose?", requested_by: ["Bob", "Ann Lee"] }),
  ];
  assert.deepEqual(questionTasks(notes, "ann lee").map((t) => [t.props.id, t.question]),
    [["T-7", "Whose?"], ["T-5", "Where is it kept?"], ["T-1", "Books only?"]]);
  assert.deepEqual(questionTasks(notes, "Bob").map((t) => t.props.id), ["T-7", "T-3"]);
  assert.deepEqual(questionTasks(notes).map((t) => t.props.id), ["T-7", "T-5", "T-3", "T-1"], "no owner: everyone's");
  assert.deepEqual(questionTasks(notes, "Nobody"), []);
  assert.equal(questionOf({ question: ["a", "b"] }), "a b");
  assert.equal(questionOf({}), "");
});

test("posted answers belong to the current question and configured person and agent", async () => {
  const { taskAnswer, taskCommentAnswer, findMentions, setProps, mentionKey, sortAgentMentions } = await import("../src/vault.js");
  const identity = { login: "ann-example", agent: "anns-agent" };
  const original = '---\nid: X-1\nquestion: "Which format?"\nstatus: To Do\n---\n# Task\n\n## ❓ Question\n\n*(Agent, 2026-11-24)* Which format?\n\n**Answer:**\n\n```comments\n```\n';
  const post = (src, message, login = identity.login) => {
    const lines = src.split("\n"), start = lines.indexOf("```comments"), close = lines.indexOf("```", start + 1);
    return addComment(src, start, close, message, login, new Date("2026-11-24T10:00:00Z"));
  };
  const answered = post(original, "@anns-agent Use Markdown.\nKeep the links.");
  assert.match(answered, /<!-- question-id: /);
  assert.equal(taskAnswer(answered, identity), "@anns-agent Use Markdown.\nKeep the links.");
  assert.equal(taskCommentAnswer(answered, identity).author, "ann-example");
  assert.equal(taskCommentAnswer(answered, identity).time, "2026-11-24 10:00 UTC");
  assert.match(taskCommentAnswer(answered, identity).question, /Which format/);
  assert.equal(taskAnswer(answered), "", "no configured identity means no comment answer");
  assert.equal(taskAnswer(answered, { ...identity, agent: "other-agent" }), "");
  assert.equal(taskAnswer(answered, { ...identity, login: "bob-example" }), "");
  for (const message of ["An unrelated note about @anns-agent.", "`@anns-agent` Use text.", "```md\n@anns-agent Use text.\n```", "@anns-agent"]) {
    assert.equal(taskAnswer(post(original, message), identity), "", message);
  }
  assert.equal(taskAnswer(post(original, "@anns-agent Use text.", "bob-example"), identity), "");
  assert.equal(taskAnswer(post(original, "@anns-agent Use text.", ""), identity), "");
  assert.equal(taskAnswer(answered.replace(/    <!-- answer-to: .* -->\n/, ""), identity), "", "older mentions without a question link are ignored");
  assert.equal(taskAnswer(answered.replace('question: "Which format?"', 'question: "Which colour?"'), identity), "", "a different question invalidates the reply");
  assert.equal(taskAnswer(answered.replace("Which format?\n\n**Answer", "Different prompt?\n\n**Answer"), identity), "");
  assert.equal(taskAnswer(setProps(answered, [["question", ""]]), identity), "", "cleared questions cannot be answered");
  const reasked = answered.replace(/## ❓ Question[\s\S]*?\*\*Answer:\*\*/, '## ❓ Question\n\n*(Agent, 2026-11-24)* Which format?\n\n**Answer:**');
  assert.equal(taskAnswer(reasked, identity), "", "a recreated section does not inherit even the same question's old answer");
  const fresh = post(reasked, "@anns-agent Use CSV this time.");
  assert.equal(taskAnswer(fresh, identity), "@anns-agent Use CSV this time.");
  const oldMention = { ...findMentions(answered).find((m) => m.login === identity.agent), path: "Tasks/Format.md" };
  const repeated = post(reasked, "@anns-agent Use Markdown.\nKeep the links.");
  const repeatedMentions = findMentions(repeated).filter((m) => m.login === identity.agent).map((m) => ({ ...m, path: oldMention.path }));
  const handled = [mentionKey(oldMention.path, oldMention)];
  assert.equal(sortAgentMentions(repeatedMentions, handled).open.length, 1, "the same reply to a later question still reaches the agent");
  const nextKey = mentionKey(oldMention.path, repeatedMentions.at(-1));
  assert.notEqual(nextKey, handled[0]);
  assert.equal(sortAgentMentions(repeatedMentions, [...handled, nextKey]).open.length, 0, "repeated sorting after handling is quiet");
  const latest = post(post(answered, "Unrelated follow-up."), "@anns-agent Use plain text instead.");
  assert.equal(taskAnswer(latest, identity), "@anns-agent Use plain text instead.");
  assert.equal(taskAnswer(latest, identity), taskAnswer(latest, identity), "repeated sorting is read-only");
  assert.equal(taskAnswer(answered.replace("**Answer:**", "**Answer:** Use the Answer line."), identity), "Use the Answer line.");
  const mention = post(original, "@ann-example Which one?", "bob-example");
  assert.equal(findMentions(post(mention, "@bob-example This one.")).find((m) => m.login === "ann-example").answered, true, "question metadata does not hide a posted mention reply");
});

test("question comments bind replies to their current content and lifetime, preserving the thread", async () => {
  const { taskAnswer, taskCommentAnswer, findMentions, setProps } = await import("../src/vault.js");
  const identity = { login: "ann-example", agent: "anns-agent" };
  const question = '- **anns-agent** · 2026-11-24 09:00 UTC\n\n    **Question:** Which format?\n\n    - **(a) Markdown** (my pick): keeps links.\n    - **(b) Plain text**: fewer features.\n';
  const original = '---\nid: X-1\nquestion: "Which format?"\n---\n# Task\n\n```comments\n' + question + '```\n';
  const post = (src, body, login = identity.login) => {
    const lines = src.split("\n"), start = lines.indexOf("```comments"), close = lines.indexOf("```", start + 1);
    return addComment(src, start, close, body, login, new Date("2026-11-24T10:00:00Z"));
  };
  const answered = post(original, "@anns-agent Use Markdown.");
  assert.match(answered, /    \*\*Question:\*\* Which format\?\n    <!-- question-id: /);
  assert.equal(taskAnswer(answered, identity), "@anns-agent Use Markdown.");
  assert.match(taskCommentAnswer(answered, identity).question, /anns-agent.*09:00 UTC/);
  assert.equal(taskAnswer(post(answered, "An ordinary follow-up."), identity), "@anns-agent Use Markdown.");
  assert.equal(findMentions(answered).find((m) => m.login === "anns-agent").questionId.includes("Which%20format"), true);
  for (const [from, to] of [["Which format?\n", "Which colour?\n"], ["keeps links", "drops links"], ["09:00 UTC", "09:01 UTC"], ['question: "Which format?"', 'question: "Which colour?"']]) {
    assert.equal(taskAnswer(answered.replace(from, to), identity), "", `edited question: ${from}`);
  }
  assert.equal(taskAnswer(setProps(answered, [["question", ""]]), identity), "");
  assert.equal(taskAnswer(post(original, "@anns-agent Use Markdown.", "bob-example"), identity), "");
  assert.equal(taskAnswer(post(original, "Just mentioning @anns-agent."), identity), "");
  assert.equal(taskAnswer(post(original, "@anns-agent"), identity), "");
  const reasked = answered.replace(/\n```\n$/, "\n" + question + "```\n");
  assert.equal(taskAnswer(reasked, identity), "", "an identical new question cannot inherit an old answer");
  assert.equal(taskAnswer(post(reasked, "@anns-agent Plain text this time."), identity), "@anns-agent Plain text this time.");
  const resolved = answered.replace("**Question:**", "**Question resolved:**");
  assert.equal(taskAnswer(resolved, identity), "", "resolved comments remain history");
  for (const fake of ["> **Question:** Which format?", "`**Question:** Which format?`", "```md\n    **Question:** Which format?\n    ```", "```md\n    Example\n    ```\n\n    **Question:** Which format?", "An ordinary note.\n\n    **Question:** Which format?"]) {
    const src = original.replace(question, '- **anns-agent** · 2026-11-24 09:00 UTC\n\n    ' + fake + '\n');
    assert.equal(taskAnswer(post(src, "@anns-agent Use Markdown."), identity), "", fake);
  }
  const legacy = original.replace("```comments\n", "## ❓ Question\n\nOld prompt.\n\n**Answer:**\n\n```comments\n");
  assert.match(taskCommentAnswer(post(legacy, "@anns-agent Use Markdown."), identity).question, /\*\*Question:\*\*/,
    "the comment question takes precedence over a legacy section");
  const previouslyAnswered = legacy.replace("**Answer:**\n", "**Answer:** Use the older answer.\n");
  assert.equal(taskAnswer(previouslyAnswered, identity), "", "a new question comment supersedes a written legacy answer");
  assert.equal(taskAnswer(previouslyAnswered), "", "a written legacy answer cannot bypass missing configured identity");
  const freshReply = post(previouslyAnswered, "@anns-agent Answer the new question.");
  assert.equal(taskAnswer(freshReply, identity), "@anns-agent Answer the new question.");
  assert.equal(taskAnswer(freshReply.replace("keeps links", "drops links"), identity), "", "editing the new question invalidates its reply without reviving the legacy answer");
  const withCode = original.replace(/\n```\n$/, '\n    ```md\n    Example option A\n    ```\n\n```\n');
  const codeAnswered = post(withCode, "@anns-agent Use Markdown.");
  assert.equal(taskAnswer(codeAnswered, identity), "@anns-agent Use Markdown.", "a question ending in a code example can be answered");
  assert.match(codeAnswered, /    \*\*Question:\*\* Which format\?\n    <!-- question-id: /);
  assert.equal(taskAnswer(codeAnswered.replace("Example option A", "Example option B"), identity), "", "trailing fenced content is part of the question identity");
  assert.equal(taskAnswer(post(codeAnswered, "An ordinary follow-up."), identity), "@anns-agent Use Markdown.", "a later comment does not enter the question identity");
});

test("the answer written on a task: after its Answer line or heading, up to the next heading", async () => {
  const { taskAnswer } = await import("../src/vault.js");
  const task = (answer) => `---\nid: T-1\nquestion: "Books only?"\n---\n\n# Reading list\n\n## ❓ Question\n\n- **(a) Books only**\n\n${answer}\n## Acceptance criteria\n\n- [ ] Done\n`;
  assert.equal(taskAnswer(task("**Answer:**\n")), "");
  assert.equal(taskAnswer(task("**Answer:** a, books only\n")), "a, books only");
  assert.equal(taskAnswer(task("**Answer:**\n\nArticles too.\nAnd films.\n")), "Articles too.\nAnd films.");
  assert.equal(taskAnswer(task("### ✍️ Answer\n\nb\n")), "b");
  assert.equal(taskAnswer("---\nid: T-2\n---\n# No question\n"), "");
  const bare = (answer) => `---\nid: T-3\n---\n# Bare\n\n## ❓ Question\n\n- **(a)** this\n\n**Answer:**${answer}\n\n- [ ] Fill it in\n- [x] Started\n`;
  assert.equal(taskAnswer(bare("")), "", "no heading over the criteria: they aren't the answer");
  assert.equal(taskAnswer(bare(" (a)")), "(a)");
  assert.equal(taskAnswer("# T\n\n**Answer:**\n\n---\n\nMore notes\n"), "", "a --- line ends it too");
});

test("a task with an open question needs a decision until it's answered and cleared", async () => {
  const { taskState } = await import("../src/vault.js");
  const body = "\n# A task\n\n**As** a reader, **I want** a list, **so that** I pick.\n\n- [ ] It works\n";
  const s = taskState(`---\nid: T-1\nquestion: "Books only, or articles too?"\n---\n${body}`);
  assert.equal(s.state, "decision");
  assert.equal(s.reason, "Waiting for an answer: Books only, or articles too?");
  assert.equal(taskState(`---\nid: T-1\nquestion: ""\n---\n${body}`).state, "ready", "an empty question is no question");
  assert.equal(taskState(`---\nid: T-1\nquestion:\n---\n${body}`).state, "ready");
  assert.equal(taskState(`---\nid: T-1\nready: yes\nquestion: "Still?"\n---\n${body}`).state, "ready", "ready: yes wins");
});

test("@all, @allhumans and @allagents mean only the people and agents the vault's inboxes declare", async () => {
  const { findMentions, mentionsOf, vaultGroups, sortMentions, withSeenMentions, mentionKey } = await import("../src/vault.js");
  const inboxes = [
    { path: "Inboxes/Ann.md", props: { owner: "Ann Example", github: "ann-example", agent_mention: "anns-agent" } },
    { path: "Inboxes/Bob.md", props: { owner: "Bob Example", github: "bob-example" } },
    { path: "Inboxes/Cy.md", props: { owner: "Cy Example" } },
  ];
  const groups = vaultGroups(inboxes), who = (g) => g.members.map((m) => m.login);
  assert.deepEqual(groups.map((g) => [g.login, who(g)]), [["all", ["ann-example", "bob-example", "anns-agent"]], ["allhumans", ["ann-example", "bob-example"]], ["allagents", ["anns-agent"]]]);
  const texts = (login, text, from = groups) => mentionsOf(findMentions(text), login, from).map((m) => m.text);
  const note = "@all one\n\n@AllHumans two\n\n@allagents three\n\n`@all` in code, all@all.example, @allies, @all-hands";
  assert.deepEqual(texts("ann-example", note), ["@all one", "@AllHumans two"]);
  assert.deepEqual(texts("anns-agent", note), ["@all one", "@allagents three"]);
  assert.deepEqual(texts("someone-else", note), [], "not a collaborator without an inbox here");
  assert.deepEqual(texts("", note), []);
  assert.deepEqual(vaultGroups([]), [], "a vault without inboxes has no groups");
  assert.deepEqual(vaultGroups([inboxes[1]]).map((g) => g.login), ["all", "allhumans"], "no agents, no @allagents");
  // Someone really called "all" keeps the name.
  const taken = vaultGroups([...inboxes, { path: "Inboxes/All.md", props: { owner: "Al L.", github: "All" } }]);
  assert.deepEqual(taken.map((g) => g.login), ["allhumans", "allagents"]);
  assert.deepEqual(texts("ann-example", "@all hi", taken), []);
  assert.deepEqual(texts("all", "@all hi", taken), ["@all hi"]);
  // A line with both counts once, by name; a reply answers that, but not a group's mention for the others.
  const both = mentionsOf(findMentions("@all and @ann-example look\n@bob-example done"), "ann-example", groups);
  assert.deepEqual(both.map((m) => [m.login, m.answered]), [["ann-example", true]]);
  assert.equal(texts("ann-example", "@all and @allhumans look").length, 1);
  const open = mentionsOf(findMentions("@all look\n@bob-example done"), "ann-example", groups).map((m) => ({ ...m, path: "A.md" }));
  assert.equal(sortMentions(open).open.length, 1);
  assert.equal(sortMentions(open, withSeenMentions([], open, open)).seen.length, 1);
  assert.equal(mentionKey("A.md", open[0]), mentionKey("A.md", findMentions("@all look")[0]), "the key is the mention's own, the same for each member");
  // Who writes it in a comment doesn't get it back.
  const comment = "```comments\n- **ann-example** · 2026-01-02 10:00 UTC\n\n    @all please read\n\n- **bob-example** · 2026-01-02 11:00 UTC\n\n    @all me too\n```";
  assert.deepEqual(texts("ann-example", comment), ["@all me too"]);
  assert.deepEqual(texts("bob-example", comment), ["@all please read"]);
  assert.deepEqual(texts("anns-agent", comment), ["@all please read", "@all me too"]);
  // Many mentions in one long comment take one look for its reply, not one each.
  const long = "```comments\n- **ann-example** · 2026-01-02 10:00 UTC\n\n" + "    Hey @bob-example look\n".repeat(20000) + "\n- **bob-example** · 2026-01-02 11:00 UTC\n\n    @ann-example done\n```";
  const start = performance.now(), many = findMentions(long);
  assert.ok(performance.now() - start < 3000, "a long comment is read in time");
  assert.equal(many.filter((m) => m.login === "bob-example" && m.answered).length, 20000);
  assert.equal(findMentions(comment.replaceAll("@all", "@cy")).some((m) => "by" in m), false, "other mentions are as before");
});

test("a GitHub link to a file is read: spaces, letters, headings, attachments; and nothing else is", () => {
  const at = "https://github.com/ann/notes/blob/main/";
  assert.deepEqual(githubFileLink(at + "Notes/A%20page.md#the-goals"), { owner: "ann", repo: "notes", rest: "main/Notes/A page.md", address: "the-goals", url: at + "Notes/A%20page.md#the-goals" });
  assert.equal(githubFileLink("http://www.github.com/ann/notes/raw/main/Pictures/%C5%82%C4%85ka%20%231.png?raw=true").rest, "main/Pictures/łąka #1.png");
  assert.equal(githubFileLink(at + "A%20page.md#%C5%82%C4%85ka").address, "łąka");
  for (const href of ["", null, "A page.md", "https://github.com/ann/notes", "https://github.com/ann/notes/tree/main/Notes", "https://github.com/ann/notes/blob/main",
    "https://github.com/ann/notes/commit/abc", "https://github.com/ann/notes/issues/1", at + "a.js#L10-L20", at + "a%ZZ.md", at + "a//b.md", at + "x/%2e%2e%2fsecret.md", at + "a%00.md", at + "a%5Cb.md", at + "a%E2%80%AEdm.exe.md", at + "a%C2%85.md", "https://github.com/Paste%20your%20token/notes/blob/main/a.md", "https://github.com/ann%2Fx/notes/blob/main/a.md",
    "https://github.com.example/ann/notes/blob/main/a.md", "https://github.com@evil.example/ann/notes/blob/main/a.md", "https://ann@github.com/ann/notes/blob/main/a.md",
    "https://github.com:8443/ann/notes/blob/main/a.md", "https://gist.github.com/ann/notes/blob/main/a.md", "javascript:alert(1)//github.com/ann/notes/blob/main/a.md"]) assert.equal(githubFileLink(href), null, String(href));
});

test("a shared file is found by its repo, branch and folder, not by the vault's ID", () => {
  const at = "https://github.com/Ann/Notes/blob/", root = { id: "x1", owner: "ann", repo: "notes", branch: "main", folder: "" };
  const wiki = { ...root, id: "x2", folder: "Wiki/" }, look = { ...root, id: "x3", branch: "feature/new look" }, other = { ...root, id: "x4", repo: "other" }, local = { ...root, id: "x5", local: "browser" };
  const find = (rest, repos, current) => sharedFile(githubFileLink(at + rest), repos, current);
  assert.deepEqual(find("main/Wiki/A%20page.md#top", [other, root]), { repo: root, path: "Wiki/A page.md", address: "top" });
  assert.deepEqual(find("main/Wiki/A%20page.md", [root, wiki]), { repo: wiki, path: "A page.md", address: null }, "the deepest folder");
  assert.equal(find("main/Wiki/A%20page.md", [root, wiki], root).repo, root, "the vault being read first");
  assert.equal(find("main/Other.md", [root, wiki], wiki).repo, root);
  assert.deepEqual(find("feature/new%20look/a.md", [root, look]), { repo: look, path: "a.md", address: null });
  assert.equal(find("main/a.md", [{ ...root, branch: "" }]).path, "a.md", "no branch is main");
  assert.deepEqual(find("main/a.md", [other, local]), { why: "repo" }, "a vault on this device is never what a GitHub link means");
  assert.deepEqual(find("0a1b2c3/a.md", [root]), { why: "branch", repo: root });
  assert.deepEqual(find("Main/a.md", [root]), { why: "branch", repo: root }, "branches have capitals");
  assert.deepEqual(find("main/WikiOther/a.md", [wiki]), { why: "folder", repo: wiki });
  assert.deepEqual(find("main/Notes/_local_only/a.md", [root]), { why: "local", repo: root });
});

test("the app's address for a shared file comes back as the same link", () => {
  for (const url of ["https://github.com/ann/notes/blob/main/A%20page.md", "https://github.com/ann/notes/blob/feature/new%20look/%C5%82%C4%85ka%20%231%3F.md#%C5%82%C4%85ka", "https://github.com/ann/notes/raw/main/100%25.png#a+b", "https://github.com/ann/notes/blob/main/a.md?plain=1&x=a%26b#top"]) {
    const [path, q] = sharedHash(url).replace(/^#\//, "").split("?"), parts = path.split("/").map(decodeURIComponent);
    assert.equal(parts[0], "open");
    assert.deepEqual(githubFileLink(sharedUrl(parts.slice(1), new URLSearchParams(q ?? "").get("h"), new URLSearchParams(q ?? "").get("q"))), githubFileLink(url));
  }
});

test("a mention on a task note gets the task's ID; one on any other page, or on a task with no id, gets none", async () => {
  const { findMentions, mentionTaskIds } = await import("../src/vault.js");
  const on = (path, text) => findMentions(text).map((m) => ({ ...m, path }));
  const found = [...on("Tasks/Fix it.md", "Ask @ann."), ...on("Guide.md", "Ask @ann."), ...on("Tasks/No id.md", "Ask @ann.")];
  const tasks = [{ path: "Tasks/Fix it.md", props: { id: " X-1 " } }, { path: "Tasks/No id.md", props: {} }];
  const withIds = mentionTaskIds(found, tasks);
  assert.deepEqual(withIds.map((m) => [m.path, m.taskId]), [["Tasks/Fix it.md", "X-1"], ["Guide.md", undefined], ["Tasks/No id.md", undefined]]);
  assert.equal(found[0].taskId, undefined, "the mentions read from the notes aren't changed");
  assert.deepEqual(mentionTaskIds(found, []).map((m) => m.taskId), [undefined, undefined, undefined], "a vault without task notes shows no numbers");
});

test("mentions in a note: @login, not in code, an email or a path; with the heading above and the line", async () => {
  const { findMentions } = await import("../src/vault.js");
  const note = [
    "---", "owner: @Nobody", "---",
    "# Plan",
    "Ask @Ann-Lee and @bob, then @Ann-Lee again.",
    "Mail ann@example.com, see https://medium.com/@writer and `@code`.",
    "```", "@infence", "```",
    "## Next ##",
    "- [ ] @bob: check it (@bo-, @-x, @a--b)",
  ].join("\n");
  assert.deepEqual(findMentions(note).map((m) => [m.login, m.line, m.heading]),
    [["Ann-Lee", 5, "Plan"], ["bob", 5, "Plan"], ["bob", 11, "Next"]]);
  assert.equal(findMentions(note)[2].text, "- [ ] @bob: check it (@bo-, @-x, @a--b)");
  assert.deepEqual(findMentions("@start of the file").map((m) => m.login), ["start"]);
  assert.deepEqual(findMentions("~~~md\n@no\n~~~\n(@yes)").map((m) => m.login), ["yes"]);
  assert.equal(findMentions("x ".repeat(100) + "@long").at(0).text.length, 160);
});

test("section text contributes links and mentions while nested code stays code", async () => {
  const { findMentions } = await import("../src/vault.js");
  const note = [
    "---", "owner: @outside", "---", "# Note", "````comments",
    "@ann, check [[Home]] and `@inline`.", "- @bob, I replied.",
    "```js", "@example [[Missing example]]", "```",
    "@carol has more.", "````", "@after, too.",
    "~~~markdown", "```comments", "@another-example", "```", "~~~",
  ].join("\r\n");
  assert.deepEqual(findWikilinks(note).map((l) => l.target), ["Home"]);
  assert.deepEqual(findMentions(note).map((m) => [m.login, m.line, m.heading, m.answered]), [
    ["ann", 6, "Comments", true], ["bob", 7, "Comments", false], ["carol", 11, "Comments", false], ["after", 13, "Note", false],
  ]);
});

test("task decisions use the written criteria and leave comments and history out", async () => {
  const { taskState, taskAnswer } = await import("../src/vault.js");
  const note = "# A task\n\n**Answer:**\n\n```acceptance-criteria\n- [ ] Finished\n```\n\n```comments\nTBD in discussion.\n```\n\n```work-history\n- [ ] Decide on an old approach.\n```\n";
  assert.equal(taskState(note).state, "ready");
  assert.equal(taskState(note.replace("Finished", "Decide with the team")).state, "decision");
  assert.equal(taskState(note.replace("- [ ] Finished\n", "")).state, "placeholder");
  assert.equal(taskAnswer(note), "");
  assert.equal(taskAnswer(note.replace("**Answer:**", "**Answer:** Use the first one.")), "Use the first one.");
});

test("posting appends a Markdown comment to the selected fence and suggests the previous login", async () => {
  const { findMentions } = await import("../src/vault.js");
  const note = "# Plan\n\n```comments\nEarlier text.\n```\n\n~~~comments\n~~~\n";
  const now = new Date("2026-11-17T11:22:30Z");
  const posted = addComment(note, 2, 4, "@alice Please check.\n\nNext paragraph.", "Bob", now);
  assert.equal(posted, note.replace("Earlier text.\n", "Earlier text.\n\n- **Bob** · 2026-11-17 11:22 UTC\n\n    @alice Please check.\n\n    Next paragraph.\n"));
  const comment = blockContents(posted, "comments")[0];
  assert.equal(commentReply(comment, "alice"), "@Bob ");
  assert.equal(commentReply(comment, "bob"), "");
  assert.equal(commentReply("Earlier text. @alice", "bob"), "");
  assert.equal(commentReply("~~~md\n- **example** · 2026-11-17 11:22 UTC\n~~~", "bob"), "");
  assert.deepEqual(findMentions(posted).map(({ login, heading }) => [login, heading]), [["alice", "Comments"]]);
  assert.equal(addComment(note, 2, 7, "Wrong block", "bob", now), note);
  assert.equal(addComment(note, 6, 7, "  ", "bob", now), note);
});

test("code in a multiline comment stays in the fence and a local post has no reply login", async () => {
  const { findMentions } = await import("../src/vault.js");
  const source = "   ```comments\n   ```\n\nAfter.\n";
  const posted = addComment(source, 0, 1, "```js\n@not-a-mention\n```\n\n@alice Hello", "", new Date("2026-11-17T11:22Z"));
  assert.match(posted, /\*\*Unknown user\*\*.*UTC/);
  assert.match(posted, /^ {7}```js$/m);
  assert.deepEqual(findMentions(posted).map(({ login }) => login), ["alice"]);
  assert.equal(commentReply(posted, "bob"), "");
  assert.ok(posted.endsWith("   ```\n\nAfter.\n"));
});

test("a mention with a reply right under it is answered: the next line starts with someone else's @login", async () => {
  const { findMentions } = await import("../src/vault.js");
  const note = [
    "@ann what do you think?",
    "@bob Fine by me.",
    "@ann and this one?",
    "",
    "@bob no reply: a blank line comes first",
    "@bob the same person again is no reply",
    "- @ann in a list",
    "  - [x] @bob replied in the list",
    "> @ann quoted",
    "> @bob quoted reply",
    "@ann the last line",
  ].join("\n");
  assert.deepEqual(findMentions(note).map((m) => [m.login, m.line, m.answered]), [
    ["ann", 1, true], ["bob", 2, true], ["ann", 3, false], ["bob", 5, false], ["bob", 6, true],
    ["ann", 7, true], ["bob", 8, true], ["ann", 9, true], ["bob", 10, true], ["ann", 11, false],
  ], "a talk back and forth: each line answers the one above it");
});

test("mentions sort into open, seen and answered, and the seen list keeps only live mentions", async () => {
  const { mentionKey, sortMentions, withSeenMentions } = await import("../src/vault.js");
  const a = { path: "Tasks/One, two.md", login: "Ann", text: "@Ann look", answered: false };
  const b = { path: "Notes/B.md", login: "ann", text: "@ann and here", answered: false };
  const c = { path: "Notes/B.md", login: "ann", text: "@ann replied to", answered: true };
  assert.match(mentionKey(a.path, a), /^Tasks\/One, two\.md#[0-9a-f]{8}$/);
  assert.equal(mentionKey(a.path, a), mentionKey(a.path, { ...a, login: "ann" }), "the login's case doesn't count");
  assert.notEqual(mentionKey(a.path, a), mentionKey(a.path, { ...a, text: "@Ann look again" }), "a changed line shows again");
  const seen = [mentionKey(a.path, a)];
  assert.deepEqual(sortMentions([a, b, c], seen), { open: [b], seen: [a], answered: [c] });
  assert.deepEqual(sortMentions([a, b, c], mentionKey(a.path, a)).seen, [a], "one key written as text");
  assert.deepEqual(sortMentions([a, b], null).open, [a, b]);
  assert.deepEqual(withSeenMentions([...seen, "Gone.md#00000000"], [b, c], [a, b, c]),
    [mentionKey(a.path, a), mentionKey(b.path, b)], "gone and answered mentions drop out, each key once");
});

test("blockContents gives what each fenced block of a name holds", async () => {
  const { blockContents } = await import("../src/vault.js");
  const note = "# Inbox\n```needs-attention\nshow: mentions\nlogin: ann\n```\n\n~~~~ needs-attention\nowner: Ann\n```\nstill in\n~~~~\n```other\nx\n```";
  assert.deepEqual(blockContents(note, "needs-attention"), ["show: mentions\nlogin: ann", "owner: Ann\n```\nstill in"]);
  assert.deepEqual(blockContents("```needs-attention\nnever closed", "needs-attention"), []);
});

test("a vault's people come from its inboxes' github and owner, each login once", async () => {
  const { vaultPeople } = await import("../src/vault.js");
  const people = vaultPeople([
    { path: "Notes/Inbox.md", props: { owner: "Zed Q", github: "zedq" } },
    { path: "Notes/Inboxes/Ann.md", props: { owner: "Ann Lee", github: "@Ann-Lee" } },
    { path: "Notes/Inboxes/Copy.md", props: { owner: "Ann again", github: "ann-lee" } },
    { path: "Notes/Inboxes/Nobody.md", props: { owner: "No Login", github: "" } },
    { path: "Notes/Inboxes/Bad.md", props: { github: "not a login" } },
    { path: "Notes/Inboxes/Bob.md", props: { github: "bob" } },
  ]);
  assert.deepEqual(people, [
    { login: "Ann-Lee", name: "Ann Lee", path: "Notes/Inboxes/Ann.md" },
    { login: "bob", name: "bob", path: "Notes/Inboxes/Bob.md" },
    { login: "zedq", name: "Zed Q", path: "Notes/Inbox.md" },
  ]);
});

test("a vault's agents come from its inboxes' agent_mention, never taking a person's login", async () => {
  const { vaultAgents, vaultPeople } = await import("../src/vault.js");
  const notes = [
    { path: "Notes/Inbox.md", props: { owner: "Zed Q", github: "zedq", agent_mention: "@zedsAgent" } },
    { path: "Notes/Inboxes/Ann.md", props: { owner: "Ann Lee", github: "ann-lee", agent_mention: "zedq" } },
    { path: "Notes/Inboxes/Bob.md", props: { github: "bob", agent_mention: "ZEDSAGENT" } },
    { path: "Notes/Inboxes/Cy.md", props: { owner: "Cy", agent_mention: "cys-bot" } },
    { path: "Notes/Inboxes/Bad.md", props: { owner: "Bad", agent_mention: "not a name" } },
  ];
  assert.deepEqual(vaultAgents(notes), [
    { login: "cys-bot", name: "Cy's agent", owner: "Cy", path: "Notes/Inboxes/Cy.md", agent: true },
    { login: "zedsAgent", name: "Zed Q's agent", owner: "Zed Q", path: "Notes/Inbox.md", agent: true },
  ], "a person's login and a name used twice are left out");
  assert.equal(vaultPeople(notes).some((p) => p.agent), false, "the people (and assignees) have no agents");
});

test("an agent's mentions in any note: open, handled by key, or answered by a reply; a changed line is open again", async () => {
  const { findMentions, mentionKey, sortAgentMentions } = await import("../src/vault.js");
  const text = [
    "---", "status: To Do", "note: \"@annsAgent in front matter\"", "---",
    "# Plan", "@annsAgent please tidy this page.", "Ask @annsAgent about `@annsAgent in code`.",
    "@annsAgent move the old notes.", "@ann-lee done, moved them.",
    "```", "@annsAgent in a fence", "```",
    "```comments", "- **ann-lee** · 2026-11-23", "  @annsAgent sort these comments too.", "```",
  ].join("\n");
  const found = findMentions(text).filter((m) => m.login.toLowerCase() === "annsagent").map((m) => ({ ...m, path: "Notes/Plan.md" }));
  assert.deepEqual(found.map((m) => m.line), [6, 7, 8, 15], "text and comments count; front matter, code and fences don't");
  const handled = [mentionKey("Notes/Plan.md", found[0])];
  const sorted = sortAgentMentions(found, handled);
  assert.deepEqual(sorted.handled.map((m) => m.line), [6]);
  assert.deepEqual(sorted.answered.map((m) => m.line), [8]);
  assert.deepEqual(sorted.open.map((m) => m.line), [7, 15]);
  const changed = findMentions(text.replace("please tidy", "please, tidy")).filter((m) => m.line === 6).map((m) => ({ ...m, path: "Notes/Plan.md" }));
  assert.deepEqual(sortAgentMentions(changed, handled).open.length, 1, "a changed line is open again");
});

test("a new-tasks block: its owner and its items, list marks and checkboxes taken off", async () => {
  const { newTasksBlock } = await import("../src/vault.js");
  assert.deepEqual(newTasksBlock("owner: Ann Lee\n- Buy milk\n\n* [ ] Fix the [[Home]] page\n2. Call @bob\nPlain line: with a colon\n"),
    { owner: "Ann Lee", items: ["Buy milk", "Fix the [[Home]] page", "Call @bob", "Plain line: with a colon"], lines: [1, 3, 4, 5] });
  assert.deepEqual(newTasksBlock(""), { owner: "", items: [], lines: [] });
  assert.deepEqual(newTasksBlock("  Owner : 'Bo'\n-   \n"), { owner: "Bo", items: [], lines: [] });
});

test("a new-tasks item is changed on its line, keeping its mark, or taken out when empty", async () => {
  const { editNewTask } = await import("../src/vault.js");
  const note = "# Inbox\n\n```new-tasks\nowner: Ann\n- One\n* [ ] Two\nThree\n```\n";
  assert.equal(editNewTask(note, 4, "One", "  One, said\nbetter "), "# Inbox\n\n```new-tasks\nowner: Ann\n- One, said better\n* [ ] Two\nThree\n```\n");
  assert.equal(editNewTask(note, 5, "Two", "2"), "# Inbox\n\n```new-tasks\nowner: Ann\n- One\n* [ ] 2\nThree\n```\n");
  assert.equal(editNewTask(note, 6, "Three", "3"), "# Inbox\n\n```new-tasks\nowner: Ann\n- One\n* [ ] Two\n3\n```\n");
  assert.equal(editNewTask(note, 5, "Two", "  "), "# Inbox\n\n```new-tasks\nowner: Ann\n- One\nThree\n```\n", "empty: taken out");
  assert.equal(editNewTask(note.replace(/\n/g, "\r\n"), 4, "One", "1"), "# Inbox\n\n```new-tasks\nowner: Ann\n- 1\n* [ ] Two\nThree\n```\n", "CRLF");
  assert.equal(editNewTask(note, 4, "Something else", "1"), note, "the line changed since: nothing");
  assert.equal(editNewTask(note, 99, "One", "1"), note, "no such line");
});

test("an item added to a new-tasks block goes just above its closing fence, or last when it has none", async () => {
  const { addNewTask } = await import("../src/vault.js");
  const note = "# Inbox\n\n```new-tasks\nowner: Ann\n- One\n```\n\nAfter\n";
  assert.equal(addNewTask(note, 5, "  Two\nlines "), "# Inbox\n\n```new-tasks\nowner: Ann\n- One\n- Two lines\n```\n\nAfter\n");
  assert.equal(addNewTask("```new-tasks\n- One", 1, "Two"), "```new-tasks\n- One\n- Two", "no closing fence: last");
  assert.equal(addNewTask(note, 5, "   "), note, "nothing to add");
  assert.equal(addNewTask(note, 99, "Two"), note, "no such line");
});


test("board uses configured properties and filters cards without including epics", () => {
  const setup = taskSetup({ fields: { status: { prop: "stage", values: ["Ready", "Done"] } } });
  const props = { stage: "ready", area: ["UI", "Core"], assignee: "Zoë (Codex)", sprint: "[[S1]]", type: "Bug" };
  const notes = [
    { path: "Tasks/Match.md", props: { ...props, id: "T-1", priority: "High" } },
    { path: "Tasks/Epic.md", props: { ...props, type: "Epic" } },
    { path: "Tasks/Other.md", props: { ...props, stage: "Done", sprint: "[[S2]]" } },
  ];
  const options = { columns: [], areas: [], assignee: "", sprint: "", types: [] };
  assert.deepEqual(boardColumns(notes, options, setup).map(({ status, cards }) => [status, cards.length]),
    [["Ready", 1], ["Done", 1]]);
  const handle = { path: "Tasks/Handle.md", props: { stage: "Ready", assignee: "@zoe" } };
  const identity = { name: "Zoë", login: "zoe" };
  assert.deepEqual(boardColumns([...notes, handle], options, setup, { identity })[0].cards.map((card) => card.path),
    ["Tasks/Match.md", "Tasks/Handle.md"]);
  const filters = { columns: ["Done", "Ready"], areas: ["ui"], assignee: "Zoe", sprint: "current", types: ["bug"] };
  const columns = boardColumns(notes, filters, setup, { sprint: { path: "S1.md" }, resolve: (name) => name + ".md" });
  assert.deepEqual(columns[0], { status: "Done", cards: [] });
  assert.deepEqual(columns[1].cards, [{ path: "Tasks/Match.md", id: "T-1", status: "ready", priority: "High",
    area: ["UI", "Core"], assignee: "Zoë (Codex)" }]);
});


test("assignee suggestions merge vault users and GitHub collaborators without duplicates", () => {
  assert.deepEqual(assigneeOptions([{ name: "Zoë", login: "zoe" }], [{ login: "Zoe" }, { login: "pat" }], "pat"), [
    { label: "", value: "@pat" }, { label: "Zoë", value: "@zoe" },
  ]);
  assert.deepEqual(assigneeOptions([{ name: "Zoë", login: "zoe" }], []), [{ label: "Zoë", value: "@zoe" }]);
  assert.ok(assigneeMatches("Zoe (Codex)", { name: "Zoë", login: "zoe" }));
  assert.ok(assigneeMatches("@ZOE", { name: "Different name", login: "zoe" }));
  assert.ok(assigneeMatches("Zoe", { name: "Different name", login: "zoe" }));
  assert.equal(assigneeMatches("zoe@example.com", { name: "Zoë", login: "zoe" }), false);
  assert.match(setProps("---\nassignee: Old name\n---\n", [["assignee", "@zoe"]]), /assignee: "@zoe"/);
});


test("an open task matches the inbox identity and a reassignment surfaces after Seen", () => {
  const setup = taskSetup({ fields: { assignee: { prop: "person" }, status: { prop: "stage" } } });
  const zoe = { name: "Zoë", login: "zoe" };
  const pat = { name: "Pat", login: "pat" };
  const task = (person, rest = {}) => ({ path: "Tasks/One.md", props: { id: "T-1", person, stage: "To Do", ...rest } });
  assert.equal(assignmentTasks([task("Zoe (agent)")], setup, zoe).length, 1);
  assert.equal(assignmentTasks([task("@zoe", { stage: "Done" }), task("@zoe", { type: "Epic" })], setup, zoe).length, 0);
  assert.equal(assignmentTasks([task("zoe@example.com")], setup, { name: "zoe@example.com", login: "zoe" }).length, 0);
  const before = assignmentTasks([task("@Zoe", { assignment_id: "first" })], setup, zoe);
  const seen = withSeenAssignments([], before, before);
  assert.equal(sortAssignments(before, seen).open.length, 0);
  assert.equal(sortAssignments(before, seen).seen.length, 1);
  const elsewhere = task("@pat", { assignment_id: "second" });
  assert.equal(assignmentTasks([elsewhere], setup, zoe).length, 0);
  assert.equal(sortAssignments(assignmentTasks([elsewhere], setup, pat), seen).open.length, 1);
  const after = assignmentTasks([task("@Zoe", { assignment_id: "third" })], setup, zoe);
  assert.equal(sortAssignments(after, seen).open.length, 1);
});

test("reviews honour custom fields/statuses, explicit reviewer, assignee fallback and identity", () => {
  const setup = taskSetup({ fields: { status: { prop: "state", values: ["Open", "Verify", "Done"] }, reviewer: { prop: "check_by" }, assignee: { prop: "assigned" }, type: { prop: "kind" } } });
  const n = (id, props) => ({ path: `Tasks/${id}.md`, props: { id, state: "Verify", ...props } });
  const notes = [n("N-1", { check_by: "Ana Lee", assigned: "Other" }), n("N-2", { check_by: "Other", assigned: "Ana Lee" }),
    n("N-3", { check_by: "", assigned: "Ana Lee (Agent)" }), n("N-4", { check_by: ["Other", "@ana"] }),
    n("N-5", { check_by: "Ana Lee", state: "Done" }), n("N-6", { check_by: "Ana Lee", kind: "Epic" }),
    n("N-7", { check_by: "ana@example.test" }), n("N-8", { check_by: "Ana Lee", state: "Open" })];
  assert.deepEqual(reviewTasks(notes, setup, { name: "Ana Lee", login: "ana" }, ["Verify"]).map((t) => t.id), ["N-4", "N-3", "N-1"]);
  assert.deepEqual(reviewTasks(notes, setup, { name: "Ana Lee" }), [], "default Testing does not treat every open state as review");
  assert.deepEqual(reviewTasks(notes, setup, {} , ["Verify"]), [], "no implicit identity");
  assert.equal(reviewTasks([n("N-9", { assigned: "ANA LEE" })], setup, { name: "Ana Lee" }, ["verify"])[0].status, "Verify");
});

test("a task waiting for review is not a personal work claim", async () => {
  const { claimedTasks } = await import("../src/vault.js");
  const task = { path: "Tasks/Review.md", props: { assignee: "Ana Lee", status: "Testing" } };
  assert.deepEqual(claimedTasks([task], "Ana Lee"), []);
  assert.equal(claimedTasks([{ ...task, props: { ...task.props, status: "In Progress" } }], "Ana Lee").length, 1);
});

test("multiline captures edit one closed block, preserving owner, neighbours and literal option text", async () => {
  const { newTaskItems, replaceNewTasks } = await import("../src/vault.js");
  const note = "Before\n```new-tasks\nowner: Ann\n- One\n* [ ] Two\n```\nAfter\n```new-tasks\nowner: Ben\n- Other\n```\n";
  const expected = "owner: Ann\n- One\n* [ ] Two";
  const items = newTaskItems("- Changed\r\n\r\n2. Added\n- owner: A thought\n```");
  assert.deepEqual(items, ["Changed", "Added", "owner: A thought", "```"]);
  const result = replaceNewTasks(note, 1, 5, expected, items);
  assert.equal(result, "Before\n```new-tasks\nowner: Ann\n- Changed\n- Added\n- owner: A thought\n- ```\n```\nAfter\n```new-tasks\nowner: Ben\n- Other\n```\n");
  assert.equal(replaceNewTasks(note, 1, 5, expected, []), "Before\n```new-tasks\nowner: Ann\n```\nAfter\n```new-tasks\nowner: Ben\n- Other\n```\n", "deleting every item keeps the block and its owner");
  assert.equal(replaceNewTasks(note.replaceAll("\n", "\r\n"), 1, 5, expected, ["New"]), note.replace("- One\n* [ ] Two", "- New"));
  const windows = note.replaceAll("\n", "\r\n"), read = windows.split("\n").slice(2, 5).join("\n");
  assert.equal(replaceNewTasks(windows, 1, 5, read, ["New"]), note.replace("- One\n* [ ] Two", "- New"), "a note with Windows line endings, read as it is");
  assert.equal(replaceNewTasks(note, 1, 5, "stale content", ["New"]), null, "stale captures cannot overwrite changes");
  assert.equal(replaceNewTasks(note, 1, 4, expected, ["New"]), null, "an unclosed block cannot consume following content");
  assert.equal(replaceNewTasks(note, 1, 10, expected, ["New"]), null, "cannot replace another block");
});

test("capture attachments support other files, safe names, collisions and moving between notes", async () => {
  const { captureAttachment, captureAttachmentText } = await import("../src/vault.js");
  const now = new Date("2026-11-18T12:00:00Z");
  const file = { name: "Report [final].PDF", type: "application/pdf", size: 64 };
  const used = ["Elsewhere/Report-final-2026-11-18-12-00-00-deadbeef.pdf"];
  const a = captureAttachment(file, "Notes/Inbox.md", "Attachments", used, now, "deadbeef");
  assert.equal(a.path, "Attachments/Report-final-2026-11-18-12-00-00-deadbeef-2.pdf");
  assert.match(a.link, /^\[\[[^|]+\|Report  final .PDF\]\]$/);
  assert.equal(new LinkIndex([...used, a.path]).resolve(a.name, "Tasks/A new task.md"), a.path);
  const picture = captureAttachment({ name: "paste.png", type: "image/png", size: 10 }, "Inbox.md", "Attachments", [], now, "imagekey");
  assert.match(picture.link, /^!\[\[/);
  assert.throws(() => captureAttachment({ ...file, size: 0 }, "Inbox.md", "", []), /empty/);
  assert.throws(() => captureAttachment({ name: "a.zip", type: "", size: 11 * 1024 * 1024 }, "Inbox.md", "", []), /file is over 10 MiB/);
  assert.match(captureAttachment({ ...file, size: 25 * 1024 * 1024 }, "Inbox.md", "", [], now, "deadbeef").path, /\.pdf$/); // a scan can be big
  assert.throws(() => captureAttachment({ ...file, size: 25 * 1024 * 1024 + 1 }, "Inbox.md", "", []), /PDF is over 25 MiB/);
  assert.match(captureAttachment({ name: "%% a\u202Efdp\n%%%.pdf", type: "application/pdf", size: 9 }, "Inbox.md", "", [], now, "deadbeef").link, /^\[\[[\w-]+\.pdf\|[^%\p{Cc}\p{Cf}]*%? a fdp +%\.pdf\]\]$/u);
  const { isPdfFile } = await import("../src/vault.js");
  assert.deepEqual([{ name: "a.PDF" }, { name: "a", type: "application/pdf" }, { name: "a.pdf", type: "image/png" }, { name: "a.mp3", type: "application/pdf" }].map(isPdfFile), [true, true, false, false]);
  assert.match(captureAttachment({ name: "scan", type: "application/pdf", size: 9 }, "Inbox.md", "", [], now, "deadbeef").link, /^\[\[scan-.*\.pdf\|scan\]\]$/);
  assert.throws(() => captureAttachment(file, "Inbox.md", "../outside", []), /valid Attachments/);
  assert.deepEqual(captureAttachmentText("- First\n- Second", 3, a.link), { text: "- First " + a.link + "\n- Second", cursor: 8 + a.link.length });
  assert.equal(captureAttachmentText("- First\n- Second", 13, a.link).text, "- First\n- Second " + a.link);
  assert.equal(captureAttachmentText("", 0, picture.link).text, picture.link);
});

test("a mention in Comments is answered by the next dated comment that starts with @ someone else", async () => {
  const { findMentions, sortMentions } = await import("../src/vault.js");
  const note = [
    "# Task", "", "```comments", "- @ann-lee please draw the set.", "",
    "- **ann-lee** · 2026-11-18 19:22 UTC", "", "    @bob-k the first picture is up for your review: does this style work?",
    "    Two square sizes, above.", "",
    "- **bob-k** · 2026-11-18 19:31 UTC", "", "    @ann-lee yup, 2nd iteration, and we will be golden", "",
    "- **ann-lee** · 2026-11-18 20:00 UTC", "", "    @bob-k the second one is up too.", "",
    "- **ann-lee** · 2026-11-18 20:05 UTC", "", "    @bob-k and a third, no reply yet.", "```", "",
    "@bob-k outside Comments, with a dated comment far below, stays open.",
  ].join("\n");
  const found = findMentions(note);
  const state = found.map((m) => [m.login, m.line, m.answered]);
  assert.deepEqual(state, [
    ["ann-lee", 4, true], // ann-lee answers in the next comment, to @bob-k
    ["bob-k", 8, true], // the saved reply format: header, blank line, indented "@ann-lee ..."
    ["ann-lee", 13, true],
    ["bob-k", 17, false], // the next comment starts with @bob-k again: a follow-up, not bob-k's reply
    ["bob-k", 21, false], // the last comment: nothing after it
    ["bob-k", 24, false], // outside Comments only the very next line counts
  ]);
  const ms = sortMentions(found.map((m) => ({ ...m, path: "Tasks/X.md" })));
  assert.deepEqual(ms.answered.map((m) => m.line), [4, 8, 13]);
  assert.deepEqual(ms.open.map((m) => m.line), [17, 21, 24]);
  // A comment of words with no @ isn't a reply; the plain format (the reply on the very next line) still counts.
  assert.equal(findMentions("```comments\n- **ann-lee** · 2026-11-18 19:22 UTC\n\n    @bob-k look\n\n- **bob-k** · 2026-11-18 19:31 UTC\n\n    Looks good.\n```")[0].answered, false);
  assert.equal(findMentions("```comments\n- @bob-k look\n- @ann-lee done\n```").find((m) => m.login === "bob-k").answered, true);
});

test("a page's contents nest its headings and its subpages follow their parent property", () => {
  assert.equal(pageListDepth("toc", {}), 3);
  assert.equal(pageListDepth("toc", { depth: 4 }), 4);
  assert.equal(pageListDepth("toc", { depth: 1 }), null);
  assert.equal(pageListDepth("subpages", null), 1);
  assert.equal(pageListDepth("subpages", { depth: "2" }), 2);
  assert.equal(pageListDepth("subpages", { depth: 4 }), null);
  const heads = [{ name: "Title", level: 1 }, { name: "A", level: 2 }, { name: "A1", level: 3 }, { name: "A1x", level: 4 }, { name: "B", level: 2 }, { name: "B0", level: 4 }];
  const names = (nodes) => nodes.map((n) => n.children.length ? [n.name, names(n.children)] : n.name);
  assert.deepEqual(names(tocTree(heads)), [["A", ["A1"]], "B"]);
  assert.deepEqual(names(tocTree(heads, 4)), [["A", [["A1", ["A1x"]]]], ["B", ["B0"]]]);
  const index = new LinkIndex(["Home.md", "Wiki/Guides.md", "Wiki/Setup.md", "Wiki/Deep.md", "Tasks/C-1.md", "Loop.md"]);
  const notes = [
    { path: "Wiki/Setup.md", props: { parent: "[[Home]]" } },
    { path: "Wiki/Guides.md", props: { parent: "[[Home]]" } },
    { path: "Wiki/Deep.md", props: { parent: "[[Guides]]" } },
    { path: "Tasks/C-1.md", props: { parent: "[[Home]]" } },
    { path: "Loop.md", props: { parent: "[[Loop]]" } },
    { path: "Home.md", props: { parent: "[[Deep]]" } },
  ];
  const opts = { resolve: (t, from) => index.resolve(t, from), skip: (p) => p.startsWith("Tasks/") };
  const paths = (nodes) => nodes.map((n) => n.children.length ? [n.path, paths(n.children)] : n.path);
  assert.deepEqual(paths(subpagesOf(notes, "Home.md", opts)), ["Wiki/Guides.md", "Wiki/Setup.md"]);
  // Deeper levels nest, and Home, looped back to from Deep, isn't shown again.
  assert.deepEqual(paths(subpagesOf(notes, "Home.md", { ...opts, depth: 3 })), [["Wiki/Guides.md", ["Wiki/Deep.md"]], "Wiki/Setup.md"]);
  assert.deepEqual(subpagesOf(notes, "Loop.md", opts), []);
  // An `order` number puts a page first; pages without one follow by name.
  const ordered = notes.map((n) => n.path === "Wiki/Setup.md" ? { ...n, props: { ...n.props, order: 1 } } : n);
  assert.deepEqual(paths(subpagesOf(ordered, "Home.md", opts)), ["Wiki/Setup.md", "Wiki/Guides.md"]);
});

test("a sprint's time: today's day in it, the days left with today, and the part gone by", () => {
  assert.deepEqual(sprintTime("2026-11-16", "2026-11-29", "2026-11-16"), { days: 14, day: 1, left: 14, share: 0, startsIn: 0 });
  assert.deepEqual(sprintTime("2026-11-16", "2026-11-29", "2026-11-21"), { days: 14, day: 6, left: 9, share: 5 / 14, startsIn: 0 });
  assert.deepEqual(sprintTime("2026-11-16", "2026-11-29", "2026-11-29"), { days: 14, day: 14, left: 1, share: 13 / 14, startsIn: 0 });
  assert.deepEqual(sprintTime("2026-11-16", "2026-11-29", "2026-12-05"), { days: 14, day: 14, left: 0, share: 1, startsIn: 0 }, "ended");
  assert.deepEqual(sprintTime("2026-11-30", "2026-12-13", "2026-11-27"), { days: 14, day: 0, left: 14, share: 0, startsIn: 3 }, "not started");
  assert.deepEqual(sprintTime("2027-03-27", "2027-03-29", "2027-03-28"), { days: 3, day: 2, left: 2, share: 1 / 3, startsIn: 0 }, "across a clock change");
  assert.equal(sprintTime("", "2026-11-29", "2026-11-21"), null);
  assert.equal(sprintTime("2026-11-16", "", "2026-11-21"), null);
  assert.equal(sprintTime("2026-11-29", "2026-11-16", "2026-11-21"), null, "end before start");
});

test("a file's GitHub address keeps the slashes and encodes each part of the branch and the path", () => {
  const repo = { owner: "Ann", repo: "notes", branch: "main" };
  assert.equal(githubFileUrl(repo, "Notes/Inbox.md"), "https://github.com/Ann/notes/blob/main/Notes/Inbox.md");
  assert.equal(githubFileUrl(repo, "Wiki/Tasks/A task with spaces & #1.md"),
    "https://github.com/Ann/notes/blob/main/Wiki/Tasks/A%20task%20with%20spaces%20%26%20%231.md");
  assert.equal(githubFileUrl(repo, "Notatki/Łódź's łąka.md"), "https://github.com/Ann/notes/blob/main/Notatki/%C5%81%C3%B3d%C5%BA's%20%C5%82%C4%85ka.md");
  assert.equal(githubFileUrl({ ...repo, branch: "feature/new look" }, "a.md"), "https://github.com/Ann/notes/blob/feature/new%20look/a.md");
  assert.equal(githubFileUrl({ ...repo, branch: "" }, "/a.md"), "https://github.com/Ann/notes/blob/main/a.md", "no branch: main; no empty parts");
});

test("Resolve all: seen items leave the fold but stay seen, and the lists keep only what still exists", async () => {
  const { mentionKey, sortMentions, SEEN_MENTIONS, SEEN_ASSIGNMENTS, SEEN_RESOLVED, shownSeen, resolveAllSeen, keptResolved } = await import("../src/vault.js");
  const a = { path: "Notes/A.md", login: "ann", text: "@ann one", answered: false };
  const b = { path: "Notes/B.md", login: "ann", text: "@ann two", answered: false };
  const t = { path: "Tasks/T.md", key: JSON.stringify(["Tasks/T.md", "@ann", ""]) };
  const ka = mentionKey(a.path, a), kb = mentionKey(b.path, b);
  const props = { [SEEN_MENTIONS]: [ka, kb, "Gone.md#00000000"], [SEEN_ASSIGNMENTS]: [t.key, "[\"Old.md\",\"@ann\",\"\"]"] };
  const entries = Object.fromEntries(resolveAllSeen(props, { found: [a, b], tasks: [t] }));
  assert.deepEqual(entries[SEEN_MENTIONS], [ka, kb], "a gone mention drops out");
  assert.deepEqual(entries[SEEN_ASSIGNMENTS], [t.key], "a gone assignment drops out");
  assert.deepEqual(entries[SEEN_RESOLVED], [ka, kb, t.key]);
  // Resolved items are still seen (never new again) but no longer shown under Seen.
  const ms = sortMentions([a, b], entries[SEEN_MENTIONS]);
  assert.deepEqual(ms.open, []);
  assert.deepEqual(shownSeen({ mentions: ms.seen, assignments: [t] }, entries[SEEN_RESOLVED]), { mentions: [], assignments: [] });
  // A mention seen later still shows under Seen until the next Resolve all.
  const c = { path: "Notes/C.md", login: "ann", text: "@ann three", answered: false };
  assert.deepEqual(shownSeen({ mentions: [a, c] }, entries[SEEN_RESOLVED]).mentions, [c]);
  // A kind the box didn't read is left as it was.
  const onlyMentions = Object.fromEntries(resolveAllSeen(props, { found: [a], tasks: null }));
  assert.equal(onlyMentions[SEEN_ASSIGNMENTS], undefined);
  assert.deepEqual(onlyMentions[SEEN_RESOLVED], [ka, t.key, "[\"Old.md\",\"@ann\",\"\"]"]);
  // The resolved list follows the seen lists when they shrink.
  assert.deepEqual(keptResolved([ka, kb, t.key], [kb], []), [kb]);
  assert.deepEqual(keptResolved(null, [ka], [t.key]), []);
  assert.deepEqual(keptResolved(ka, [ka], null), [ka], "one key written as text");
});

test("an assets block lists one path per line from the repo's root, folders with a slash, notes after #", async () => {
  const { assetList, assetOptions } = await import("../src/vault.js");
  assert.deepEqual(assetList(""), []);
  assert.deepEqual(assetList([
    "# planned for the movement work",
    "- Source/Game/Player.cpp # movement",
    "* `Content/Maps/Level 1.umap`",
    "./Content/Characters/",
    "  /Docs\\Design.md  ",
    "source/game/player.cpp",
    "../outside.txt",
    "",
    "\"Config/Default Game.ini\"",
  ].join("\n")), [
    { path: "Source/Game/Player.cpp", folder: false, note: "movement" },
    { path: "Content/Maps/Level 1.umap", folder: false, note: "" },
    { path: "Content/Characters", folder: true, note: "" },
    { path: "Docs/Design.md", folder: false, note: "" },
    { path: "Config/Default Game.ini", folder: false, note: "" },
  ], "comments, the same path in another case and paths leaving the repo are left out");
  assert.deepEqual(assetList("Notes/C#/Intro.md"), [{ path: "Notes/C#/Intro.md", folder: false, note: "" }], "a # inside a path stays");
  assert.deepEqual(assetList("a.md\r\nb.md\r\n"), [{ path: "a.md", folder: false, note: "" }, { path: "b.md", folder: false, note: "" }]);
  // repo: and branch: lines name another GitHub repo for the paths; they aren't paths themselves.
  const other = "repo: Example-Org/game\nbranch: dev\n- Source/A.cpp";
  assert.deepEqual(assetList(other), [{ path: "Source/A.cpp", folder: false, note: "" }]);
  assert.deepEqual(assetOptions(other), { repo: "Example-Org/game", branch: "dev" });
  assert.deepEqual(assetOptions("Source/A.cpp"), { repo: "", branch: "" });
  assert.deepEqual(assetOptions("Repo: `not a repo`\nBRANCH: 'feature/x'"), { repo: "", branch: "feature/x" }, "an odd repo is left out");
});

test("occupied assets: tasks in progress or claimed occupy their assets; overlaps by path, folder and repo; conflicts per task", async () => {
  const { taskAssets, occupies, assetsOverlap, occupiedAssets, assetConflicts } = await import("../src/vault.js");
  const setup = taskSetup({});
  assert.equal(taskAssets("# No block\n"), null);
  assert.deepEqual(taskAssets("```assets\nrepo: Org/Game\n- Source/A.cpp\n```\n```assets\nother.md\n```"),
    { repo: "org/game", branch: "", items: [{ path: "Source/A.cpp", folder: false, note: "" }] }, "the first block counts");
  // Who occupies: in progress, or claimed and not in review, put off or finished; never an epic.
  const p = (status, assignee = "Ann (Claude)", more = {}) => ({ status, assignee, ...more });
  assert.equal(occupies(p("In Progress"), setup), true);
  assert.equal(occupies(p("in progress"), setup), true, "any case");
  assert.equal(occupies(p("In Progress", ""), setup), true, "in progress counts even with no assignee");
  assert.equal(occupies(p("To Do", "Ann"), setup), true, "claimed for an agent, not started yet");
  assert.equal(occupies(p("Blocked", "Ann"), setup), true, "claimed and blocked still holds its files");
  assert.equal(occupies(p("To Do", ""), setup), false, "free and not started");
  for (const s of ["Testing", "Waiting", "Done", "Cancelled"]) assert.equal(occupies(p(s), setup), false, `${s} frees the assets`);
  assert.equal(occupies(p("In Progress"), null), true, "with no setup too");
  assert.equal(occupies(p("Testing"), null), false);
  assert.equal(occupies(p("In Progress", "Ann", { type: "Epic" }), setup), false);
  const custom = taskSetup({ fields: { status: { values: ["Backlog", "Doing", "Review", "Shipped"] } } });
  assert.equal(occupies(p("Doing", ""), custom), true, "a setup without In Progress: its second status");
  assert.equal(occupies(p("Backlog", "Ann"), custom), true, "claimed in the backlog");
  for (const s of ["Review", "Shipped"]) assert.equal(occupies(p(s), custom), false, s);
  assert.equal(occupies(p("Backlog", ""), custom), false);
  // Overlaps: any case, a folder holds its files, a folder doesn't hold a sibling with the same start.
  const f = (path, folder = false) => ({ path, folder });
  assert.equal(assetsOverlap(f("Content/Maps/A.umap"), f("content/maps/a.umap")), true);
  assert.equal(assetsOverlap(f("Content/Maps", true), f("Content/Maps/A.umap")), true);
  assert.equal(assetsOverlap(f("Content/Map", true), f("Content/Maps/A.umap")), false);
  assert.equal(assetsOverlap(f("Content/Maps/A.umap"), f("Content/Maps/B.umap")), false);
  // The occupied list and conflicts.
  const task = (id, status, assignee, block) => ({ path: `Tasks/${id}.md`, props: { id, status, assignee }, assets: taskAssets("```assets\n" + block + "\n```") });
  const tasks = [
    task("T-1", "In Progress", "Ann (Claude)", "repo: Org/Game\nContent/Maps/\nSource/Player.cpp"),
    task("T-2", "In Progress", "Bo", "repo: org/game\ncontent/maps/Level 1.umap"),
    task("T-6", "Testing", "Eve", "repo: Org/Game\nSource/Player.cpp # in review: frees it"),
    task("T-3", "To Do", "", "repo: Org/Game\nSource/Player.cpp"),
    task("T-4", "In Progress", "Cy", "Source/Player.cpp # in the vault's own repo, another project"),
    task("T-5", "Done", "Di", "repo: Org/Game\nContent/Maps/Level 1.umap"),
  ];
  const rows = occupiedAssets(tasks, setup);
  assert.deepEqual(rows.map((r) => [r.repo, r.path, r.tasks.map((t) => t.props.id), r.conflict]), [
    ["", "Source/Player.cpp", ["T-4"], false],
    ["org/game", "Content/Maps", ["T-1", "T-2"], true],
    ["org/game", "content/maps/Level 1.umap", ["T-1", "T-2"], true],
    ["org/game", "Source/Player.cpp", ["T-1"], false],
  ], "To Do, Testing and Done tasks hold nothing; repos stay apart; a folder and a file in it conflict");
  assert.deepEqual(assetConflicts(tasks.find((t) => t.props.id === "T-3"), tasks, setup).map((c) => [c.asset.path, c.tasks.map((t) => t.props.id)]), [["Source/Player.cpp", ["T-1"]]],
    "a task still To Do is warned before it's claimed");
  assert.deepEqual(assetConflicts(tasks.find((t) => t.props.id === "T-4"), tasks, setup), [], "the same path in another repo isn't a conflict");
  assert.deepEqual(assetConflicts({ path: "Tasks/T-9.md", assets: null }, tasks, setup), []);
  assert.deepEqual(occupiedAssets([], setup), []);
});

test("review summary: a task's ```review block gives what changed and what to test; none is null", async () => {
  const { taskReview } = await import("../src/vault.js");
  assert.equal(taskReview("# Old task\n```work-history\n- Done.\n```\n"), null, "an older task has no summary");
  const none = { where: [], screenshot: [], tried: [], changed: [], test: [], commit: [], result: [], decision: [] };
  assert.deepEqual(taskReview("```review\n```"), none, "an empty block is empty, not made up");
  const text = [
    "# T", "```review", "Changed:", "- The inbox shows a summary.", "  It wraps long text.", "* A [[Home]] link stays as written.",
    "", "What to test: open the Inbox", "- [ ] Check phone width", "Fixed: a plain line", "```",
    "```review", "changed:", "- Second block", "```",
  ].join("\n");
  assert.deepEqual(taskReview(text), {
    ...none,
    changed: ["The inbox shows a summary. It wraps long text.", "A [[Home]] link stays as written."],
    test: ["open the Inbox", "Check phone width", "Fixed: a plain line"],
  }, "labels in any case, continuation lines, checkboxes dropped, the first block counts");
  assert.deepEqual(taskReview("```review\n- Before any label\nto test:\n- One\n```"), { ...none, test: ["One"] }, "lines before a label are left out");
  assert.equal(taskReview("````markdown\n```review\nchanged:\n- Example\n```\n````"), null, "an example inside another fence doesn't count");
});

test("review summary: where to find it, the screenshot and what was tried, before or after the other lists, never among the test items", async () => {
  const { taskReview } = await import("../src/vault.js");
  const parts = {
    where: ["where: Settings, the Look tab", "Settings, the Look tab"], screenshot: ["Screenshot:\n- ![[a.png]]\n- ![[b.png]]", "![[a.png]]", "![[b.png]]"],
    tried: ["tried:\n- A second button: too crowded.", "A second button: too crowded."], changed: ["changed:\n- One", "One"], test: ["test:\n- Two", "Two"],
    commit: ["Commit: a1b2c3d", "a1b2c3d"], result: ["test results:\n- 12 pass", "12 pass"], decision: ["decision: Accepted by Ann", "Accepted by Ann"],
  };
  const names = Object.keys(parts), want = Object.fromEntries(names.map((n) => [n, parts[n].slice(1)]));
  for (const order of [names, [...names].reverse(), ["decision", "test", "result", "where", "changed", "commit", "screenshot", "tried"]])
    assert.deepEqual(taskReview("```review\n" + order.map((n) => parts[n][0]).join("\n") + "\n```"), want, order.join());
  assert.deepEqual(taskReview("```review\nwhere:\nscreenshot: not applicable\n```").screenshot, ["not applicable"]);
});

test("a review's screenshot is a picture in the vault, as an embed or a link; words and the web are not", async () => {
  const { reviewPictures } = await import("../src/vault.js");
  for (const [item, want] of [
    ["![[Shots/C 1.png]]", "Shots/C 1.png"], ["[[C 1.png|the page]]", "C 1.png"], ["The page: ![[a.webp|300]] in dark", "a.webp"],
    ["![the page](Shots/C%201.png)", "Shots/C 1.png"], ["[the page](<Shots/C 1.png>)", "Shots/C 1.png"], ['![x](a.png "A title")', "a.png"],
    ["not applicable", null], ["[[Home]]", null], ["![x](https://example.com/a.png)", null], ["![x](//example.com/a.png)", null], ["![x](data:image/png;base64,AA)", null], ["", null],
    ["![x](a%20(1).png)", "a (1).png"], ["[[Home]]: ![[a.png]]", "a.png"], ["[x](https://example.com/p.png) [[a.png]]", "a.png"],
  ]) assert.deepEqual(reviewPictures(item).map((p) => p.path), want ? [want] : [], item);
  const line = "Light ![[a.png]] and dark [b](b.png)";
  assert.deepEqual(reviewPictures(line).map((p) => line.slice(p.start, p.end)), ["![[a.png]]", "[b](b.png)"]);
});

test("local-only links: links from outside a _local_only folder into one are found, in every form; within one they're fine", async () => {
  const { localOnlyRoot, localOnlyLinks, findMarkdownLinks, LinkIndex } = await import("../src/vault.js");
  assert.equal(localOnlyRoot("_local_only/Draft.md"), "_local_only/");
  assert.equal(localOnlyRoot("Team/_Local_Only/Sub/Plan.md"), "team/_local_only/", "any depth, any case");
  assert.equal(localOnlyRoot("Notes/_local_only.md"), null, "a note named like it isn't a folder");
  assert.equal(localOnlyRoot("Notes/A.md"), null);
  assert.deepEqual(findMarkdownLinks("[a](x.md) ![b](<y z.png> \"t\") `[c](no.md)`").map((l) => l.href), ["x.md", "y z.png"]);
  const idx = new LinkIndex(["_local_only/Draft.md", "_local_only/pic.png", "Team/_local_only/Plan.md", "Notes/A.md", "Notes/B.md"]);
  const resolve = (t, from) => idx.resolve(t, from);
  const text = [
    "[[Draft]] and ![[pic.png]] and [[B]] and [ok](B.md)",
    "[up](../_local_only/Draft.md) [top](/_local_only/Gone%20one.md) [[_local_only/Missing]]",
    "`[[Draft]]` and [web](https://example.com/_local_only/x.md)",
    "```", "[[Plan]]", "```",
  ].join("\n");
  assert.deepEqual(localOnlyLinks(text, "Notes/A.md", resolve).map((l) => [l.raw, l.target, l.embed, l.line]), [
    ["[[Draft]]", "_local_only/Draft.md", false, 1],
    ["![[pic.png]]", "_local_only/pic.png", true, 1],
    ["[[_local_only/Missing]]", "_local_only/Missing", false, 2],
    ["[up](../_local_only/Draft.md)", "_local_only/Draft.md", false, 2],
    ["[top](/_local_only/Gone%20one.md)", "_local_only/Gone one.md", false, 2],
  ], "wikilinks, embeds, relative, from the top, encoded and missing; not in code, not web addresses, not shared notes");
  assert.deepEqual(localOnlyLinks("[[Draft]] [x](pic.png) [[B]]", "_local_only/Other.md", resolve), [], "within the same folder, and out to shared notes, is fine");
  assert.deepEqual(localOnlyLinks("[[Plan]]", "_local_only/Other.md", resolve).map((l) => l.target), ["Team/_local_only/Plan.md"], "into another _local_only folder isn't");
});


test("active work joins the current sprint and keeps completed history", () => {
  const current = { name: "Sprint 2" };
  for (const sprint of [undefined, "[[Sprint 1]]", "[[Sprint 3]]"])
    assert.deepEqual(workSprintProps({ status: "In Progress", sprint }, { current }), [["sprint", "[[Sprint 2]]"]]);
  assert.deepEqual(workSprintProps({ status: "In Progress", sprint: "[[Sprint 2]]" }, { current }), []);
  for (const status of ["To Do", "Testing", "Done", "Waiting"])
    assert.deepEqual(workSprintProps({ status, sprint: "[[Sprint 1]]" }, { current }), []);
  assert.deepEqual(workSprintProps({ status: "In Progress", type: "Epic" }, { current }), []);
  assert.deepEqual(workSprintProps({ status: "In Progress" }), []);
  const off = taskSetup({ fields: { sprint: { on: false } } });
  assert.deepEqual(workSprintProps({ status: "In Progress" }, { setup: off, current }), []);
  const custom = taskSetup({ fields: { sprint: { on: true, prop: "iteration" }, status: { on: true, prop: "state" }, type: { on: true, prop: "kind" } } });
  assert.deepEqual(workSprintProps({ state: "In Progress", kind: "Story" }, { setup: custom, current }), [["iteration", "[[Sprint 2]]"]]);
});


test("review completion changes only the configured status for the current reviewer", () => {
  const note = { path: "Tasks/Review.md", props: { id: "X-1", status: "Testing", reviewer: "Ann Example", assignee: "Other", sprint: "[[Sprint 1]]" } };
  const original = structuredClone(note);
  assert.deepEqual(reviewDoneProps(note, null, { name: "Ann Example" }), [["status", "Done"]]);
  assert.deepEqual(note, original, "the review request does not mutate task properties");
  assert.equal(reviewDoneProps(note, null, { name: "Other" }), null, "an explicit reviewer wins over the assignee");
  for (const status of ["To Do", "In Progress", "Done", "Cancelled"])
    assert.equal(reviewDoneProps({ ...note, props: { ...note.props, status } }, null, { name: "Ann Example" }), null);
  assert.equal(reviewDoneProps({ ...note, props: { ...note.props, type: "Epic" } }, null, { name: "Ann Example" }), null);
  const setup = taskSetup({ fields: { status: { prop: "state", values: ["Open", "Verify", "Shipped"] }, reviewer: { prop: "checked_by" }, assignee: { prop: "assigned" } } });
  const custom = { path: "Tasks/Custom.md", props: { state: "Verify", assigned: "@ann" } };
  assert.deepEqual(reviewDoneProps(custom, setup, { login: "ann" }, ["Verify"]), [["state", "Shipped"]]);
});


test("successful completion uses the configured final status with a default", () => {
  assert.equal(finishedTaskStatus(), "Done");
  const setup = taskSetup({ fields: { status: { prop: "stage", values: ["Open", "Review", "Shipped"] } } });
  assert.equal(finishedTaskStatus(setup), "Shipped");
  assert.equal(isDoneStatus("shipped", setup), true);
  assert.equal(isDoneStatus("Cancelled", setup), true);
  assert.equal(isDoneStatus("Review", setup), false);
});

test("starting shared work assigns only an empty assignee, with custom fields and no sprint requirement", () => {
  const options = { person: "Ann Example" };
  assert.deepEqual(workAssigneeProps({ status: "In Progress", assignee: "" }, options), [["assignee", "Ann Example"]]);
  for (const assignee of ["Bo", "Ann Example (Agent)", ["Bo"]]) {
    assert.deepEqual(workAssigneeProps({ status: "In Progress", assignee }, options), []);
  }
  for (const status of ["To Do", "Testing", "Done", "Paused", "Waiting"]) {
    assert.deepEqual(workAssigneeProps({ status }, options), []);
  }
  assert.deepEqual(workAssigneeProps({ status: "In Progress", type: "Epic" }, options), []);
  assert.deepEqual(workAssigneeProps({ status: "In Progress" }), []);
  const setup = taskSetup({ fields: { status: { prop: "stage" }, assignee: { prop: "person" }, type: { prop: "kind" }, sprint: { on: false } } });
  assert.deepEqual(workAssigneeProps({ stage: "In Progress", person: [], kind: "Story" }, { setup, person: "@ann" }), [["person", "@ann"]]);
  assert.deepEqual(workAssigneeProps({ stage: "In Progress", person: "Bo" }, { setup, person: "@ann" }), []);
  assert.deepEqual(workAssigneeProps({ status: "In Progress" }, { ...options, setup: taskSetup({ fields: { assignee: { on: false } } }) }), []);
});

test("task IDs: found in text, listed newest first, and matched by number or by name words", () => {
  const found = (text) => [...text.matchAll(TASK_REF)].map((m) => m[2]);
  assert.deepEqual(found("C-1, (T-22) and C-4444."), ["C-1", "T-22", "C-4444"]);
  assert.deepEqual(found("UTF-8x a-C-4 C-5b C-6-x x/C-7 #C-8 c-9"), []);
  const tasks = taskIds([
    { path: "Tasks/Fix the build.md", props: { id: "C-9" } },
    { path: "Tasks/Link task IDs.md", props: { id: "C-88" } },
    { path: "Tasks/Pick a name.md", props: { id: "C-10" } },
    { path: "Tasks/No ID.md", props: {} },
    { path: "Tasks/Odd.md", props: { id: "draft" } },
  ]);
  assert.deepEqual(tasks.map((t) => t.id), ["C-88", "C-10", "C-9"]);
  assert.equal(tasks[0].name, "Link task IDs");
  assert.deepEqual(matchTaskRefs(tasks, "C-").map((t) => t.id), ["C-88", "C-10", "C-9"]);
  assert.deepEqual(matchTaskRefs(tasks, "C-1").map((t) => t.id), ["C-10"]);
  assert.deepEqual(matchTaskRefs(tasks, "C-link").map((t) => t.id), ["C-88"]);
  assert.deepEqual(matchTaskRefs(tasks, "C-pick-name").map((t) => t.id), ["C-10"]);
  assert.deepEqual(matchTaskRefs(tasks, "C-nothing"), []);
  assert.equal(matchTaskRefs(tasks, "UTF-8"), null);
  assert.equal(matchTaskRefs(tasks, "c-1"), null);
  assert.equal(matchTaskRefs(tasks, "C-", 2).length, 2);
});

test("task IDs in the file list: each task's ID by path, and an ID found by search whatever its case", () => {
  const byPath = taskIdsByPath(taskIds([
    { path: "Tasks/Fix the build.md", props: { id: "C-9" } },
    { path: "Tasks/No ID.md", props: {} },
  ]));
  assert.equal(byPath.get("Tasks/Fix the build.md"), "C-9");
  assert.equal(byPath.has("Tasks/No ID.md"), false);
  assert.equal(taskIdsByPath(null).size, 0);
  assert.equal(taskIdMatch("C-12", "c-12"), 2);
  assert.equal(taskIdMatch("C-12", " C-12 "), 2);
  assert.equal(taskIdMatch("C-12", "c-1"), 1);
  assert.equal(taskIdMatch("C-12", "c"), 1);
  assert.equal(taskIdMatch("C-12", "c-2"), 0);
  assert.equal(taskIdMatch("C-12", "12"), 0);
  assert.equal(taskIdMatch("C-12", ""), 0);
  assert.equal(taskIdMatch(undefined, "c-1"), 0);
});


test("combined task history remains prose for links and mentions but cannot block task readiness", async () => {
  const { findMentions, taskState } = await import("../src/vault.js");
  const text = '# A task\n```acceptance-criteria\n- [ ] Works.\n```\n```task-history\n- 2026-01-01: [[Guide]] @example-agent\n- [ ] Decide on an old approach.\n```\n';
  assert.equal(findWikilinks(text)[0].target, 'Guide');
  assert(findMentions(text).some(x => x.login === 'example-agent'));
  assert.equal(taskState(text).state, 'ready');
});


test("shared fence scanning keeps full-note positions and examples opaque", async () => {
  const { fencedBlocks, taskReview } = await import("../src/vault.js");
  const lines = ["---", "sample: |", "  ~~~assets", "  hidden", "  ~~~", "---",
    "````markdown", "```assets", "example", "```", "````", "~~~assets", "real", "~~~~", "```review", "changed:", "- Saved"];
  const source = lines.join("\r\n");
  assert.deepEqual(fencedBlocks(source).map(({ language, start, close, closed }) => ({ language, start, close, closed })), [
    { language: "markdown", start: 6, close: 10, closed: true },
    { language: "assets", start: 11, close: 13, closed: true },
    { language: "review", start: 14, close: 17, closed: false },
  ]);
  assert.deepEqual(blockContents(source, "assets"), ["real"]);
  assert.deepEqual(blockContents(source, "review"), []);
  assert.deepEqual(taskReview(source).changed, ["Saved"]);
  assert.equal(hasBlock(lines.slice(0, 11).join("\n"), "assets"), false);
  assert.deepEqual(fencedBlocks("```bad`info\n~~~assets\nreal\n~~~").map(b => b.language), ["assets"]);
  assert.deepEqual(blockContents("~~~assets extra\nignored\n~~~", "assets"), []);
});

test("texts that differ only in their line endings are the same text", async () => {
  const { sameText } = await import("../src/vault.js");
  assert.ok(sameText("a\r\nb\r\n", "a\nb\n"));
  assert.ok(sameText("a\rb", "a\nb"));
  assert.ok(!sameText("a\r\nb", "a\nb\n"));
  assert.ok(!sameText("a\n\nb", "a\r\nb"));
});

test("changing one property keeps every other one, however the values are written", async () => {
  const { setProps, withProps } = await import("../src/vault.js"), { yamlLoad } = await import("../vendor/vendor.js");
  const raws = [
    "id: T-1\ntags:\n  - one\n\n  - two\nstatus: To Do",
    "id: T-1\ntags:\n- one\n\n\n- two\n\nstatus: To Do\n",
    "id: T-1\ntags:\n\n  - one\n# between the items\n  - two\n# about the status\nstatus: To Do",
    "id: T-1\ntags: [\n  one,\n  two\n]\nstatus: To Do",
    "id: T-1\ntags: [one, # not a ] here\n  \"a ] b\", 'it''s ]', it's]\nstatus: To Do",
    "id: T-1\nmore: {\n  a: 1,\n\n  b: [2, 3]\n}\nstatus: To Do",
    "about: |\n  First.\n\n  status: not this one\n\n  Last.\nstatus: To Do\nid: T-1",
    "about: >-\n  First.\n\n    Deeper.\nstatus: To Do",
    "about: \"First\n\n  status: \\\"not this\\\"\"\nstatus: To Do",
    "about: 'It''s\n\n  two lines'\nstatus: To Do",
    "about: plain words\n  that go on\n\n  after a gap\nstatus: To Do",
    "\"status\": To Do\n'part of': x\n\"a \\\"b\\\"\": 1",
    "status : To Do\nid : T-1",
    "status:\ntags:\nid:",
    "  id: T-1\n  tags:\n    - one\n\n    - two\n  status: To Do",
    "# only a comment first\nid: T-1\n\nstatus: To Do # said so\nurl: http://example.com:80/a",
    "nested:\n  status: inner\n\n  id: inner\nstatus: To Do",
    "people:\n  - name: One\n\n    role: a\n  - name: Two\nstatus: To Do",
    "c++ (x): 1\n\"@odd\": 2\nstatus: To Do",
  ];
  for (const raw of raws) {
    const before = yamlLoad(raw), body = "\n---\n# Note\n\nstatus: in the text\n";
    for (const key of [...Object.keys(before), "status", "new one", "@new: odd"]) for (const value of ["Done", "", "a: b #c", ["[[A]]", "x"]]) {
      const text = setProps(`---\n${raw}${body}`, [[key, value]]);
      assert.ok(text.endsWith(body), raw);
      const now = text.slice(4, -body.length);
      assert.deepEqual(yamlLoad(now), { ...before, [key]: value }, `${key} in\n${raw}\ngave\n${now}`);
      assert.equal(setProps(text, [[key, value]]), text, "a second time changes nothing");
    }
    for (const key of Object.keys(before)) assert.equal(withProps(`---\n${raw}${body}`, [[key, "other"]], { keep: true }), `---\n${raw}${body}`, "keep finds it");
  }
  assert.equal(setProps("---\ntags:\n  - a\n\n  - b\n\n# Next\nstatus: To Do\n---\n", [["tags", ["c"]]]), '---\ntags: ["c"]\n\n# Next\nstatus: To Do\n---\n', "the gap and comment after it stay");
  assert.equal(setProps("---\nstatus:Done\n---\n", [["status", "To Do"]]), "---\nstatus: To Do\n---\n", "a missing space is mended");
});

test("a quote or bracket that was never closed doesn't take the next properties along", async () => {
  const { setProps } = await import("../src/vault.js"), { yamlLoad } = await import("../vendor/vendor.js");
  const set = (raw, key, value) => setProps(`---\n${raw}\n---\n`, [[key, value]]).slice(4, -5);
  const rest = 'id: T-1\npriority: High\narea: "Notes"\nassignee: ""';
  assert.equal(set(`status: "To Do\n${rest}`, "status", "Done"), `status: Done\n${rest}`);
  assert.equal(set(`status: 'To Do\n${rest}`, "status", "Done"), `status: Done\n${rest}`);
  assert.equal(set("tags: [a, b\nid: 1\nlinks: [x]]", "tags", ["a"]), 'tags: ["a"]\nid: 1\nlinks: [x]]');
  assert.equal(set("more: {a: 1\nid: 1\nlast: {b: 2}}", "more", "x"), "more: x\nid: 1\nlast: {b: 2}}");
  assert.equal(set("about: 'tis nice\nstatus: To Do\nnote: it's", "status", "Done"), "about: 'tis nice\nstatus: Done\nnote: it's");
  assert.equal(set(`id: 1\nstatus: "To Do`, "status", "Done"), "id: 1\nstatus: Done");
  // Comments stay, unless they are inside the old value.
  assert.equal(set("status: T\n\n  # note for b\nb: 1", "status", "Done"), "status: Done\n\n  # note for b\nb: 1");
  assert.equal(set("tags:\n  - a\n  # why b\n  - b\n  # after\nb: 1", "tags", ["c"]), 'tags: ["c"]\n  # after\nb: 1');
  const block = set("about: |\n  text\n  # a heading\nb: 1", "about", "x");
  assert.equal(block, "about: x\nb: 1");
  assert.deepEqual(yamlLoad(block), { about: "x", b: 1 });
  // Long lines and many lines stay quick.
  const start = performance.now();
  set(`a${" ".repeat(50000)}b\nstatus: To Do`, "status", "Done");
  set(`${"a: [\n".repeat(5000)}status: To Do`, "status", "Done");
  assert.ok(performance.now() - start < 2000);
});

test("a reviewer or rating written another way is found", async () => {
  const { withReviewer, withRating, taskSetup } = await import("../src/vault.js");
  const setup = taskSetup({ folder: "Tasks", fields: { reviewer: { on: true }, requested_by: { on: true } } });
  for (const line of ['"reviewer": Bob', "reviewer : Bob", 'reviewer: "Bob"']) {
    const text = `---\n${line}\nrequested_by: Ann\n---\n`;
    assert.equal(withReviewer(setup, text), text);
  }
  assert.match(withReviewer(setup, '---\nreviewer: ""\n"requested_by": Ann\n---\n'), /^reviewer: Ann$/m);
  for (const line of ["rating: 3", '"rating": 3', "rating : 3"]) assert.equal(withRating(`---\na: 1\n${line}\nb: 2\n---\nbody`, null), "---\na: 1\nb: 2\n---\nbody");
});

test("a new folder's name: what it can't be, and what is there already", () => {
  const paths = ["Home.md", "Ideas/One.md", "Ideas/Old/Deep/Two.md", "LICENSE"];
  assert.deepEqual(foldersOf(paths), ["Ideas", "Ideas/Old", "Ideas/Old/Deep"]);
  assert.deepEqual(foldersOf(["10/a.md", "9/a.md"]), ["9", "10"]);
  assert.equal(folderProblem("Plans", "", paths), null);
  assert.equal(folderProblem("Old", "", paths), null); // another one, elsewhere
  assert.equal(folderProblem("Plans", "Ideas/Old", new Map(paths.map((p) => [p, ""])).keys()), null);
  assert.match(folderProblem("ideas", "", paths), /The folder Ideas already exists/);
  assert.match(folderProblem("old", "Ideas", paths), /Ideas\/Old already exists/);
  assert.match(folderProblem("license", "", paths), /A file called LICENSE already exists/);
  assert.match(folderProblem("a/b", "", paths), /A folder name can't contain/);
  assert.match(folderProblem(".git", "", paths), /can't start with a dot/);
  assert.match(folderProblem("Plans.", "", paths), /can't end with a dot/);
  assert.match(folderProblem(" ", "", paths), /The folder name is empty/);
  assert.match(titleProblem("a/b"), /^A title can't contain/);
  for (const name of ["CON", "nul", "aux.txt", "Com1", "node_modules"]) assert.match(folderProblem(name, "", paths), /can't be called/);
  for (const name of ["Console", "Auxiliary", "com10", "null"]) assert.equal(folderProblem(name, "", paths), null);
  assert.match(folderProblem("Id\u200beas", "", paths), /invisible character/);
  assert.match(folderProblem("Cafe\u0301", "", ["Caf\u00e9/a.md"]), /already exists/);
  // Notes in _local_only stay on one device, so not in a vault on GitHub, at any depth.
  for (const [name, parent] of [["_local_only", ""], ["_Local_Only", "Ideas"], ["Old", "Ideas/_local_only"]]) {
    assert.match(folderProblem(name, parent, paths, { shared: true }), /stay on one device/);
    assert.equal(folderProblem(name, parent, paths), null);
  }
});

test("a folder that leads out of the vault isn't taken from shared settings", () => {
  for (const p of ["..", ".", "../x", "a/../b", "a/..", "./a", "a/./b", "..\\a"]) assert.equal(leadsOut(p), true, p);
  for (const p of ["", "Tasks", "v1..2.md", "..draft", "a.../b", ".hidden/a.md", undefined]) assert.equal(leadsOut(p), false, String(p));
  const setup = taskSetup({ folder: "/../../other/contents/Tasks/", fields: { sprint: { folder: "a/../../b" } } });
  assert.equal(setup.folder, "Tasks");
  assert.equal(setup.fields.find((f) => f.key === "sprint").folder, "Sprints");
  assert.deepEqual(setup.refused, ["../../other/contents/Tasks", "a/../../b"]);
  assert.equal("refused" in taskSetup({ folder: "Jobs" }), false);
  assert.match(taskSetupProblem({ ...taskSetup({}), folder: "../Tasks" }), /can't be a folder here/);
  assert.equal(taskSetupProblem(taskSetup({})), "");
  const r = parseMarker(JSON.stringify({ notes: "../../other/contents", template: "a/../b.md", folder: "..", inbox: "Notes/Inbox.md" }), "ann", "shared");
  assert.deepEqual([r.notes, r.template, r.folder, r.inbox], ["", "", "", "Notes/Inbox.md"]);
  assert.deepEqual([...r.refused].sort(), ["..", "../../other/contents", "a/../b.md"]);
  const plain = parseMarker('{"notes":"./Notes/","home":"./Home.md","inboxes":"/ ../x/"}', "ann", "shared");
  assert.deepEqual([plain.notes, plain.home, plain.inboxes], ["Notes", "Home.md", ""], "a . part changes nothing, so it's left out");
});

test("an agent works on a task in progress whose assignee names it, by the vault's own field names", async () => {
  const { agentWorks, taskSetup } = await import("../src/vault.js");
  assert.equal(agentWorks({ status: "In Progress", assignee: "Ada (Claude)" }), true);
  assert.equal(agentWorks({ status: "In Progress", assignee: "Ada" }), false);
  assert.equal(agentWorks({ status: "To Do", assignee: "Ada (Claude)" }), false);
  assert.equal(agentWorks({ status: "In Progress", assignee: "Ada (Claude)", type: "Epic" }), false);
  const own = taskSetup({ fields: { status: { prop: "stage", values: ["Open", "Doing", "Closed"] }, assignee: { prop: "worker" } } });
  assert.equal(agentWorks({ stage: "Doing", worker: "Ada (Claude)" }, own), true);
  assert.equal(agentWorks({ stage: "Open", worker: "Ada (Claude)" }, own), false);
});

test("a review's test result: missing only where there is a review block, and the decision fills its own empty line", async () => {
  const { lacksResult, emptyResult, withDecision, isFinishedStatus, taskSetup } = await import("../src/vault.js");
  const note = (...lines) => ["---", "id: X-1", "---", "", "```review", ...lines, "```", "", "decision:", ""].join("\n");
  assert.equal(lacksResult("# A task without the block\n"), false);
  assert.equal(lacksResult(note("changed:", "- One", "result:")), true);
  assert.equal(lacksResult(note("result: all pass")), false);
  assert.deepEqual([note("changed:"), note("result:"), note("Test results:", "- 12 pass"), "result:\n"].map(emptyResult), [false, true, false, false], "only an empty line of its own");
  const wrapped = note("changed:", "- The page shows what the", "  result: is now plain.", "test:", "- Look", "  decision: none");
  const start = performance.now(); lacksResult(note("a" + " ".repeat(80000)));
  assert(performance.now() - start < 500, "a made-up line can't hold the page up");
  assert.equal(lacksResult(wrapped), true, "a wrapped line is no label"); assert.equal(withDecision(wrapped, "Accepted"), wrapped);
  assert.equal(withDecision(note("result: pass", "decision:", "test:"), "Accepted by Ann"), note("result: pass", "decision: Accepted by Ann", "test:"));
  for (const kept of [note("result: pass"), note("decision: Not yet"), note("decision:", "- Not yet"), "# No block\n\ndecision:\n", "````md\n```review\ndecision:\n```\n````\n"])
    assert.equal(withDecision(kept, "Accepted by Ann"), kept);
  assert.equal(withDecision("```review\r\ndecision:\r\n```\r\n", "Yes\n```"), "```review\ndecision: Yes ```\n```\n");
  const own = taskSetup({ fields: { status: { values: ["Open", "Shipped"] } } });
  assert.deepEqual([isFinishedStatus("done"), isFinishedStatus("Cancelled"), isFinishedStatus("shipped", own), isFinishedStatus("Done", own)], [true, false, true, false]);
});
