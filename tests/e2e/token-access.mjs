import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8795/';
const OUT = process.argv[2];
if (!OUT) throw Error('Pass a screenshot directory');
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
  args: ['--no-first-run', '--no-default-browser-check']
});
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
const calls = [], errors = [];
let look = null; // for the look for vaults: what each token's list of repos answers
page.on('pageerror', e => errors.push(e.message));
await page.setRequestInterception(true);
page.on('request', async r => {
  if (new URL(r.url()).origin === new URL(BASE).origin) return r.continue();
  assert(r.url().startsWith('https://api.github.com/'), 'Unexpected external request');
  const token = r.headers().authorization;
  calls.push({ url: r.url(), method: r.method(), token });
  if (r.method() === 'OPTIONS') return r.respond({
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET, OPTIONS'
    }
  });
  const answer = (status, body) => r.respond({ status, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(body) });
  if (look && r.url().includes('/user/repos')) {
    const reply = look[token.replace('Bearer fixture-', '')] ?? [];
    if (reply === 'offline') return r.abort('internetdisconnected');
    if (reply === 502) return r.respond({ status: 502, headers: { 'access-control-allow-origin': '*' }, contentType: 'text/html', body: '<h1>Bad gateway</h1>' });
    if (reply === 'limit') return answer(403, { message: 'API rate limit exceeded for user ID 1.' });
    return typeof reply === 'number' ? answer(reply, { message: 'No' })
      : answer(200, reply.map(name => ({ name, owner: { login: 'delta' }, default_branch: 'main', pushed_at: '2026-01-01T00:00:00Z', permissions: { push: true } })));
  }
  if (look && r.url().endsWith('/graphql')) {
    const { variables } = JSON.parse(r.postData());
    if (Object.values(variables).includes('half')) return answer(401, { message: 'Bad credentials' });
    return answer(200, { data: Object.fromEntries(Object.entries(variables).filter(([k]) => k[0] === 'n')
      .map(([k, name]) => ['r' + k.slice(1), { object: { text: JSON.stringify({ label: 'Vault ' + name }) } }])) });
  }
  if (r.method() !== 'GET') return r.abort();
  const bad = token === 'Bearer fixture-bad-one' || token === 'Bearer fixture-bad-two';
  const body = bad ? { message: 'Bad credentials' }
    : r.url().endsWith('/user') ? { login: 'fixture-user' }
    : r.url().includes('/branches/') ? { commit: { sha: 'fixture' } }
    : { permissions: { push: true } };
  return r.respond({
    status: bad ? 401 : 200,
    headers: { 'access-control-allow-origin': '*' },
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
});
const click = async text => {
  await page.locator('::-p-text(' + text + ')').click(); // looks again if the page draws the button anew before the click
};
/** Taps a control, or presses Enter on it. Found again when the page draws it anew before the press reaches it. */
const use = async (selector, touch) => {
  for (let left = 5; ; left--) {
    const el = await page.waitForSelector(selector);
    try {
      if (touch) return await el.tap();
      if (await el.evaluate(e => { e.focus(); return document.activeElement === e; })) return await page.keyboard.press('Enter');
      throw Error("The control is detached, or can't take the focus");
    } catch (e) { if (!left || !/detached|not clickable/.test(e.message)) throw e; }
  }
};
const check = async () => {
  await click('Check access');
  await page.waitForFunction(() => document.querySelector('.checks')?.textContent.includes('on this device'));
};
const owners = {
  alpha: { token: 'fixture-bad-one', login: 'old-one' },
  beta: { token: 'fixture-bad-two', login: 'old-two' }
};
try {
  await page.goto(BASE + '#/settings?tab=github', { waitUntil: 'networkidle0' });
  await page.evaluate(owners => {
    localStorage.clear();
    const settings = {
      token: 'fixture-main', user: { login: 'fixture-user' }, tokens: owners,
      repos: [
        { id: 'a', label: 'Alpha', owner: 'Alpha', repo: 'notes', branch: 'main' },
        { id: 'b', label: 'Beta', owner: 'beta', repo: 'notes', branch: 'main' },
        { id: 'c', label: 'Gamma', owner: 'gamma', repo: 'notes', branch: 'main' },
        { id: 'local', label: 'Device notes', local: 'browser', owner: '', repo: '' }
      ]
    };
    for (const [k, v] of Object.entries(settings)) localStorage.setItem('commonplace:' + k, JSON.stringify(v));
  }, owners);
  await page.reload({ waitUntil: 'networkidle0' });
  await page.type('[aria-label="Main token"]', '-new');
  await click('Save token');
  await page.waitForFunction(() => document.body.textContent.includes('Saved owner tokens remain in use'));
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('commonplace:tokens'))), owners);
  const layouts = [
    ['desktop-light', 1280, 'light'], ['desktop-dark', 1280, 'dark'],
    ['phone-light', 375, 'light'], ['phone-dark', 375, 'dark']
  ];
  for (const [name, width, scheme] of layouts) {
    await page.setViewport({ width, height: 900, isMobile: width === 375, hasTouch: width === 375 });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    await check();
    const text = await page.$eval('.checks', e => e.textContent);
    for (const label of [
      'Main token: works', 'Saved token for alpha:', 'Saved token for beta:',
      'saved token for Alpha', 'main token', 'on this device; no GitHub token used'
    ]) assert(text.includes(label), label);
    for (const secret of ['fixture-main', 'fixture-bad-one', 'fixture-bad-two', 'fixture-repaired']) {
      assert(!text.includes(secret));
    }
    assert(!calls.some(c => c.url.includes('/repos//')));
    await page.evaluate(() => { document.querySelector('#main').scrollTop = 0; });
    await page.screenshot({ path: OUT + '/' + name + '.png', fullPage: true });
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'No horizontal overflow');
    await use('[aria-label="Update token for alpha"]', width === 375);
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'The token for that owner');
    assert.equal(await page.$eval('[aria-label="Owner"]', e => e.value), 'alpha');
  }
  await page.type('[aria-label="The token for that owner"]', 'fixture-repaired');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('commonplace:tokens')).alpha.token === 'fixture-repaired');
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('commonplace:tokens')).beta.token), 'fixture-bad-two');
  assert(calls.some(c => c.url.includes('/repos/Alpha/notes') && c.token === 'Bearer fixture-repaired'));
  assert(!calls.some(c => c.url.includes('/repos/Alpha/notes') && c.token?.startsWith('Bearer fixture-main')));
  assert(calls.every(c => ['GET', 'OPTIONS'].includes(c.method)));
  assert.deepEqual(errors, []);

  // Look for vaults goes on after a token GitHub refuses, and says which one it was.
  const labels = () => page.evaluate(() => JSON.parse(localStorage.getItem('commonplace:repos')).map(r => r.label));
  const lookFor = async (answers, { open = true, touch = false } = {}) => {
    look = answers;
    await page.evaluate(() => {
      const set = (k, v) => localStorage.setItem('commonplace:' + k, JSON.stringify(v));
      set('token', 'fixture-main'); set('repos', [{ id: 'a', label: 'Alpha', owner: 'Alpha', repo: 'notes', branch: 'main' }]);
      set('tokens', { alpha: { token: 'fixture-one', login: 'one' }, delta: { token: 'fixture-two', login: 'two' } });
      set('discovery', { at: Date.now() });
    });
    if (!open) await page.evaluate(() => localStorage.setItem('commonplace:discovery', '{}'));
    await page.goto(BASE + '#/settings?tab=vaults');
    await page.reload({ waitUntil: 'networkidle0' });
    if (open) await use('::-p-text(Look for vaults)', touch);
    calls.length = 0;
  };
  const said = async re => { await page.waitForFunction(s => new RegExp(s).test(document.querySelector('#toast')?.textContent ?? ''), { timeout: 10000 }, re.source); return page.$eval('#toast', e => e.textContent); };
  for (const [name, width, scheme] of layouts) {
    await page.setViewport({ width, height: 900, isMobile: width === 375, hasTouch: width === 375 });
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
    await lookFor({ main: [], one: 401, two: ['wiki'] }, { touch: width === 375 });
    const text = await said(/Found on GitHub: Vault wiki/);
    assert.match(text, /GitHub didn't accept the token for alpha\. Change it in Settings › GitHub/);
    assert(!text.includes('fixture-'));
    assert.deepEqual(await labels(), ['Alpha', 'Vault wiki']);
    await page.evaluate(() => Promise.allSettled(document.getAnimations().filter(a => a.effect.getComputedTiming().endTime !== Infinity).map(a => a.finished)));
    await page.screenshot({ path: OUT + '/look-' + name + '.png' });
    assert(await page.evaluate(() => { const b = document.querySelector('#toast').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }), 'the message fits');
  }
  await page.setViewport({ width: 1280, height: 900 });
  await lookFor({ main: 401, one: ['plans'], two: ['wiki'] });
  assert.match(await said(/Found on GitHub/), /Vault plans, Vault wiki.*didn't accept the main token/);
  await lookFor({ main: 401, one: 401, two: 403 });
  assert.match(await said(/Not every vault/), /GitHub didn't accept the main token, the token for alpha and the token for delta\. Change them/);
  assert.deepEqual(await labels(), ['Alpha']);
  await lookFor({ main: [], one: 502, two: ['wiki'] });
  assert.match(await said(/Vault wiki/), /With the token for alpha: GitHub has a fault right now \(502\)\. Try again later/);
  assert.deepEqual(await labels(), ['Alpha', 'Vault wiki'], 'a server error for one token stops no other');
  const lookedAt = () => page.evaluate(() => JSON.parse(localStorage.getItem('commonplace:discovery')));
  await lookFor({ main: [], one: 502, two: [] });
  assert.doesNotMatch(await said(/GitHub has a fault/), /No new vaults/);
  await lookFor({ main: [], one: 401, two: 502 });
  assert.match(await said(/Not every vault/), /didn't accept the token for alpha\. Change it.*With the token for delta: GitHub has a fault/);
  await lookFor({ main: [], one: 'limit', two: ['wiki'] });
  const limited = await said(/Vault wiki/);
  assert.match(limited, /With the token for alpha: GitHub says: API rate limit exceeded/); assert.doesNotMatch(limited, /Change it/);
  // A token that fails half way: its repos aren't taken as looked at.
  await lookFor({ main: [], one: ['half'], two: ['wiki'] });
  assert.match(await said(/Vault wiki/), /didn't accept the token for alpha/);
  assert.deepEqual(Object.keys((await lookedAt()).seen), ['delta/wiki']);
  await lookFor({ main: 'offline', one: ['plans'], two: ['wiki'] });
  assert.match(await said(/Can't reach GitHub/), /^Can't reach GitHub\. Check the connection\.$/);
  // The look when the app opens finds what it can and doesn't complain.
  await lookFor({ main: [], one: 401, two: ['wiki'] }, { open: false });
  assert.doesNotMatch(await said(/Vault wiki/), /accept/);
  look = null;
  // A token pasted anew: the next look doesn't wait for the hour to pass.
  await page.goto(BASE + '#/settings?tab=github');
  await page.evaluate(() => localStorage.setItem('commonplace:discovery', JSON.stringify({ at: Date.now(), removed: ['x/y'] })));
  await page.waitForSelector('[aria-label="Main token"]', { visible: true });
  await page.type('[aria-label="Main token"]', '-new');
  await click('Save token');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('commonplace:discovery')).at === 0);
  assert.deepEqual((await lookedAt()).removed, ['x/y']);
  await page.goto(BASE + '#/settings?tab=github');
  console.log('PASS look for vaults goes on after a refused token, names it, and stays quiet when the app opens');

  // With only local vaults, checking access makes no GitHub requests.
  await page.evaluate(() => {
    localStorage.removeItem('commonplace:token');
    localStorage.removeItem('commonplace:tokens');
    localStorage.setItem('commonplace:repos', JSON.stringify([
      { id: 'local', label: 'Device notes', local: 'browser', owner: '', repo: '' }
    ]));
  });
  await page.reload({ waitUntil: 'networkidle0' });
  const before = calls.length;
  await check();
  assert.equal(calls.length, before);
  console.log('PASS token labels, preserved overrides, keyboard/touch repair, exact owner replacement, no fallback/writes, local isolation and four layouts');
} catch (e) {
  await page.screenshot({ path: OUT + '/failure.png', fullPage: true });
  throw e;
} finally {
  await browser.close();
}
