// Line length in Read mode (Settings › This device › Line length), on a fictional note; every GitHub request is
// intercepted and nothing is written. Usage: BASE=http://127.0.0.1:<port>/ node line-length.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const long="Every morning the valley fills with fog, and the path along the river disappears until the sun climbs over the ridge and burns it away. ".repeat(3);
const docs={
  "Home.md":`# A long note\n\n${long}\n\n- ${long}\n- A short item\n\n> ${long}\n\n> [!note] A callout\n> ${long}\n\n## A heading that goes on for quite a while, to see where a long heading stops when it wraps\n\n| Day | Morning | Noon | Evening | Night | Weather | Notes about the whole day, written out in full |\n| --- | --- | --- | --- | --- | --- | --- |\n| Monday | Fog over the river | Clear and warm | Wind from the west | Stars | Mixed | ${long.slice(0,120)} |\n\n\`\`\`\n${"a long line of code that should keep the whole width of the note, ".repeat(3)}\n\`\`\`\n\n\`\`\`description\n${long}\n\`\`\`\n`,
};
const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
page.on('request',async r=>{try{
  const u=new URL(r.url());if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
  if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
  if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,PUT,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
  if(u.pathname==='/graphql'){
    const b=JSON.parse(r.postData()),repository={};if(b.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:null}}}));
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
  localStorage.clear();const repo={id:'lines',label:'Line fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Notes',vault:false};
  localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/lines/Home.md');
});
const open=async()=>{await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.preview .note-body table');};
// Widths, and how many characters of the text font fit in the paragraph's width ("0"s, which is what ch measures).
const measure=()=>page.evaluate(()=>{
  const body=document.querySelector('.preview .note-body'),p=body.querySelector(':scope > p'),probe=document.createElement('span');
  probe.textContent='0'.repeat(100);probe.style.cssText='position:absolute;visibility:hidden;white-space:nowrap';p.append(probe);const ch=probe.getBoundingClientRect().width/100;probe.remove();
  const w=s=>body.querySelector(s).getBoundingClientRect().width;
  return{body:body.getBoundingClientRect().width,p:w(':scope > p'),chars:Math.round(w(':scope > p')/ch),list:Math.round(w(':scope > ul')/ch),quote:Math.round(w(':scope > blockquote')/ch),callout:Math.round(w(':scope > .callout')/ch),
    section:Math.round(body.querySelector('.note-section > p').getBoundingClientRect().width/ch),heading:Math.round(body.querySelector(':scope > h2').getBoundingClientRect().width/ch),table:w('table'),pre:w(':scope > pre'),limited:document.documentElement.classList.contains('line-limit')};
});
const setLength=async(chars,none=false)=>{
  await page.evaluate(()=>{location.hash='#/settings?tab=look';});await page.waitForSelector('.line-length-setting .line-length-range');
  await page.evaluate(({chars,none})=>{const r=document.querySelector('.line-length-setting .line-length-range'),c=document.querySelector('.line-length-setting input[type=checkbox]');
    if(c.checked!==none)c.click();if(!none){r.value=String(chars);r.dispatchEvent(new Event('input',{bubbles:true}));}},{chars,none});
  await new Promise(r=>setTimeout(r,400));
};
try{
  await open();
  let m=await measure();
  assert.ok(m.limited,'on by default');
  for(const k of ['chars','list','quote','callout','section','heading'])assert.ok(m[k]>=64&&m[k]<=69,`${k}: ${m[k]} characters`);
  assert.ok(m.table>m.chars*9,'the table keeps more room than the text');assert.ok(Math.abs(m.pre-m.body)<2,'code keeps the whole width');
  console.log(`PASS at 1366 px, text stops at about 68 characters (${m.chars}), lists, quotes, callouts and sections too; tables and code keep the width`);
  for(const scheme of ['light','dark'])for(const[name,width,height]of[['1366',1366,850],['1920',1920,1080],['phone',390,844]]){
    await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await page.setViewport({width,height});await open();
    if(width<600){await page.keyboard.press('Escape');await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
    const at=await measure();if(width>=1366)assert.ok(at.chars>=64&&at.chars<=69,`${name}: ${at.chars}`);else assert.ok(at.body-at.p<2,'on a phone the text fills the width, which is under the limit');
    await page.screenshot({path:`${OUT}/line-length-${name}-${scheme}.png`});
  }
  await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'light'}]);await page.setViewport({width:1366,height:850});await open();
  await page.evaluate(()=>document.querySelector('#mode').children[1].click());await page.waitForSelector('.editor-pane .cm-content');
  const editLimited=await page.evaluate(()=>getComputedStyle(document.querySelector('.editor-pane .cm-line')).maxWidth);
  assert.equal(editLimited,'none','the editor is not limited');console.log('PASS Edit mode is unchanged');
  await page.evaluate(()=>document.querySelector('#mode').children[0].click());
  await setLength(90);await page.evaluate(()=>document.querySelector('.line-length-setting').scrollIntoView({block:'center'}));await page.screenshot({path:`${OUT}/line-length-settings.png`});
  assert.equal(await page.$eval('.line-length-setting .line-length-value',e=>e.textContent),'90 characters');
  assert.equal(await page.evaluate(()=>localStorage.getItem('commonplace:lineLength')),'90');
  await page.evaluate(()=>{location.hash='#/lines/Home.md';});await page.waitForSelector('.preview .note-body table');
  m=await measure();assert.ok(m.chars>=86&&m.chars<=91,`90: ${m.chars}`);console.log(`PASS the slider sets the length and keeps it (${m.chars} characters)`);
  await open();m=await measure();assert.ok(m.chars>=86&&m.chars<=91,'kept after a reload');console.log('PASS the length is kept after a reload');
  await setLength(0,true);assert.equal(await page.$eval('.line-length-setting .line-length-value',e=>e.textContent),'No limit');
  assert.equal(await page.$eval('.line-length-setting .line-length-range',e=>e.disabled),true);
  await page.evaluate(()=>{location.hash='#/lines/Home.md';});await page.waitForSelector('.preview .note-body table');
  m=await measure();assert.ok(!m.limited,'the limit is off');assert.ok(m.body-m.p<2,'no limit: the whole width');
  console.log('PASS No limit gives the text the whole width');
  await setLength(68);await page.evaluate(()=>document.querySelector('.line-length-setting input[type=checkbox]').checked&&document.querySelector('.line-length-setting input[type=checkbox]').click());
  await page.evaluate(()=>{const b=[...document.querySelectorAll('.line-length-setting button')].find(b=>!b.hidden);b?.click();});
  assert.equal(await page.evaluate(()=>localStorage.getItem('commonplace:lineLength')),'68');console.log('PASS back to the usual 68');
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
