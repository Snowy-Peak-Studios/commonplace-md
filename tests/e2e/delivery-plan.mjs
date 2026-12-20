// The ```delivery-plan block, on fictional sprints dated around today; every GitHub request is intercepted and
// writes are answered locally. Usage: BASE=http://127.0.0.1:<port>/ node delivery-plan.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const day=n=>{const d=new Date();d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const sprint=(start,end)=>`---\nstart: ${day(start)}\nend: ${day(end)}\n---\n# Sprint\n`;
const task=(id,status,{sprint="",parent="",blocked="",kind="Story"}={})=>`---\nid: ${id}\nstatus: ${status}\ntype: ${kind}\nsprint: "${sprint?'[['+sprint+']]':''}"\npart_of: "${parent?'[['+parent+']]':''}"\n${blocked?`blocked_by: ["[[${blocked}]]"]\n`:''}custom: keep me\n---\n# ${id}\n`;
async function fixture({readOnly=false}={}){
  const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
  const docs={
    ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{type:{on:true},part_of:{on:true},blocked_by:{on:true},sprint:{on:true,folder:"Sprints"}}}}),
    "Home.md":"# Plan\n\n```delivery-plan\nsprints: 4\nunplanned: yes\n```\n",
    "Sprints/Sprint A.md":sprint(-20,-7),"Sprints/Sprint B.md":sprint(-6,7),"Sprints/Sprint C.md":sprint(8,21),"Sprints/Sprint D.md":sprint(22,35),
    "Tasks/Launch.md":task("X-9","In Progress",{kind:"Epic"}),
    "Tasks/A.md":task("X-1","To Do",{sprint:"Sprint B",parent:"Launch",blocked:"C"}),
    "Tasks/B.md":task("X-2","In Progress",{sprint:"Sprint B",parent:"Launch"}),
    "Tasks/C.md":task("X-3","To Do",{sprint:"Sprint C"}),
    "Tasks/D.md":task("X-4","To Do"),
  };
  const writes=[],errors=[];let conflict=false;
  page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  page.on('request',async r=>{try{
    const u=new URL(r.url());if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
    if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
    if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
    if(u.pathname==='/graphql'){
      const b=JSON.parse(r.postData()),repository={};if(b.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:{text:docs['.commonplace.json'],oid:hash(docs['.commonplace.json'])}}}}));
      for(const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)){const text=Object.values(docs).find(t=>hash(t)===m[2]);repository[m[1]]=text==null?null:{text};}return r.respond(json({data:{repository}}));
    }
    if(r.method()==='PUT'&&u.pathname.includes('/contents/')){
      const path=decodeURIComponent(u.pathname.split('/contents/')[1]),body=JSON.parse(r.postData()),text=Buffer.from(body.content,'base64').toString('utf8');writes.push({path,body,text});
      if(readOnly||conflict||body.sha!==hash(docs[path]))return r.respond(json({message:'Changed'},409));
      docs[path]=text;return r.respond(json({content:{sha:hash(text)},commit:{sha:'saved'+writes.length}}));
    }
    if(r.method()!=='GET'){errors.push('Unexpected write');return r.respond(json({},403));}
    if(u.pathname==='/user')return r.respond(json({login:'example-user'}));if(u.pathname==='/user/repos')return r.respond(json([]));
    if(/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname))return r.respond(json({permissions:{push:!readOnly}}));
    if(u.pathname.includes('/commits/'))return r.respond({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:'head'});
    if(u.pathname.includes('/git/trees/'))return r.respond(json({tree:Object.entries(docs).map(([path,text])=>({path,type:'blob',sha:hash(text),size:Buffer.byteLength(text)})),truncated:false}));
    if(u.pathname.includes('/contents/')){const text=docs[decodeURIComponent(u.pathname.split('/contents/')[1])];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));}
    return r.respond(json({},404));
  }catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
  await page.goto(BASE,{waitUntil:'networkidle0'});await page.evaluate(()=>{
    localStorage.clear();const repo={id:'plan',label:'Plan fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Tasks',vault:false};
    localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/plan/Home.md');
  });await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.delivery-plan .dp-card');
  const drag=async(path,sprint)=>page.evaluate(({path,sprint})=>{
    const source=document.querySelector(`.dp-card[data-path="${path}"]`),target=source?.closest('.dp-row').querySelector(`.dp-cell[data-sprint="${sprint}"]`),dataTransfer=new DataTransfer();
    if(!source||!target)throw Error('Missing drag source or target');source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));target.dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer,cancelable:true}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer}));source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));
  },{path,sprint});
  const cellOf=path=>page.$eval(`.dp-card[data-path="${path}"]`,e=>e.closest('.dp-cell').dataset.sprint);
  return{page,context,docs,writes,errors,drag,cellOf,conflict:()=>{conflict=true;}};
}
const finish=async f=>{assert.deepEqual(f.errors,[]);await f.context.close();};
try{
  let f=await fixture();
  assert.deepEqual(await f.page.$$eval('.dp-sprint',es=>es.map(e=>e.querySelector('a,strong').textContent)),['Sprint A','Sprint B','Sprint C','Sprint D','Unplanned']);
  assert.equal(await f.page.$$eval('.dp-today',es=>es.length),1);assert.equal(await f.page.$$eval('.dp-release',es=>es.length),4);
  assert.deepEqual(await f.page.$$eval('.dp-row-head',es=>es.map(e=>e.firstChild.textContent)),['X-9 Launch','No epic']);
  assert.match(await f.page.$eval('.dp-card[data-path="Tasks/A.md"]',e=>e.textContent),/X-3 blocks it and lands later, in Sprint C/);
  assert.equal(await f.cellOf('Tasks/D.md'),'');
  console.log('PASS sprints in order with today and releases, epic rows, a late blocker flagged and the Unplanned column');
  for(const scheme of ['light','dark']){
    await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);for(const[name,width,height]of[['desktop',1280,800],['phone',390,844]]){
      await f.page.setViewport({width,height});await f.page.waitForSelector('.delivery-plan');if(width<600){await f.page.keyboard.press('Escape');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
      await f.page.evaluate(()=>document.querySelector('.delivery-plan').scrollIntoView());
      await f.page.screenshot({path:`${OUT}/delivery-plan-${name}-${scheme}.png`});
      assert(await f.page.$eval('.delivery-plan',e=>e.getBoundingClientRect().right<=innerWidth+1),'the plan scrolls inside the page');
    }
  }
  await f.page.setViewport({width:1280,height:800});
  await f.drag('Tasks/A.md','Sprints/Sprint C.md');await f.page.waitForFunction(()=>document.querySelector('.dp-card[data-path="Tasks/A.md"]')?.closest('.dp-cell').dataset.sprint==='Sprints/Sprint C.md');
  assert.equal(f.writes.length,1);assert.match(f.writes[0].text,/sprint: "?\[\[Sprint C\]\]"?/);assert.match(f.writes[0].text,/custom: keep me/);assert.match(f.writes[0].body.message,/X-1: moved to Sprint C/);
  assert.doesNotMatch(await f.page.$eval('.dp-card[data-path="Tasks/A.md"]',e=>e.textContent),/blocks it/,'a blocker in the same sprint is no longer flagged');
  console.log('PASS a drag saves the new sprint in one commit and keeps the other fields');
  await f.page.select('select[aria-label="Sprint of X-4"]','Sprints/Sprint D.md');await f.page.waitForFunction(()=>document.querySelector('.dp-card[data-path="Tasks/D.md"]')?.closest('.dp-cell').dataset.sprint==='Sprints/Sprint D.md');
  assert.equal(f.writes.length,2);assert.match(f.docs['Tasks/D.md'],/sprint: "?\[\[Sprint D\]\]"?/);
  console.log('PASS the card menu plans an unplanned task (phone and keyboard)');
  await f.page.select('select[aria-label="Sprint of X-2"]','Sprints/Sprint C.md');await f.page.waitForFunction(()=>document.body.textContent.includes('is in progress, so it stays in Sprint B'));
  assert.equal(f.writes.length,2);assert.equal(await f.cellOf('Tasks/B.md'),'Sprints/Sprint B.md');
  console.log('PASS work in progress stays in the running sprint, with the reason');
  await finish(f);
  f=await fixture();f.docs['Tasks/C.md']=f.docs['Tasks/C.md'].replace('Sprint C','Sprint D');await f.page.select('select[aria-label="Sprint of X-3"]','Sprints/Sprint B.md');
  await f.page.waitForFunction(()=>document.body.textContent.includes('changed since this box was drawn'));assert.equal(f.writes.length,0);
  console.log('PASS a task changed since the plan was drawn is not moved');await finish(f);
  f=await fixture();f.conflict();await f.drag('Tasks/A.md','Sprints/Sprint A.md');await f.page.waitForFunction(()=>document.body.textContent.includes('Not changed:'));
  assert.equal(f.writes.length,1);assert.match(f.docs['Tasks/A.md'],/Sprint B/);console.log('PASS a save conflict leaves the sprint as it was');await finish(f);
  f=await fixture({readOnly:true});assert.equal(await f.page.$$('.dp-card select').then(es=>es.length),0);assert.equal(await f.page.$$('.dp-card[draggable="true"]').then(es=>es.length),0);
  console.log('PASS a read-only plan shows the timeline without move controls');await finish(f);
}finally{await browser.close();}
