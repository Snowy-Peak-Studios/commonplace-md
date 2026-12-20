// One fold arrow a section: a task's sections and a block alone under a heading fold with the heading's arrow, an
// empty block has none, and the other folds work as before. Fictional notes; every GitHub request is intercepted and
// nothing is written. Usage: BASE=http://127.0.0.1:<port>/ node fold-arrows.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const docs={
  ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{type:{on:true},part_of:{on:true}}}}),
  "Tasks/Pack the bags.md":"---\nid: X-1\nstatus: To Do\ntype: Story\n---\n\n# Pack the bags\n\n```subtasks\n```\n\n```description\nWarm clothes, a map and a torch.\n\nCheck the weather first.\n```\n\n```acceptance-criteria\n- [ ] The bags are packed\n- [ ] Nothing is left behind\n```\n\n```comments\n```\n",
  "Home.md":"# Home\n\nA short note to start.\n\n## Only code\n\n```\nlet alone = true;\n```\n\n## Code and text\n\nSome words before the code.\n\n```\nlet together = true;\n```\n\n## A list\n\n- Fruit\n  - Apples\n  - Pears\n- Bread\n\n> [!note] A callout\n> It folds on its own.\n\n> [!tip]- A folding callout\n> Its title opens it.\n",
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
  if(u.pathname.includes('/contents/')){const text=docs[decodeURIComponent(u.pathname.split('/contents/')[1])];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));}
  return r.respond(json({},404));
}catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
await page.setViewport({width:1366,height:850});
await page.goto(BASE,{waitUntil:'networkidle0'});await page.evaluate(()=>{
  localStorage.clear();const repo={id:'folds',label:'Fold fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Notes',vault:false};
  localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));
});
const open=async(path,ready)=>{await page.evaluate(p=>{history.replaceState(null,'','#/folds/'+encodeURI(p));},path);await page.reload({waitUntil:'networkidle0'});await page.waitForSelector(ready);};
// Every fold arrow in the note body, with what it belongs to.
const arrows=()=>page.$$eval('.preview .note-body .fold',bs=>bs.map(b=>{const owner=b.closest('h1,h2,h3,h4,h5,h6,li,.fold-block');return{on:owner?.matches('h1,h2,h3,h4,h5,h6')?'heading:'+owner.textContent.trim():owner?.tagName==='LI'?'list':'block:'+owner?.className,label:b.getAttribute('aria-label')};}));
try{
  await open('Tasks/Pack the bags.md','.preview section.note-section[data-section="description"]');
  let a=await arrows();
  for(const name of ['Description','Acceptance Criteria','Comments']){
    const section=await page.$eval(`.preview section.note-section[data-heading="${name}"]`,s=>({own:s.querySelectorAll(':scope > .fold').length,heading:s.querySelectorAll(':scope > h2 > .fold').length}));
    assert.deepEqual(section,{own:0,heading:1},`${name}: one arrow, on its heading`);
  }
  assert.equal(await page.$$eval('.preview .subtasks .fold',e=>e.length),0,'the empty Subtasks block has no arrow');
  assert.ok(await page.$('.preview .subtasks button'),'its Add subtask button stays');
  assert.ok(!a.some(x=>x.on.startsWith('block:')),'no block arrows on the task page: '+JSON.stringify(a));
  await page.screenshot({path:`${OUT}/fold-arrows-task.png`});
  console.log('PASS a task page has one arrow a section, on the heading, and none for the empty Subtasks');
  const button='.preview section.note-section[data-heading="Description"] > h2 > .fold';
  await page.click(button);
  assert.equal(await page.$eval('.preview section.note-section[data-heading="Description"] > p',p=>getComputedStyle(p).display),'none','the heading arrow folds the whole section');
  assert.equal(await page.$eval(button,b=>b.getAttribute('aria-expanded')),'false');
  assert.ok(await page.$eval('.preview section.note-section[data-heading="Description"] > h2',h=>h.offsetHeight>0),'the heading stays');
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector(button);
  assert.equal(await page.$eval('.preview section.note-section[data-heading="Description"] > p',p=>getComputedStyle(p).display),'none','the fold is remembered');
  await page.focus(button);await page.keyboard.press('Enter');
  assert.equal(await page.$eval(button,b=>b.getAttribute('aria-expanded')),'true','Enter unfolds it');
  const ring=await page.$eval(button,b=>{const s=getComputedStyle(b);return s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=2;});
  assert.ok(ring,'a clear focus ring');await page.screenshot({path:`${OUT}/fold-arrows-focus.png`});
  console.log('PASS the heading arrow folds the section, is remembered, and works by keyboard with a focus ring');
  await open('Home.md','.preview .note-body pre');
  a=await arrows();
  const only=await page.$$eval('.preview .note-body > pre',ps=>ps.map(p=>p.querySelectorAll(':scope > .fold').length));
  assert.deepEqual(only,[0,1],'code alone under a heading folds with the heading; code with words keeps its arrow');
  assert.ok(a.some(x=>x.on==='list'),'a list item with subpoints keeps its arrow');
  assert.ok(a.some(x=>x.on.startsWith('block:')&&x.on.includes('callout')),'a callout beside other parts keeps its arrow');
  for(const h of ['Home','Only code','Code and text','A list'])assert.ok(a.some(x=>x.on==='heading:'+h),`${h} has its arrow`);
  // A callout's arrow starts its title line (no empty line above the title); folded, the title stays.
  const callout=()=>page.$eval('.preview .note-body > div.callout',c=>{const t=c.querySelector(':scope > .callout-title'),b=t.querySelector(':scope > .fold'),tr=t.getBoundingClientRect(),br=b.getBoundingClientRect();
    return{own:c.querySelectorAll(':scope > .fold').length,sameLine:br.top<tr.bottom&&br.bottom>tr.top,top:Math.round(tr.top-c.getBoundingClientRect().top),label:b.getAttribute('aria-label'),title:t.offsetHeight>0,body:c.querySelector(':scope > .callout-body').offsetHeight>0};});
  let c=await callout();
  assert.deepEqual({own:c.own,sameLine:c.sameLine,label:c.label,title:c.title,body:c.body},{own:0,sameLine:true,label:'Fold callout (1 item)',title:true,body:true},'the callout arrow is on its title line: '+JSON.stringify(c));
  assert.ok(c.top<=16,'nothing above the callout title but the padding: '+c.top);
  await page.focus('.preview .note-body > div.callout > .callout-title > .fold');await page.keyboard.press('Enter');
  c=await callout();assert.ok(c.title&&!c.body&&c.label==='Show callout (1 item hidden)','Enter folds the callout to its title: '+JSON.stringify(c));
  await page.keyboard.press('Space');c=await callout();assert.ok(c.title&&c.body,'Space shows it again');
  assert.equal(await page.$$eval('.preview .note-body > details.callout .fold',e=>e.length),0,'a folding callout has only its own arrow, on its title');
  await page.$eval('.preview .note-body > details.callout',d=>{d.open=true;});
  assert.equal(await page.$$eval('.preview .note-body > details.callout .fold',e=>e.length),0,'and none appears when it opens');
  console.log('PASS a callout\'s arrow is on its title line and folds it by keyboard; a folding callout has no second arrow');
  await page.click('.preview .note-body > h2:nth-of-type(1) > .fold');
  assert.equal(await page.$eval('.preview .note-body > pre',p=>getComputedStyle(p).display),'none','folding Only code hides its code');
  await page.screenshot({path:`${OUT}/fold-arrows-note.png`});
  console.log('PASS other notes: headings, lists, callouts and code beside text keep their arrows');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
