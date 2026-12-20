// No real tracker: all GitHub requests intercepted; issue writes are forbidden.
import puppeteer from "puppeteer-core";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createHash } from "node:crypto";
const BASE=process.env.BASE||"http://127.0.0.1:8783/",OUT=process.argv[2];if(!OUT)throw Error("Give a screenshot directory.");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
const hash=text=>createHash("sha1").update(`blob ${Buffer.byteLength(text)}\0${text}`).digest("hex");
const json=(data,status=200)=>({status,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(data)});
async function fixture({empty=false,noBlock=false,fail=false,pr=false,invalid=false}={}){
  const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
  const note=`---\nid: X-1\nissue: "${empty?'':invalid?'https://other.example/owner/repo/issues/1':'other-owner/fixture-issues#12'}"\n---\n# Issue fixture\n\nPrivate task text is never sent.\n\n${noBlock?'':'\`\`\`github-issue\n\`\`\`\n'}`;
  const docs={'.commonplace.json':JSON.stringify({tasks:{folder:'Tasks'}}),'Tasks/Issue.md':note,'Home.md':'# A separate page\n'};
  let broken=fail,held=false,pending=null;
  const issue={title:'Example issue <img src=x onerror=alert(1)>',state:'open',assignees:[{login:'example-assignee'}],labels:[{name:'bug'},{name:'<svg onload=alert(1)>'}],body:'Issue body must never appear',...(pr?{pull_request:{}}:{})};
  const reads=[],writes=[],errors=[];page.on('pageerror',e=>errors.push(e.message));await page.setRequestInterception(true);
  page.on('request',async r=>{try{
    const u=new URL(r.url());if(u.origin===new URL(BASE).origin||['data:','blob:'].includes(u.protocol))return r.continue();
    if(u.origin!=='https://api.github.com'){errors.push('Unexpected remote origin');return r.abort();}
    if(r.method()==='OPTIONS')return r.respond({status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Accept,X-GitHub-Api-Version'}});
    if(u.pathname==='/graphql'){
      const b=JSON.parse(r.postData()),repository={};if(b.query.includes('defaultBranchRef'))return r.respond(json({data:{repository:{defaultBranchRef:{name:'main'},object:{text:docs['.commonplace.json'],oid:hash(docs['.commonplace.json'])}}}}));
      for(const m of b.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g)){const text=Object.values(docs).find(t=>hash(t)===m[2]);repository[m[1]]=text==null?null:{text};}return r.respond(json({data:{repository}}));
    }
    if(r.method()!=='GET'){writes.push({method:r.method(),url:r.url()});return r.respond(json({},403));}
    if(/\/issues\/\d+$/.test(u.pathname)){
      reads.push({path:u.pathname,auth:r.headers().authorization,body:r.postData()});
      if(held){pending=()=>r.respond(json(issue));return;}
      return r.respond(broken?json({message:'Fixture permission denied'},403):json(issue));
    }
    if(u.pathname==='/user')return r.respond(json({login:'example-user'}));if(u.pathname==='/user/repos')return r.respond(json([]));
    if(/^\/repos\/[^/]+\/[^/]+$/.test(u.pathname))return r.respond(json({permissions:{push:false}}));
    if(u.pathname.includes('/commits/'))return r.respond({status:200,contentType:'text/plain',headers:{'Access-Control-Allow-Origin':'*'},body:'head'});
    if(u.pathname.includes('/git/trees/'))return r.respond(json({tree:Object.entries(docs).map(([path,text])=>({path,type:'blob',sha:hash(text),size:Buffer.byteLength(text)})),truncated:false}));
    if(u.pathname.includes('/contents/')){const text=docs[decodeURIComponent(u.pathname.split('/contents/')[1])];return r.respond(text==null?json({},404):json({content:Buffer.from(text).toString('base64'),sha:hash(text)}));}
    return r.respond(json({},404));
  }catch(e){errors.push(e.message);if(!r.isInterceptResolutionHandled())await r.abort();}});
  await page.goto(BASE,{waitUntil:'networkidle0'});await page.evaluate(()=>{
    localStorage.clear();const repo={id:'issues',label:'Issue fixture',owner:'vault-owner',repo:'fixture-notes',branch:'main',folder:'',home:'Tasks/Issue.md',inbox:'Home.md',notes:'Tasks',vault:false};
    localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:token',JSON.stringify('main-fixture'));
    localStorage.setItem('commonplace:tokens',JSON.stringify({'other-owner':{token:'issue-owner-fixture',login:'example-user'}}));localStorage.setItem('commonplace:user',JSON.stringify({login:'example-user'}));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));history.replaceState(null,'','#/issues/Tasks/Issue.md');
  });await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.note-body');
  return{page,context,reads,writes,errors,issue,note,repair:()=>{broken=false;},hold:()=>{held=true;},release:async()=>{held=false;await pending?.();}};
}
const finish=async f=>{assert.deepEqual(f.errors,[]);assert.deepEqual(f.writes,[]);await f.context.close();};
try{
  let f=await fixture();assert.equal(f.reads.length,0);await f.page.click('.github-issue .btn');await f.page.waitForSelector('.issue-title');
  assert.equal(f.reads.length,1);assert.equal(f.reads[0].auth,'Bearer issue-owner-fixture');assert.equal(f.reads[0].path,'/repos/other-owner/fixture-issues/issues/12');assert.equal(f.reads[0].body,undefined);
  const text=await f.page.$eval('.github-issue',e=>e.innerText);assert.match(text,/example-assignee/);assert.match(text,/bug/);assert(!text.includes(f.issue.body));
  assert.equal(await f.page.$$('.github-issue img, .github-issue svg[onload]').then(es=>es.length),0);
  for(const scheme of ['light','dark']){
    await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);for(const[name,width,height]of[['desktop',1280,950],['phone',390,844]]){
      await f.page.setViewport({width,height});await f.page.waitForSelector('.issue-title');if(width<600){await f.page.keyboard.press('Escape');await f.page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
      await f.page.evaluate(()=>{for(const e of document.querySelectorAll('*'))if(e.scrollTop)e.scrollTop=0;});await f.page.screenshot({path:`${OUT}/${name}-${scheme}.png`,fullPage:false,captureBeyondViewport:false});
      assert(await f.page.$eval('.github-issue',e=>e.getBoundingClientRect().right<=innerWidth));assert.equal(f.reads.length,1);
    }
  }
  f.issue.state='closed';f.issue.assignees=[];f.issue.labels=[];await f.page.click('.github-issue .btn');await f.page.waitForFunction(()=>document.querySelector('.github-issue dl')?.textContent.includes('Closed'));
  assert.equal(f.reads.length,2);assert.equal(await f.page.$$eval('.github-issue dd',es=>es.filter(e=>e.textContent==='None').length),2);
  console.log('PASS explicit Load/Refresh, property reference, owner token, escaped metadata, no body copying or writes, and four layouts without re-reads on resize');await finish(f);
  f=await fixture({fail:true});await f.page.click('.github-issue .btn');await f.page.waitForFunction(()=>document.querySelector('.github-issue')?.textContent.includes('Issue unavailable'));
  f.repair();await f.page.click('.github-issue .btn');await f.page.waitForSelector('.issue-title');console.log('PASS permission failure remains read-only and Retry issue succeeds');await finish(f);
  f=await fixture({pr:true});await f.page.click('.github-issue .btn');await f.page.waitForFunction(()=>document.querySelector('.github-issue')?.textContent.includes('pull request'));assert.equal(await f.page.$$('.issue-title').then(es=>es.length),0);console.log('PASS pull request numbers are rejected');await finish(f);
  for(const options of [{empty:true},{invalid:true},{noBlock:true}]){f=await fixture(options);assert.equal(f.reads.length,0);assert.equal(await f.page.$$('.github-issue .btn').then(es=>es.length),0);await finish(f);}console.log('PASS empty, invalid and absent blocks make no issue requests');
  f=await fixture();f.hold();await f.page.click('.github-issue .btn');await f.page.waitForFunction(()=>document.querySelector('.github-issue')?.textContent.includes('Loading issue'));
  await f.page.evaluate(()=>{location.hash='#/issues/Home.md';});await f.page.waitForFunction(()=>document.querySelector('.note-body h1')?.textContent.includes('A separate page'));
  const received=f.page.waitForResponse(r=>r.url().endsWith('/issues/12'));
  await f.release();await (await received).buffer();
  await f.page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await f.page.$$('.issue-title').then(es=>es.length),0);console.log('PASS a late result cannot fill a different page');await finish(f);
  f=await fixture();await f.page.evaluate(async note=>{
    const{LocalSource}=await import(new URL('src/local.js',location.href));const repo={id:'local-issue',label:'Local fixture',local:'browser',owner:'',repo:'',branch:'',folder:'',home:'Tasks/Issue.md',notes:'Tasks',vault:false};
    await new LocalSource().create(repo,{seed:[{path:'Tasks/Issue.md',bytes:new TextEncoder().encode(note)}]});for(const key of ['token','tokens','user'])localStorage.removeItem('commonplace:'+key);localStorage.setItem('commonplace:repos',JSON.stringify([repo]));history.replaceState(null,'','#/local-issue/Tasks/Issue.md');
  },f.note);await f.page.reload({waitUntil:'networkidle0'});await f.page.waitForFunction(()=>document.querySelector('.github-issue')?.textContent.includes('local vaults'));
  assert.equal(f.reads.length,0);assert.equal(await f.page.$$('.github-issue .btn').then(es=>es.length),0);console.log('PASS local/no-token vault keeps only the link and makes no issue requests');await finish(f);
}finally{await browser.close();}
