// Local browser fixture: no credentials, remote reads or remote writes.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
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
const hash=t=>createHash('sha1').update(`blob ${Buffer.byteLength(t)}\0`).update(t).digest('hex');
/** A vault on a simulated GitHub: a task changes there after the vault opened, then the next sprint is started. */
async function staleSprint(){
 const context=await browser.createBrowserContext(),p=await context.newPage(),bad=[],writes=[];let seen=0; // how often the app got the newer task's text
 await p.setBypassServiceWorker(true);p.on('pageerror',e=>bad.push(e.message));
 const day=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
 const task=(id,extra='')=>`---\nid: ${id}\nstatus: To Do\nsprint: "[[Sprint 1]]"\n---\n# ${id}\n${extra}`;
 const docs={'.commonplace.json':JSON.stringify({tasks:{folder:'Tasks',fields:{status:{on:true},sprint:{on:true}}}}),
  'Tasks/One.md':task('X-1'),'Tasks/Two.md':task('X-2'),'Sprints/Sprint 1.md':`---\nstart: ${day(-7)}\nend: ${day(6)}\n---\n# Sprint 1\n\n\`\`\`sprint\n\`\`\`\n`};
 const json=(body,status=200)=>({status,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify(body)});
 await p.setRequestInterception(true);
 p.on('request',async r=>{
  const u=new URL(r.url());
  if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
  if(u.origin!=='https://api.github.com'){bad.push('Unexpected remote request');return r.abort();}
  if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,PATCH,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
  const body=r.postData()?JSON.parse(r.postData()):{},path=u.pathname;
  if(path==='/graphql'){
   if(body.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:{text:docs['.commonplace.json'],oid:hash(docs['.commonplace.json'])}}}}));
   const repository={};
   for(const m of body.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)){const text=Object.values(docs).find(t=>hash(t)===m[2]);repository[m[1]]=text==null?null:{text};if(text?.includes('Written on another device'))seen++;}
   for(const m of body.query.matchAll(/(f\d+): object\(expression: "head:([^"]+)"\)/g))repository[m[1]]=docs[m[2]]==null?null:{oid:hash(docs[m[2]])};
   return r.respond(json({data:{repository}}));
  }
  if(r.method()!=='GET'){
   writes.push(r.method()+' '+path.split('/git/').pop());
   if(path.endsWith('/git/trees'))for(const f of body.tree)docs[f.path]=f.content;
   return r.respond(json({sha:'made'},201));
  }
  if(path==='/user')return r.respond(json({login:'example-user'}));
  if(path==='/user/repos')return r.respond(json([]));
  if(/^\/repos\/[^/]+\/[^/]+$/.test(path))return r.respond(json({permissions:{push:true}}));
  if(path.includes('/git/ref/'))return r.respond(json({object:{sha:'head'}}));
  if(path.includes('/git/commits/'))return r.respond(json({tree:{sha:'headtree'}}));
  if(path.includes('/commits/'))return r.respond({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:'head'});
  if(path.includes('/git/trees/'))return r.respond(json({tree:Object.entries(docs).map(([path,text])=>({path,type:'blob',sha:hash(text),size:Buffer.byteLength(text)})),truncated:false}));
  const text=path.includes('/git/blobs/')?Object.values(docs).find(t=>hash(t)===path.split('/').pop()):docs[decodeURIComponent(path.split('/contents/')[1]??'')];
  if(text?.includes('Written on another device'))seen++;
  return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));
 });
 await p.goto(BASE,{waitUntil:'networkidle0'});
 await p.evaluate(()=>{localStorage.clear();
  localStorage.setItem('commonplace:repos',JSON.stringify([{id:'far',label:'Example',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Sprints/Sprint 1.md',vault:true}]));
  localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));
  localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/far/Sprints/Sprint%201.md');});
 const press=text=>p.evaluate(text=>[...document.querySelectorAll('button')].filter(b=>b.offsetParent&&b.textContent.trim()===text).at(-1).click(),text);
 const start=async()=>{await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Start the next sprint'));await press('Start the next sprint');
  await p.waitForFunction(()=>document.querySelectorAll('dialog[open] input[type=checkbox]').length===2);await press('Start sprint');};
 await p.reload({waitUntil:'networkidle0'});
 const newer=task('X-1','Written on another device.\n');docs['Tasks/One.md']=newer;
 await start();
 await p.waitForFunction(()=>document.querySelector('dialog[open] small.bad')?.textContent.includes('Not started'));
 assert.match(await p.$eval('dialog[open] small.bad',e=>e.textContent),/nothing was saved\. Changed on GitHub meanwhile: One\. Reload from GitHub/);
 assert.deepEqual(writes,[]);assert.equal(docs['Tasks/One.md'],newer);assert.equal(docs['Sprints/Sprint 2.md'],undefined);
 for(const scheme of ['light','dark'])for(const [name,width,height] of [['desktop',1280,900],['phone',390,844]]){
  await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await p.setViewport({width,height});
  await new Promise(r=>setTimeout(r,300)); // the dialog fades in
  await p.$eval('dialog[open] small.bad',e=>e.scrollIntoView({block:'center'}));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await p.screenshot({path:`${OUT}/stale-${name}-${scheme}.png`});
 }
 await p.setViewport({width:1280,height:900});
 // By keyboard: Enter on Start sprint tries again, and it's refused again.
 await p.$eval('dialog[open] small.bad',e=>{e.textContent='';});
 await p.evaluate(()=>[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()==='Start sprint').focus());
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>document.querySelector('dialog[open] small.bad')?.textContent.includes('Not started'));
 assert.deepEqual(writes,[]);
 console.log('PASS a task changed on GitHub meanwhile stops the sprint, by name, and nothing is written');
 await press('Cancel');await p.click('#reload-btn');
 for(const end=Date.now()+15000;!seen;await new Promise(r=>setTimeout(r,50)))if(Date.now()>end)throw Error('The reload did not fetch the newer task.');
 await start();
 await p.waitForFunction(()=>location.hash.endsWith('/Sprints/Sprint%202.md'));
 assert.equal(docs['Tasks/One.md'],newer.replace('Sprint 1','Sprint 2'));assert.match(docs['Tasks/Two.md'],/Sprint 2/);
 assert.deepEqual(writes,['POST trees','POST commits','PATCH refs/heads/main']);assert.deepEqual(bad,[]);
 await context.close();
 console.log('PASS after a reload the sprint starts, with the newer task text kept');
}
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
   '.commonplace.json':JSON.stringify({tasks:{folder:'Tasks',fields:{status:{on:true},type:{on:true},assignee:{on:true},sprint:{on:true},estimate:{on:true}}}}),
   'Inbox.md':'---\nowner: Example User\n---\n# Inbox\n```top-tasks\nrange: 5\nowner: Example User\n```\n',
   'Tasks/Claim.md':task('X-1','To Do',''),
   'Tasks/Future.md':task('X-2','To Do','[[Sprint 3]]'),
   'Tasks/Active.md':task('X-3','In Progress','[[Sprint 1]]'),
   'Tasks/Done.md':task('X-4','Done','[[Sprint 1]]'),
   'Tasks/Save.md':task('X-5','In Progress','[[Sprint 1]]'),
   'Tasks/Typing.md':task('X-7','In Progress','[[Sprint 1]]').replace('type:','part_of: "[[Search & filters]]"\ntype:'),
   'Tasks/Unassigned.md':task('X-6','Done',''),
   'Sprints/Sprint 1.md':`---\nstart: ${addDays(today,-14)}\nend: ${addDays(today,-1)}\n---\n# Sprint 1\n`,
   'Sprints/Sprint 2.md':`---\nstart: ${today}\nend: ${addDays(today,13)}\n---\n# Sprint 2\n`,
   'Sprints/Sprint 3.md':`---\nstart: ${addDays(today,14)}\nend: ${addDays(today,27)}\n---\n# Sprint 3\n`,
  };
  // Capacity per person, in a sprint long over so that no other check sees its tasks.
  const planned=(id,who,estimate,status='To Do')=>`---\nid: ${id}\nstatus: ${status}\ntype: Story\nassignee: ${who}\nestimate: ${estimate}\nsprint: "[[Load]]"\n---\n# ${id}\n`;
  const old=`start: ${addDays(today,-90)}\nend: ${addDays(today,-77)}\n`;
  Object.assign(files,{
   'Tasks/L1.md':planned('L-1','Alex',5,'Done'),'Tasks/L2.md':planned('L-2','alex (Claude)',5),'Tasks/L3.md':planned('L-3','Kim Longname-Example of the Night Shift',3),
   'Tasks/L4.md':planned('L-4','Robin','""'),'Tasks/L5.md':planned('L-5','Robin',2),
   'Sprints/Load.md':`---\n${old}capacity: ["Alex 8", "Sam 5", "Robin 2", "Jo lots"]\n---\n# Load\n\n\`\`\`sprint\n\`\`\`\n`,
   'Sprints/Load map.md':`---\n${old}capacity:\n  Alex: 8\n  Sam: 5\n---\n# Load map\n\n\`\`\`sprint\n\`\`\`\n`,
   'Load progress.md':'# Load progress\n\n```sprint\nsprint: Load\nshow: progress\n```\n',
  });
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
 await page.click('.cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');await page.keyboard.type('\nMore work.\nLast line.');await page.keyboard.press('ArrowUp');await page.keyboard.press('End');
 await page.keyboard.down('Control');await page.keyboard.press('s');await page.keyboard.up('Control'); // the cursor stays in the text
 await page.waitForFunction(()=>document.querySelector('#save-btn')?.disabled);
 assert.match(await read('Tasks/Save.md'),/sprint: "\[\[Sprint 2\]\]"/);
 console.log('PASS normal editor Save includes the current sprint');
 // The editor shows what Save added, with the cursor where it was: typing goes on in the middle of the note.
 const shown=()=>page.$$eval('.cm-line',lines=>lines.map(l=>l.textContent).join('\n'));
 await page.waitForFunction(()=>{const t=document.querySelector('.cm-content').textContent;return t.includes('[[Sprint 2]]')&&/assignee: "?Example User/.test(t);});
 await page.keyboard.type(' Still here.');
 assert.match(await shown(),/More work\. Still here\.\nLast line\.$/);
 await page.screenshot({path:OUT+'/saved-fields-in-editor.png'});
 console.log('PASS the editor shows the sprint and assignee that Save added, and keeps the cursor');
 // Undo takes back the person's own edits, never what Save added.
 const ctrl=async key=>{await page.keyboard.down('Control');await page.keyboard.press(key);await page.keyboard.up('Control');};
 let steps=0;while(steps<8&&/More work/.test(await shown())){await ctrl('z');steps++;}
 const undone=await shown();assert.doesNotMatch(undone,/Still here/);assert.doesNotMatch(undone,/More work/);assert.match(undone,/\[\[Sprint 2\]\]/);assert.match(undone,/assignee: Example User/);
 while(steps--)await ctrl('y');assert.match(await shown(),/More work\. Still here\.\nLast line\.$/);
 console.log('PASS undo after a save keeps the sprint and assignee');
 // An edit that also ends the work keeps both: a finished task gets neither again.
 const status=async value=>{
  const line=await page.evaluateHandle(()=>[...document.querySelectorAll('.cm-line')].find(l=>l.textContent.startsWith('status:')));
  await line.click();await page.keyboard.press('End');
  for(const _ of (await line.evaluate(l=>l.textContent)).slice('status: '.length))await page.keyboard.press('Backspace');
  await page.keyboard.type(value);
 };
 const saved=()=>page.waitForFunction(()=>document.querySelector('#save-btn')?.disabled);
 await status('Done');await page.click('#save-btn');await saved();
 const ended=await read('Tasks/Save.md');
 assert.match(ended,/status: Done/);assert.match(ended,/Still here\./);assert.match(ended,/sprint: "\[\[Sprint 2\]\]"/);assert.match(ended,/assignee: "?Example User/);
 console.log('PASS a next edit that changes the status keeps the sprint and assignee');
 // Typing while the save is written: the typed text and the added fields both stay.
 await open('Tasks/Typing.md');await page.click('#mode button:nth-child(2)');await page.waitForSelector('.cm-content');
 const atEnd=async()=>{await page.click('.cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');};
 await atEnd();await page.keyboard.type('\nFirst part');
 await page.evaluate(async()=>{const {LocalSource}=await import('./src/local.js');const write=LocalSource.prototype.writeText;
  LocalSource.prototype.writeText=async function(...args){LocalSource.prototype.writeText=write;window.writing=true;await new Promise(done=>{window.finishWrite=done;});return write.apply(this,args);};});
 await page.click('#save-btn');await page.waitForFunction(()=>window.writing);
 await atEnd();await page.keyboard.type(', second part');
 await page.evaluate(()=>window.finishWrite());
 await page.waitForFunction(()=>document.querySelector('.cm-content').textContent.includes('[[Sprint 2]]'));
 assert.equal(await page.$('dialog[open]'),null,'no conflict is reported');
 await page.keyboard.type(', third part');
 assert.match(await shown(),/First part, second part, third part$/);
 const first=await read('Tasks/Typing.md');assert.match(first,/First part$/);assert.match(first,/sprint: "\[\[Sprint 2\]\]"/);
 await page.waitForFunction(()=>!document.querySelector('#save-btn')?.disabled);
 await status('Done');await page.click('#save-btn');await saved();
 const typed=await read('Tasks/Typing.md');
 assert.match(typed,/First part, second part, third part/);assert.match(typed,/status: Done/);assert.match(typed,/sprint: "\[\[Sprint 2\]\]"/);assert.match(typed,/assignee: "?Example User/);
 console.log('PASS typing during a save keeps the typed text, the sprint and the assignee');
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
 const box=()=>page.waitForSelector('.sprint-box').then(()=>page.evaluate(()=>({
  rows:[...document.querySelectorAll('.sprint-capacity li')].map(li=>[...li.children].map(e=>e.textContent)),
  over:document.querySelectorAll('.capacity-over .icon').length,bad:document.querySelector('.capacity-bad')?.textContent??'',
  label:document.querySelector('.sprint-capacity ul')?.getAttribute('aria-label')??'',text:document.querySelector('.sprint-box').textContent})));
 await open('Sprints/Load.md');
 const load=await box();
 assert.deepEqual(load.rows,[['Alex','Over by 2 points','10 planned of 8 points'],['Sam','0 planned of 5 points'],['Robin','2 planned of 2 points · 1 task without an estimate'],
  ['Kim Longname-Example of the Night Shift','3 points, no capacity set']]);
 assert.equal(load.over,1);assert.match(load.bad,/^Can't read in capacity: “Jo lots”\./);assert.match(load.label,/capacity per person/);
 console.log('PASS the sprint block shows each person\'s planned estimate against capacity, who is over, and an entry it can\'t read');
 for(const scheme of ['light','dark']){
  await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
  for(const [name,width,height] of [['desktop',1280,900],['phone',390,844]]){
   await page.setViewport({width,height});await open('Sprints/Load.md');await page.waitForSelector('.sprint-capacity');
   if(width<600){if(await page.$eval('body',e=>e.classList.contains('side-open')))await page.click('#side-close');await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.sprint-capacity li > *')].every(e=>{const r=e.getBoundingClientRect(),b=document.querySelector('.sprint-box').getBoundingClientRect();return r.left>=b.left&&r.right<=b.right;})),`capacity fits: ${name} ${scheme}`);
   await page.$eval('.sprint-capacity',e=>e.scrollIntoView({block:'center'}));
   await page.screenshot({path:`${OUT}/capacity-${name}-${scheme}.png`});
  }
 }
 await page.setViewport({width:1280,height:900});
 console.log('PASS capacity fits the sprint box on desktop and phone, light and dark');
 await open('Sprints/Load map.md');
 assert.deepEqual((await box()).rows,[['Alex','0 planned of 8 points'],['Sam','0 planned of 5 points']]);
 await open('Load progress.md');
 const short=await box();assert.deepEqual(short.rows,[]);assert.match(short.text,/tasks done/);
 await open('Sprints/Sprint 3.md');
 assert.doesNotMatch((await box()).text,/capacity/i);
 console.log('PASS a map works in a sprint without tasks; show: progress and a sprint without capacity show none of it');
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
 console.log('PASS desktop/phone light/dark; no page errors or remote requests');
 await staleSprint();
}catch(e){console.log(await page.evaluate(()=>document.body.innerText.slice(0,1800)));console.log({errors,remote});await page.screenshot({path:OUT+'/failure.png'});throw e;}finally{await browser.close();}
