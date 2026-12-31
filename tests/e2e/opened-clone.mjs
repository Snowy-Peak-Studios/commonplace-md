// A repo's clone opened with "Open a folder as a vault" uses the settings in its own .commonplace.json: with
// `"folder": "Wiki"` its tasks are in Tasks/, so their boxes are drawn and not left as code. A vault opened before
// the app did so is corrected when it opens, with its drafts and changed settings kept. A folder with no marker opens
// as it is. The folders are in the browser's own private file system; the folder picker is answered by the script.
//   node opened-clone.mjs <screenshot directory>
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:8765/';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const OUT = process.argv[2] || 'opened-clone-shots';
fs.mkdirSync(OUT, { recursive: true });

const fence = (name, body = '') => `\`\`\`${name}\n${body}\`\`\`\n`;
const task = (id, title, props = '') => `---\nid: ${id}\nstatus: To Do\n${props}---\n\n# ${id} ${title}\n\n`;
const MARKER = JSON.stringify({ label: 'Team vault', branch: 'main', folder: 'Wiki', home: 'Home.md', inbox: 'Notes/Inbox.md', notes: 'Notes',
  attachments: 'Attachments', vault: true, tasks: { folder: 'Tasks', fields: { status: { on: true }, part_of: { on: true }, blocked_by: { on: true } } } });
const NOTES = {
  'Wiki/Home.md': '# Home\n\nStart at [[Paint the boat]].\n\n![[Paint the boat]]\n',
  'Wiki/Notes/Inbox.md': '# Inbox\n',
  'Wiki/Tasks/Paint the boat.md': `${task('T-1', 'Paint the boat', 'blocked_by: ["[[Buy paint]]"]\n')}${fence('subtasks')}\n${fence('relations')}\n${fence('assets', 'Wiki/Home.md\n')}\n${fence('task-history', '- 2026-01-02: Picked the colour\n')}\nBack to [[Home]].\n\n![[dot.svg]]\n`,
  'Wiki/Tasks/Buy paint.md': task('T-2', 'Buy paint'),
  'Wiki/Tasks/Sand the hull.md': task('T-3', 'Sand the hull', 'part_of: "[[Paint the boat]]"\n'),
  'Wiki/Attachments/dot.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><circle cx="10" cy="10" r="9"/></svg>',
  'README.md': '# The repo\n',
};
const OLD = { local: 'folder', owner: '', repo: '', branch: '', folder: '', home: '', inbox: '', inboxes: '', notes: '', template: '', vault: false };

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
await page.setViewport({ width: 1280, height: 900 });
const errors = [], offsite = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { const url = r.url(); if (!url.startsWith(BASE) && !/^(data|blob):/.test(url)) offsite.push(url); });

/** Starts over: these folders ({ name: { path: text } }), and vaults opened in them before ([{ id, dir, ... }]), at `hash`. */
async function start(folders, vaults = [], { drafts = {}, hash = '' } = {}) {
  await page.goto(`${BASE}#/help`, { waitUntil: 'load' });
  await page.evaluate(async (folders, vaults, old, drafts, hash) => {
    const root = await navigator.storage.getDirectory();
    for await (const [name] of root.entries()) await root.removeEntry(name, { recursive: true });
    for (const [name, files] of Object.entries(folders)) {
      for (const [path, text] of Object.entries(files)) {
        let dir = await root.getDirectoryHandle(name, { create: true });
        const segs = path.split('/');
        for (const seg of segs.slice(0, -1)) dir = await dir.getDirectoryHandle(seg, { create: true });
        const w = await (await dir.getFileHandle(segs.at(-1), { create: true })).createWritable();
        await w.write(text);
        await w.close();
      }
    }
    const { keepFolder } = await import('./src/local.js');
    localStorage.clear();
    for (const v of vaults) await keepFolder(v.id, await root.getDirectoryHandle(v.dir));
    localStorage.setItem('commonplace:repos', JSON.stringify(vaults.map(({ dir, ...v }) => ({ ...old, label: v.id, ...v }))));
    for (const [key, value] of Object.entries(drafts)) localStorage.setItem(`commonplace:${key}`, JSON.stringify(value));
    history.replaceState(null, '', hash || '#/');
  }, folders, vaults, OLD, drafts, hash);
  await page.reload({ waitUntil: 'load' });
}
const heading = (text) => page.waitForFunction((t) => document.querySelector('.preview h1')?.textContent.includes(t), { timeout: 10000 }, text);
const repos = () => page.evaluate(() => JSON.parse(localStorage.getItem('commonplace:repos')));
const stored = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`commonplace:${k}`)), key);
const go = (hash) => page.evaluate((x) => { location.hash = x; }, hash);
const rawBlocks = () => page.$$eval('.preview .app-block', (els) => els.map((el) => el.dataset.block));
/** Opens a folder through Settings, as a person does. */
async function openFolder(dir) {
  await page.evaluate((d) => { window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(d); }, dir);
  const press = (text) => page.evaluate((t) => [...document.querySelectorAll('button')].filter((b) => b.textContent.trim() === t && b.offsetParent).at(-1).click(), text);
  await go('#/settings'); // with no vault yet, it's the first page
  await page.waitForFunction(() => {
    const add = document.querySelector('[data-choice=device]') ?? [...document.querySelectorAll('.settings-page button')].find((b) => b.textContent.trim() === 'Add a vault on this device');
    add?.click();
    return !!add;
  });
  await page.waitForSelector('input[name=local-mode][value=open]');
  await page.evaluate(() => document.querySelector('input[name=local-mode][value=open]').click());
  await press('Pick the folder');
  await page.waitForFunction((d) => [...document.querySelectorAll('.picked b')].some((b) => b.textContent === d), {}, dir);
  await press('Add vault');
}
async function boxesDrawn() {
  await page.waitForFunction(() => document.querySelector('.preview .subtasks')?.textContent.includes('Sand the hull'), { timeout: 10000 })
    .catch(async () => assert.fail(`the task's blocks are left as code: ${(await rawBlocks()).join(', ')}`));
  assert.deepEqual(await rawBlocks(), [], 'no block is left as code');
  const text = await page.$eval('.preview', (el) => el.textContent);
  for (const words of ['Buy paint', 'Picked the colour']) assert(text.includes(words), `the boxes show ${words}`);
  assert(await page.$('.preview .assets') && await page.$('.preview .task-history'), 'the assets and history boxes are there');
}
const only = process.env.ONLY;
const check = async (name, run) => {
  if (only && !name.includes(only)) return;
  await run();
  console.log(`PASS ${name}`);
};

try {
  await check('a clone opened from the disk draws its task boxes', async () => {
    await start({ clone: { ...NOTES, '.commonplace.json': MARKER } });
    await openFolder('clone');
    await heading('Home');
    await page.evaluate(() => [...document.querySelectorAll('.preview a')].find((a) => a.textContent === 'Paint the boat').click());
    await heading('Paint the boat');
    await boxesDrawn();
    for (const [name, width, scheme] of [['desktop-light', 1280, 'light'], ['desktop-dark', 1280, 'dark'], ['phone-light', 390, 'light'], ['phone-dark', 390, 'dark']]) {
      await page.setViewport({ width, height: 900 });
      await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: scheme }]);
      await new Promise((r) => setTimeout(r, 150));
      await page.screenshot({ path: `${OUT}/task-${name}.png` });
    }
    await page.setViewport({ width: 1280, height: 900 });
    await page.emulateMediaFeatures([]);
    const [r] = await repos();
    assert.deepEqual([r.label, r.folder, r.home, r.inbox, r.notes, r.attachments, r.vault], ['clone', 'Wiki', 'Home.md', 'Notes/Inbox.md', 'Notes', 'Attachments', true]);
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), '#/local-clone/Tasks/Paint the boat.md');
    await page.waitForFunction(() => document.querySelector('.preview img')?.naturalWidth > 0, { timeout: 5000 });
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('.preview a')].find((a) => a.textContent === 'Home').getAttribute('href')), '#/local-clone/Home.md');
  });

  await check('a folder with no marker opens as before', async () => {
    await start({ plain: NOTES, broken: { ...NOTES, '.commonplace.json': '{ not json' }, elsewhere: { 'Home.md': '# Here\n', '.commonplace.json': MARKER } });
    await openFolder('plain');
    await heading('The repo');
    await openFolder('broken');
    await page.waitForFunction(() => location.hash.startsWith('#/local-broken/'));
    await openFolder('elsewhere'); // its marker names a folder that isn't there
    await heading('Here');
    for (const r of await repos()) assert.deepEqual([r.folder, r.home, r.inbox, r.vault], ['', '', '', false], r.id);
  });

  await check('a vault opened before is corrected, with its drafts and settings', async () => {
    const draft = { id: 'd1', text: 'My unsaved words\n', sha: 'x', at: 5 };
    await start({ clone: { ...NOTES, '.commonplace.json': MARKER } }, [{ id: 'old', dir: 'clone', label: 'My clone', inbox: 'Wiki/Tasks/Buy paint.md' }], {
      hash: '#/old/Wiki/Tasks/Paint%20the%20boat.md',
      drafts: { 'draft:old:Wiki/Tasks/Paint the boat.md': draft, 'folds:old:Wiki/Home.md': ['Home'], recent: [{ repo: 'old', path: 'Wiki/Home.md' }, { repo: 'other', path: 'Wiki/Home.md' }] },
    });
    await heading('Paint the boat');
    await boxesDrawn();
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), '#/old/Tasks/Paint the boat.md');
    const [r] = await repos();
    assert.deepEqual([r.label, r.folder, r.home, r.inbox, r.notes, r.vault], ['My clone', 'Wiki', 'Home.md', 'Tasks/Buy paint.md', 'Notes', true]);
    assert.equal((await stored('draft:old:Tasks/Paint the boat.md')).text, draft.text);
    assert.equal(await stored('draft:old:Wiki/Tasks/Paint the boat.md'), null);
    assert.deepEqual(await stored('folds:old:Home.md'), ['Home']);
    assert.deepEqual((await stored('recent')).filter((x) => x.path.endsWith('Home.md')), [{ repo: 'old', path: 'Home.md' }, { repo: 'other', path: 'Wiki/Home.md' }]);
    assert(await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore them')), 'the draft is offered');
    await page.screenshot({ path: `${OUT}/corrected.png` });
    await go('#/old/Wiki/Home.md'); // an address kept from before
    await heading('Home');
    assert.equal(await page.evaluate(() => location.hash), '#/old/Home.md');
  });

  await check('two pages asked for while a vault is corrected open the last one', async () => {
    await start({ clone: { ...NOTES, '.commonplace.json': MARKER } }, [{ id: 'old', dir: 'clone' }], { hash: '#/help' });
    await page.evaluate(async () => {
      const own = FileSystemFileHandle.prototype.getFile; // the marker comes slowly
      FileSystemFileHandle.prototype.getFile = async function () { if (this.name === '.commonplace.json') await new Promise((r) => setTimeout(r, 600)); return own.call(this); };
      location.hash = '#/old/Wiki/Home.md';
      await new Promise((r) => setTimeout(r, 200));
      location.hash = '#/old/Wiki/Tasks/Paint%20the%20boat.md';
    });
    await heading('Paint the boat');
    await boxesDrawn();
    assert.equal(await page.evaluate(() => decodeURIComponent(location.hash)), '#/old/Tasks/Paint the boat.md');
  });

  await check('a vault another tab renamed first is corrected with its draft too', async () => {
    // Another vault comes first: Help shows its files, so the clone isn't opened yet.
    await start({ first: { 'Home.md': '# First\n' }, clone: { ...NOTES, '.commonplace.json': MARKER } }, [{ id: 'first', dir: 'first' }, { id: 'old', dir: 'clone' }], {
      hash: '#/help', drafts: { 'draft:old:Wiki/Tasks/Paint the boat.md': { id: 'd1', text: 'My unsaved words\n', sha: 'x', at: 5 } },
    });
    await page.waitForFunction(() => document.querySelector('#main h1'));
    const other = await browser.newPage();
    await other.goto(`${BASE}#/help`, { waitUntil: 'load' });
    await other.evaluate(() => {
      const list = JSON.parse(localStorage.getItem('commonplace:repos'));
      localStorage.setItem('commonplace:repos', JSON.stringify(list.map((r) => ({ ...r, label: `Renamed ${r.id}` }))));
    });
    await other.close();
    await page.bringToFront();
    await page.waitForFunction(() => document.body.textContent.includes('Renamed old'), { timeout: 5000 });
    await go('#/old/Wiki/Tasks/Paint%20the%20boat.md');
    await heading('Paint the boat');
    await boxesDrawn();
    const r = (await repos()).find((x) => x.id === 'old');
    assert.deepEqual([r.label, r.folder], ['Renamed old', 'Wiki']);
    assert(await page.evaluate(() => [...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Restore them')), 'the draft is offered');
  });

  await check('a vault with a draft outside the folder waits, and says why', async () => {
    await start({ clone: { ...NOTES, '.commonplace.json': MARKER } }, [{ id: 'old', dir: 'clone' }], {
      hash: '#/old/README.md', drafts: { 'draft:old:README.md': { id: 'd1', text: 'Kept\n', sha: 'x', at: 5 } },
    });
    await heading('The repo');
    await page.waitForFunction(() => document.body.textContent.includes('README.md is outside it'), { timeout: 5000 });
    assert.equal((await repos())[0].folder, '');
    assert.equal((await stored('draft:old:README.md')).text, 'Kept\n');
    await page.evaluate(() => localStorage.removeItem('commonplace:draft:old:README.md'));
    await page.evaluate(() => history.replaceState(null, '', '#/old/Wiki/Home.md'));
    await page.reload({ waitUntil: 'load' });
    await heading('Home');
    assert.equal((await repos())[0].folder, 'Wiki', 'once the draft is gone, it is corrected');
  });

  assert.deepEqual(offsite, []);
  assert.deepEqual(errors, []);
  console.log('PASS no network calls and no page errors');
} catch (e) {
  await page.screenshot({ path: `${OUT}/failure.png` }).catch(() => {});
  throw e;
} finally {
  await browser.close();
}
