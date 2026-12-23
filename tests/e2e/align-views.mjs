// Edit and Read on the same part of a note (Settings › Look › Edit and Read side by side), on a fictional note; every
// GitHub request is intercepted and nothing is written.
// Usage: BASE=http://127.0.0.1:<port>/ node align-views.mjs <screenshot folder>
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
const long="the path along the river disappears in the fog until the sun climbs over the ridge and burns it away";
// Mixed blocks, so the two views drift apart: long wrapped paragraphs, short lines, lists, headings, a callout and code.
const parts=[];
for(let i=1;i<=40;i++){
  if(i%7===0)parts.push(`## Heading ${i}`);
  if(i%5===0)parts.push(`- Item ${i} one\n- Item ${i} two\n- Item ${i} three`);
  else if(i%9===0)parts.push(`> [!note] Callout ${i}\n> ${long}`);
  else if(i%11===0)parts.push("```\ncode "+i+"\nmore code\n```");
  else parts.push(`Paragraph ${i}: ${i%2?`${long}, ${long}, ${long}.`:"short."}`);
}
const docs={"Home.md":`---\ntags: [example]\n---\n# A long note\n\n${parts.join("\n\n")}\n`};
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
const wait=ms=>new Promise(r=>setTimeout(r,ms));
await page.setViewport({width:1000,height:800});
await page.goto(BASE,{waitUntil:'networkidle0'});await page.evaluate(()=>{
  localStorage.clear();const repo={id:'align',label:'Align fixture',owner:'example-owner',repo:'example-notes',branch:'main',folder:'',home:'Home.md',inbox:'Home.md',notes:'Notes',vault:false};
  localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('fixture-token'));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));localStorage.setItem('commonplace:mode',JSON.stringify('read'));history.replaceState(null,'','#/align/Home.md');
});
const open=async()=>{await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.preview .note-body p');};
// The Read and Edit buttons, or Ctrl+E where they aren't shown (a phone).
const mode=async m=>{
  const shown=await page.$eval('#mode',el=>!el.hidden&&el.getClientRects().length>0);
  if(shown)await page.click(`#mode button:nth-child(${m==='edit'?2:1})`);
  else if(await page.$eval('.doc',d=>d.classList.contains('editing'))!==(m==='edit')){await page.keyboard.down('Control');await page.keyboard.press('e');await page.keyboard.up('Control');}
  await wait(250);
  if(await page.$eval('.doc',d=>d.classList.contains('editing'))!==(m==='edit'))await page.screenshot({path:`${OUT}/mode-fail.png`});
  assert.equal(await page.$eval('.doc',d=>d.classList.contains('editing')),m==='edit',`switched to ${m}`);
};
// The marker ("Paragraph 12", "Heading 14", …) at the top of the view, in the editor or the reading view, and how far it starts from the top: the
// first one with more than 4 px of it in sight, so a long block that starts above the top counts.
const atTop=where=>page.evaluate(where=>{
  const main=document.querySelector('#main'),top=main.getBoundingClientRect().top;
  const els=where==='edit'?[...document.querySelectorAll('.cm-line')]:[...document.querySelectorAll('.preview .note-body :is(p,h2,li,pre)')];
  let best=null;
  for(const el of els){const m=/(Paragraph|Heading|Item|Callout|code) (\d+)/.exec(el.textContent);if(!m)continue;const box=el.getBoundingClientRect(),d=box.top-top;if(box.bottom-top>4&&(!best||d<best.d))best={key:m[0],d};}
  return best;
},where);
// Pairs of (editor line, reading block) tops for the markers in sight, side by side. (A code block lines up by its
// ``` line, so code isn't paired here.)
const pairs=()=>page.evaluate(()=>{
  const main=document.querySelector('#main'),top=main.getBoundingClientRect().top,bottom=top+main.clientHeight,out=[];
  const reading=new Map();for(const el of document.querySelectorAll('.preview .note-body :is(p,h2)')){const m=/^(Paragraph \d+|Heading \d+)/.exec(el.textContent.trim());if(m&&!reading.has(m[1]))reading.set(m[1],el.getBoundingClientRect().top);}
  for(const el of document.querySelectorAll('.cm-line')){const m=/^(?:## )?(Paragraph \d+|Heading \d+)/.exec(el.textContent);const t=el.getBoundingClientRect().top;if(m&&t>top&&t<bottom&&reading.has(m[1]))out.push({key:m[1],edit:t,read:reading.get(m[1])});}
  return out;
});
const scrollTo=async y=>{await page.evaluate(y=>{document.querySelector('#main').scrollTop=y;},y);await wait(150);};
try{
  // 1. A narrow window shows one view at a time: switching keeps the same part at the top.
  await open();await scrollTo(2600);
  const before=await atTop('read');await mode('edit');await wait(200);const after=await atTop('edit');
  assert.ok(after&&after.key===before.key&&Math.abs(after.d-before.d)<40,`Read to Edit keeps ${before.key} at the top (${JSON.stringify(after)})`);
  await scrollTo(3400);const e2=await atTop('edit');await mode('read');const r2=await atTop('read');
  assert.ok(r2&&r2.key===e2.key&&Math.abs(r2.d-e2.d)<40,`Edit to Read keeps ${e2.key} at the top (${JSON.stringify(r2)})`);
  assert.equal(await page.$eval('.preview',p=>p.hasAttribute('data-slide')||!!p.querySelector('.align-padded')),false,'one view at a time: nothing slides or is padded');
  console.log(`PASS narrow: switching keeps ${before.key} and ${e2.key} at the top`);
  // 2. Wide, side by side, scrolling (the usual): the reading view stays level with the top editor line.
  await page.setViewport({width:1500,height:900});await mode('edit');await wait(300);
  // Scrolls until the marker's editor line is at the very top, then measures it in both panes.
  const levelAt=async key=>{
    await scrollTo(0);
    for(let i=0;i<40;i++){
      const d=await page.evaluate(key=>{const top=document.querySelector('#main').getBoundingClientRect().top;
        const el=[...document.querySelectorAll('.cm-line')].find(x=>x.textContent.replace(/^## /,'').startsWith(key));return el?el.getBoundingClientRect().top-top:null;},key);
      if(d==null){await page.evaluate(()=>{document.querySelector('#main').scrollTop+=500;});await wait(80);continue;}
      if(Math.abs(d)<1)break;
      await page.evaluate(d=>{document.querySelector('#main').scrollTop+=d;},d);await wait(120);
    }
    await wait(150);
    return page.evaluate(key=>{const top=document.querySelector('#main').getBoundingClientRect().top;
      const e=[...document.querySelectorAll('.cm-line')].find(x=>x.textContent.replace(/^## /,'').startsWith(key));
      const r=[...document.querySelectorAll('.preview .note-body :is(p,h2,pre)')].find(x=>x.textContent.trim().startsWith(key));
      return{edit:e.getBoundingClientRect().top-top,read:r.getBoundingClientRect().top-top};},key);
  };
  for(const key of ['Paragraph 13','Heading 21','Paragraph 29','Paragraph 37']){
    const p=await levelAt(key);
    assert.ok(Math.abs(p.edit)<2&&Math.abs(p.read-p.edit)<3,`${key} at the top is level in both panes (${p.edit.toFixed(1)} and ${p.read.toFixed(1)})`);
  }
  assert.ok(await page.$eval('.preview',p=>p.hasAttribute('data-slide')),'the reading view slides');
  const border=await page.$eval('.preview',p=>p.getBoundingClientRect().top);await scrollTo(0);
  assert.equal(await page.$eval('.preview',p=>p.hasAttribute('data-slide')),false,'at the top of the page both panes start together');
  await scrollTo(3000);await page.screenshot({path:`${OUT}/align-scroll-1500.png`});
  console.log('PASS wide scrolling: the reading view stays level with the top editor line, and starts with it at the top');
  // 3. Matching lines: each block starts level with its line; headings by their own line.
  await page.evaluate(()=>{location.hash='#/settings?tab=look';});await page.waitForSelector('.align-pick');
  assert.deepEqual(await page.$$eval('.align-pick button',b=>b.map(x=>[x.textContent,x.getAttribute('aria-pressed')])),[['Scroll together','true'],['Match lines','false']]);
  await page.click('.align-pick button[data-align="lines"]');
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('commonplace:alignViews'))),'lines');
  await page.evaluate(()=>{location.hash='#/align/Home.md';});await page.waitForSelector('.cm-line');await wait(400);
  for(const y of [0,2000,4000]){
    await scrollTo(y);await wait(250);
    const ps=await pairs();assert.ok(ps.length>=3,'markers in sight');
    const off=ps.filter(p=>Math.abs(p.edit-p.read)>=3);
    assert.deepEqual(off,[],`scroll ${y}: every block starts level with its line, headings by their own line`);
  }
  assert.ok(await page.$$eval('.preview .align-padded',x=>x.length)>5,'blocks are padded down');
  assert.ok(await page.$$eval('.cm-align-pad',x=>x.length)>0,'where the reading view is taller, the editor gets space above the line');
  // Typing moves the lines: both views follow.
  await scrollTo(0);await wait(200);
  const at=await page.evaluate(()=>{const r=[...document.querySelectorAll('.cm-line')].find(x=>x.textContent.startsWith('Paragraph 2:')).getBoundingClientRect();return{x:r.left+4,y:r.top+8};});await page.mouse.click(at.x,at.y);await page.keyboard.press('Home');
  await page.keyboard.type('New line before. ');await page.keyboard.press('Enter');await page.keyboard.press('Enter');await wait(1500);assert.ok(await page.$eval('.cm-content',c=>c.textContent.includes('New line before.')),'the text was typed');
  const typed=(await pairs()).filter(p=>Math.abs(p.edit-p.read)>=3);
  assert.deepEqual(typed,[],'after typing, every block still starts level with its line');
  assert.equal(await page.$eval('.preview',p=>p.hasAttribute('data-slide')),false,'matching lines does not slide');
  await scrollTo(2000);await page.screenshot({path:`${OUT}/align-lines-1500.png`});
  console.log('PASS wide matching lines: blocks and headings start level with their lines, none above');
  // 4. Read mode and a phone put the reading view back as it was.
  await mode('read');
  assert.equal(await page.$$eval('.preview .align-padded',x=>x.length),0,'Read mode has no padding');
  await page.setViewport({width:390,height:844});await wait(800);await mode('edit');await wait(300);
  assert.equal(await page.$eval('.preview',p=>p.hasAttribute('data-slide')||!!p.querySelector('.align-padded')),false,'a phone shows one view: nothing slides or is padded');
  await scrollTo(3000);const e3=await atTop('edit');await mode('read');const r3=await atTop('read');
  assert.ok(r3&&r3.key===e3.key&&Math.abs(r3.d-e3.d)<40,`phone: Edit to Read keeps ${e3.key} at the top (${JSON.stringify(r3)})`);
  console.log(`PASS phone: one view at a time, switching keeps ${e3.key} at the top`);
  assert.deepEqual(errors,[]);console.log('PASS no page errors');
}finally{await browser.close();}
