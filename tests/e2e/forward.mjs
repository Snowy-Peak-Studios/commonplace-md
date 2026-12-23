// Navigation stays in a fictional local vault; all external requests are refused.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
const BASE=process.env.BASE||"http://127.0.0.1:8845/", OUT=process.argv[2];
if(!OUT) throw Error("Give a screenshot directory."); fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const page=await browser.newPage(),errors=[],remote=[];
page.on("pageerror",e=>errors.push(e.message));await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);page.on("request",r=>{if(r.url().startsWith("https://")){remote.push(r.url());return r.abort();}return r.continue();});
const at=async name=>{await page.evaluate(name=>{location.hash="#/nav/"+name+".md";},name);await page.waitForFunction(name=>document.querySelector(".preview h1")?.textContent===name,{},name);};
const wait=async name=>{await page.waitForFunction(name=>document.querySelector(".preview h1")?.textContent===name,{},name);};
const disabled=()=>page.$eval("#forward-btn",el=>el.disabled);
try{
 await page.setViewport({width:1280,height:900});await page.goto(BASE,{waitUntil:"networkidle0"});
 await page.evaluate(async()=>{localStorage.clear();const {LocalSource}=await import("./src/local.js");const repo={id:"nav",label:"Navigation",local:"browser",owner:"",repo:"",branch:"",folder:"",home:"Home.md",inbox:"Home.md",notes:"",vault:false};await new LocalSource().create(repo,{seed:["Home","A","B","C"].map(name=>({path:name+".md",bytes:new TextEncoder().encode(`---\nparent: "[[Home]]"\n---\n# ${name}\nA page to navigate.\n`)}))});localStorage.setItem("commonplace:repos",JSON.stringify([repo]));});
 await page.reload({waitUntil:"networkidle0"});await wait("Home");assert.equal(await disabled(),true);
 await at("A");await at("B");assert.equal(await disabled(),true);
 await page.click("#back-btn");await wait("A");assert.equal(await disabled(),false);
 await page.focus("#forward-btn");await page.keyboard.press("Enter");await wait("B");assert.equal(await disabled(),true);
 console.log("PASS Back then keyboard Forward returns to the saved next page");
 await page.goBack();await wait("A");await page.reload({waitUntil:"networkidle0"});await wait("A");assert.equal(await disabled(),false);
 await page.click("#forward-btn");await wait("B");assert.equal(await disabled(),true);
 console.log("PASS reload after Back preserves Forward without another storage setting");
 await page.goBack();await wait("A");await at("C");assert.equal(await disabled(),true);
 await page.goBack();await wait("A");await page.reload({waitUntil:"networkidle0"});await wait("A");
 await page.click("#forward-btn");await wait("C");assert.equal(await disabled(),true);
 console.log("PASS a new branch discards the old future, including after reload");
 await page.goBack();await wait("A");await page.click('#mode button:nth-child(2)');await page.waitForSelector('.cm-content');
 await page.click('.cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');await page.keyboard.type(' Unsaved.');
 await page.click("#forward-btn");await page.waitForSelector('dialog[open]');await page.evaluate(()=>[...document.querySelectorAll('dialog[open] button')].find(el=>el.textContent==='Stay').click());
 await page.waitForFunction(()=>location.hash.endsWith('/A.md')&&!document.querySelector('dialog[open]'));
 assert.equal(await disabled(),false);assert.equal(await page.$eval('.cm-content',el=>el.textContent.includes('Unsaved.')),true);
 await page.click("#forward-btn");await page.waitForSelector('dialog[open]');await page.evaluate(()=>[...document.querySelectorAll('dialog[open] button')].find(el=>el.textContent==='Discard').click());await wait("C");
 console.log("PASS Forward respects unsaved edits; Stay restores the history and Discard continues");
 await page.click('#mode button:first-child');
 for(const scheme of ['light','dark']){
  await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);
  for(const [name,width,height]of[['desktop',1280,900],['phone',390,844],['small-phone',320,740]]){
   await page.setViewport({width,height,isMobile:width<600,hasTouch:width<600});await page.waitForSelector(".preview h1");await at('Home');await at('A');await at('B');await page.goBack();await wait('A');
   assert.equal(await disabled(),false);if(width<600){assert.equal(await page.$eval('#forward-btn',el=>!!el.offsetParent),false);await page.tap('#more > summary');await page.tap('#more-forward');} else {await page.focus('#forward-btn');await page.keyboard.press('Enter');}await wait('B');assert.equal(await disabled(),true);assert.equal(await page.$eval('#more-forward',el=>el.disabled),true);assert.equal(await page.$eval('#more',el=>el.open),false);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const ordered=await page.evaluate(()=>{const ids=[...document.querySelector('.bar').children].map(el=>el.id);return ids.indexOf('forward-btn')===ids.indexOf('back-btn')+1&&ids.indexOf('up-btn')===ids.indexOf('forward-btn')+1;});assert.equal(ordered,true);
   await page.screenshot({path:`${OUT}/${name}-${scheme}.png`});console.log(`PASS ${name} ${scheme}: ordered controls, Forward and no horizontal overflow`);
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
 console.log('PASS no page errors or external requests');
}catch(e){console.log(await page.evaluate(()=>({hash:location.hash,body:document.body.innerText.slice(-1600),mode:localStorage.getItem("commonplace:mode")})));await page.screenshot({path:OUT+"/failure.png"});throw e;}finally{await browser.close();}
