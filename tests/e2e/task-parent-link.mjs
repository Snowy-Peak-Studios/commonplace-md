// Fictional GitHub fixtures: inspect every write and never contact a remote service.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { noteProps } from "../../src/bases.js";
const BASE=process.env.BASE||"http://127.0.0.1:8851/", OUT=process.argv[2];
if(!OUT) throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
async function fixture({custom=false,readOnly=false}={}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);await page.setViewport({width:1280,height:900});
 const key=custom?"stage":"status",now=new Date(),date=days=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10);
 const task=(name,status,extra="")=>`---\nid: X-${name}\n${key}: ${status}\ntype: Task\nassignee: Example User (Agent)\nsprint: "[[Sprint now]]"\npriority: Medium\narea: Code\nwork_time: 3\nestimate: 2\n${extra}---\n# ${name}\nA saved body.\n`;
 const parentProp=custom?'parent_task':'part_of';
 const child=(name,parent)=>task(name,'To Do',parentProp+': '+JSON.stringify(parent)+'\n');
 const docs={
  '.commonplace.json':JSON.stringify({tasks:{folder:'Tasks',fields:{status:{prop:key,on:true},type:{on:true},part_of:{prop:parentProp,on:true},sprint:{on:false}}}}),
  'Tasks/Active.md':child('Active','[[Parent]]'),
  'Tasks/Parent.md':task('Parent','To Do').replace('type: Task','type: Epic'),
  'Tasks/Missing.md':child('Missing','[[Gone]]'),
  'Tasks/Blank.md':child('Blank',''),
  'Tasks/Self.md':child('Self','[[Self]]'),
  'Tasks/Other page.md':child('Other page','[[Home]]'),
  'Tasks/By ID.md':child('By ID','X-Parent'),
  'Home.md':'# Home\nNot a task.\n',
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
 const action=async label=>{await page.waitForFunction(label=>document.querySelector('.task-pause-action')?.textContent===label,{},label);await page.click('.task-pause-action');};
 const props=()=>noteProps(docs["Tasks/Active.md"]);
 return{context,page,docs,writes,errors,unexpected,key,open,action,props,conflict:()=>{conflict=true;},holdRead:()=>{holdRead=true;},releaseRead:()=>releaseRead?.(),hasRead:()=>!!releaseRead,holdWrite:()=>{holdWrite=true;},releaseWrite:()=>releaseWrite?.(),hasWrite:()=>!!releaseWrite};
}
/**
 * Where the link to the parent is, once it has stayed in one place for 200 ms. The app can draw the note again after the window changes its width.
 * page.$eval() finds an element and measures it in two steps: drawn again in between, the old link is 0 pixels high. So one step here.
 */
const linkBox=async page=>{await page.evaluate(()=>{window.lastLink=null;});return(await page.waitForFunction(()=>{
 const link=document.querySelector('.task-parent-link'),b=link?.getBoundingClientRect(),now=b&&[b.x,b.y,b.width,b.height],last=window.lastLink;
 if(b&&last?.link===link&&String(last.now)===String(now))return performance.now()-last.since>=200&&{x:b.x+b.width/2,y:b.y+b.height/2,width:b.width,height:b.height};
 window.lastLink={link,now,since:performance.now()};return false;
},{polling:50})).jsonValue();};
const focusLink=async page=>assert.ok(await page.evaluate(()=>{const e=document.querySelector('.task-parent-link');e.focus();return document.activeElement===e;}),'the link takes the focus');
try{
 let f=await fixture();const original=JSON.stringify(f.docs);await f.page.waitForSelector('.task-parent-link');assert.ok(await f.page.$('#tf-part_of'));await f.page.evaluate(()=>dispatchEvent(new Event('beforeprint')));assert.equal(await f.page.$('#print-note .task-parent-link'),null);await f.page.evaluate(()=>dispatchEvent(new Event('afterprint')));console.log('PASS print/PDF snapshot omits the parent navigation control');assert.match(await f.page.$eval('.task-parent-link',e=>e.getAttribute('aria-label')),/Open parent task Parent/);await linkBox(f.page);await focusLink(f.page);await f.page.keyboard.press('Enter');await f.page.waitForFunction(()=>document.querySelector('.preview h1')?.textContent==='Parent');assert.equal(f.writes.length,0);assert.equal(JSON.stringify(f.docs),original);console.log('PASS parent link navigates with Enter while retaining the editable parent picker; no saves');
 for(const name of['Missing','Blank','Self','Other page']){await f.open('Tasks/'+name+'.md');await f.page.waitForSelector('#tf-part_of');assert.equal(await f.page.$('.task-parent-link'),null,name);}
 await f.open('Tasks/By ID.md');await f.page.waitForSelector('.task-parent-link');assert.match(await f.page.$eval('.task-parent-link',e=>e.getAttribute('href')),/Tasks\/Parent\.md$/);assert.equal(f.writes.length,0);console.log('PASS missing, blank, self and non-task targets have no unsafe link; task IDs resolve');
 await f.open('Tasks/Active.md');for(const scheme of['light','dark']){await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);for(const[name,width,height]of[['desktop',1280,900],['phone',390,844]]){await f.page.setViewport({width,height});if(width<600&&await f.page.$eval('body',e=>e.classList.contains('side-open')))await f.page.locator('#side-close').click();if(width<600)await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);const size=await linkBox(f.page);assert.equal(await f.page.evaluate(()=>innerWidth),width);assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.ok(size.height>=44&&size.width>=44,`a finger-sized link: ${name} ${scheme}, ${size.width} by ${size.height}`);await f.page.screenshot({path:OUT+'/'+name+'-'+scheme+'.png'});}}
 await f.page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});const box=await linkBox(f.page);await f.page.touchscreen.tap(box.x,box.y);await f.page.waitForFunction(()=>document.querySelector('.preview h1')?.textContent==='Parent');assert.equal(f.writes.length,0);console.log('PASS desktop/phone light/dark, no sideways overflow and a touch-sized link that navigates on tap');
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 f=await fixture({custom:true});await f.page.waitForSelector('.task-parent-link');assert.ok(await f.page.$('#tf-parent_task'));await f.page.locator('.task-parent-link').click();await f.page.waitForFunction(()=>document.querySelector('.preview h1')?.textContent==='Parent');assert.equal(f.writes.length,0);assert.deepEqual(f.errors,[]);console.log('PASS renamed parent property uses the correct saved value');await f.context.close();
 f=await fixture({readOnly:true});await f.page.waitForSelector('.task-parent-link');assert.equal(await f.page.$('#tf-part_of'),null);await f.page.locator('.task-parent-link').click();await f.page.waitForFunction(()=>document.querySelector('.preview h1')?.textContent==='Parent');assert.equal(f.writes.length,0);assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);console.log('PASS read-only tasks expose navigation without edit controls or saves');await f.context.close();
 f=await fixture();await f.page.waitForSelector('.task-parent-link');await f.page.locator('#mode button:nth-child(2)').click();await f.page.locator('.cm-content').click();await f.page.keyboard.down('Control');await f.page.keyboard.press('End');await f.page.keyboard.up('Control');await f.page.keyboard.type('\nUnsaved child text');await f.page.locator('.task-parent-link').click();await f.page.waitForSelector('dialog[open]');await f.page.evaluate(()=>[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Stay').click());assert.equal(await f.page.$eval('.preview h1',e=>e.textContent),'Active');assert.match(await f.page.$eval('.cm-content',e=>e.textContent),/Unsaved child text/);assert.equal(f.writes.length,0);assert.deepEqual(f.errors,[]);console.log('PASS parent navigation uses the normal unsaved-draft confirmation; Stay retains edits');await f.context.close();
}finally{await browser.close();}
