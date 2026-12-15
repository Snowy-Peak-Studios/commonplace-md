import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseNote, mentions, config, collect, payload, run } from '../example-vault/Automation/task-chat.mjs';

const note = (fields = '', body = '') => `---\nid: X-001\n${fields}\n---\n# Sample task\n${body}`;
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'task-chat-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  git(cwd, 'init', '-q'); git(cwd, 'config', 'user.name', 'Test'); git(cwd, 'config', 'user.email', 'test@example.invalid');
  const write = (path, text) => { mkdirSync(dirname(join(cwd, path)), { recursive: true }); writeFileSync(join(cwd, path), text); };
  const commit = () => { git(cwd, 'add', '-A'); git(cwd, 'commit', '-qm', 'Fixture', '--allow-empty'); return git(cwd, 'rev-parse', 'HEAD'); };
  write('Wiki/Tasks/One.md', note('status: To Do\nassignee: Ann', '@ann'));
  const before = commit();
  const env = { CHAT_ENABLED: 'true', CHAT_PROVIDER: 'slack', CHAT_WEBHOOK_URL: 'https://example.invalid/SECRET', CHAT_NOTES_ROOT: 'Wiki', GITHUB_REPOSITORY: 'example/notes', CHAT_BEFORE: before };
  return { cwd, write, commit, env, events: after => collect(cwd, config({ ...env, CHAT_AFTER: after })) };
}

test('assignment, review and added mention link exact pushed snapshot without body excerpts', t => {
  const f = fixture(t);
  f.write('Wiki/Tasks/One.md', note('status: Testing\nassignee: Bob\nreviewer: Reviewer', '@ann @bob private body'));
  const after = f.commit(), events = f.events(after);
  assert.deepEqual(events.map(e => [e.kind, e.recipient]), [['Assigned', 'Bob'], ['To review', 'Reviewer'], ['Mention', 'bob']]);
  assert.equal(events[0].url, `https://github.com/example/notes/blob/${after}/Wiki/Tasks/One.md`);
  assert.ok(!JSON.stringify(events).includes('private body'));
});
test('unchanged assignee, status and mentions do not renotify', t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('status: To Do\nassignee: Ann', '@ANN unrelated change'));
  assert.deepEqual(f.events(f.commit()), []);
});
test('new notes notify, deleted notes do not, and zero-before avoids initial flood', t => {
  const f = fixture(t); rmSync(join(f.cwd, 'Wiki/Tasks/One.md'));
  f.write('Wiki/Tasks/New.md', note('status: Testing\nassignee: Bob', '@bob'));
  const after = f.commit(); assert.equal(f.events(after).length, 3);
  assert.deepEqual(collect(f.cwd, config({ ...f.env, CHAT_BEFORE: '0'.repeat(40), CHAT_AFTER: after })), []);
});
test('renamed notes compare prior content, modified renames add only new mention', t => {
  const f = fixture(t); renameSync(join(f.cwd, 'Wiki/Tasks/One.md'), join(f.cwd, 'Wiki/Tasks/Renamed.md'));
  const after = f.commit(); assert.deepEqual(f.events(after), []);
  f.env.CHAT_BEFORE = after;
  renameSync(join(f.cwd, 'Wiki/Tasks/Renamed.md'), join(f.cwd, 'Wiki/Tasks/Again.md'));
  f.write('Wiki/Tasks/Again.md', note('status: To Do\nassignee: Ann', '@ann @bob'));
  const events = f.events(f.commit()); assert.deepEqual(events.map(e => e.recipient), ['bob']);
});
test('mentions elsewhere in notes root, hidden and local-only notes excluded', t => {
  const f = fixture(t); f.write('Wiki/Guide.md', '# Guide\n@bob'); f.write('Outside.md', '# Outside\n@carol');
  f.write('Wiki/_local_only/Secret.md', '@dave'); f.write('Wiki/.hidden.md', '@eve');
  assert.deepEqual(f.events(f.commit()).map(e => e.recipient), ['bob']);
});
test('git objects used instead of changed worktree contents', t => {
  const f = fixture(t); const after = f.commit(); f.write('Wiki/Tasks/One.md', note('assignee: Evil', '@evil'));
  assert.deepEqual(f.events(after), []);
});
test('strict notification scalars accept quotes, ignore unrelated structured fields', () => {
  const parsed = parseNote(note('title: "A: B # C"\nassignee: \'O\'\'Brien\'\ntags: [a, b]\nsettings:\n  nested: true\nlist:\n- one'));
  assert.equal(parsed.title, 'A: B # C'); assert.equal(parsed.assignee, "O'Brien");
});
test('unsupported/duplicate notification fields and malformed frontmatter fail closed', () => {
  for (const fields of ['assignee: [Ann, Bob]', 'assignee: &person Ann', 'assignee: *person', 'assignee: !tag Ann', 'assignee: |\n  Ann', 'assignee: Ann\nassignee: Bob', 'assignee: true', 'assignee: "bad', 'assignee: Ann # comment', 'assignee: Ann\n  continuation']) assert.throws(() => parseNote(note(fields)), /invalid/);
  assert.throws(() => parseNote('---\nid: X-001'), /invalid/);
});
test('mention parser excludes code, emails and paths, includes named prose blocks', () => {
  const body = ['@Ann email@example.com path/@path `@inline`', '```js', '@code', '```', '~~~', '@hidden', '~~~', '```comments', 'Hello @Bob', '```', '```description', '@Carol', '```'].join('\n');
  assert.deepEqual([...mentions(body).keys()], ['ann', 'bob', 'carol']);
});
test('provider payloads suppress rich text pings and previews', () => {
  const event = { kind: 'Mention', id: 'X-001', title: 'Title', recipient: 'ann', url: 'https://github.com/example/notes/blob/abc/Task.md' };
  const slack = payload('slack', event); assert.equal(slack.mrkdwn, false); assert.equal(slack.parse, 'none'); assert.equal(slack.unfurl_links, false);
  const discord = payload('discord', event); assert.deepEqual(discord.allowed_mentions, { parse: [] }); assert.equal(discord.flags, 4);
  const teams = payload('teams', event); assert.equal(teams.attachments[0].content.type, 'AdaptiveCard'); assert.equal(teams.attachments[0].content.actions[0].url, event.url);
  assert.throws(() => payload('other', event));
});
test('untrusted metadata sanitized and URL path encoded, no shell execution', t => {
  const f = fixture(t); f.write('Wiki/Tasks/$(touch nope) # @everyone.md', note('assignee: "<@everyone>\\n`whoami`"\ntitle: "<script> @here [link](https://bad.invalid)"'));
  const events = f.events(f.commit()); assert.equal(events.length, 1);
  assert.ok(!/[<>@`\[\]\n]/.test(events[0].title + events[0].recipient));
  assert.ok(events[0].url.includes('%23%20%40everyone.md'));
});
test('invalid SHA/path configuration and unavailable force-push baseline fail closed', t => {
  const f = fixture(t), after = f.commit();
  for (const extra of [{ CHAT_BEFORE: '--help' }, { CHAT_AFTER: '$(whoami)' }, { CHAT_NOTES_ROOT: '../x' }, { CHAT_TASK_FOLDER: 'C:\\bad' }]) assert.throws(() => config({ ...f.env, CHAT_AFTER: after, ...extra }));
  assert.throws(() => collect(f.cwd, config({ ...f.env, CHAT_AFTER: after, CHAT_BEFORE: 'a'.repeat(40) })));
});
test('disabled, missing secret, dry-run and test modes never call transport', async t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('assignee: Bob')); const after = f.commit();
  const fetchFn = () => { assert.fail('transport called'); };
  for (const extra of [{ CHAT_ENABLED: 'false' }, { CHAT_WEBHOOK_URL: '' }, { CHAT_DRY_RUN: 'true' }, { NODE_ENV: 'test' }]) assert.equal(await run({ ...f.env, CHAT_AFTER: after, ...extra }, { cwd: f.cwd, fetchFn, log: () => {} }), 0);
});
test('HTTPS only and failures redact secret, payload and provider response', async t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('assignee: Bob')); const after = f.commit();
  const logs = [], log = s => logs.push(s);
  for (const url of ['http://example.invalid/SECRET', 'https://user:pass@example.invalid/SECRET', 'not-url']) assert.equal(await run({ ...f.env, CHAT_AFTER: after, CHAT_WEBHOOK_URL: url }, { cwd: f.cwd, fetchFn: () => assert.fail('transport called'), log }), 1);
  assert.equal(await run({ ...f.env, CHAT_AFTER: after }, { cwd: f.cwd, fetchFn: async () => { throw new Error('SECRET private provider response'); }, log }), 1);
  assert.equal(await run({ ...f.env, CHAT_AFTER: after }, { cwd: f.cwd, fetchFn: async () => ({ ok: false, status: 429 }), log }), 1);
  assert.ok(!logs.join('').includes('SECRET')); assert.ok(!logs.join('').includes('Bob')); assert.ok(!logs.join('').includes('private provider response'));
});
test('transport refuses redirects, has deadline and sends only bounded payload', async t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('assignee: Bob')); const after = f.commit(); let count = 0;
  assert.equal(await run({ ...f.env, CHAT_AFTER: after }, { cwd: f.cwd, log: () => {}, fetchFn: async (target, options) => {
    count++; assert.equal(target.protocol, 'https:'); assert.equal(options.redirect, 'error'); assert.ok(options.signal instanceof AbortSignal); assert.equal(options.method, 'POST'); assert.equal(JSON.parse(options.body).mrkdwn, false); return { ok: true };
  } }), 0); assert.equal(count, 1);
});
test('malformed changed note aborts batch before any send', async t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('assignee: Bob')); f.write('Wiki/Tasks/Z.md', note('assignee: [Ann]'));
  assert.equal(await run({ ...f.env, CHAT_AFTER: f.commit() }, { cwd: f.cwd, fetchFn: () => assert.fail('partial delivery'), log: () => {} }), 1);
});

test('new mention occurrence in comments notifies an already-mentioned person', t => {
  const f = fixture(t); f.write('Wiki/Tasks/One.md', note('status: To Do\nassignee: Ann', '@ann\n```comments\nNew comment for @ann\n```'));
  assert.deepEqual(f.events(f.commit()).map(e => e.recipient), ['ann']);
});
