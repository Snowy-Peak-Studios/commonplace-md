// Fictional GitHub fixtures: inspect every write and never contact a remote service.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { noteProps } from "../../src/bases.js";
const BASE=process.env.BASE||"http://127.0.0.1:8847/", OUT=process.argv[2];
if(!OUT) throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
async function fixture({custom=false,readOnly=false,sprint=true,sourceLogin=""}={}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);await page.setViewport({width:1280,height:900});
 const key=custom?"stage":"status",now=new Date(),date=days=>new Date(now.getTime()+days*86400000).toISOString().slice(0,10);
 const task=(name,status,extra="")=>`---\nid: X-${name}\n${key}: ${status}\ntype: Task\nassignee: Example User (Agent)\nsprint: "[[Sprint now]]"\npriority: Medium\narea: Code\nwork_time: 3\nestimate: 2\n${extra}---\n# ${name}\nA saved body.\n`;
 const docs={
  ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{status:{prop:key,values:["To Do","In Progress","Testing","Paused","Done"]},type:{on:true},assignee:{on:true},sprint:{on:sprint},estimate:{on:true}}}}),
  "Tasks/Active.md":task("Active","To Do",custom?"status: unrelated\n":"").replace("assignee: Example User (Agent)", "assignee: \"\""),
  "Tasks/Other.md":task("Other","To Do").replace("assignee: Example User (Agent)", "assignee: Bo Example"),
  "Tasks/Free.md":task("Free","To Do").replace("assignee: Example User (Agent)", "assignee: \"\""),
  "Tasks/Claim.md":task("Claim","To Do").replace("assignee: Example User (Agent)", "assignee: \"\""),
  "Tasks/Epic.md":task("Epic","In Progress").replace("type: Task","type: Epic").replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Part.md":task("Part","Paused",'part_of: "[[Epic]]"\npaused_since: "2026-01-01T00:00:00Z"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Tasks/Finished.md":task("Finished","Done",'part_of: "[[Epic]]"\n').replace('sprint: "[[Sprint now]]"','sprint: ""'),
  "Board.md":"# Board\n```board\ncolumns: To Do, In Progress, Paused, Done\n```\n",
  "People/Bo.md":"---\nowner: Bo Example\ngithub: second-user\n---\n# Bo\n",
  "Inbox.md":"---\nowner: Example User\ngithub: example-user\n---\n# Inbox\n```top-tasks\nowner: Example User\nareas: Code\nsprint: off\nfields: parent, state, priority, area, assignee\nrange: 20\n```\n",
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
 await page.goto(BASE,{waitUntil:"networkidle0"});await page.evaluate((sourceLogin)=>{localStorage.clear();const repo={id:"pause",label:"Task pause",owner:"example-owner",repo:"example-notes",branch:"main",folder:"",home:"Tasks/Active.md",inbox:"Inbox.md",inboxes:"People",notes:"Tasks",vault:false};localStorage.setItem("commonplace:repos",JSON.stringify([repo]));localStorage.setItem("commonplace:token",JSON.stringify("fixture-token"));localStorage.setItem("commonplace:user",JSON.stringify({login:"example-user"}));localStorage.setItem("commonplace:discovery",JSON.stringify({at:Date.now()}));if(sourceLogin)localStorage.setItem("commonplace:tokens",JSON.stringify({"example-owner":{token:"source-token",login:sourceLogin}}));history.replaceState(null,"","#/pause/Tasks/Active.md");},sourceLogin);await page.reload({waitUntil:"networkidle0"});await page.waitForSelector(readOnly?".preview h1":"#tf-"+key);
 const open=async path=>{await page.evaluate(path=>{location.hash="#/pause/"+path;},path);await page.waitForFunction(title=>document.querySelector(".preview h1")?.textContent===title,{},path.split("/").at(-1).replace(".md",""));};
 const action=async label=>{await page.waitForFunction(label=>document.querySelector('.task-pause-action')?.textContent===label,{},label);await page.click('.task-pause-action');};
 const props=()=>noteProps(docs["Tasks/Active.md"]);
 return{context,page,docs,writes,errors,unexpected,key,open,action,props,conflict:()=>{conflict=true;},holdRead:()=>{holdRead=true;},releaseRead:()=>releaseRead?.(),hasRead:()=>!!releaseRead,holdWrite:()=>{holdWrite=true;},releaseWrite:()=>releaseWrite?.(),hasWrite:()=>!!releaseWrite};
}
try {
 let f = await fixture();
 await f.open("Inbox.md");
 await f.page.waitForSelector(".suggest-name");
 const names = await f.page.$$eval(".suggest-name", els => els.map(el => el.textContent));
 assert.ok(names.some(n => n.includes("Active")));
 assert.ok(names.some(n => n.includes("Claim")));
 assert.ok(!names.some(n => n.includes("Other")));
 await f.page.evaluate(() => [...document.querySelectorAll(".suggest-row")].find(r => r.textContent.includes("X-Claim")).querySelectorAll("button").forEach(b => { if (b.textContent === "Claim") b.click(); }));
 await f.page.waitForSelector("dialog.modal[open] .btn.primary");
 await f.page.click("dialog.modal[open] .btn.primary");
 await f.page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Claimed"));
 const claimed = noteProps(f.docs["Tasks/Claim.md"]);
 assert.equal(claimed.status, "In Progress"); assert.equal(claimed.assignee, "Example User");
 assert.equal(f.writes.length, 1);
 console.log("PASS shared queue includes unassigned coding tasks and excludes someone else's work; Claim assigns in one save");
 await f.open("Tasks/Active.md"); await f.page.select("#tf-status", "In Progress");
 await f.page.waitForFunction(() => document.querySelector("#tf-assignee")?.value === "Example User");
 assert.equal(f.props().assignee, "Example User"); assert.equal(f.props().sprint, "[[Sprint now]]");
 assert.equal(f.writes.length, 2); assert.ok(f.props().assignment_id);
 console.log("PASS status picker assigns signed-in inbox owner and current sprint in one save");
 await f.open("Tasks/Other.md"); await f.page.select("#tf-status", "In Progress");
 await f.page.waitForFunction(() => document.querySelector("#tf-status")?.value === "In Progress");
 await f.page.waitForFunction(() => !document.querySelector("#save-btn") || document.querySelector("#save-btn").disabled);
 assert.equal(noteProps(f.docs["Tasks/Other.md"]).assignee, "Bo Example");
 console.log("PASS starting already assigned work preserves its owner");
 await f.open("Inbox.md"); await f.page.waitForSelector(".suggest-name");
 for (const scheme of ["light", "dark"]) {
  await f.page.emulateMediaFeatures([{ name: "prefers-color-scheme", value: scheme }]);
  for (const [name, width, height] of [["desktop",1280,900],["phone",390,844]]) {
   await f.page.setViewport({width,height});
   if(width<600 && await f.page.$eval("body",e=>e.classList.contains("side-open"))) await f.page.click("#side-close");
   if(width<600) await f.page.waitForFunction(()=>document.querySelector("#side").getBoundingClientRect().right<=1);
   assert.equal(await f.page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await f.page.screenshot({path:OUT+"/"+name+"-"+scheme+".png",fullPage:true});
  }
 }
 assert.deepEqual(f.errors, []); assert.deepEqual(f.unexpected, []); await f.context.close();
 f = await fixture({custom:true,sprint:false});
 await f.page.select("#tf-stage", "In Progress");
 await f.page.waitForFunction(() => document.querySelector("#tf-assignee")?.value === "Example User");
 assert.equal(f.props().assignee,"Example User"); assert.equal(f.props().stage,"In Progress"); assert.equal(f.props().status,"unrelated"); assert.equal(f.writes.length,1);
 console.log("PASS custom status and sprints disabled still assign the current person");
 assert.deepEqual(f.errors, []); assert.deepEqual(f.unexpected, []); await f.context.close();
 f=await fixture({sourceLogin:"second-user"});
 await f.open("Board.md");await f.page.waitForSelector('select[aria-label="Status of X-Active"]');
 await f.page.select('select[aria-label="Status of X-Active"]',"In Progress");
 await f.page.waitForFunction(()=>!!document.querySelector('.board-column[data-status="In Progress"] .board-card[data-path="Tasks/Active.md"]'));
 assert.equal(f.props().assignee,"Bo Example");assert.equal(f.writes.length,1);
 console.log("PASS board start uses the source account rather than the device's default account");
 await f.context.close();
 f=await fixture();await f.page.click("#mode button:nth-child(2)");await f.page.waitForSelector(".cm-content");
 await f.page.click(".cm-content");await f.page.keyboard.down("Control");await f.page.keyboard.press("a");await f.page.keyboard.up("Control");
 await f.page.keyboard.type(f.docs["Tasks/Active.md"].replace("status: To Do","status: In Progress"));
 await f.page.click("#save-btn");await f.page.waitForFunction(()=>document.querySelector("#save-btn")?.disabled);
 // Save is off while it saves too: wait until it is through.
 await f.page.waitForFunction(()=>/^Saved/.test(document.querySelector("#toast")?.textContent));
 assert.equal(f.props().assignee,"Example User");assert.equal(f.writes.length,1);
 console.log("PASS editor Save assigns newly started work atomically");await f.context.close();
 f=await fixture();f.conflict();await f.page.select("#tf-status","In Progress");
 await f.page.waitForFunction(()=>document.querySelector("#toast")?.textContent.includes("Reload"));
 assert.equal(f.props().status,"To Do");assert.equal(f.props().assignee,"");
 console.log("PASS refused save leaves task unassigned and To Do");await f.context.close();
 f=await fixture({readOnly:true}); assert.equal(await f.page.$("#tf-status"),null);assert.equal(f.writes.length,0);await f.context.close();
 console.log("PASS read-only tasks have no mutation controls; desktop/phone light/dark screenshots saved");
} finally { await browser.close(); }
