import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const BASE=process.env.BASE||'http://127.0.0.1:8765/';
const OUT=process.argv[2];fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage();page.setDefaultTimeout(8000);await page.setBypassServiceWorker(true);const errors=[],remote=[];
page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(r.url().startsWith('https://api.github.com'))remote.push(r.url());});
const field='.newtasks:first-of-type .newtasks-add textarea';
// Found and typed in one step: a note may draw itself again just after it opens, and $eval could type in the box that's gone.
const fill=async(selector,text)=>page.evaluate((selector,text)=>{const el=document.querySelector(selector);el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));},selector,text);
const submit=()=>page.$eval('.newtasks .newtasks-add',e=>e.requestSubmit());
const items=()=>page.$$eval('.newtasks .newtasks-list',els=>els.map(e=>[...e.querySelectorAll('li[data-item]')].map(li=>li.dataset.item)));
const settled=()=>page.waitForFunction(()=>{const b=document.querySelector('#save-btn');return b.disabled&&!b.classList.contains('busy');});
const file=()=>page.evaluate(async()=>{const {LocalSource}=await import('./src/local.js');return (await new LocalSource().readText(JSON.parse(localStorage.getItem('commonplace:repos'))[0],'Inbox.md')).text;});
try{
 await page.goto(BASE,{waitUntil:'networkidle0'});
 await page.evaluate(async()=>{
  localStorage.clear();const {LocalSource}=await import('./src/local.js');const source=new LocalSource();
  const repo={id:'captures',label:'Capture check',local:'browser',home:'Inbox.md',inbox:'Inbox.md',inboxes:'',notes:'Notes',vault:false};
  const text='# Inbox\n\n```new-tasks\nowner: Ann Example\n- Existing thought\n```\n\n## Other person\n\n```new-tasks\nowner: Ben Example\n- Other thought\n```\n';
  await source.create(repo,{seed:[{path:'Inbox.md',bytes:new TextEncoder().encode(text)},{path:'Other.md',bytes:new TextEncoder().encode('# Other\n')},
   {path:'Talk.md',bytes:new TextEncoder().encode('# Talk\n\n```new-tasks\nowner: Ann Example\n- Old idea\n```\n\n```comments\n- **ben-example** · 2026-01-05 10:00 UTC\n\n    What do you think?\n```\n')}]});localStorage.setItem('commonplace:repos',JSON.stringify([repo]));
 });
 await page.goto(BASE+'#/captures/Inbox.md',{waitUntil:'networkidle0'});await page.reload({waitUntil:'networkidle0'});await page.waitForSelector(field);
 await fill(field,'- First new idea\n- Second new idea');await page.focus(field);await page.keyboard.press('Enter');
 assert((await page.$eval(field,e=>e.value)).endsWith('\n'),'Enter keeps a line break');await submit();
 assert.deepEqual(await items(),[['Existing thought','First new idea','Second new idea'],['Other thought']]);
 await settled();assert.match(await file(),/- Existing thought\n- First new idea\n- Second new idea\n```/);assert(await page.$eval(field,e=>e===document.activeElement&&!e.value));
 console.log('PASS Add saves the note at once and keeps the focus in an empty box');
 await page.$eval('.newtasks .newtasks-tools button[aria-label="Change this task"]',e=>e.click());
 await fill(field,'A longer edited idea that wraps on the phone\nAnother idea');await submit();
 assert.deepEqual((await items())[0],['A longer edited idea that wraps on the phone','Another idea','First new idea','Second new idea']);
 await page.$eval('.newtasks .newtasks-actions',e=>[...e.querySelectorAll('button')].find(b=>b.textContent==='Edit list').click());
 await fill(field,'- Kept and revised\n- New final idea');await submit();
 assert.deepEqual(await items(),[['Kept and revised','New final idea'],['Other thought']]);
 assert(await page.$eval('#save-btn',e=>!e.disabled),'changed items wait for Save');await page.click('#save-btn');await settled();
 const saved=await file();
 assert.match(saved,/owner: Ann Example\n- Kept and revised\n- New final idea\n```/);assert.match(saved,/owner: Ben Example\n- Other thought/);
 console.log('PASS multiline add, Enter, single-item replacement, bulk editing/deletion, owner and second-block preservation, Save');
 // A save that fails: the ideas stay in the list as an unsaved change, and what's typed meanwhile stays in the box.
 await page.evaluate(async()=>{const {LocalSource}=await import('./src/local.js');const real=LocalSource.prototype.writeText;
  LocalSource.prototype.writeText=async function(...args){if(!globalThis.__failSave)return real.apply(this,args);await new Promise(r=>{globalThis.__release=r;});throw new Error('The disk is full');};globalThis.__failSave=true;});
 await fill(field,'- An idea that must not get lost');await submit();await page.waitForFunction(()=>!!globalThis.__release);
 await fill(field,'Typed while saving');await page.evaluate(()=>globalThis.__release());await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Not saved: The disk is full'));
 assert.deepEqual((await items())[0],['Kept and revised','New final idea','An idea that must not get lost']);
 assert.equal(await page.$eval(field,e=>e.value),'Typed while saving');assert.equal(await file(),saved);assert(await page.$eval('#save-btn',e=>!e.disabled));
 for(const [width,scheme]of [[1280,'light'],[390,'dark']]){await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await new Promise(r=>setTimeout(r,300));await page.$eval('.newtasks',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`${OUT}/failed-${width}-${scheme}.png`});}
 await page.setViewport({width:1280,height:900});
 // Leaving then asks, as for any unsaved change, and a draft brings the idea back.
 await fill(field,'');await page.evaluate(()=>{location.hash='#/captures/Other.md';});await page.waitForSelector('dialog[open]');
 await page.$eval('dialog[open]',e=>[...e.querySelectorAll('button')].find(b=>b.textContent==='Keep as a draft').click());
 await page.waitForFunction(()=>document.querySelector('.note-body h1')?.textContent==='Other');
 await page.evaluate(()=>{globalThis.__failSave=false;location.hash='#/captures/Inbox.md';});await page.waitForSelector(field);
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Restore them').click());
 await page.waitForFunction(()=>document.querySelector('.newtasks').textContent.includes('An idea that must not get lost'));
 assert.deepEqual((await items())[0],['Kept and revised','New final idea','An idea that must not get lost']);
 await page.click('#save-btn');await settled();assert.match(await file(),/- New final idea\n- An idea that must not get lost\n```/);
 console.log('PASS a failed save says why and keeps the ideas in the list, through leaving the note; Save tries again');
 // Another tool changed the file meanwhile: both changes are kept.
 await page.evaluate(async()=>{const {LocalSource}=await import('./src/local.js');const source=new LocalSource(),repo=JSON.parse(localStorage.getItem('commonplace:repos'))[0];
  const now=await source.readText(repo,'Inbox.md');await source.writeText(repo,'Inbox.md',now.text.replace('# Inbox','# Inbox, renamed elsewhere'),now.sha,'Edit');});
 await fill(field,'Added after an outside edit');await submit();await settled();
 assert.match(await file(),/^# Inbox, renamed elsewhere\n[^]*- Added after an outside edit\n```/);
 assert(await page.$eval(field,e=>e===document.activeElement),'the focus is in the box after versions are combined');
 console.log("PASS Add keeps another tool's newer edit");
 // Windows line endings, as another tool may write them.
 await page.evaluate(async()=>{const {LocalSource}=await import('./src/local.js');const source=new LocalSource(),repo=JSON.parse(localStorage.getItem('commonplace:repos'))[0];
  const now=await source.readText(repo,'Inbox.md');await source.writeText(repo,'Inbox.md',now.text.replaceAll('\n','\r\n'),now.sha,'Edit');});
 await page.reload({waitUntil:'networkidle0'});await page.waitForSelector(field);await fill(field,'Added to a Windows file');await submit();
 await page.waitForFunction(()=>document.querySelector('.newtasks').textContent.includes('Added to a Windows file'));await settled();assert.match(await file(),/- Added to a Windows file\r?\n```/);
 console.log('PASS Add works in a note with Windows line endings');
 await fill(field,'Unapplied draft survives preview rebuild');
 await page.click('#mode button:nth-child(2)');await page.click('#mode button:first-child');
 assert.equal(await page.$eval(field,e=>e.value),'Unapplied draft survives preview rebuild');
 await fill(field,'A longer idea written on a phone can be read without moving sideways.\n- Another bullet');
 for(const [width,scheme]of [[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark']]){
  await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);if(width<861){await page.$eval('#side-close',e=>e.click());await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}await page.$eval('.newtasks',e=>e.scrollIntoView({block:'center'}));
  assert(await page.$eval(field,e=>e.scrollWidth<=e.clientWidth+1));assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:`${OUT}/${width}-${scheme}.png`});
 }
 await page.evaluate(()=>{location.hash='#/captures/Other.md';});
 await page.waitForSelector('dialog[open]');
 assert.match(await page.$eval('dialog',e=>e.textContent),/Leave unapplied ideas/);
 await page.$eval('dialog',e=>[...e.querySelectorAll('button')].find(b=>b.textContent==='Cancel').click());
 await page.waitForFunction(()=>location.hash.endsWith('/Inbox.md'));
 assert.match(await page.$eval(field,e=>e.value),/A longer idea written on a phone/);
 assert(await page.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});dispatchEvent(event);return event.defaultPrevented;}));
 await fill(field,'');await page.evaluate(()=>{location.hash='#/captures/Other.md';});
 await page.waitForFunction(()=>document.querySelector('.note-body h1')?.textContent==='Other');
 console.log('PASS navigation warns about unapplied capture text, Cancel preserves it, reload warns, and clearing permits navigation');
 // Reload asks before it drops that text, from each of its buttons; Cancel keeps it.
 await page.setViewport({width:1280,height:900});await page.evaluate(()=>{location.hash='#/captures/Inbox.md';});await page.waitForSelector(field);
 const ask=async(button)=>{await page.$eval(button,e=>e.click());await page.waitForSelector('dialog[open]',{timeout:3000}).catch(()=>assert.fail(button+' reloads without asking'));return page.$eval('dialog[open]',e=>e.innerText);};
 const answer=async(label)=>{await page.$eval('dialog[open]',(e,label)=>[...e.querySelectorAll('button')].find(b=>b.textContent===label).click(),label);await page.waitForFunction(()=>!document.querySelector('dialog[open]'));};
 await fill(field,'An idea to keep');
 for(const button of ['#reload-btn','#more-reload','#nudge-reload']){
  const said=await ask(button);assert.match(said,/text in the New tasks box/);assert.doesNotMatch(said,/unsaved changes/);
  await answer('Cancel');assert.equal(await page.$eval(field,e=>e.value),'An idea to keep',button);
 }
 const before=await items();
 await page.$eval('.newtasks .newtasks-tools button[aria-label="Take this task out"]',e=>e.click());await page.waitForFunction(()=>!document.querySelector('#save-btn').disabled);
 assert.equal(await page.$eval(field,e=>e.value),'An idea to keep');
 assert.match(await ask('#reload-btn'),/unsaved changes[\s\S]*text in the New tasks box/);await page.screenshot({path:OUT+'/reload-both.png'});await answer('Reload');
 await page.waitForFunction((field)=>document.querySelector(field)?.value===''&&!document.querySelector('dialog[open]'),{},field);
 assert.deepEqual(await items(),before,'one question covers both, and the saved list is back');
 await page.evaluate(()=>{document.querySelector('.newtasks').dataset.old='1';});await page.$eval('#reload-btn',e=>e.click());
 await page.waitForFunction(()=>document.querySelector('.newtasks')&&!document.querySelector('.newtasks[data-old]'));assert.equal(await page.$('dialog[open]'),null,'nothing to lose, nothing to ask');
 console.log('PASS every Reload asks before it drops text in the box, once for that and unsaved changes; Cancel keeps it');
 // A comment that isn't posted: Reload, leaving the note and closing the tab ask, once for all that would be lost.
 const note='.comment-add .cm-content',talk='#/captures/Talk.md';
 const comment=()=>page.$eval(note,e=>e.innerText.trim());
 const write=async(text)=>{await page.click(note);await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.press('Backspace');if(text)await page.keyboard.type(text);};
 const closing=()=>page.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});dispatchEvent(event);return event.defaultPrevented;});
 const go=(hash)=>page.evaluate((hash)=>{location.hash=hash;},hash);
 const leaving=async()=>{await go('#/captures/Other.md');await page.waitForSelector('dialog[open]',{timeout:3000}).catch(()=>assert.fail('leaving drops the text without asking'));return page.$eval('dialog[open]',e=>e.innerText);};
 const left=async()=>{await page.waitForFunction(()=>document.querySelector('.note-body h1')?.textContent==='Other');assert.equal(await page.$('dialog[open]'),null);};
 const reloaded=async()=>{await page.evaluate(()=>{document.querySelector('.comment-add').dataset.old='1';});await page.$eval('#reload-btn',e=>e.click());
  await page.waitForFunction(()=>document.querySelector('.comment-add')&&!document.querySelector('.comment-add[data-old]')).catch(()=>assert.fail('Reload asks with nothing to lose'));assert.equal(await page.$('dialog[open]'),null);};
 await go(talk);await page.waitForSelector(note);
 assert.equal(await comment(),'@ben-example','the reply starts with a mention the person did not type');
 await reloaded();assert.equal(await closing(),false);
 await write('');assert.equal(await closing(),false);await reloaded();
 await go('#/captures/Other.md');await left();await go(talk);await page.waitForSelector(note);
 console.log('PASS an empty comment box, or one with only the suggested mention, asks nothing');
 await write('A comment to keep');
 for(const button of ['#reload-btn','#more-reload','#nudge-reload']){
  const said=await ask(button);assert.match(said,/comment that isn't posted yet/);assert.doesNotMatch(said,/unsaved changes|New tasks box/);
  if(button==='#reload-btn')await page.screenshot({path:OUT+'/reload-comment.png'});
  await answer('Cancel');assert.equal(await comment(),'A comment to keep',button);
 }
 console.log('PASS every Reload asks before it drops a comment that is not posted; Cancel keeps it');
 assert.match(await leaving(),/Leave without posting[\s\S]*comment/);await page.screenshot({path:OUT+'/leave-comment.png'});await answer('Cancel');
 await page.waitForFunction(()=>location.hash.endsWith('/Talk.md'));assert.equal(await comment(),'A comment to keep');
 await fill(field,'An idea beside it');assert.match(await leaving(),/New tasks box[\s\S]*comment/);await page.screenshot({path:OUT+'/leave-both.png'});await answer('Cancel');
 await page.waitForFunction(()=>location.hash.endsWith('/Talk.md'));assert.equal(await comment(),'A comment to keep');assert.equal(await page.$eval(field,e=>e.value),'An idea beside it');
 console.log('PASS leaving asks once for a comment and an idea; Cancel keeps both');
 assert(await closing(),'closing the tab asks');await fill(field,'');assert(await closing(),'closing the tab asks for a comment alone');
 console.log('PASS closing the tab asks for a comment that is not posted');
 await fill(field,'An idea beside it');await page.$eval('.newtasks .newtasks-tools button[aria-label="Take this task out"]',e=>e.click());await page.waitForFunction(()=>!document.querySelector('#save-btn').disabled);
 assert.match(await ask('#reload-btn'),/unsaved changes[\s\S]*text in the New tasks box[\s\S]*comment that isn't posted yet/);
 for(const [width,scheme]of [[1280,'dark'],[390,'light']]){await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await new Promise(r=>setTimeout(r,300));await page.screenshot({path:`${OUT}/reload-all-${width}-${scheme}.png`});}
 await page.setViewport({width:1280,height:900});await answer('Reload');
 await page.waitForFunction((note)=>document.querySelector(note)?.innerText.trim()==='@ben-example',{},note);
 assert.equal(await page.$('dialog[open]'),null);assert.equal(await page.$eval(field,e=>e.value),'');assert.match(await page.$eval('.newtasks',e=>e.innerText),/Old idea/);
 console.log('PASS one question covers unsaved changes, an idea and a comment, and Reload then drops them');
 await write('Posted for real');await page.$eval('.comment-add',e=>e.requestSubmit());await settled();
 await page.waitForFunction(()=>/Posted for real/.test(document.querySelector('[data-section="comments"]').innerText)&&!/Posted for real/.test(document.querySelector('.comment-add .cm-content').innerText));
 assert.equal(await closing(),false);await reloaded();assert.match(await page.$eval('[data-section="comments"]',e=>e.innerText),/Posted for real/);
 await write('Not worth keeping');await leaving();await answer('Leave without posting');await left();
 await go(talk);await page.waitForSelector(note);await page.waitForFunction(()=>/Posted for real/.test(document.querySelector('[data-section="comments"]').innerText));assert.doesNotMatch(await comment(),/Not worth/);
 await go('#/captures/Other.md');await left();
 console.log('PASS a posted comment asks nothing, and leaving without posting drops only what was typed');
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);console.log('PASS draft survives preview rebuild; desktop/phone light/dark wrap without overflow; no page errors or GitHub calls');
}catch(e){await page.screenshot({path:OUT+'/failure.png'});throw e;}finally{await browser.close();}
