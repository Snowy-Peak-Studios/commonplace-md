// Fictional fixtures only: intercept every remote request and reject writes.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE = process.env.BASE || "http://127.0.0.1:8783/", OUT = process.argv[2];
if (!OUT) throw Error("Give a screenshot directory.");
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true });
const hash = text => createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json = (data, status = 200) => ({ status, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(data) });
const note = (stage = "To Do", body = "# Task", extra = "") => `---\nid: X-1\nstage: ${stage}\nassignee: Example Worker\ncustom: ${extra || 'one'}\n---\n${body}\n\n\`\`\`task-history\n\`\`\`\n`;
async function fixture({ empty = false, fail = false, noBlock = false, other = false } = {}) {
  const context = await browser.createBrowserContext(), page = await context.newPage();
  await page.setBypassServiceWorker(true);
  const docs = {
    ".commonplace.json": JSON.stringify({ tasks: { folder: "Tasks", fields: { status: { prop: "stage", values: ["To Do", "In Progress", "Done"] } } } }),
    "Home.md": other ? '# Home\n\n```task-history\ntask: X-1\n```\n' : '# Home\n',
    "Tasks/History.md": noBlock ? note().replace('```task-history\n```\n', '') : note("In Progress", "# New body", '"<img src=x onerror=alert(1)>"'),
  };
  const errors = [], writes = [], requests = [];
  let broken = fail;
  const commit = n => ({ sha: `c${n}`, parents: [{ sha: `p${n}` }], commit: { author: { name: "Example Writer" }, committer: { date: "2026-01-02T10:00:00Z" } } });
  page.on('pageerror', e => errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request', async r => {
    try {
      const u = new URL(r.url());
      if (u.origin === new URL(BASE).origin || ['data:', 'blob:'].includes(u.protocol)) return r.continue();
      if (u.origin !== 'https://api.github.com') { errors.push('Unexpected remote origin'); return r.abort(); }
      if (r.method() === 'OPTIONS') return r.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization,Content-Type,Accept,X-GitHub-Api-Version' } });
      requests.push({ path: u.pathname, query: Object.fromEntries(u.searchParams), auth: r.headers().authorization, method: r.method() });
      if (u.pathname === '/graphql') {
        const b = JSON.parse(r.postData()), repository = {};
        if (b.query.includes('defaultBranchRef')) return r.respond(json({ data: { repository: { defaultBranchRef: { name: 'main' }, object: { text: docs['.commonplace.json'], oid: hash(docs['.commonplace.json']) } } } }));
        for (const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)) {
          const text = Object.values(docs).find(t => hash(t) === m[2]); repository[m[1]] = text == null ? null : { text };
        }
        return r.respond(json({ data: { repository } }));
      }
      if (r.method() !== 'GET') { writes.push(r.url()); return r.respond(json({}, 403)); }
      if (u.pathname === '/user') return r.respond(json({ login: 'example-user' }));
      if (u.pathname === '/user/repos') return r.respond(json([]));
      if (/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname)) return r.respond(json({ permissions: { push: false } }));
      if (u.pathname.endsWith('/commits')) {
        if (broken) return r.respond(json({ message: 'Fixture rate limit' }, 403));
        return r.respond(json(empty ? [] : u.searchParams.get('page') === '2' ? [commit(11)] : Array.from({ length: 10 }, (_, i) => commit(i + 1))));
      }
      if (u.pathname.includes('/commits/')) return r.respond({ status: 200, contentType: 'text/plain', headers: { 'Access-Control-Allow-Origin': '*' }, body: 'pinned-head' });
      if (u.pathname.includes('/git/trees/')) return r.respond(json({ tree: Object.entries(docs).map(([path, text]) => ({ path: 'Wiki/' + path, type: 'blob', sha: hash(text), size: Buffer.byteLength(text) })), truncated: false }));
      if (u.pathname.includes('/contents/')) {
        const path = decodeURIComponent(u.pathname.split('/contents/')[1]).replace(/^Wiki\//, ''), ref = u.searchParams.get('ref');
        const text = /^c\d+$/.test(ref) ? docs['Tasks/History.md'] : /^p\d+$/.test(ref) ? note() : docs[path];
        return r.respond(text == null ? json({}, 404) : json({ content: Buffer.from(text).toString('base64'), sha: hash(text) }));
      }
      return r.respond(json({}, 404));
    } catch (e) { errors.push(e.message); if (!r.isInterceptResolutionHandled()) await r.abort(); }
  });
  await page.goto(BASE, { waitUntil: 'networkidle0' });
  await page.evaluate(({ other }) => {
    localStorage.clear();
    const repo = { id: 'hist', label: 'History fixture', owner: 'other-owner', repo: 'example-notes', branch: 'feature/tasks', folder: 'Wiki', home: 'Home.md', inbox: 'Home.md', notes: 'Tasks', vault: false };
    localStorage.setItem('commonplace:repos', JSON.stringify([repo]));
    localStorage.setItem('commonplace:token', JSON.stringify('main-fixture'));
    localStorage.setItem('commonplace:tokens', JSON.stringify({ 'other-owner': { token: 'owner-fixture', login: 'example-user' } }));
    localStorage.setItem('commonplace:user', JSON.stringify({ login: 'example-user' }));
    localStorage.setItem('commonplace:discovery', JSON.stringify({ at: Date.now() }));
    history.replaceState(null, '', other ? '#/hist/Home.md' : '#/hist/Tasks/History.md');
  }, { other });
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.note-body');
  return { page, context, requests, errors, writes, repair: () => { broken = false; } };
}
const finish = async f => { assert.deepEqual(f.errors, []); assert.deepEqual(f.writes, []); await f.context.close(); };
try {
  let f = await fixture();
  await f.page.waitForFunction(() => document.querySelectorAll('.task-history-list li').length === 30).catch(async e => { console.log(await f.page.$eval('.note-body', x => x.innerText)); console.log(JSON.stringify(f.requests.slice(-12))); console.log(f.errors); throw e; });
  assert.match(await f.page.$eval('.task-history', e => e.innerText), /Example Writer/);
  assert.match(await f.page.$eval('.task-history', e => e.innerText), /stage: To Do → In Progress/);
  assert.equal(await f.page.$$eval('.task-history img', es => es.length), 0);
  assert.equal(await f.page.$$eval('.task-history time[datetime]', es => es.length), 30);
  await f.page.click('.task-history > .btn');
  await f.page.waitForFunction(() => document.querySelectorAll('.task-history-list li').length === 33);
  assert(await f.page.$eval('.task-history > .btn', e => e.hidden));
  for (const scheme of ['light', 'dark']) {
    await f.page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    for (const [name, width, height] of [['desktop', 1280, 900], ['phone', 390, 844]]) {
      await f.page.setViewport({ width, height });
      if (width < 600 && await f.page.$eval('body', e => e.classList.contains('side-open'))) await f.page.click('#side-close');
      if (width < 600) await f.page.waitForFunction(() => document.querySelector('#side').getBoundingClientRect().right <= 1);
      await f.page.waitForFunction(() => document.querySelectorAll('.task-history-list li').length === 33 && !document.querySelector('.task-history').textContent.includes('Loading task history'));
      await f.page.evaluate(() => { for (const e of document.querySelectorAll('*')) if (e.scrollTop) e.scrollTop = 0; });
      await f.page.screenshot({ path: `${OUT}/${name}-${scheme}.png`, fullPage: true });
      assert(await f.page.$eval('.task-history', e => e.getBoundingClientRect().right <= innerWidth));
    }
  }
  const calls = f.requests.filter(r => r.path.endsWith('/commits'));
  assert(calls.some(r => r.query.page === '2'));
  for (const r of calls) { assert.equal(r.query.path, 'Wiki/Tasks/History.md'); assert.equal(r.query.sha, 'pinned-head'); assert.equal(r.auth, 'Bearer owner-fixture'); }
  console.log('PASS read-only history, custom fields, one body row, paging, pinned branch/folder, owner token, escaped values and four layouts');
  await finish(f);
  f = await fixture({ fail: true });
  await f.page.waitForFunction(() => document.querySelector('.task-history')?.textContent.includes('History unavailable'));
  f.repair(); await f.page.click('.task-history > .btn');
  await f.page.waitForFunction(() => document.querySelectorAll('.task-history-list li').length === 30);
  console.log('PASS failed history stays visible and retry succeeds'); await finish(f);
  f = await fixture({ empty: true, other: true });
  await f.page.waitForFunction(() => document.querySelector('.task-history')?.textContent.includes('No field or text changes'));
  assert.match(await f.page.$eval('.task-history .st-of', e => e.textContent), /X-1/);
  console.log('PASS another task block and empty history'); await finish(f);
  f = await fixture({ noBlock: true });
  assert.equal(await f.page.$$('.task-history').then(a => a.length), 0);
  assert.equal(f.requests.filter(r => r.path.endsWith('/commits')).length, 0);
  console.log('PASS no block makes no history request');
  await f.page.evaluate(async text => {
    const { LocalSource } = await import(new URL('src/local.js', location.href));
    const repo = { id: 'local-history', label: 'Local history fixture', local: 'browser', owner: '', repo: '', branch: '', folder: '', home: 'Tasks/Local.md', notes: 'Tasks', vault: false };
    await new LocalSource().create(repo, { seed: [{ path: 'Tasks/Local.md', bytes: new TextEncoder().encode(text) }] });
    localStorage.removeItem('commonplace:token'); localStorage.removeItem('commonplace:tokens'); localStorage.removeItem('commonplace:user');
    localStorage.setItem('commonplace:repos', JSON.stringify([repo]));
    history.replaceState(null, '', '#/local-history/Tasks/Local.md');
  }, note());
  f.requests.length = 0;
  await f.page.reload({ waitUntil: 'networkidle0' });
  await f.page.waitForFunction(() => document.querySelector('.task-history')?.textContent.includes('local vaults have no GitHub commits'));
  assert.equal(f.requests.length, 0);
  console.log('PASS local vault explains unavailable history with no token and no remote calls');
  await finish(f);
} finally { await browser.close(); }
