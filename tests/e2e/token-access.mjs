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
  const el = await page.waitForSelector('::-p-text(' + text + ')');
  await el.click();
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
    const button = await page.$('[aria-label="Update token for alpha"]');
    if (width === 375) await button.tap();
    else {
      await button.focus();
      await page.keyboard.press('Enter');
    }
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
