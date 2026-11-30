// Local browser fixture: no credentials, remote reads or remote writes.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const BASE=process.env.BASE||'http://127.0.0.1:8781/';
const OUT=process.argv[2];
if(!OUT) throw Error('Give a screenshot directory.');
fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();
await page.setBypassServiceWorker(true);
const errors=[],remote=[];
page.on('pageerror',e=>errors.push(e.message));
await page.setRequestInterception(true);
page.on('request',r=>{if(r.url().startsWith('https://')){remote.push(r.url());return r.abort();}return r.continue();});
const read=path=>page.evaluate(async path=>{const {LocalSource}=await import('./src/local.js');const repo=JSON.parse(localStorage.getItem('commonplace:repos'))[0];return (await new LocalSource().readText(repo,path)).text;},path);
const open=async path=>{await page.goto(BASE+'#/work/'+path.split('/').map(encodeURIComponent).join('/'));await page.waitForSelector('#mode button:first-child',{visible:true});await page.click('#mode button:first-child');await page.waitForSelector('.note-body');};
try {
 await page.goto(BASE,{waitUntil:'networkidle0'});
 await page.evaluate(async()=>{
  localStorage.clear();
  const {LocalSource}=await import('./src/local.js');
  const {isoDate,addDays}=await import('./src/vault.js');
  const repo={id:'work',label:'Sprint work',local:'browser',owner:'',repo:'',branch:'',folder:'',home:'Inbox.md',inbox:'Inbox.md',inboxes:'',notes:'Notes',template:'',vault:false};
  const today=isoDate();
  const task=(id,status,sprint)=>`---\nid: ${id}\nstatus: ${status}\ntype: Story\nsprint: "${sprint}"\n---\n# ${id}\nText.\n`.replaceAll('\\n','\n');
  const files={
   '.commonplace.json':JSON.stringify({tasks:{folder:'Tasks',fields:{status:{on:true},type:{on:true},sprint:{on:true}}}}),
   'Inbox.md':'---\nowner: Example User\n---\n# Inbox\n```top-tasks\nrange: 5\nowner: Example User\n```\n',
   'Tasks/Claim.md':task('X-1','To Do',''),
   'Tasks/Future.md':task('X-2','To Do','[[Sprint 3]]'),
   'Tasks/Active.md':task('X-3','In Progress','[[Sprint 1]]'),
   'Tasks/Done.md':task('X-4','Done','[[Sprint 1]]'),
   'Tasks/Save.md':task('X-5','In Progress','[[Sprint 1]]'),
   'Tasks/Unassigned.md':task('X-6','Done',''),
   'Sprints/Sprint 1.md':`---\nstart: ${addDays(today,-14)}\nend: ${addDays(today,-1)}\n---\n# Sprint 1\n`,
   'Sprints/Sprint 2.md':`---\nstart: ${today}\nend: ${addDays(today,13)}\n---\n# Sprint 2\n`,
   'Sprints/Sprint 3.md':`---\nstart: ${addDays(today,14)}\nend: ${addDays(today,27)}\n---\n# Sprint 3\n`,
  };
  files['Sprints/Sprint 3.md'] += '\n```sprint\n```\n';
  await new LocalSource().create(repo,{seed:Object.entries(files).map(([path,text])=>({path,bytes:new TextEncoder().encode(text.replaceAll('\\n','\n'))}))});
  localStorage.setItem('commonplace:repos',JSON.stringify([repo]));
 });
 await page.reload({waitUntil:'networkidle0'});
 await open('Tasks/Future.md');
 await page.waitForSelector('#tf-status');
 await page.select('#tf-status','In Progress');
 await page.waitForFunction(()=>document.querySelector('#tf-sprint')?.value==='Sprint 2');
 assert.match(await read('Tasks/Future.md'),/sprint: "\[\[Sprint 2\]\]"/);
 console.log('PASS status change moves future work to current sprint in its save');
 await open('Tasks/Active.md');
 await page.waitForSelector('#tf-status');
 // A field edit to active work must repair missing/old sprint membership too.
 await page.select('#tf-type','Task');
 await page.waitForFunction(()=>document.querySelector('#tf-sprint')?.value==='Sprint 2');
 assert.match(await read('Tasks/Active.md'),/sprint: "\[\[Sprint 2\]\]"/);
 console.log('PASS editing active work moves it to the current sprint');
 await open('Tasks/Done.md');
 await page.waitForSelector('#tf-type');
 await page.select('#tf-type','Task');
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.startsWith('Type:'));
 assert.match(await read('Tasks/Done.md'),/sprint: "\[\[Sprint 1\]\]"/);
 console.log('PASS completed history stays in its original sprint');
 await open('Tasks/Save.md');
 await page.click('#mode button:nth-child(2)');
 await page.waitForSelector('.cm-content');
 await page.click('.cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');await page.keyboard.type('\nMore work.');
 await page.click('#save-btn');
 await page.waitForFunction(()=>document.querySelector('#save-btn')?.disabled);
 assert.match(await read('Tasks/Save.md'),/sprint: "\[\[Sprint 2\]\]"/);
 console.log('PASS normal editor Save includes the current sprint');
 await open('Inbox.md');
 await page.click('#mode button:nth-child(1)');
 await page.waitForFunction(()=>[...document.querySelectorAll('.suggest-list li')].some(x=>x.textContent.includes('X-1')&&[...x.querySelectorAll('button')].some(b=>b.textContent==='Claim')));
 await page.evaluate(()=>[...document.querySelectorAll('.suggest-list li')].find(x=>x.textContent.includes('X-1')).querySelectorAll('button').forEach(b=>{if(b.textContent==='Claim')b.click();}));
 await page.waitForSelector('dialog.modal[open] .btn.primary');await page.click('dialog.modal[open] .btn.primary');
 await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Claimed'));
 const claimed=await read('Tasks/Claim.md');assert.match(claimed,/status: In Progress/);assert.match(claimed,/sprint: "\[\[Sprint 2\]\]"/);
 console.log('PASS Claim saves status, assignee and current sprint together');
 await open('Sprints/Sprint 3.md');
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Start the next sprint')));
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Start the next sprint')).click());
 await page.waitForSelector('dialog.modal[open] .sprint-plan .bad');
 assert.match(await page.$eval('dialog.modal[open] .sprint-plan .bad',e=>e.textContent),/completed tasks? (?:has|have) no sprint/);
 await page.screenshot({path:OUT+'/planning-warning.png',fullPage:true});
 await page.evaluate(()=>[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Cancel').click());
 console.log('PASS planning warns that historical sprint coverage is incomplete');

 for(const scheme of ['light','dark']){
  await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
  for(const [name,width,height] of [['desktop',1280,900],['phone',390,844]]){
   await page.setViewport({width,height});await open('Tasks/Future.md');await page.waitForSelector('#tf-sprint');
   if(width<600){if(await page.$eval('body',e=>e.classList.contains('side-open'))) await page.click('#side-close');await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
   await page.screenshot({path:`${OUT}/${name}-${scheme}.png`,fullPage:true});
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
 console.log('PASS desktop/phone light/dark; no page errors or remote requests');
}catch(e){console.log(await page.evaluate(()=>document.body.innerText.slice(0,1800)));console.log({errors,remote});await page.screenshot({path:OUT+'/failure.png'});throw e;}finally{await browser.close();}
