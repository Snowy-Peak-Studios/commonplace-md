// New folder in the file list: a folder saved with its first note, on a made-up GitHub and in a vault on the device.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8846/", OUT=process.argv[2];
if(!OUT) throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
async function fixture({local=false,readOnly=false,vault=true}={}){
 const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);page.setDefaultTimeout(10000);await page.setViewport({width:1280,height:900});
 const docs={"Home.md":"# Home\n","Ideas/Old/Deep.md":"# Deep\n","LICENSE":"Free.\n",".commonplace.json":"{}"};
 const writes=[],errors=[],unexpected=[];let conflict=false,holdRead=false,releaseRead=null,holdWrite=false,releaseWrite=null;
 page.on("pageerror",e=>errors.push(e.message));await page.setRequestInterception(true);
 page.on("request",async r=>{try{
  const u=new URL(r.url());if(u.origin===new URL(BASE).origin||["data:","blob:"].includes(u.protocol))return r.continue();
  if(u.origin!=="https://api.github.com"){unexpected.push(r.url());return r.abort();}
  if(r.method()==="OPTIONS")return r.respond({status:204,headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,PUT,POST,OPTIONS","Access-Control-Allow-Headers":"Authorization,Content-Type,Accept,X-GitHub-Api-Version"}});
  if(r.method()==="PUT"){
   const path=decodeURIComponent(u.pathname.split("/contents/")[1]),body=JSON.parse(r.postData()),text=Buffer.from(body.content,"base64").toString("utf8");writes.push({path,body,text});
   if(holdWrite){holdWrite=false;await new Promise(resolve=>{releaseWrite=resolve;});}
   if(conflict||readOnly||body.sha!==(docs[path]==null?undefined:hash(docs[path])))return r.respond(json({message:"Changed"},409));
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
 await page.goto(BASE,{waitUntil:"networkidle0"});
 await page.evaluate(async(local,vault,docs)=>{
  localStorage.clear();
  const repo={id:"notes",label:"My notes",owner:local?"":"example-owner",repo:local?"":"example-notes",branch:local?"":"main",folder:"",home:"Home.md",notes:"",vault,...(local?{local:"browser"}:{})};
  if(local){const {LocalSource}=await import("./src/local.js");await new LocalSource().create(repo,{seed:Object.entries(docs).map(([path,text])=>({path,bytes:new TextEncoder().encode(text)}))});}
  else{localStorage.setItem("commonplace:token",JSON.stringify("fixture-token"));localStorage.setItem("commonplace:user",JSON.stringify({login:"example-user"}));localStorage.setItem("commonplace:discovery",JSON.stringify({at:Date.now()}));}
  localStorage.setItem("commonplace:repos",JSON.stringify([repo]));history.replaceState(null,"","#/notes/Home.md");
 },local,vault,docs);
 await page.reload({waitUntil:"networkidle0"});await page.waitForSelector(".preview h1");
 return{context,page,docs,writes,errors,unexpected,fail:()=>{conflict=true;},heal:()=>{conflict=false;}};
}
const box="dialog.modal[open]";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const hint=page=>page.$eval(box+" small",e=>e.textContent);
const disabled=page=>page.$eval(box+" .btn.primary",b=>b.disabled);
const start=async(page,how="click")=>{
 if(how==="tap")await page.tap("#side-new-folder");
 else if(how==="keys"){await page.focus("#side-new-folder");await page.keyboard.press("Enter");}
 else await page.click("#side-new-folder");
 await page.waitForSelector(box+" select");
};
const names=async(page,folder,note)=>{
 const inputs=await page.$$(box+" input"),texts=[folder,note];
 for(let i=0;i<2;i++){await inputs[i].evaluate(e=>{e.value="";e.dispatchEvent(new Event("input"));});if(texts[i])await inputs[i].type(texts[i]);}
};
const opened=(page,path)=>page.waitForFunction(path=>decodeURIComponent(location.hash).endsWith(path)&&document.querySelector(".cm-content"),{},path);
const isOpen=(page,folder)=>page.evaluate(folder=>document.querySelector('#tree details[data-folder="'+folder+'"]').open,folder);
try{
 // On GitHub: one save, of the first note, and no placeholder file.
 let f=await fixture();const page=f.page;
 await start(page);assert.match(await hint(page),/saved with its first note/);assert.equal(await disabled(page),true);
 assert.deepEqual(await page.$$eval(box+" option",o=>o.map(x=>x.textContent)),["Top level","Ideas","Ideas/Old"]);
 await names(page,"Plans","");assert.equal(await disabled(page),true,"a first note is needed");
 for(const [folder,note,why] of [["ideas","First",/The folder Ideas already exists/],["license","First",/file called LICENSE already exists/],["a/b","First",/folder name can't contain/],["Plans.","First",/end with a dot/],["_local_only","First",/stay on one device/],["con","First",/can't be called con/],["Plans","Deep",/already exists: Ideas\/Old\/Deep\.md/],["Plans","what?",/title can't contain/]]){
  await names(page,folder,note);assert.match(await hint(page),why);assert.equal(await disabled(page),true);
 }
 await names(page,"Plans","First plan");assert.equal(await hint(page),"It will be Plans/First plan.md");
 await page.click(box+" .btn.primary");await opened(page,"/Plans/First plan.md");
 assert.deepEqual(f.writes.map(w=>w.path),["Plans/First plan.md"]);assert.equal(f.docs["Plans/First plan.md"],"# First plan\n\n");assert.equal(await isOpen(page,"Plans"),true);
 await page.waitForFunction(()=>document.activeElement?.classList.contains("cm-content"));
 console.log("PASS a new folder on GitHub is saved with its first note, in one commit, and opens ready to type in");
 // By keyboard, inside another folder.
 await start(page,"keys");await page.keyboard.type("Next");await page.keyboard.press("Enter");
 assert.equal(await page.evaluate(box=>[...document.querySelectorAll(box+" input")].indexOf(document.activeElement),box),1,"Enter goes on to the first note");
 await page.keyboard.type("Second plan");await page.select(box+" select","Ideas/Old");assert.equal(await hint(page),"It will be Ideas/Old/Next/Second plan.md");
 await (await page.$$(box+" input"))[1].focus();await page.keyboard.press("Enter");await opened(page,"/Ideas/Old/Next/Second plan.md");
 assert.equal(await isOpen(page,"Ideas/Old/Next"),true);assert.equal(f.writes.length,2);
 console.log("PASS by keyboard, inside another folder");
 // A save that fails keeps what was typed.
 f.fail();await start(page);await names(page,"Later","Third plan");await page.click(box+" .btn.primary");
 await page.waitForFunction(box=>/It wasn't created/.test(document.querySelector(box+" small")?.textContent),{},box);assert.equal(await page.$eval(box+" input",e=>e.value),"Later");
 f.heal();await page.click(box+" .btn.primary");await opened(page,"/Later/Third plan.md");
 console.log("PASS a save that fails says so and keeps the names");
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 // Read only: no button.
 f=await fixture({readOnly:true});await f.page.waitForFunction(()=>document.querySelector("#side-new").hidden);assert.equal(await f.page.$eval("#side-new-folder",b=>b.offsetParent===null),true);
 console.log("PASS no New folder in a vault you can only read");await f.context.close();
 // It's right beside New note, in the same size and colour, and the search stays wide enough at every width of the list.
 const tools=(page)=>page.evaluate(()=>{
  const at=s=>{const b=document.querySelector(s).getBoundingClientRect();return{x:b.x,y:b.y,right:b.right,width:b.width,height:b.height};},look=s=>{const c=getComputedStyle(document.querySelector(s));return[c.color,c.width,c.height].join();};
  const side=at("#side"),find=at("#side-find"),note=at("#side-new"),folder=at("#side-new-folder"),search=at(".side-tools .search");
  return{beside:Math.abs(folder.x-note.right)<=4&&folder.y===note.y,alike:look("#side-new")===look("#side-new-folder"),together:find.y===folder.y,inside:folder.right<=side.right&&find.x>=side.x,below:folder.y>=search.y+search.height,search:Math.round(search.width)};
 });
 f=await fixture();
 for(const [width,below] of [[200,true],[260,true],[280,false],[400,false]]){
  await f.page.evaluate(w=>document.documentElement.style.setProperty("--side-w",w+"px"),width);
  const {search,...rest}=await tools(f.page);assert.deepEqual(rest,{beside:true,alike:true,together:true,inside:true,below},`${width}px`);assert.ok(search>=110,`${width}px: the search is ${search}px`);
  await(await f.page.$("#side")).screenshot({path:`${OUT}/side-${width}.png`});
 }
 for(const width of [320,390]){
  await f.page.setViewport({width,height:844,isMobile:true,hasTouch:true});await f.page.evaluate(()=>document.body.classList.add("side-open"));await sleep(400);
  const {search,...rest}=await tools(f.page);assert.deepEqual(rest,{beside:true,alike:true,together:true,inside:true,below:width===320},`phone ${width}px`);assert.ok((await f.page.$eval("#side-new-folder",b=>b.offsetWidth))>=40);assert.ok(search>=110,`phone ${width}px: the search is ${search}px`);
  await f.page.screenshot({path:`${OUT}/side-phone-${width}.png`});
 }
 assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
 console.log("PASS New folder is beside New note, in the same size and colour, and the search keeps its room at every width");
 // On this device, by mouse and by touch.
 for(const [name,width,height] of [["desktop",1280,900],["phone",390,844]])for(const scheme of ["light","dark"]){
  f=await fixture({local:true,vault:false});const phone=name==="phone";await f.page.emulateMediaFeatures([{name:"prefers-color-scheme",value:scheme}]);
  await f.page.setViewport({width,height,isMobile:phone,hasTouch:phone});await f.page.reload({waitUntil:"networkidle0"});await f.page.waitForSelector(".preview h1");
  if(phone)await f.page.evaluate(()=>document.body.classList.add("side-open"));await sleep(400);
  await f.page.screenshot({path:`${OUT}/list-${name}-${scheme}.png`});
  await start(f.page,phone?"tap":"click");await names(f.page,"Plans","First plan");await sleep(300);
  assert.ok(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await f.page.screenshot({path:`${OUT}/dialog-${name}-${scheme}.png`});
  if(phone)await f.page.tap(box+" .btn.primary");else await f.page.click(box+" .btn.primary");await opened(f.page,"/Plans/First plan.md");
  const text=await f.page.evaluate(async()=>{const {LocalSource}=await import("./src/local.js");return (await new LocalSource().readText(JSON.parse(localStorage.getItem("commonplace:repos"))[0],"Plans/First plan.md")).text;});
  assert.equal(text,"# First plan\n\n");assert.deepEqual(f.errors,[]);assert.deepEqual(f.unexpected,[]);await f.context.close();
  console.log(`PASS ${name} ${scheme}: a new folder in a vault on this device${phone?", by touch":""}`);
 }
}finally{await browser.close();}
