import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.js";
import { taskHistoryChanges, historyValue, loadTaskHistory, storedTaskHistory, mergeTaskHistory, hasOwnTaskHistory, lastHandoff, handoffText, lastEntry, agentSign, agoText } from "../src/task-history.js";
import { createMarkdown, renderNote } from "../src/markdown.js";

const note = (yaml, body = "# A task\n") => `---\n${yaml}\n---\n${body}`;
test("history compares typed custom fields, additions and removals, and folds body edits", () => {
  const rows = taskHistoryChanges(note('status: To Do\nassignee: Old\ncustom: [one, two]\nremoved: yes'),
    note('status: In Progress\nassignee: New\ncustom: [one, three]\nadded: 0', '# New title\nMore text\n'));
  assert.deepEqual(rows.map(r => r.field), ['added', 'assignee', 'custom', 'removed', 'status', null]);
  assert.deepEqual(rows.find(r => r.field === 'custom'), { field: 'custom', before: ['one', 'two'], after: ['one', 'three'] });
  assert.equal(historyValue(rows[0].before), '(not set)');
  assert.equal(historyValue(rows[0].after), '0');
  assert.equal(historyValue(null), 'null');
  assert.equal(historyValue(''), '(empty)');
  assert.equal(historyValue('<script>'), '<script>');
});
test("format-only YAML and line endings do not produce changes; invalid YAML fails visibly", () => {
  assert.deepEqual(taskHistoryChanges(note('meta: {b: 2, a: 1}\ndate: 2026-01-01').replaceAll('\n', '\r\n'),
    note('date: 2026-01-01\nmeta: {a: 1, b: 2}')), []);
  assert.throws(() => taskHistoryChanges(note('bad: ['), note('status: Done')));
  assert.throws(() => taskHistoryChanges(note('- list'), null), /invalid properties/);
  assert.equal(taskHistoryChanges(null, note('id: X-1')).filter(r => r.field === null).length, 1);
});
test("history API pins branch and path, escapes paths, and uses the owner's token without mirror writes", async () => {
  const original = globalThis.fetch, requests = [];
  globalThis.fetch = async (url, opts) => {
    requests.push({ url: String(url), opts });
    return Response.json(String(url).includes('/contents/') ? { content: btoa('historical'), sha: 'blob' } : []);
  };
  try {
    const gh = new GitHub('main-token', { 'other-owner': 'owner-token' });
    const repo = { owner: 'other-owner', repo: 'notes', branch: 'feature/tasks' };
    await gh.fileCommits(repo, 'Wiki/Tasks/A & B.md', { ref: 'pinned-head', page: 2, perPage: 10 });
    assert.deepEqual(Object.fromEntries(new URL(requests[0].url).searchParams), { sha: 'pinned-head', path: 'Wiki/Tasks/A & B.md', per_page: '10', page: '2' });
    assert.equal((await gh.readTextAt(repo, 'Wiki/Tasks/A & B.md', 'parent-sha')).text, 'historical');
    assert.match(requests[1].url, /A%20%26%20B.md\?ref=parent-sha$/);
    for (const r of requests) { assert.equal(r.opts.method, 'GET'); assert.equal(r.opts.headers.Authorization, 'Bearer owner-token'); }
    assert.equal(repo.branch, 'feature/tasks');
  } finally { globalThis.fetch = original; }
});
test("loader compares actual parents across filtered gaps, pages ten commits and stops stale work", async () => {
  const reads = [], commit = { sha: 'new', parents: [{ sha: 'actual-parent' }], commit: { author: { name: 'Author' }, committer: { date: '2026-01-01T12:00:00Z' } } };
  const github = {
    fileCommits: async (r, p, opts) => { assert.equal(opts.ref, 'pinned'); assert.equal(opts.page, 2); return Array(10).fill(commit); },
    readTextAt: async (r, p, sha) => { reads.push(sha); return { text: note(`status: ${sha === 'new' ? 'Done' : 'To Do'}`) }; },
  };
  const result = await loadTaskHistory(github, { owner: 'example', repo: 'notes' }, 'Tasks/A.md', { ref: 'pinned', page: 2 });
  assert.equal(result.more, true); assert.equal(result.rows.length, 10); assert.deepEqual(reads, ['actual-parent', 'new']);
  assert.equal(result.rows[0].before, 'To Do'); assert.equal(result.rows[0].after, 'Done');
  assert.equal(result.rows[0].who, 'Author'); assert.match(result.rows[0].url, /example\/notes\/commit\/new$/);
  await assert.rejects(loadTaskHistory(github, {}, 'Tasks/A.md', { ref: 'pinned', page: 2, current: () => false }), /view changed/);
  assert.equal(reads.length, 2);
});
test("loader handles creations and deletions but never turns failed reads into an empty history", async () => {
  const github = { fileCommits: async () => [{ sha: 'new', parents: [{ sha: 'missing' }] }], readTextAt: async (r, p, sha) => {
    if (sha === 'missing') throw Object.assign(Error('Missing'), { status: 404 });
    return { text: note('status: To Do') };
  } };
  assert.equal((await loadTaskHistory(github, {}, 'A')).rows[0].before, undefined);
  github.readTextAt = async () => { throw Object.assign(Error('Rate limited'), { status: 403 }); };
  await assert.rejects(loadTaskHistory(github, {}, 'A'), /Rate limited/);
  github.fileCommits = async () => [];
  assert.deepEqual(await loadTaskHistory(github, {}, 'A'), { rows: [], more: false });
});
test("task-history renders only an explicit escaped block, including another task", () => {
  const md = createMarkdown();
  assert.match(renderNote(md, '```task-history\ntask: X-1\n```', {}).html, /data-block="task-history" data-task="X-1"/);
  assert.doesNotMatch(renderNote(md, '# Plain task', {}).html, /task-history/);
});

test("cancelled history stops before snapshots and deletion reports removed values", async () => {
  assert.deepEqual(taskHistoryChanges(note('status: To Do'), null).map(r => r.field), ['status', null]);
  let live = true, reads = 0;
  const github = { fileCommits: async () => { live = false; return [{ sha: 'a', parents: [] }]; }, readTextAt: async () => { reads++; return { text: '' }; } };
  await assert.rejects(loadTaskHistory(github, {}, 'A', { current: () => live }), /History view changed/);
  assert.equal(reads, 0);
});


test("one timeline merges work notes, dated commit links, legacy sources and remote fields", () => {
  const url = "https://github.com/example/notes/commit/abcdef0123456789";
  const text = note(`id: X-1\ncommits:\n  - '[abcdef0](${url}) Saved change'`,
    `# A task\n\n\`\`\`task-history\n- 2026-01-03T10:00:00Z \u00b7 [abcdef0](${url}) Saved change\n- 2026-01-02: New work.\n\n    Kept **Markdown** and a second paragraph.\n\`\`\`\n\n\`\`\`work-history\n2026-01-01: Old work.\nUndated continuation.\n\`\`\`\n`);
  const stored = storedTaskHistory(text);
  assert.equal(stored.length, 3);
  assert.equal(stored[0].kind, "commit");
  assert.equal(stored[0].date, "2026-01-03T10:00:00Z");
  assert.match(stored[1].markdown, /Kept \*\*Markdown\*\*/);
  assert.match(stored[2].markdown, /Undated continuation/);
  const rows = mergeTaskHistory(stored, [{ date: "2026-01-02T12:00:00Z", sha: "field", field: "status", before: "To Do", after: "Done" }]);
  assert.deepEqual(rows.map(x => x.date), ["2026-01-03T10:00:00Z", "2026-01-02T12:00:00Z", "2026-01-02", "2026-01-01"]);
});
test("unknown dates and unstructured old prose survive; another-task options are not work notes", () => {
  const text = '# A\n```task-history\ntask: X-2\n```\n```work-history\nAn older note without a date.\n\nMore prose.\n```\n';
  const rows = storedTaskHistory(text);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, "");
  assert.match(rows[0].markdown, /More prose/);
  assert.equal(mergeTaskHistory(rows, [{ date: '2026-01-01', sha: 'a', field: null }])[1], rows[0]);
});
test("malformed current properties keep the source work entries visible", () => {
  const text = note('id: X-1\nbroken: [', '# A\n```task-history\n- 2026-01-02: New work.\n```\n```work-history\n2026-01-01: Old work.\n```\n');
  assert.deepEqual(storedTaskHistory(text).map(row => [row.kind, row.markdown]), [
    ['work', '2026-01-02: New work.'], ['work', '2026-01-01: Old work.'],
  ]);
});
test("duplicate remote pages and saved commit links are shown once without hiding different field rows", () => {
  const stored = [{ kind: 'commit', url: 'https://github.com/example/notes/commit/abcdef0', date: '', markdown: 'old' },
    { kind: 'commit', url: 'https://github.com/example/notes/commit/abcdef0', date: '', markdown: 'copy' }];
  const changes = [{ date: '2026-01-01', sha: 'abcdef0', field: 'status' }, { date: '2026-01-01', sha: 'abcdef0', field: null }];
  assert.equal(mergeTaskHistory(stored, [...changes, ...changes]).length, 3);
});
test("a property named body and a text edit in the same commit remain distinct", () => {
  const changes = [{ sha: 'same', field: 'body', before: 'old', after: 'new' }, { sha: 'same', field: null }];
  assert.deepEqual(mergeTaskHistory([], [...changes, ...changes]), changes);
});


test("nested code stays in a multiline saved work entry", () => {
  const text = '````task-history\n- 2026-01-01: Probe\n\n```text\ntask: X-1\n- code, not another entry\n```\n\n- 2026-01-02: Finished.\n````\n';
  const rows = storedTaskHistory(text);
  assert.equal(rows.length, 2);
  assert.match(rows[1].markdown, /```text\ntask: X-1\n- code, not another entry\n```/);
  assert.equal(hasOwnTaskHistory(text), true);
  assert.doesNotMatch(renderNote(createMarkdown(), text, {}).html, /data-task=/);
});

test("indented work continuations render their formatting and links", () => {
  const text = '```task-history\n- 2026-01-02: New work.\n\n    Kept **Markdown** and a [link](https://example.com).\n```\n';
  const [row] = storedTaskHistory(text);
  const html = createMarkdown().render(row.markdown);
  assert.match(html, /Kept <strong>Markdown<\/strong> and a <a href="https:\/\/example\.com">link<\/a>/);
  assert.doesNotMatch(html, /<pre>/);
});

test("legacy work history preserves task and sprint prose", () => {
  const text = '```task-history\n```\n```work-history\n2026-03-04: tracked item\ntask: an ordinary legacy line\n- sprint: another work entry\n```\n';
  assert.deepEqual(storedTaskHistory(text).map(row => row.markdown), [
    '2026-03-04: tracked item\ntask: an ordinary legacy line', 'sprint: another work entry',
  ]);
});


test("history examples inside code are not records or a task's own history block", () => {
  const example = '~~~~markdown\n```task-history\n- 2026-01-01: Only example.\n```\n~~~~\n';
  assert.deepEqual(storedTaskHistory(example), []);
  assert.equal(hasOwnTaskHistory(example), false);
  const reference = '```task-history\ntask: X-2\n```\n';
  assert.equal(hasOwnTaskHistory(reference), false);
  assert.equal(hasOwnTaskHistory(reference + '```task-history\n- 2026-01-02: Real work.\n```\n'), true);
  assert.equal(storedTaskHistory(example + '~~~work-history\n2026-01-03: Real old work.\n~~~\n').length, 1);
  const yamlExample = note('id: X-1\nexample: |\n  ```task-history\n  - 2026-01-01: Only example.\n  ```', '# A');
  assert.equal(hasOwnTaskHistory(yamlExample), false);
  assert.deepEqual(storedTaskHistory(yamlExample), []);
});

test("the last handoff is found in both history formats, by date and then by place", () => {
  const old = "# A\n```work-history\n- Opened it.\n- **Handoff** (2026-05-02, Your name (Claude) → the next agent)\n  - Done: the first one.\n  - Next: make a token ([how](How.md)),\n    then paste it.\n  - Open: none.\n  - Checks: none to run.\n```\n";
  const a = lastHandoff(old);
  assert.equal(a.about, "(2026-05-02, Your name (Claude) → the next agent)");
  assert.deepEqual(a.parts.map((p) => p.name), ["Done", "Next", "Open", "Checks"]);
  assert.equal(a.parts[1].markdown, "make a token ([how](How.md)),\nthen paste it.");
  assert.equal(a.later, false);
  const now = "# A\n```task-history\n- 2026-01-02: **Handoff**, stopped. (Ada)\n  - **Done:** one.\n  - **Next (Ada):** two.\n- 2026-01-01: **Handoff**\n  - Next: the old step.\n- 2026-01-03T10:00:00Z · [abcdef0](https://github.com/example/notes/commit/abcdef0123456789) handoff\n```\n";
  const b = lastHandoff(now);
  assert.equal(b.about, "2026-01-02 · stopped. (Ada)");
  assert.deepEqual(b.parts, [{ name: "Done", who: "", markdown: "one." }, { name: "Next", who: "(Ada)", markdown: "two." }]);
  assert.equal(b.later, false, "a commit link isn't a work note");
  assert.equal(lastHandoff(now.replace("\n```\n", "\n- 2026-01-02: Picked up again after the Handoff.\n```\n")).later, true);
  const sameDay = lastHandoff("```task-history\n- 2026-01-02 08:51 UTC: **Handoff** (one)\n  - Next: first.\n- 2026-01-02 10:00: **Handoff** (two)\n\t- Next: second.\n```\n");
  assert.equal(sameDay.parts[0].markdown, "second.");
  assert.equal(sameDay.about, "2026-01-02 · (two)");
});

test("no handoff: an ordinary entry, a code example, a comment, another task's history", () => {
  assert.equal(lastHandoff("```task-history\n- 2026-01-01: Wrote about the **Handoff** box.\n```\n"), null);
  assert.equal(lastHandoff("~~~markdown\n```work-history\n- **Handoff**\n  - Next: x\n```\n~~~\n"), null);
  assert.equal(lastHandoff("```comments\n- **Handoff**\n  - Next: x\n```\n"), null);
  assert.equal(lastHandoff("```task-history\ntask: X-2\n```\n"), null);
  assert.equal(lastHandoff(""), null);
});

const history = (...entries) => `\`\`\`task-history\n${entries.join("\n")}\n\`\`\`\n`;
const nextOf = (...entries) => lastHandoff(history(...entries)).parts[0].markdown;
const laterOf = (...entries) => lastHandoff(history(...entries)).later;

test("the newest handoff: by its time, and by its place when the dates don't say", () => {
  const at = (when, next) => `- ${when}**Handoff**\n  - Next: ${next}.`;
  assert.equal(nextOf(at("2026-01-02T09:00:00Z: ", "one"), at("2026-01-02T17:00:00Z: ", "two")), "two.");
  assert.equal(nextOf(at("2026-01-02T17:00:00Z: ", "two"), at("2026-01-02T09:00:00Z: ", "one")), "two.", "newest first");
  assert.equal(nextOf(at("2026-01-02 09:00 UTC: ", "one"), at("2026-01-02T17:00:00Z: ", "two")), "two.");
  assert.equal(nextOf(at("2026-01-02T10:00:00+03:00: ", "one"), at("2026-01-02T08:00:00Z: ", "two")), "two.");
  assert.equal(nextOf(at("2026-01-01: ", "one"), at("", "two")), "two.", "without a date, the last one written");
  assert.equal(nextOf("- **Handoff** waiting for the 2026-12-31 release\n  - Next: one.", at("2026-01-02: ", "two")), "two.");
});

test("a history made to be slow is read at once", () => {
  const gap = " ".repeat(20000), start = performance.now();
  lastHandoff(history("- **Handoff**\n  - Next: one.", `- 2026-01-02 10:00${gap}**2026-01-02 10:00${gap}x`, `- 2026-01-02${gap}x`, `- **Handoff${gap}**${gap}`));
  assert.ok(performance.now() - start < 1000);
});

test("work notes after the handoff are noticed, earlier ones aren't", () => {
  const handoff = "- 2026-01-02T12:00:00Z: **Handoff**\n  - Next: one.";
  assert.equal(laterOf("- 2026-01-02T08:00:00Z: Started.", handoff), false);
  assert.equal(laterOf(handoff, "- 2026-01-02T17:00:00Z: Resumed."), true);
  assert.equal(laterOf("- 2026-01-02T17:00:00Z: Resumed.", handoff), true, "newest first");
  assert.equal(laterOf(handoff, "- 2026-01-02T08:00:00Z: Started."), false, "newest first");
  assert.equal(laterOf("- 2026-01-01: Started.", "- **Handoff**\n  - Next: one."), false);
  assert.equal(laterOf("- **Handoff** (2026-05-02, Ada)\n  - Next: one.", "- Picked it up again."), true);
  assert.equal(laterOf("- **Handoff** (2026-05-02, Ada)\n  - Next: one.", "- 2026-05-02: Picked up again."), true);
});

test("a handoff written a little differently is read too", () => {
  assert.equal(nextOf("- 2026-01-02: **Handoff**\n    - Done: a.\n    - Next: b.\n      More.", ""), "a.");
  assert.equal(lastHandoff(history("- 2026-01-02: **Handoff**\n    - Done: a.\n    - Next: b.\n      More.")).parts[1].markdown, "b.\nMore.");
  for (const head of ["- **Handoff.** Stopped.", "- 2026-01-02 \u2014 **Handoff:** Stopped.", "- **2026-01-02 \u2014 Handoff:** Stopped."]) {
    assert.match(lastHandoff(history(head)).about, /Stopped\.$/, head);
  }
  assert.equal(lastHandoff(history("- **2026-01-02 \u2014 Handoff:** Stopped.")).about, "2026-01-02 \u00b7 Stopped.");
});

test("a handoff is copied with its next step, questions and checks, or whole when it has no such parts", () => {
  const of = { name: "T-3 Phone", path: "Tasks/Phone.md" };
  const part = (name, text, who = "") => ({ name, who, text });
  assert.equal(handoffText({ about: "(2026-05-02)", parts: [part("Done", "one."), part("Checks", "none."), part("Next", "two.\n", "(Ada)"), part("Open", " ")] }, of),
    'Continue the task "T-3 Phone" (Tasks/Phone.md). Read it from the top first.\nIts last handoff: (2026-05-02)\n\nNext (Ada): two.\nChecks: none.\n');
  const free = lastHandoff("```work-history\n- **Handoff**: stopped here.\n\n  Go on with the second file.\n```\n");
  assert.deepEqual([free.about, free.parts, free.markdown], ["stopped here.", [], "Go on with the second file."]);
  assert.match(handoffText({ about: free.about, parts: [], text: free.markdown }, of), /stopped here\.\n\nGo on with the second file\.\n$/);
});

test("the newest history entry gives its date and its first line as plain words", () => {
  assert.equal(lastEntry("# A\n"), null);
  assert.deepEqual(lastEntry(history("- 2026-01-02T17:00:00+01:00: [abcdef0](https://github.com/example/notes/commit/abcdef0123456789) Claimed", "- 2026-01-01: Made.")),
    { day: "2026-01-02", at: Date.parse("2026-01-02T16:00:00Z"), step: "Claimed" });
  assert.deepEqual(lastEntry(history("- 2026-01-01: Made.", "- 2026-01-02: **Built** [the page](Page.md) for [[Home|the home]] <!-- x -->\n  More.")), { day: "2026-01-02", at: null, step: "Built the page for the home" });
  assert.deepEqual(lastEntry(history("- Started.")), { day: null, at: null, step: "Started." });
  assert.equal(lastEntry(history("- " + "a".repeat(500))).step.length, 140);
});

test("an agent is quiet after three hours; with only a day known, after that day", () => {
  const now = Date.parse("2026-01-02T12:00:00Z"), hours = (n) => new Date(now - n * 3600000);
  assert.equal(agentSign(null, hours(2.9), now).quiet, false);
  assert.equal(agentSign(null, hours(3.1), now).quiet, true);
  assert.equal(agentSign({ day: "2026-01-02", at: hours(1).getTime(), step: "x" }, hours(5), now).quiet, false, "the later one counts");
  assert.equal(agentSign({ day: "2026-01-02", at: null, step: "x" }, null, now).quiet, false);
  assert.equal(agentSign({ day: "2025-12-30", at: null, step: "x" }, null, now).quiet, true);
  assert.equal(agentSign({ day: null, at: null, step: "x" }, null, now).quiet, false, "no date, no mark");
  assert.deepEqual([0, 12, 300, 72 * 60].map((min) => agoText(now - min * 60000, now)), ["just now", "12 min ago", "5 h ago", "3 days ago"]);
});

test("the newest entry is found in a history written either way, and an entry without a date keeps the one before it", () => {
  const step = (...lines) => lastEntry(history(...lines));
  assert.deepEqual(step("- 2026-01-02T17:00:00Z: Third", "- 2026-01-02: Second", "- 2026-01-02T09:00:00Z: First"), { day: "2026-01-02", at: Date.parse("2026-01-02T17:00:00Z"), step: "Third" });
  assert.deepEqual(step("- 2026-01-01: First", "- 2026-01-02: Second", "- Work time: 7 minutes."), { day: "2026-01-02", at: null, step: "Work time: 7 minutes." });
  assert.equal(step("- 2026-01-02: Second", "- And more.", "- 2026-01-01: First").step, "Second");
  assert.equal(step("- 2026-01-01: x < 3 and y > 2").step, "x < 3 and y > 2");
  const start = performance.now();
  lastEntry(history("task:" + " ".repeat(80000) + "\n x"));
  assert(performance.now() - start < 500, "a made-up history can't hold the page up");
});
