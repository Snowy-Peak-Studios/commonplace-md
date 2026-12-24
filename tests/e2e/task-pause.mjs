// Fictional GitHub fixtures: inspect every write and never contact a remote service.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { noteProps } from "../../src/bases.js";
const BASE=process.env.BASE||"http://127.0.0.1:8846/", OUT=process.argv[2];
if(!OUT) throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
async function fixture({custom=false,readOnly=false}={}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);await page.setViewport({width:1280,height:900});
 const key=custom?"stage":"status",now=new Date(),date=days=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10);
 const task=(name,status,extra="")=>`---\nid: X-${name}\n${key}: ${status}\ntype: Task\nassignee: Example User (Agent)\nsprint: "[[Sprint now]]"\npriority: Medium\narea: Code\nwork_time: 3\nestimate: 2\n${extra}---\n# ${name}\nA saved body.\n`;
 const docs={
  ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{status:{prop:key,values:["To Do","In Progress","Testing","Paused","Done"]},type:{on:true},assignee:{on:true},sprint:{on:true},estimate:{on:true}}}}),
  "Tasks/Active.md":task("Active","In Progress",custom?"status: unrelated\n":""),
  "Tasks/Other.md":task("Other","In Progress"),
  "Tasks/Epic.md":task("Epic","In Progress").replace("type: Task","type: Epic").replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Part.md":task("Part","Paused",'part_of: "[[Epic]]"\npaused_since: "2026-01-01T00:00:00Z"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Claimed.md":task("Claimed","To Do").replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Finished.md":task("Finished","Done",'part_of: "[[Epic]]"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Board.md":"# Board\n```board\ncolumns: In Progress, Paused, Done\n```\n",
  "Inbox.md":"---\nowner: Example User\n---\n# Inbox\n```top-tasks\nowner: Example User\nrange: 20\n```\n",
  "Sprints/Sprint now.md":`---\nstart: ${date(-2)}\nend: ${date(10)}\n---\n# Sprint now\n\n\`\`\`sprint\nsprint: current\nshow: progress\n\`\`\`\n`,
 };
 const writes=[],errors=[],unexpected=[];let conflict=false,holdRead=false,releaseRead=null,holdWrite=false,releaseWrite=null;
 page.on("pageerror",e=>errors.push(e.message));await page.setRequestInterception(true);
 page.on("request",async r=>{try{
  const u=new URL(r.url());if(u.origin===new URL(BASE).origin||["data:","blob:"].includes(u.protocol))return r.continue();
  if(u.origin!=="https://api.github.com"){unexpected.push(r.url());return r.abort();}
  if(r.method()==="OPTIONS")return r.respond({status:204,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,PUT,POST,OPTIONS","Access-Control-Allow-Headers":"Authorization,Content-Type,Accept,X-GitHub-Api-Version"}});
  if(r.method()==="PUT"){
   const path=decodeURIComponent(u.pathname.split("/contents/")[1]),body=JSON.parse(r.postData()),text=Buffer.from(body.content,"base64").toString("utf8");writes.push({path,body,text});
   if(holdWrite){holdWrite=false;await new Promise(resolve=>{releaseWrite=resolve;});}
   if(conflict||readOnly||body.sha!==hash(docs[path]))return r.respond(json({message:"Changed"},409));
   docs[path]=text;return r.respond(json({content:{sha:hash(text)},commit:{sha:"saved"+writes.length}}));
  }
  if(u.pathname==="/graphql"){
   const q=JSON.parse(r.postData()).query;
   if(q.includes("defaultBranchRef"))return r.respond(json({data:{repository:{defaultBranchRef:{name:"main"},object:{text:docs[".commonplace.json"],oid:hash(docs[".commonplace.json"])}}}}));
   const repository={};for(const m of q.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)){const text=Object.values(docs).find(t=>hash(t)===m[2]);repository[m[1]]=text==null?null:{text};}return r.respond(json({data:{repository}}));
  }
  if(r.method()!=="GET"){unexpected.push(r.method()+" "+r.url());return r.respond(json({},403));}
  if(u.pathname==="/user")return r.respond(json({login:"example-user"}));
  if(u.pathname==="/user/repos")return r.respond(json([]));
  if(/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname))return r.respond(json({permissions:{push:!readOnly}}));
  if(u.pathname.includes("/commits/"))return r.respond({status:200,contentType:"text/plain",body:"main"});
  if(u.pathname.includes("/git/trees/"))return r.respond(json({tree:Object.entries(docs).map(([path,text])=>({path,type:"blob",sha:hash(text),size:Buffer.byteLength(text)})),truncated:false}));
  if(u.pathname.includes("/contents/")){
   const path=decodeURIComponent(u.pathname.split("/contents/")[1]);if(holdRead&&path==="Tasks/Active.md"){holdRead=false;await new Promise(resolve=>{releaseRead=resolve;});}
   const text=docs[path];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString("base64"),sha:hash(text)}));
  }
  return r.respond(json({},404));
 }catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
 await page.goto(BASE,{waitUntil:"networkidle0"});await page.evaluate(()=>{localStorage.clear();const repo={id:"pause",label:"Task pause",owner:"example-owner",repo:"example-notes",branch:"main",folder:"",home:"Tasks/Active.md",notes:"Tasks",vault:false};localStorage.setItem("commonplace:repos",JSON.stringify([repo]));localStorage.setItem("commonplace:token",JSON.stringify("fixture-token"));localStorage.setItem("commonplace:user",JSON.stringify({login:"example-user"}));localStorage.setItem("commonplace:discovery",JSON.stringify({at:Date.now()}));history.replaceState(null,"","#/pause/Tasks/Active.md");});await page.reload({waitUntil:"networkidle0"});await page.waitForSelector(readOnly?".preview h1":"#tf-"+key);
 const open=async path=>{await page.evaluate(path=>{location.hash="#/pause/"+path;},path);await page.waitForFunction(title=>document.querySelector(".preview h1")?.textContent===title,{},path.split("/").at(-1).replace(".md",""));};
 const action=async label=>{await page.waitForFunction(label=>document.querySelector('.task-pause-action')?.textContent===label,{},label);await tap();};
 // The app draws the button again after a save and when the window's width changes. page.focus() finds the button and then focuses it,
 // in two steps: drawn again in between, the old one got the focus and the key did nothing. So one step, and a click that waits until the button
 // stays still and finds it again if it's gone.
 const focus=async()=>assert.ok(await page.evaluate(()=>{const b=document.querySelector('.task-pause-action');b.focus();return document.activeElement===b;}),'the pause button takes the focus');
 const tap=()=>page.locator('.task-pause-action').click();
 const props=()=>noteProps(docs["Tasks/Active.md"]);
 return{focus,tap,context,page,docs,writes,errors,unexpected,key,open,action,props,conflict:()=>{conflict=true;},holdRead:()=>{holdRead=true;},releaseRead:()=>releaseRead?.(),hasRead:()=>!!releaseRead,holdWrite:()=>{holdWrite=true;},releaseWrite:()=>releaseWrite?.(),hasWrite:()=>!!releaseWrite};
}
try{
 let f=await fixture();
 await f.page.evaluate(()=>{window.pauseClock=Date.now();Date.now=()=>window.pauseClock;});
 await f.action("Pause");await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Resume');
 assert.equal(f.writes.length,1);assert.equal(f.props().status,"Paused");assert.ok(f.props().paused_since);assert.equal(f.props().assignee,"Example User (Agent)");assert.match(f.docs['Tasks/Active.md'],/A saved body/);
 await f.open("Inbox.md");await f.page.waitForSelector('.suggest-name');assert.equal(await f.page.$$eval('.suggest-name',els=>els.some(el=>!el.closest('.suggest-waiting')&&el.textContent.includes('Active'))),false,'paused work leaves the queue; it shows only on the Paused list');
 await f.open('Sprints/Sprint now.md');await f.page.waitForSelector('.sprint-paused');assert.match(await f.page.$eval('.sprint-paused',el=>el.textContent),/1 paused/);assert.match(await f.page.$eval('.sprint-done',el=>el.textContent),/0 of 1/);
 await f.open('Tasks/Active.md');await f.page.evaluate(()=>{window.pauseClock+=330000;});await f.action('Resume');await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Pause');
 assert.equal(f.writes.length,2);assert.equal(f.props().paused_minutes,5.5);assert.equal(f.props().paused_since,'');assert.equal(f.props().status,'In Progress');assert.equal(f.props().assignee,'Example User (Agent)');assert.match(await f.page.$eval('.task-active-time',el=>el.textContent),/3 min/);
 console.log('PASS atomic Pause/Resume, preserved owner/body, queue and sprint exclusion, net recorded AI time');
 await f.open('Board.md');await f.page.waitForSelector('select[aria-label="Status of X-Active"]');
 await f.page.select('select[aria-label="Status of X-Active"]','Paused');await f.page.waitForFunction(()=>!!document.querySelector('.board-column[data-status="Paused"] .board-card[data-path="Tasks/Active.md"]'));
 assert.equal(f.props().status,'Paused');assert.ok(f.props().paused_since);
 await f.page.evaluate(()=>{window.pauseClock+=60000;});
 await f.page.select('select[aria-label="Status of X-Active"]','In Progress');await f.page.waitForFunction(()=>!document.querySelector('.board-column[data-status="Paused"] .board-card[data-path="Tasks/Active.md"]'));
 assert.equal(f.props().paused_since,'');assert.equal(f.props().paused_minutes,6.5);
 console.log('PASS board status moves use the same atomic pause accounting');
 await f.open('Tasks/Active.md');
 // A precaution: were the button drawn again while it is being focused, the key would go nowhere. So wait until it stays the same.
 await f.page.waitForFunction(()=>{const now=document.querySelector('.task-pause-action'),last=window.lastButton;if(now&&last?.button===now)return performance.now()-last.since>500;window.lastButton={button:now,since:performance.now()};return false;},{polling:50});

 // The window crossing the width for a side-by-side editor draws the note again: not while its form is in use, or the press would do nothing.
 const wide=on=>f.page.waitForFunction(on=>matchMedia('(min-width: 1180px)').matches===on,{},on).then(()=>f.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,100)))));
 const text=label=>f.page.waitForFunction(label=>document.querySelector('.task-pause-action')?.textContent===label,{timeout:5000},label);
 await f.focus();await f.page.setViewport({width:1000,height:900});await wide(false);
 await f.page.keyboard.press('Enter');await text('Resume');
 const at=await f.page.$eval('.task-pause-action',b=>{b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2];});
 await f.page.mouse.move(...at);await f.page.mouse.down();const pressed=await f.page.$('.task-pause-action');
 await f.page.evaluate(()=>{window.crossed=false;matchMedia('(min-width: 1180px)').addEventListener('change',()=>{window.crossed=true;});});
 await f.page.setViewport({width:1280,height:900});await wide(true);
 assert.ok(await f.page.evaluate(()=>window.crossed));assert.ok(await pressed.evaluate(b=>b.isConnected),'a pressed button stays');
 // The button can have moved from under the mouse with the new width: then it's pressed again.
 await f.page.mouse.up();await pressed.evaluate(b=>{if(b.isConnected&&b.textContent==='Resume'&&!b.disabled)b.click();});await text('Pause');
 console.log('PASS a key press right after the window changes its width counts, and a pressed button stays');
 for(const scheme of ['light','dark']){
  await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
  for(const [name,width,height]of[['desktop',1280,900],['phone',390,844]]){
   await f.page.setViewport({width,height});await f.focus();await f.page.keyboard.press('Enter');await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Resume');
   // On a phone the file list covers the page at first: close it, so the screenshot shows the controls and a real click reaches them.
   if(width<600&&await f.page.evaluate(()=>document.querySelector('#side').getBoundingClientRect().right>1)){await f.page.keyboard.press('Escape');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
   await f.page.$eval('.task-pause',e=>e.scrollIntoView({block:'center'}));
   assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await f.page.screenshot({path:`${OUT}/${name}-${scheme}.png`});
   await f.page.evaluate(()=>{window.pauseClock+=60000;});
   if(width<600)assert.ok(await f.page.$eval('.task-pause-action',b=>b.getBoundingClientRect().height>=44),'a finger-sized button on a phone');
   if(width<600)await f.tap();else{await f.focus();await f.page.keyboard.press('Enter');}await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Pause');
   console.log(`PASS ${name} ${scheme}: ${width<600?'keyboard and a tap-sized click':'keyboard controls'}, readable pause duration and no overflow`);
  }
 }
 assert.equal(f.props().paused_minutes,10.5);
 await f.open('Tasks/Epic.md');await f.page.waitForSelector('.task-effective-status');assert.match(await f.page.$eval('.task-effective-status',el=>el.textContent),/Paused/);
 const children=[f.docs['Tasks/Part.md'],f.docs['Tasks/Finished.md']],count=f.writes.length;await f.action('Pause');await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Resume');assert.equal(f.writes.length,count+1);assert.equal(f.writes.at(-1).path,'Tasks/Epic.md');assert.deepEqual([f.docs['Tasks/Part.md'],f.docs['Tasks/Finished.md']],children);
 console.log('PASS derived epic pause and explicit one-note epic pause preserve child records');
 // a claimed To Do task pauses too, keeps who has it, shows on the paused list and resumes to To Do.
 await f.open('Tasks/Claimed.md');await f.action('Pause');await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Resume');
 const claimed=()=>noteProps(f.docs['Tasks/Claimed.md']);assert.equal(claimed().status,'Paused');assert.equal(claimed().paused_from,'To Do');assert.equal(claimed().assignee,'Example User (Agent)');
 await f.open('Inbox.md');await f.page.waitForSelector('.suggest-waiting summary');assert.match(await f.page.$eval('.suggest-waiting summary',el=>el.textContent),/Paused \(\d+\)/);
 await f.page.click('.suggest-waiting summary');
 await f.page.evaluate(()=>[...document.querySelectorAll('.suggest-waiting li')].find(li=>li.textContent.includes('Claimed'))?.querySelectorAll('button').forEach(b=>{if(b.textContent==='Resume')b.click();}));
 await f.page.waitForFunction(()=>![...document.querySelectorAll('.suggest-waiting li')].some(li=>li.textContent.includes('Claimed')),{timeout:15000});
 assert.equal(claimed().status,'To Do');assert.equal(claimed().paused_from,'');assert.equal(claimed().assignee,'Example User (Agent)');
 console.log('PASS a claimed To Do task pauses, keeps its assignee, and Resume from the paused list returns it to To Do');
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 f=await fixture({custom:true});await f.action('Pause');await f.page.waitForFunction(()=>document.querySelector('#tf-stage')?.value==='Paused');assert.equal(f.props().stage,'Paused');assert.equal(f.props().status,'unrelated');await f.page.select('#tf-stage','Done');await f.page.waitForFunction(()=>!document.querySelector('.task-pause-action'));assert.equal(f.props().paused_since,'');assert.equal(f.writes.length,2);console.log('PASS custom status property and status-picker exit close the pause in one write');await f.context.close();
 f=await fixture();f.docs['Tasks/Active.md']+='\nOutside edit.\n';await f.action('Pause');await f.page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Reload'));assert.equal(f.writes.length,0);assert.equal(f.props().status,'In Progress');console.log('PASS stale fresh revision refuses a write');await f.context.close();
 f=await fixture();f.conflict();await f.action('Pause');await f.page.waitForFunction(()=>document.querySelector('#toast')?.textContent.includes('Reload'));assert.equal(f.writes.length,1);assert.equal(f.props().status,'In Progress');assert.equal(f.props().paused_since,undefined);console.log('PASS a refused write preserves status and timing');await f.context.close();
 f=await fixture({readOnly:true});assert.equal(await f.page.$('.task-pause-action'),null);assert.equal(f.writes.length,0);console.log('PASS read-only tasks have no mutation controls');await f.context.close();
 f=await fixture();f.holdRead();await f.action('Pause');for(let i=0;i<50&&!f.hasRead();i++)await new Promise(r=>setTimeout(r,20));assert.ok(f.hasRead());await f.open('Tasks/Other.md');f.releaseRead();await new Promise(r=>setTimeout(r,100));assert.equal(f.writes.length,0);console.log('PASS leaving during the fresh read cancels the write');await f.context.close();
 f=await fixture();f.holdWrite();await f.action('Pause');for(let i=0;i<50&&!f.hasWrite();i++)await new Promise(r=>setTimeout(r,20));assert.ok(f.hasWrite());await f.page.click('#mode button:nth-child(2)');await f.page.waitForSelector('.cm-content');await f.page.click('.cm-content');await f.page.keyboard.down('Control');await f.page.keyboard.press('End');await f.page.keyboard.up('Control');await f.page.keyboard.type(' Typed during pause save.');f.releaseWrite();await f.page.waitForFunction(()=>document.querySelector('.task-pause-action')?.textContent==='Resume');await f.page.waitForFunction(()=>document.querySelector('#save-btn')&&!document.querySelector('#save-btn').disabled);assert.match(await f.page.$eval('.cm-content',el=>el.textContent),/Typed during pause save/);assert.equal(f.props().status,'Paused');assert.equal(f.writes.length,1);console.log('PASS typing during an accepted write remains an unsaved draft');assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
}finally{await browser.close();}
