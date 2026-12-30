import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = Number(process.env.PORT || 8797);
const OUT = process.argv[2] || 'suggestion-shots';
fs.mkdirSync(OUT, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/markdown' };
const server = http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/dev\//, '/');
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.join(ROOT, rel);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((ok) => server.listen(PORT, '127.0.0.1', ok));
const BASE = `http://127.0.0.1:${PORT}/`;

// Enter opens the link below: this browser reaches no other computer, so the check sees the address and the form is never opened.
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] });
const page = await browser.newPage();
await page.setBypassServiceWorker(true);
const errors = [], offsite = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('request', (r) => { const url = r.url(); if (!url.startsWith(BASE) && !/^(data|blob):/.test(url)) offsite.push(url); });

const visible = () => page.$eval('.suggestion-box', e => getComputedStyle(e).display !== 'none');
try {
  await page.goto(BASE, {waitUntil:'networkidle0'});
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  assert.equal(await visible(),false,'hidden during first-run setup');
  await page.click('.welcome [data-choice=github]');
  await page.waitForFunction(()=>document.activeElement?.type==='password');
  assert.equal(await visible(),false,'setup token field remains unobstructed');
  await page.evaluate(async () => {
    localStorage.clear();
    const {LocalSource} = await import('./src/local.js');
    const repo={id:'suggestions',label:'Example',local:'browser',owner:'',repo:'',branch:'',folder:'',home:'Home.md',inbox:'',inboxes:'',notes:'',template:'',vault:false};
    await new LocalSource().create(repo,{seed:[{path:'Home.md',bytes:new TextEncoder().encode('# A place for ideas\n\n'+('A paragraph about a fictional project.\n\n'.repeat(30))+'[Last link](#/help)\n')}]});
    localStorage.setItem('commonplace:repos',JSON.stringify([repo]));
  });
  await page.goto(BASE+'#/suggestions/Home.md',{waitUntil:'networkidle0'});
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForSelector('.note-body');
  for(const [width,scheme] of [[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark'],[320,'light']]) {
    await page.setViewport({width,height:720});
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
    if(width<861) await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);
    assert(await visible(),'suggestion box visible');
    const r=await page.$eval('.suggestion-box',e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,height:r.height};});
    assert(r.left>=0 && r.right<=width && r.bottom<=720 && r.height>=44,'inside viewport and touch-sized');
    assert(r.right>width-30 && r.bottom>690,'bottom right');
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no sideways scroll');
    await page.evaluate(()=>document.activeElement?.blur());
    await page.keyboard.press('Tab');
    let reached=false;
    for(let i=0;i<100;i++) {if(await page.$eval('.suggestion-box',e=>e===document.activeElement)){reached=true;break;}await page.keyboard.press('Tab');}
    assert(reached,'keyboard reaches suggestion link');
    assert(await page.$eval('.suggestion-box',e=>getComputedStyle(e).outlineStyle!=='none'),'visible keyboard focus');
    await page.$eval('#main',e=>e.scrollTop=e.scrollHeight);
    const clearance=await page.evaluate(()=>{const a=document.querySelector('.note-body a:last-of-type').getBoundingClientRect();const b=document.querySelector('.suggestion-box').getBoundingClientRect();return a.bottom<=b.top;});
    assert(clearance,'last note link can scroll clear of card');
    await page.screenshot({path:OUT+'/suggestion-'+width+'-'+scheme+'.png'});
  }
  assert.deepEqual(await page.$eval('.suggestion-box',e=>({href:e.href,target:e.target,rel:e.rel})),{href:'https://forms.gle/g1jpgpvoDM7g3xpC6',target:'_blank',rel:'noopener noreferrer'});
  assert.equal(offsite.length,0,'no provider or other external requests on render');
  const cdp=await page.createCDPSession();await cdp.send('Page.enable');
  const opened=new Promise(ok=>cdp.once('Page.windowOpen',ok));
  const popup=new Promise(ok=>browser.once('targetcreated',ok));
  await page.keyboard.press('Enter');
  const event=await opened;
  assert.equal(event.url,'https://forms.gle/g1jpgpvoDM7g3xpC6','Enter opens exact plain form URL with no note data');
  const target=await popup;const other=await target.page();await other.close();await cdp.detach();
  await page.emulateMediaType('print');assert.equal(await visible(),false,'hidden in print');await page.emulateMediaType('screen');
  await page.$eval('#toast',e=>e.classList.add('show'));assert.equal(await visible(),false,'hidden for save/status message');await page.$eval('#toast',e=>e.classList.remove('show'));
  await page.setViewport({width:1280,height:720});
  await page.$eval('#more',e=>e.open=true);await page.click('#export-note-btn');await page.waitForSelector('dialog[open]');assert.equal(await visible(),false,'hidden behind export dialog');
  assert.deepEqual(errors,[],'no page errors');
  console.log('PASS suggestion link: desktop/phone light/dark, keyboard/new tab, viewport/tail clearance, print/dialog/toast and no automatic sharing');
} catch(e) {console.log((await page.$eval('body',e=>e.innerText)).slice(0,2000));await page.screenshot({path:OUT+'/failure.png'});throw e;} finally {await browser.close();await new Promise(ok=>server.close(ok));}
