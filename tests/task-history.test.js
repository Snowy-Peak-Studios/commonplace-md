import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.js";
import { taskHistoryChanges, historyValue, loadTaskHistory } from "../src/task-history.js";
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
    return { ok: true, status: 200, json: async () => String(url).includes('/contents/')
      ? { content: btoa('historical'), sha: 'blob' } : [] };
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
