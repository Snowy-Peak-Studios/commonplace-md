import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const SHA = /^[a-f0-9]{40}$/i;
const ZERO = '0'.repeat(40);
const FIELDS = new Set(['id', 'status', 'assignee', 'reviewer', 'title']);
const PROSE = new Set(['comments', 'description', 'acceptance-criteria', 'review', 'work-history']);
const fail = () => { throw new Error('Task chat configuration or snapshot is invalid.'); };
const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const clean = (s, n = 160) => String(s ?? '').normalize('NFKC').replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[<>@`*_\[\]\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);

// Deliberately a scalar subset, not a YAML parser. Unsupported notification fields fail closed.
export function parseNote(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const props = {};
  let body = text;
  if (lines[0] === '---') {
    const end = lines.indexOf('---', 1);
    if (end < 0) fail();
    let target = false;
    for (const line of lines.slice(1, end)) {
      if (/^\s*(#.*)?$/.test(line)) continue;
      if (/^[ \t]/.test(line)) { if (target) fail(); continue; }
      const m = /^([A-Za-z_][\w-]*):(?:[ \t]*(.*))?$/.exec(line);
      if (!m) { if (!target && /^- /.test(line)) continue; fail(); }
      target = FIELDS.has(m[1]);
      if (!target) continue;
      if (Object.hasOwn(props, m[1])) fail();
      let value = m[2] ?? '';
      if (value.startsWith('"')) {
        try { value = JSON.parse(value); } catch { fail(); }
        if (typeof value !== 'string') fail();
      } else if (value.startsWith("'")) {
        if (!/^'(?:[^']|'')*'$/.test(value)) fail();
        value = value.slice(1, -1).replace(/''/g, "'");
      } else {
        if (/^[!&*\[\]{},>|%@`?\-]|[:#]|[\t]/.test(value)) fail();
        if (/^(null|true|false|~)$/i.test(value)) fail();
      }
      props[m[1]] = value.trim();
    }
    body = lines.slice(end + 1).join('\n');
  }
  const title = props.title || /^#\s+(.+)$/m.exec(body)?.[1] || '';
  return { ...props, title, mentions: mentions(body) };
}

export function mentions(body) {
  let fence = null;
  const prose = [];
  for (const line of body.split('\n')) {
    const m = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (m) {
      if (!fence) fence = { char: m[1][0], length: m[1].length, prose: PROSE.has(m[2].trim()) };
      else if (m[1][0] === fence.char && m[1].length >= fence.length && !m[2].trim()) fence = null;
      continue;
    }
    if (!fence || fence.prose) prose.push(line);
  }
  const text = prose.join('\n').replace(/(`+)[\s\S]*?\1/g, '');
  const counts = new Map();
  for (const m of text.matchAll(/(?<![\w@/\\.+-])@([a-z0-9](?:[a-z0-9-]{0,38}))(?![\w@-])/gi)) {
    const login = m[1].toLowerCase();
    counts.set(login, (counts.get(login) || 0) + 1);
  }
  return counts;
}

function directory(s) {
  if (typeof s !== 'string' || /[\x00-\x1f\\]/.test(s) || s.startsWith('/') || s.split('/').some(p => p === '.' || p === '..')) fail();
  return s.replace(/\/+$/, '');
}

export function config(env) {
  const root = directory(env.CHAT_NOTES_ROOT || '');
  const tasks = directory(env.CHAT_TASK_FOLDER || 'Tasks');
  const repository = env.GITHUB_REPOSITORY || '';
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository) || !tasks) fail();
  const before = env.CHAT_BEFORE || '', after = env.CHAT_AFTER || '';
  if (!SHA.test(before) || !SHA.test(after) || after === ZERO) fail();
  return { root, tasks, repository, before, after, review: env.CHAT_REVIEW_STATUS || 'Testing' };
}

function tree(cwd, sha, root) {
  const entries = git(cwd, ['ls-tree', '-r', '-z', sha, '--', root ? root + '/' : '.']).split('\0').filter(Boolean);
  const map = new Map();
  for (const e of entries) {
    const m = /^(100644|100755) blob ([a-f0-9]{40})\t([\s\S]+)$/.exec(e);
    if (m && /\.md$/i.test(m[3]) && !m[3].split('/').some(p => p.startsWith('.') || p === '_local_only')) map.set(m[3], m[2]);
  }
  return map;
}

export function collect(cwd, cfg) {
  if (cfg.before === ZERO) return [];
  // Missing force-push baselines abort the whole run before any delivery.
  const old = tree(cwd, cfg.before, cfg.root), now = tree(cwd, cfg.after, cfg.root);
  const renamed = new Map();
  const changes = git(cwd, ['diff', '--name-status', '-z', '-M', cfg.before, cfg.after, '--']).split('\0');
  for (let i = 0; i < changes.length && changes[i];) {
    const kind = changes[i++], from = changes[i++];
    if (/^[RC]/.test(kind)) { const to = changes[i++]; if (kind[0] === 'R') renamed.set(to, from); }
  }
  const events = [];
  const prefix = [cfg.root, cfg.tasks].filter(Boolean).join('/') + '/';
  for (const [path, blob] of now) {
    const previousPath = renamed.get(path) || path;
    if (old.get(previousPath) === blob) continue;
    // Read objects, never the worktree: symlinks are excluded by ls-tree's mode.
    const next = parseNote(git(cwd, ['cat-file', 'blob', blob]));
    const prev = old.has(previousPath) ? parseNote(git(cwd, ['cat-file', 'blob', old.get(previousPath)])) : { mentions: new Map() };
    const url = `https://github.com/${cfg.repository.split('/').map(encodeURIComponent).join('/')}/blob/${cfg.after}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const add = (kind, recipient) => events.push({ kind, id: clean(next.id, 60), title: clean(next.title), recipient: clean(recipient, 100), url });
    if (path.startsWith(prefix)) {
      if (next.assignee && next.assignee !== prev.assignee) add('Assigned', next.assignee);
      if (next.status === cfg.review && prev.status !== cfg.review) add('To review', next.reviewer || next.assignee || 'Reviewer');
    }
    for (const [login, count] of next.mentions) if (count > (prev.mentions.get(login) || 0)) add('Mention', login);
  }
  if (events.length > 100) fail(); // Bound delivery; never truncate into a partial batch silently.
  return events;
}

export function payload(provider, event) {
  const text = `${event.kind}: ${event.id} ${event.title} — ${event.recipient}\n${event.url}`;
  if (provider === 'slack') return { text, mrkdwn: false, parse: 'none', unfurl_links: false, unfurl_media: false };
  if (provider === 'discord') return { content: text, allowed_mentions: { parse: [] }, flags: 4 };
  if (provider === 'teams') return { type: 'message', attachments: [{ contentType: 'application/vnd.microsoft.card.adaptive', contentUrl: null, content: { type: 'AdaptiveCard', version: '1.2', body: [{ type: 'TextBlock', text: `${event.kind}: ${event.id} ${event.title}`, wrap: true }, { type: 'TextBlock', text: event.recipient, wrap: true }], actions: [{ type: 'Action.OpenUrl', title: 'Open note', url: event.url }] } }] };
  fail();
}

export async function run(env = process.env, { cwd = process.cwd(), fetchFn = globalThis.fetch, log = console.log } = {}) {
  if (env.CHAT_ENABLED !== 'true' || !env.CHAT_WEBHOOK_URL) { log('Task chat skipped (disabled or missing secret).'); return 0; }
  try {
    if (!['slack', 'discord', 'teams'].includes(env.CHAT_PROVIDER)) fail();
    const target = new URL(env.CHAT_WEBHOOK_URL);
    if (target.protocol !== 'https:' || target.username || target.password || target.hash) fail();
    const events = collect(cwd, config(env));
    if (env.CHAT_DRY_RUN === 'true' || env.NODE_ENV === 'test') { log(`Task chat dry run: ${events.length} notification(s); nothing sent.`); return 0; }
    for (const event of events) {
      const response = await fetchFn(target, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload(env.CHAT_PROVIDER, event)) });
      if (!response.ok) throw new Error('Delivery failed');
      await response.body?.cancel();
    }
    log(`Task chat delivered ${events.length} notification(s).`);
    return 0;
  } catch { log('Task chat failed; check configuration, snapshot availability and provider setup. No delivery details are logged.'); return 1; }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await run();
