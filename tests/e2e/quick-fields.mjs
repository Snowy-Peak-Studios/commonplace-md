// Two changes of one task, one right after the other: both are saved. A made-up GitHub, whose writes can be held back.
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
async function fixture({custom=false,readOnly=false,own=null}={}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);page.setDefaultTimeout(10000);await page.setViewport({width:1280,height:900});
 const key=custom?"stage":"status",now=new Date(),date=days=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10);
 const task=(name,status,extra="")=>`---\nid: X-${name}\n${key}: ${status}\ntype: Task\nassignee: Example User (Agent)\nsprint: "[[Sprint now]]"\npriority: Medium\narea: Code\nwork_time: 3\nestimate: 2\n${extra}---\n# ${name}\nA saved body.\n`;
 const docs={
  ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{status:{prop:key,values:["To Do","In Progress","Testing","Paused","Done"]},type:{on:true},assignee:{on:true},sprint:{on:true},estimate:{on:true}},...(own?{custom:own}:{})}}),
  "Tasks/Active.md":task("Active","In Progress",custom?"status: unrelated\n":""),
  "Tasks/Other.md":task("Other","In Progress").replace("area: Code","area: Docs"),
  "Tasks/Linked.md":task("Linked","In Progress",'blocked_by: ["[[Other]]", "[[Part]]", "[[Epic]]"]\n')+"\n```relations\n```\n",
  "Tasks/Free.md":task("Free","To Do").replace("assignee: Example User (Agent)",'assignee: ""').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Epic.md":task("Epic","In Progress").replace("type: Task","type: Epic").replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Part.md":task("Part","Paused",'part_of: "[[Epic]]"\npaused_since: "2026-01-01T00:00:00Z"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Claimed.md":task("Claimed","To Do").replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Finished.md":task("Finished","Done",'part_of: "[[Epic]]"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Clash.md":task("Clash","To Do").replace("# Clash",'<h1 id="tfgroup-0">Clash</h1>'),
  "Board.md":"# Board\n```board\ncolumns: In Progress, Paused, Done\n```\n",
  "Inbox.md":"---\nowner: Example User\n---\n# Inbox\n```top-tasks\nowner: Example User\nrange: 20\nfields: state, priority, area\n```\n",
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
 const action=async label=>{await page.waitForFunction(label=>document.querySelector('.task-pause-action')?.textContent===label,{},label);await page.click('.task-pause-action');};
 const props=()=>noteProps(docs["Tasks/Active.md"]);
 return{context,page,docs,writes,errors,unexpected,key,open,action,props,conflict:()=>{conflict=true;},holdRead:()=>{holdRead=true;},releaseRead:()=>releaseRead?.(),hasRead:()=>!!releaseRead,holdWrite:()=>{holdWrite=true;},releaseWrite:()=>releaseWrite?.(),hasWrite:()=>!!releaseWrite};
}
const until=async(what,test,ms=8000)=>{for(const end=Date.now()+ms;!await test();await new Promise(r=>setTimeout(r,20)))if(Date.now()>end)throw Error("Timed out: "+what);};
const said=page=>page.$eval("#toast",e=>e.textContent);
const steady=f=>f.page.waitForFunction(()=>!document.querySelector(".task-form :disabled"));
try{
 let f=await fixture();const file="Tasks/Active.md",value=(id,page=f.page)=>page.$eval(id,e=>e.value);
 // 1. A second and a third field, picked while the first is still being saved.
 f.holdWrite();await f.page.select("#tf-priority","High");await until("the first write",()=>f.hasWrite());
 await f.page.select("#tf-type","Bug");await f.page.$eval("#tf-estimate",e=>{e.value="5";e.dispatchEvent(new Event("change"));});
 await new Promise(r=>setTimeout(r,300));
 assert.equal(f.writes.length,1,"the others wait");assert.equal(await value("#tf-type"),"Bug");assert.equal(await f.page.$eval("#tf-type",e=>e.disabled),true);
 f.releaseWrite();
 await until("all three",()=>f.props().priority==="High"&&f.props().type==="Bug"&&f.props().estimate===5);
 assert.equal(f.writes.length,3);await steady(f);
 assert.deepEqual([await value("#tf-priority"),await value("#tf-type"),await value("#tf-estimate")],["High","Bug","5"]);
 assert.match(await said(f.page),/Estimate/);assert.match(f.docs[file],/A saved body/);
 console.log("PASS three fields changed quickly are saved one after another, in three commits");
 // 2. By keyboard: a letter picks a value, Tab goes on to the next field.
 await f.page.select("#tf-priority","Low");await until("Low",()=>f.props().priority==="Low");await steady(f);
 f.holdWrite();const held=f.writes.length;await f.page.focus("#tf-type");await f.page.keyboard.type("T");await until("the held write",()=>f.writes.length===held+1);
 await f.page.focus("#tf-estimate");await f.page.keyboard.press("End");await f.page.keyboard.type("0");await f.page.keyboard.press("Tab");await new Promise(r=>setTimeout(r,100));f.releaseWrite();
 await until("both by keyboard",()=>f.props().type==="Task"&&f.props().estimate===50);await steady(f);
 console.log("PASS by keyboard too");
 // 3. Pausing right after a field.
 f.holdWrite();const was=f.writes.length;await f.page.select("#tf-priority","High");await until("the held write",()=>f.writes.length===was+1);
 await f.page.select("#tf-status","Paused");f.releaseWrite();
 await until("paused",()=>f.props().status==="Paused");assert.equal(f.props().priority,"High");assert.ok(f.props().paused_since);assert.equal(f.writes.length,was+2);
 console.log("PASS a pause waits for the field before it");
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 // 4. Text typed while a field is saved, then a second field, then Save during a save.
 f=await fixture();f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());
 await f.page.click("#mode button:nth-child(2)");await f.page.waitForSelector(".cm-content");await f.page.click(".cm-content");
 await f.page.keyboard.down("Control");await f.page.keyboard.press("End");await f.page.keyboard.up("Control");await f.page.keyboard.type("Typed meanwhile.");
 await f.page.keyboard.down("Control");await f.page.keyboard.press("s");await f.page.keyboard.up("Control");await new Promise(r=>setTimeout(r,200));
 assert.equal(f.writes.length,1,"Save waits for the field");f.releaseWrite();
 await until("the text",()=>f.docs[file].includes("Typed meanwhile."));assert.equal(f.props().priority,"High");assert.equal(f.writes.length,2);
 await f.page.waitForFunction(()=>document.querySelector("#save-btn").disabled);assert.match(await f.page.$eval(".cm-content",e=>e.textContent),/Typed meanwhile/);
 console.log("PASS text typed meanwhile stays, and Save goes after the field");await f.context.close();
 // 5. Leaving the note with a change waiting.
 f=await fixture();f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await f.page.select("#tf-type","Bug");
 await f.open("Tasks/Other.md");f.releaseWrite();await until("both",()=>f.props().priority==="High"&&f.props().type==="Bug");
 assert.equal(noteProps(f.docs["Tasks/Other.md"]).type,"Task");assert.equal(await value("#tf-type",f.page),"Task");
 await f.open(file);await f.page.waitForFunction(()=>document.querySelector("#tf-type")?.value==="Bug");
 console.log("PASS leaving the note keeps the change that waited");await f.context.close();
 // Back before both are saved: the note opens with both, and takes the next change.
 f=await fixture();f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await f.page.select("#tf-type","Bug");
 await f.open("Tasks/Other.md");await f.page.evaluate(()=>{location.hash="#/pause/Tasks/Active.md";});await new Promise(r=>setTimeout(r,200));f.releaseWrite();
 await f.page.waitForFunction(()=>document.querySelector(".preview h1")?.textContent==="Active"&&document.querySelector("#tf-type")?.value==="Bug"&&document.querySelector("#tf-priority").value==="High");
 await f.page.select("#tf-priority","Low");await until("the next change",()=>f.props().priority==="Low");assert.equal(f.props().type,"Bug");
 console.log("PASS coming back before they are saved shows them, and the next change is saved");
 // Closing the page meanwhile asks first.
 let asked=0;f.page.on("dialog",d=>{asked++;return d.dismiss();});
 f.holdWrite();const n=f.writes.length;await f.page.click(".preview h1");await f.page.select("#tf-priority","High");await until("the held write",()=>f.writes.length===n+1);
 await f.page.close({runBeforeUnload:true});await until("the question",()=>asked);f.releaseWrite();await until("saved",()=>f.props().priority==="High");
 console.log("PASS closing the page while a field is saved asks first");await f.context.close();
 // A draft put back while a field is saved: it must not take the field's new version for its own.
 f=await fixture();const first=f.docs[file];f.page.on("dialog",d=>d.accept());await f.page.click("#mode button:nth-child(2)");await f.page.waitForSelector(".cm-content");await f.page.click(".cm-content");
 await f.page.keyboard.down("Control");await f.page.keyboard.press("End");await f.page.keyboard.up("Control");await f.page.keyboard.type("Draft line.");await new Promise(r=>setTimeout(r,800));
 f.docs[file]=first.replace("# Active","# Active\nTheir line.");await f.page.reload({waitUntil:"networkidle0"});await f.page.waitForSelector(".banner.draft");await f.page.click("#mode button:nth-child(1)");await f.page.waitForSelector("#tf-priority");
 const restore=()=>f.page.evaluate(()=>[...document.querySelectorAll(".banner.draft button")].find(b=>b.textContent==="Restore them").click());
 f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await restore();
 await f.page.waitForFunction(()=>document.querySelector("#toast").textContent.includes("Wait for the current save"));f.releaseWrite();await until("the field",()=>f.props().priority==="High");await steady(f);
 await restore();await f.page.waitForFunction(()=>!document.querySelector("#save-btn").disabled);await f.page.click("#save-btn");
 await f.page.waitForFunction(()=>/changed on GitHub since you opened it/.test(document.querySelector("dialog[open]")?.textContent));
 assert.match(f.docs[file],/Their line\./);assert.equal(f.props().priority,"High");
 console.log("PASS restoring a draft waits for the field, and Save then compares both versions");await f.context.close();
 // 6. A real clash: both are refused, nothing is written over, and what was picked stays to be seen.
 f=await fixture();f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await f.page.select("#tf-type","Bug");
 f.docs[file]+="Written elsewhere.\n";const theirs=f.docs[file];f.releaseWrite();await until("both refused",()=>f.writes.length===2);await steady(f);
 await f.page.waitForFunction(()=>document.querySelector("#toast").textContent.includes("Reload it first"));assert.equal(f.docs[file],theirs);assert.equal(await value("#tf-type"),"Bug");
 console.log("PASS a note changed elsewhere is still never written over");await f.context.close();
 // 7. Two relations taken out quickly: neither comes back.
 f=await fixture();await f.open("Tasks/Linked.md");await f.page.waitForFunction(()=>document.querySelectorAll(".relations .icon-btn").length===3);
 f.holdWrite();const out=name=>f.page.evaluate(name=>[...document.querySelectorAll(".relations .icon-btn")].find(b=>b.title.includes(name)).click(),name);
 await out("Other");await until("the held write",()=>f.hasWrite());await out("Part");f.releaseWrite();
 await until("one relation left",()=>JSON.stringify(noteProps(f.docs["Tasks/Linked.md"]).blocked_by)==='["[[Epic]]"]');assert.equal(f.writes.length,2);
 console.log("PASS two relations taken out quickly");await f.context.close();
 // 8. Two pickers of one row in Tasks for today.
 f=await fixture();await f.open("Inbox.md");const pick=(label,to)=>f.page.select(`select[aria-label="${label} of Free"]`,to);
 await f.page.waitForSelector('select[aria-label="Priority of Free"]');f.holdWrite();await pick("Priority","High");await until("the held write",()=>f.hasWrite());
 await pick("Area","Docs");f.releaseWrite();const free=()=>noteProps(f.docs["Tasks/Free.md"]);
 await until("both in the box",()=>free().priority==="High"&&free().area==="Docs");assert.equal(f.writes.length,2);
 console.log("PASS two pickers of one task in Tasks for today");
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 // 9. How it looks while a change waits.
 for(const [name,width,height] of [["desktop",1280,900],["phone",390,844]]){
  f=await fixture();await f.page.setViewport({width,height});await new Promise(r=>setTimeout(r,400));await f.page.waitForSelector("#tf-priority");
  f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await f.page.select("#tf-type","Bug");
  await f.page.$eval("#tf-type",e=>e.scrollIntoView({block:"center"}));
  for(const scheme of ["light","dark"]){await f.page.emulateMediaFeatures([{name:"prefers-color-scheme",value:scheme}]);await new Promise(r=>setTimeout(r,200));
   assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.equal(await value("#tf-type",f.page),"Bug");
   await f.page.screenshot({path:`${OUT}/waiting-${name}-${scheme}.png`});}
  f.releaseWrite();await until("both",()=>f.props().priority==="High"&&f.props().type==="Bug");await f.context.close();
 }
 console.log("PASS desktop and phone, light and dark: the picked values show while they wait");
 // 10. By touch: Pause tapped while a field is saved.
 f=await fixture();await f.page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});await f.page.reload({waitUntil:"networkidle0"});await f.page.waitForSelector(".task-pause-action");
 f.holdWrite();await f.page.select("#tf-priority","High");await until("the held write",()=>f.hasWrite());await f.page.tap(".task-pause-action");
 await new Promise(r=>setTimeout(r,200));assert.equal(f.writes.length,1);f.releaseWrite();await until("both by touch",()=>f.props().priority==="High"&&f.props().status==="Paused");
 console.log("PASS by touch: a tap on Pause waits for the field");await f.context.close();
 // 11. The fields stand in named groups, with the RICE score's parts and the project's own fields in groups of their own.
 const own=[{name:"Component",kind:"choice",values:["App","Docs"]},...["Reach","Impact","Confidence","Effort"].map(name=>({name,kind:"number"})),{name:"Work time (AI only, minutes)",prop:"work_time",kind:"number"}];
 f=await fixture({own});await f.page.waitForSelector("#tf-reach");const before=f.docs[file];
 const groups=()=>f.page.$$eval(".task-form [role=group]",all=>all.map(g=>[document.getElementById(g.getAttribute("aria-labelledby")).textContent,...[...g.querySelectorAll(".input")].map(e=>e.id.slice(3))]));
 const expected=[["Required","type","priority","area","requested_by"],["Status","status","assignee"],["Planning","part_of","sprint","estimate","due"],["RICE","reach","impact","confidence","effort"],["Custom fields","component","work_time"]];
 assert.deepEqual(await groups(),expected);assert.equal(f.docs[file],before);assert.equal(f.writes.length,0);assert.equal(await value("#tf-work_time",f.page),"3");
 // Tab goes through the fields in the order they are shown, from group to group.
 await f.page.focus("#tf-type");const order=["type"];while(order.length<expected.flat().length-expected.length){await f.page.keyboard.press("Tab");order.push(await f.page.evaluate(()=>document.activeElement.id.slice(3)));if(order.length>40)break;}
 // A date box has a stop for each of its parts.
 assert.deepEqual([...new Set(order)].slice(0,8),["type","priority","area","requested_by","status","assignee","part_of","sprint"]);
 await f.page.focus("#tf-reach");await f.page.keyboard.type("20");await f.page.keyboard.press("Tab");await until("Reach",()=>f.props().reach===20);await steady(f);
 assert.equal(await f.page.evaluate(()=>document.activeElement.id),"tf-impact");
 await f.page.select("#tf-component","Docs");await until("Component",()=>f.props().component==="Docs");await steady(f);
 assert.equal(f.writes.length,2);assert.equal(f.docs[file].replace(/^(reach|component): .*\n/gm,""),before);
 console.log("PASS the fields stand in named groups, and a field of each kind of group is saved as one line");
 for(const [name,width,height] of [["desktop",1280,900],["tablet",900,1000],["phone",390,844],["small-phone",320,700]]){
  await f.page.setViewport({width,height});await new Promise(r=>setTimeout(r,400));await f.page.$eval(".task-form",e=>{document.activeElement.blur();document.querySelector("#toast").hidden=true;e.scrollIntoView();});
  assert.deepEqual(await groups(),expected);
  assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll(".task-form .input")].every(e=>{const r=e.getBoundingClientRect(),l=document.querySelector(`label[for="${e.id}"]`).getBoundingClientRect();return r.width>=90&&r.right<=innerWidth&&l.right<=r.left&&l.top<r.bottom&&l.bottom>r.top;})),"every field fits beside its label at "+width);
  for(const scheme of ["light","dark"]){await f.page.emulateMediaFeatures([{name:"prefers-color-scheme",value:scheme}]);await new Promise(r=>setTimeout(r,200));await (await f.page.$(".task-form")).screenshot({path:`${OUT}/groups-${name}-${scheme}.png`});}
 }
 console.log("PASS the groups fit on desktop and phone");
 // On paper, upright and on its side: two pairs a row, with a value never narrower than half its fair share.
 await f.page.setViewport({width:1280,height:900});await f.page.evaluate(()=>dispatchEvent(new Event("beforeprint")));await f.page.emulateMediaType("print");
 for(const width of [673,1001]){await f.page.setViewport({width,height:900});await new Promise(r=>setTimeout(r,200));
  const paper=await f.page.evaluate(()=>{const grid=document.querySelector("#print-note .tf-grid");return{columns:getComputedStyle(grid).gridTemplateColumns.split(" ").map(parseFloat),names:[...grid.querySelectorAll(".tf-group-name")].map(e=>e.getBoundingClientRect().width/grid.clientWidth)};});
  assert.equal(paper.columns.length,4,`columns at ${width}: ${paper.columns}`);assert.ok(Math.abs(paper.columns[1]-paper.columns[3])<1&&paper.columns[1]>width/8,`values at ${width}: ${paper.columns}`);assert.ok(paper.names.every(part=>part>0.99),`group names at ${width}: ${paper.names}`);}
 await f.page.evaluate(()=>dispatchEvent(new Event("afterprint")));await f.page.emulateMediaType("screen");await f.page.setViewport({width:1280,height:900});
 console.log("PASS and on paper, upright and on its side");
 // An element in the note can't take a group's place as its name.
 await f.open("Tasks/Clash.md");await f.page.waitForSelector("#tf-reach");assert.deepEqual(await groups(),expected);
 console.log("PASS a note can't name a group");
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
}finally{await browser.close();}
