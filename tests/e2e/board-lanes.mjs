// Fictional board fixtures; all GitHub requests intercepted and writes answered locally.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const task=(id,stage,worker,team="UI",kind="Story",parent="Epic")=>`---\nid: ${id}\nstage: ${stage}\nworker: "${worker}"\nteam: ${team}\nkind: ${kind}\nparent_task: "${parent?'[['+parent+']]':''}"\ncustom: keep me\n---\n# ${id}\n`;
async function fixture({mode="assignee",readOnly=false}={}){
  const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
  const docs={
    ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{status:{prop:"stage",values:["Ready","Doing","Done"]},assignee:{prop:"worker"},area:{prop:"team"},type:{prop:"kind"},part_of:{prop:"parent_task"}}}}),
    "Home.md":`# Board\n\n\`\`\`board\ncolumns: Ready, Doing, Done\nswimlanes: ${mode}\nlimits: Doing 1\n\`\`\`\n`,
    "Tasks/A.md":task("X-1","Ready","Ann Example","[UI, Core]"),
    "Tasks/B.md":task("X-2","Doing","Ben Example","Core","Bug"),
    "Tasks/C.md":task("X-3","Doing","","UI","Task",""),
    "Tasks/Epic.md":task("X-9","Ready","","","Epic",""),
    "Tasks/Other epic.md":task("X-10","Ready","","","Epic",""),
  };
  const writes=[],errors=[],requests=[];let conflict=false,offline=false;
  page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  page.on('request',async r=>{try{
    const u=new URL(r.url());if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
    if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
    if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
    requests.push({path:u.pathname,method:r.method()});
    if(offline)return r.abort('internetdisconnected');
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
    localStorage.clear();const repo={id:'lanes',label:'Board fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Tasks',vault:false};
    localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/lanes/Home.md');
  });await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.task-board .board-card');
  const drag=async(path,lane,status,from=null)=>page.evaluate(({path,lane,status,from})=>{
    const source=[...document.querySelectorAll('.board-card')].find(e=>e.dataset.path===path&&(from===null||e.closest(".board-lane").dataset.lane===from)),target=[...document.querySelectorAll('.board-lane')].find(e=>e.dataset.lane===lane)?.querySelector(`[data-status="${status}"]`),dataTransfer=new DataTransfer();
    if(!source||!target)throw Error('Missing drag source or target');source.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));target.dispatchEvent(new DragEvent('dragover',{bubbles:true,dataTransfer}));target.dispatchEvent(new DragEvent('drop',{bubbles:true,dataTransfer}));source.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer}));
  },{path,lane,status,from});
  return{page,context,docs,writes,errors,requests,drag,conflict:()=>{conflict=true;},offline:()=>{offline=true;}};
}
const finish=async f=>{assert.deepEqual(f.errors,[]);await f.context.close();};
try{
  let f=await fixture();
  assert.equal(await f.page.$$eval('.board-lane',es=>es.length),3);
  assert.match(await f.page.$eval('.board-over-limit',e=>e.textContent),/2 \/ 1 across all lanes.*Over limit/);
  await f.drag('Tasks/A.md','ben example','Doing');await f.page.waitForFunction(()=>[...document.querySelectorAll('[data-lane="ben example"] .board-card')].some(e=>e.dataset.path==='Tasks/A.md'));
  assert.equal(f.writes.length,1);assert.match(f.writes[0].text,/stage: Doing/);assert.match(f.writes[0].text,/worker: Ben Example/);assert.match(f.writes[0].text,/custom: keep me/);assert.match(f.writes[0].text,/parent_task:/);
  assert.match(await f.page.$eval('.board-over-limit',e=>e.textContent),/3 \/ 1/);
  console.log('PASS cross-lane and status drag saves both custom fields in one write, preserves other fields and permits WIP overflow');
  for(const scheme of ['light','dark']){
    await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);for(const[name,width,height]of[['desktop',1280,950],['phone',390,844]]){
      await f.page.setViewport({width,height});await f.page.waitForSelector('.task-board');if(width<600){await f.page.keyboard.press('Escape');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
      await f.page.evaluate(()=>{for(const e of document.querySelectorAll('*'))if(e.scrollTop)e.scrollTop=0;});await f.page.waitForFunction(()=>!document.querySelector('.toast'));
      if(width<600){
        await f.page.evaluate(()=>{for(const e of document.querySelectorAll('.board-columns')){const c=e.querySelector('[data-status="Doing"]');e.scrollLeft=c.offsetLeft-e.firstElementChild.offsetLeft;}});
        await f.page.waitForFunction(()=>{const e=document.querySelector('[data-lane="ben example"] [data-status="Doing"]');const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+1;});
      }
      await f.page.screenshot({path:`${OUT}/${name}-${scheme}.png`,fullPage:false,captureBeyondViewport:false});
      assert(await f.page.$eval('.task-board',e=>e.getBoundingClientRect().right<=innerWidth));
    }
  }
  await f.page.select('select[aria-label="Lane of X-1"]','');await f.page.waitForFunction(()=>document.querySelector('[data-lane=""] .board-card[data-path="Tasks/A.md"]'));
  assert.equal(f.writes.length,2);assert.match(f.docs['Tasks/A.md'],/worker: ""/);console.log('PASS phone lane picker clears an assignee without changing status');await finish(f);
  f=await fixture({mode:'area'});assert.equal(await f.page.$$eval('.board-card[data-path="Tasks/A.md"]',es=>es.length),2);
  await f.drag('Tasks/A.md','core','Ready','ui');await f.page.waitForFunction(()=>document.querySelectorAll('.board-card[data-path="Tasks/A.md"]').length===1);
  assert.equal(f.writes.length,1);assert.match(f.docs['Tasks/A.md'],/team: \["?Core"?\]/);console.log('PASS area move replaces the source area, deduplicates and keeps global WIP counts');await finish(f);
  f=await fixture({mode:'type'});await f.page.select('select[aria-label="Lane of X-1"]','bug');await f.page.waitForFunction(()=>document.querySelector('[data-lane="bug"] .board-card[data-path="Tasks/A.md"]'));
  assert.match(f.docs['Tasks/A.md'],/kind: Bug/);console.log('PASS type lane picker writes the configured type field');await finish(f);
  f=await fixture({mode:'epic'});await f.page.select('select[aria-label="Lane of X-1"]','tasks/other epic.md');await f.page.waitForFunction(()=>document.querySelector('[data-lane="tasks/other epic.md"] .board-card[data-path="Tasks/A.md"]'));
  assert.match(f.docs['Tasks/A.md'],/parent_task: "\[\[Tasks\/Other epic\]\]"/);console.log('PASS empty epic lane is a target and writes the configured parent field');await finish(f);
  f=await fixture();f.docs['Tasks/A.md']=f.docs['Tasks/A.md'].replace('Ann Example','Remote Worker');await f.page.select('select[aria-label="Lane of X-1"]','ben example');await f.page.waitForFunction(()=>document.body.textContent.includes('changed since this box was drawn'));
  assert.equal(f.writes.length,0);assert.match(f.docs['Tasks/A.md'],/Remote Worker/);console.log('PASS stale lane changes are refused before writing');await finish(f);
  f=await fixture();const before=f.docs['Tasks/A.md'];f.conflict();await f.drag('Tasks/A.md','ben example','Doing');await f.page.waitForFunction(()=>document.body.textContent.includes('Not changed:'));
  assert.equal(f.writes.length,1);assert.equal(f.docs['Tasks/A.md'],before);console.log('PASS a conflict applies neither the status nor lane field');await finish(f);
  f=await fixture();f.offline();await f.drag('Tasks/A.md','ben example','Doing');
  await f.page.waitForFunction(()=>document.querySelector('[data-lane="ben example"] .board-card[data-path="Tasks/A.md"]'));
  assert.equal(f.writes.length,0);console.log('PASS offline lane and status changes remain together in the device queue');await finish(f);
  f=await fixture({readOnly:true});assert.equal(await f.page.$$('.board-card select').then(es=>es.length),0);assert.equal(await f.page.$$('.board-card[draggable="true"]').then(es=>es.length),0);assert.equal(f.writes.length,0);console.log('PASS read-only boards show lanes and limits without change controls');await finish(f);
}finally{await browser.close();}
