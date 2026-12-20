// Task IDs in the file list: a task's ID shows before its name in the tree and in Recent, typing an ID (any case, or
// its start) in the search finds the task, and a note that isn't a task has none, even with an `id` property. By
// keyboard, and at phone width a long name is cut while its ID stays. Fictional notes with the example vault's IDs;
// every GitHub request is intercepted and nothing is written.
// Usage: BASE=http://127.0.0.1:<port>/ node sidebar-task-ids.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8785/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const task=(id,name,status="To Do")=>`---\nid: ${id}\nstatus: ${status}\ntype: Story\n---\n\n# ${name}\n\n\`\`\`description\nA small task.\n\`\`\`\n`;
const LONG="Try the app on a phone and see that every screen fits the narrow width";
const docs={
  ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks"}}),
  "Tasks/Write the welcome note.md":task("T-1","Write the welcome note","Done"),
  "Tasks/Make a note template.md":task("T-2","Make a note template"),
  [`Tasks/${LONG}.md`]:task("T-3",LONG),
  "Tasks/Review the example vault.md":task("T-12","Review the example vault"),
  "Tasks/Draft without an ID.md":"---\nstatus: To Do\n---\n\n# Draft without an ID\n",
  "Notes/Meeting.md":"---\nid: T-9\n---\n\n# Meeting\n\nNot a task: it isn't in the tasks folder.\n",
  "Home.md":"# Home\n\nA short note to start. It mentions the welcome note.\n",
};
const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
page.on('request',async r=>{try{
  const u=new URL(r.url());if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
  if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
  if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
  if(u.pathname==='/graphql'){
    const b=JSON.parse(r.postData()),repository={};if(b.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:{text:docs['.commonplace.json'],oid:hash(docs['.commonplace.json'])}}}}));
    for(const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)){const text=Object.values(docs).find(t=>hash(t)===m[2]);repository[m[1]]=text==null?null:{text};}return r.respond(json({data:{repository}}));
  }
  if(r.method()!=='GET'){errors.push('Unexpected write');return r.respond(json({},403));}
  if(u.pathname==='/user')return r.respond(json({login:'example-user'}));if(u.pathname==='/user/repos')return r.respond(json([]));
  if(/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname))return r.respond(json({permissions:{push:true}}));
  if(u.pathname.includes('/commits/'))return r.respond({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:'head'});
  if(u.pathname.includes('/git/trees/'))return r.respond(json({tree:Object.entries(docs).map(([path,text])=>({path,type:'blob',sha:hash(text),size:Buffer.byteLength(text)})),truncated:false}));
  if(u.pathname.includes('/git/blobs/')){const sha=u.pathname.split('/git/blobs/')[1],text=Object.values(docs).find(t=>hash(t)===sha);return r.respond(text==null?json({},404):json({sha,content:Buffer.from(text).toString('base64'),encoding:'base64'}));}
  if(u.pathname.includes('/contents/')){const text=docs[decodeURIComponent(u.pathname.split('/contents/')[1])];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));}
  return r.respond(json({},404));
}catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
await page.setViewport({width:1366,height:850});
await page.goto(BASE,{waitUntil:'networkidle0'});await page.evaluate(()=>{
  localStorage.clear();const repo={id:'ids',label:'Task ID fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Notes',vault:false};
  localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));
  localStorage.setItem('commonplace:openFolders',JSON.stringify(['Tasks','Notes']));
});
const open=async(path,ready)=>{await page.evaluate(p=>{history.replaceState(null,'','#/ids/'+encodeURI(p));},path);await page.reload({waitUntil:'networkidle0'});await page.waitForSelector(ready);};
const row=(where,path)=>`${where} a.file[data-path="${path}"]`;
// A row's ID, its name, and whether the ID comes right before the name.
const shown=sel=>page.$eval(sel,a=>{const name=a.querySelector(':scope > .name'),id=name.querySelector(':scope > .task-id');return{id:id?.textContent.trim()??null,before:!!id&&name.firstChild===id,name:(id?id.nextSibling:name.firstChild).textContent};});
// Clears the search (the tree comes back), then types `q` and waits for the Page names list.
const search=async q=>{await page.click('#filter',{clickCount:3});await page.keyboard.press('Backspace');await page.waitForSelector('#tree details');
  if(q){await page.type('#filter',q);await page.waitForFunction(()=>[...document.querySelectorAll('#tree .side-label')][0]?.textContent==='Page names');}};
const nameHits=()=>page.$$eval('#tree > a.file',as=>as.map(a=>(a.querySelector('.task-id')?.textContent.trim()??'-')+' '+a.dataset.path));
try{
  await open('Home.md','.preview .note-body');
  await page.waitForSelector(row('#tree','Tasks/Write the welcome note.md')+' .task-id');
  assert.deepEqual(await shown(row('#tree','Tasks/Write the welcome note.md')),{id:'T-1',before:true,name:'Write the welcome note'},'a task shows its ID before its name');
  assert.deepEqual(await shown(row('#tree','Tasks/Review the example vault.md')),{id:'T-12',before:true,name:'Review the example vault'});
  assert.equal((await shown(row('#tree','Home.md'))).id,null,'a note that is not a task has no ID');
  assert.equal((await shown(row('#tree','Notes/Meeting.md'))).id,null,'an `id` property outside the tasks folder is not a task ID');
  assert.equal((await shown(row('#tree','Tasks/Draft without an ID.md'))).id,null,'a task without an ID shows only its name');
  const style=await page.$eval(row('#tree','Tasks/Make a note template.md')+' .task-id',e=>{const s=getComputedStyle(e),n=getComputedStyle(e.parentElement);return{muted:s.color!==n.color,size:parseFloat(s.fontSize)<=parseFloat(n.fontSize)};});
  assert.deepEqual(style,{muted:true,size:true},'the ID is muted beside the name');
  await page.screenshot({path:`${OUT}/sidebar-task-ids-tree.png`});
  console.log('PASS the tree shows a task\'s ID before its name, and none for notes that are not tasks');

  await search('t-2');
  assert.deepEqual(await nameHits(),['T-2 Tasks/Make a note template.md'],'a lower-case ID finds its task');
  await search('T-1');
  assert.deepEqual(await nameHits(),['T-1 Tasks/Write the welcome note.md','T-12 Tasks/Review the example vault.md'],'the whole ID first, then IDs that start with it');
  await search('t-');
  assert.deepEqual((await nameHits()).map(x=>x.split(' ')[0]),['T-12','T-3','T-2','T-1'],'an ID\'s letters find every task, newest first');
  await search('welcome');
  assert.ok((await nameHits()).includes('T-1 Tasks/Write the welcome note.md'),'a name still finds its task, with its ID');
  await search('t-9');
  assert.deepEqual(await nameHits(),[],'an `id` outside the tasks folder is not searched as an ID');
  await page.waitForFunction(()=>!/Searching/.test(document.querySelector('.search-progress')?.textContent??'Searching'));
  await search('T-3');
  await page.screenshot({path:`${OUT}/sidebar-task-ids-search.png`});
  console.log('PASS searching by ID (any case, the whole ID or its start) or by name finds the task');

  // By keyboard: Ctrl+K, type the ID, Tab to the row, Enter opens it.
  await page.click('.preview .note-body');await page.keyboard.down('Control');await page.keyboard.press('k');await page.keyboard.up('Control');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'filter','Ctrl+K focuses the search');
  await page.keyboard.type('t-2');await page.waitForFunction(()=>document.querySelector('#tree > a.file .task-id')?.textContent.trim()==='T-2');
  let tabs=0;while(tabs++<12&&!(await page.evaluate(()=>document.activeElement?.matches('#tree a.file'))))await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement?.dataset.path),'Tasks/Make a note template.md','Tab reaches the found task');
  const ring=await page.evaluate(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle!=='none'||s.boxShadow!=='none';});
  assert.ok(ring,'the focused row shows its focus');
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>decodeURI(location.hash).endsWith('Tasks/Make a note template.md'));
  console.log('PASS by keyboard: Ctrl+K, the ID, Tab and Enter open the task');

  await search('');
  await page.waitForSelector(row('#shortcuts','Tasks/Make a note template.md')+' .task-id');
  assert.deepEqual(await shown(row('#shortcuts','Tasks/Make a note template.md')),{id:'T-2',before:true,name:'Make a note template'},'Recent shows the ID too');
  console.log('PASS Recent shows a task\'s ID before its name');

  // Phone width, light and dark: a long name is cut, its ID stays whole, nothing overflows.
  for(const scheme of ['light','dark']){
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
    await page.setViewport({width:1366,height:850});await open(`Tasks/${LONG}.md`,'.preview .note-body');
    await page.waitForSelector(row('#tree',`Tasks/${LONG}.md`)+' .task-id');
    await page.screenshot({path:`${OUT}/sidebar-task-ids-desktop-${scheme}.png`});
    await page.setViewport({width:375,height:812,isMobile:true,hasTouch:true});await open(`Tasks/${LONG}.md`,'.preview .note-body');
    await page.click('#menu-btn');await page.waitForFunction(()=>document.body.classList.contains('side-open'));
    await page.waitForSelector(row('#tree',`Tasks/${LONG}.md`)+' .task-id');await new Promise(r=>setTimeout(r,300));
    const fit=await page.$eval(row('#tree',`Tasks/${LONG}.md`),a=>{const id=a.querySelector('.task-id'),name=a.querySelector('.name'),side=document.querySelector('#side').getBoundingClientRect(),ir=id.getBoundingClientRect(),ar=a.getBoundingClientRect();
      return{idWhole:ir.width>0&&ir.right<=name.getBoundingClientRect().right,cut:name.scrollWidth>name.clientWidth,inRow:ir.right<=ar.right&&ar.right<=side.right+0.5,tall:ar.height>=30};});
    assert.deepEqual(fit,{idWhole:true,cut:true,inRow:true,tall:true},`${scheme} phone: the ID stays whole, the long name is cut, nothing overflows`);
    assert.equal(await page.evaluate(()=>document.querySelector('#side .side-scroll').scrollWidth<=document.querySelector('#side .side-scroll').clientWidth),true,'no sideways scroll in the file list');
    await page.screenshot({path:`${OUT}/sidebar-task-ids-phone-${scheme}.png`});
    await page.type('#filter','t-3');await page.waitForFunction(()=>document.querySelector('#tree > a.file .task-id')?.textContent.trim()==='T-3');
    await page.screenshot({path:`${OUT}/sidebar-task-ids-phone-search-${scheme}.png`});
  }
  console.log('PASS at phone width, light and dark, a long name is cut and its ID stays visible');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
