// Fictional GitHub snapshots only; all remote calls intercepted, writes refused.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/", OUT=process.argv[2];
if(!OUT)throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const task=(stage,size=3,iteration="First",kind="Story")=>`---\nstage: ${stage}\nsize: ${size}\niteration: "[[${iteration}]]"\nkind: ${kind}\n---\n# Historical task\n`;
async function fixture({fail=false,fallback=false,noBlock=false,invalid=false}={}){
  const context=await browser.createBrowserContext(),page=await context.newPage(); await page.setBypassServiceWorker(true);
  const docs={
    ".commonplace.json":JSON.stringify({tasks:{folder:"Work",fields:{status:{prop:"stage",values:["Open","Doing","Shipped"]},sprint:{on:true,prop:"iteration",folder:"Cycles"},estimate:{on:true,prop:"size",unit:"points"},type:{prop:"kind"}}}}),
    "Home.md":noBlock?'# No charts\n':invalid?'# Invalid chart\n\n```sprint-chart\nshow: pie\n```\n':'# Sprint charts\n\n```sprint-chart\nshow: burndown\nsprint: First\n```\n\n```sprint-chart\nshow: velocity\nrange: 2\n```\n',
    "Cycles/First.md":'---\nstart: 2026-01-01\nend: 2026-01-03\n---\n# First\n',
    "Cycles/Second.md":'---\nstart: 2026-01-04\nend: 2026-01-06\n---\n# Second\n',
    "Work/Current.md":task("Shipped",fallback?'""':4,"Second"),
  };
  const states={
    base:{"Work/A.md":task("Open"),"Work/B.md":task("Open",2)},
    day1:{"Work/A.md":task("Open"),"Work/B.md":task("Open",2),"Work/Added.md":task("Open",4)},
    day2:{"Work/A.md":task("Shipped"),"Work/B.md":task("Open",2)},
    end1:{"Work/A.md":task("Shipped"),"Work/B.md":task("Shipped",2),"Work/Cancelled.md":task("Cancelled",8),"Work/Epic.md":task("Shipped",100,"First","Epic"),"Work/Unlinked.md":task("Shipped",7,"")},
    end2:{"Work/Current.md":docs["Work/Current.md"]},
  };
  const texts=new Map(Object.values({...docs,...Object.assign({},...Object.values(states))}).map(t=>[hash(t),t]));
  for(const state of Object.values(states))for(const text of Object.values(state))texts.set(hash(text),text);
  const requests=[],errors=[],writes=[]; let broken=fail;
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',async r=>{try{
    const u=new URL(r.url());
    if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
    if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
    if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
    requests.push({body:r.postData(),path:u.pathname,query:Object.fromEntries(u.searchParams),auth:r.headers().authorization,method:r.method()});
    if(u.pathname==='/graphql'){
      const b=JSON.parse(r.postData()),repository={};
      if(!/^query\b/.test(b.query.trim())){writes.push('Non-read GraphQL');return r.respond(json({},403));}
      if(b.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:{text:docs['.commonplace.json'],oid:hash(docs['.commonplace.json'])}}}}));
      for(const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g))repository[m[1]]=texts.has(m[2])?{__typename:'Blob',oid:m[2],text:texts.get(m[2]),isBinary:false,isTruncated:false}:null;
      return r.respond(json({data:{repository}}));
    }
    if(r.method()!=='GET'){writes.push(r.url());return r.respond(json({},403));}
    if(u.pathname==='/user')return r.respond(json({login:'example-user'}));
    if(u.pathname==='/user/repos')return r.respond(json([]));
    if(/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname))return r.respond(json({permissions:{push:false}}));
    if(u.pathname.endsWith('/commits')){
      if(broken)return r.respond(json({message:'Fixture history unavailable'},403));
      const day=u.searchParams.get('until')?.slice(0,10),sha=day<'2026-01-01'?'base':day==='2026-01-01'?'day1':day==='2026-01-02'?'day2':day<'2026-01-06'?'end1':'end2';
      return r.respond(json([{sha}]));
    }
    if(u.pathname.includes('/commits/'))return r.respond({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:'pinned-head'});
    if(u.pathname.includes('/git/trees/')){
      const ref=decodeURIComponent(u.pathname.split('/git/trees/')[1]),state=states[ref],source=state||docs;
      const tree=Object.entries(source).map(([path,text])=>({path:'Vault/'+path,type:'blob',sha:hash(text),size:Buffer.byteLength(text)}));
      if(state)tree.push({path:'Other/Work/Hidden.md',type:'blob',sha:'secret'});
      return r.respond(json({tree,truncated:false}));
    }
    if(u.pathname.includes('/git/blobs/')){const text=texts.get(u.pathname.split('/git/blobs/')[1]);return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64')}));}
    if(u.pathname.includes('/contents/')){const path=decodeURIComponent(u.pathname.split('/contents/')[1]).replace(/^Vault\//,''),text=docs[path];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));}
    return r.respond(json({},404));
  }catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
  await page.goto(BASE,{waitUntil:'networkidle0'});
  await page.evaluate(()=>{
    localStorage.clear();
    const repo={id:'charts',label:'Chart fixture',owner:'other-owner',repo:'example-notes',branch:'feature/charts',folder:'Vault',home:'Home.md',inbox:'Home.md',notes:'Work',vault:false};
    localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('main-fixture'));
    localStorage.setItem('commonplace:tokens',JSON.stringify({'other-owner':{token:'owner-fixture',login:'example-user'}}));
    localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/charts/Home.md');
  });
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.note-body');
  return{page,context,requests,errors,writes,repair:()=>{broken=false;}};
}
const finish=async f=>{assert.deepEqual(f.errors,[]);assert.deepEqual(f.writes,[]);await f.context.close();};
try{
  let f=await fixture();
  const ready=async()=>f.page.waitForFunction(()=>document.querySelectorAll('.sprint-chart svg[role="img"]').length===2).catch(async e=>{console.log(await f.page.$eval('.note-body',x=>x.innerText));console.log(f.errors);throw e;});
  await ready();
  const values=await f.page.$$eval('.sprint-chart tbody',es=>es.map(e=>[...e.rows].map(r=>[...r.cells].map(c=>c.textContent))));
  assert.deepEqual(values[0].map(r=>Number(r[1])),[5,9,2,0]);assert.deepEqual(values[0].map(r=>Number(r[2])),[5,3.33,1.67,0]);
  assert.deepEqual(values[1].map(r=>Number(r[1])),[5,4]);
  assert.match(await f.page.$$eval(".sprint-chart",es=>es[1].textContent),/1 completed task has no sprint/);
  for(const scheme of ['light','dark']){
    await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
    for(const [name,width,height]of[['desktop',1280,1000],['phone',390,844]]){
      await f.page.setViewport({width,height});
      if(width<600&&await f.page.$eval('body',e=>e.classList.contains('side-open'))){await f.page.click('#side-close');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
      await ready();if(width<600){await f.page.keyboard.press('Escape');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
      await f.page.evaluate(()=>{for(const e of document.querySelectorAll('*'))if(e.scrollTop)e.scrollTop=0;});
      await f.page.screenshot({path:`${OUT}/${name}-${scheme}.png`,fullPage:true});
      assert(await f.page.$$eval('.sprint-chart',es=>es.every(e=>e.getBoundingClientRect().right<=innerWidth)));
      const charts = await f.page.$$(".sprint-chart"); await charts[1].screenshot({ path: `${OUT}/velocity-${name}-${scheme}.png` });
    }
  }
  for(const r of f.requests.filter(r=>r.path.endsWith('/commits'))){assert.equal(r.query.sha,'pinned-head');assert.equal(r.auth,'Bearer owner-fixture');}
  assert(!f.requests.some(r=>r.path.endsWith('/secret')));

  const chartQueries=()=>f.requests.filter(r=>r.path==='/graphql'&&r.body?.includes('isTruncated'));
  assert(chartQueries().length>0);assert(chartQueries().every(r=>r.auth==='Bearer owner-fixture'));
  assert(!f.requests.some(r=>r.path.includes('/git/blobs/')));
  const before=chartQueries().length;
  // Route away and back without reloading: historical content remains in this client's memory.
  await f.page.evaluate(()=>{location.hash='#/charts/Cycles/First.md';});await f.page.waitForFunction(()=>!document.querySelector('.sprint-chart'));
  await f.page.evaluate(()=>{location.hash='#/charts/Home.md';});await ready();
  assert.equal(chartQueries().length,before);
  console.log('PASS historical GraphQL batching, reopen cache, pinned owner and folder, chart values and four layouts');await finish(f);
  f=await fixture({fallback:true});await ready();
  assert.match(await f.page.$$eval('.sprint-chart',es=>es[1].innerText),/all values use task counts/);
  assert.deepEqual(await f.page.$$eval('.sprint-chart tbody',es=>[...es[1].rows].map(r=>Number(r.cells[1].textContent))),[2,1]);
  console.log('PASS velocity falls back to one task-count unit across all selected sprints');await finish(f);
  f=await fixture({fail:true});await f.page.waitForFunction(()=>document.querySelector('.sprint-chart')?.textContent.includes('History unavailable'));
  assert.equal(await f.page.$$('.sprint-chart svg[role="img"]').then(es=>es.length),0);f.repair();
  for(const button of await f.page.$$('.sprint-chart .chart-content > .btn'))await button.click();await ready();
  console.log('PASS unavailable history shows no partial chart, and retry recovers');await finish(f);
  f=await fixture({invalid:true});assert.match(await f.page.$eval('.sprint-chart',e=>e.textContent),/show: burndown or show: velocity/);
  assert.equal(f.requests.filter(r=>r.path.endsWith('/commits')).length,0);await finish(f);
  f=await fixture({noBlock:true});assert.equal(await f.page.$$('.sprint-chart').then(es=>es.length),0);assert.equal(f.requests.filter(r=>r.path.endsWith('/commits')).length,0);
  await f.page.evaluate(async()=>{
    const{LocalSource}=await import(new URL('src/local.js',location.href));const repo={id:'local-chart',label:'Local chart fixture',local:'browser',owner:'',repo:'',branch:'',folder:'',home:'Home.md',notes:'Work',vault:false};
    await new LocalSource().create(repo,{seed:[{path:'Home.md',bytes:new TextEncoder().encode('# Local\n\n```sprint-chart\nshow: burndown\n```\n')}]});
    for(const key of ['token','tokens','user'])localStorage.removeItem('commonplace:'+key);localStorage.setItem('commonplace:repos',JSON.stringify([repo]));history.replaceState(null,'','#/local-chart/Home.md');
  });f.requests.length=0;await f.page.reload({waitUntil:'networkidle0'});await f.page.waitForFunction(()=>document.querySelector('.sprint-chart')?.textContent.includes('local vaults'));
  assert.equal(f.requests.length,0);console.log('PASS invalid/no-block make no history calls; local/no-token vault explains unavailable history without network');await finish(f);
}finally{await browser.close();}
