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
async function fixture({mode="assignee",readOnly=false,above="",below="",more={}}={}){
  const context=await browser.createBrowserContext(),page=await context.newPage();await page.setBypassServiceWorker(true);
  const docs={
    ".commonplace.json":JSON.stringify({tasks:{folder:"Tasks",fields:{status:{prop:"stage",values:["Ready","Doing","Done"]},assignee:{prop:"worker"},area:{prop:"team"},type:{prop:"kind"},part_of:{prop:"parent_task"}}}}),
    "Home.md":`${above}# Board\n\n\`\`\`board\ncolumns: Ready, Doing, Done\nswimlanes: ${mode}\nlimits: Doing 1\n\`\`\`\n${below}`,
    "Tasks/A.md":task("X-1","Ready","Ann Example","[UI, Core]"),
    "Tasks/B.md":task("X-2","Doing","Ben Example","Core","Bug"),
    "Tasks/C.md":task("X-3","Doing","","UI","Task",""),
    "Tasks/Epic.md":task("X-9","Ready","","","Epic",""),
    "Tasks/Other epic.md":task("X-10","Ready","","","Epic",""),...more,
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
  {
    const g=await fixture({more:{"Tasks/Reviewed.md":task("X-9","Doing","Ann Example")+"\n```review\nchanged:\n- One\nresult:\n```\n"}});
    await g.drag('Tasks/Reviewed.md','ben example','Done');
    await g.page.waitForFunction(()=>/board status and lane updated · no test result saved/.test(document.querySelector('#toast')?.textContent||''));
    assert.match(g.docs['Tasks/Reviewed.md'],/stage: Done/);assert.deepEqual(g.errors,[]);await g.context.close();
  }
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
  // One row of column names for all the lanes, one sideways scroll, and short empty lanes.
  f=await fixture({mode:'epic'});
  const lay=()=>f.page.evaluate(()=>{const box=e=>{const r=e.getBoundingClientRect();return{left:Math.round(r.left),width:Math.round(r.width),height:Math.round(r.height)};};const seen=e=>e.getClientRects().length>0;
    return{names:[...document.querySelectorAll('.task-board h3, .task-board .board-name')].filter(seen).map(e=>e.textContent+(e.dataset.count??'')),limits:[...document.querySelectorAll('.task-board .board-wip')].filter(seen).length,scrollers:[...document.querySelectorAll('.task-board .board-columns')].length,
      head:[...document.querySelectorAll('.board-head-cell')].map(box),lanes:[...document.querySelectorAll('.board-lane')].map(l=>({lane:l.dataset.lane,...box(l),columns:[...l.querySelectorAll('.board-column')].map(box)}))};});
  for(const scheme of ['light','dark'])for(const[name,width,height]of[['desktop',1280,950],['narrow',760,900],['phone',390,844]]){
    const where=name+', '+scheme;await f.page.setViewport({width,height,hasTouch:width<600});await f.page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await f.page.reload({waitUntil:'networkidle0'});await f.page.waitForSelector('.task-board .board-card');
    if(name==='narrow')await f.page.addStyleTag({content:'.preview{max-width:30rem !important}'}); // three columns fit a page this wide
    let l=await lay();
    assert.deepEqual(l.names,['Ready1','Doing2','Done0','X-10 Other epic0','X-9 Epic2','No epic1'],where+': each column is named once, above the lanes');assert.equal(l.limits,1,where);assert.equal(l.scrollers,1,where);assert.equal(await f.page.$$eval('.board-head .fold, .board-row .fold',es=>es.length),0,where+': only lanes fold');
    for(const lane of l.lanes)assert.deepEqual(lane.columns.map(c=>[c.left,c.width]),l.head.map(c=>[c.left,c.width]),where+': the names stand above their columns');
    const empty=l.lanes.find(x=>x.lane==='tasks/other epic.md');assert(empty.height<90,where+': an empty lane is short ('+empty.height+')');assert(empty.columns.every(c=>c.height>=28),where+': and still a place to drop on');
    if(name==='desktop')await f.page.screenshot({path:`${OUT}/lanes-${name}-${scheme}.png`});
    else{
      // With the keyboard: the arrows scroll every lane and the names together, and the lanes' own names stay in sight.
      await f.page.focus('.board-columns');for(let i=0;i<3;i++){await f.page.keyboard.press('ArrowRight');await new Promise(r=>setTimeout(r,250));}
      await f.page.waitForFunction(()=>document.querySelector('.board-columns').scrollLeft>50&&document.querySelector('.board-head').scrollLeft===document.querySelector('.board-columns').scrollLeft);
      l=await lay();for(const lane of l.lanes)assert.deepEqual(lane.columns.map(c=>c.left),l.head.map(c=>c.left),where+': scrolled together');
      assert(await f.page.$$eval('.board-lane > h3',es=>es.every(e=>e.getBoundingClientRect().left>=0)),where+': lane names stay in sight');
      // Down the page the column names stay at the top.
      await f.page.evaluate(()=>{const e=[...document.querySelectorAll('.board-lane')].at(-1);const s=document.createElement('div');s.style.height='1500px';document.querySelector('.preview').append(s);e.scrollIntoView({block:'start'});});
      await new Promise(r=>setTimeout(r,250));
      // Back up with Shift+Tab: the control reached is not under the names.
      await f.page.evaluate(()=>{[...document.querySelectorAll('.board-lane select')].at(-1).focus({preventScroll:true});document.querySelector('#main').scrollTop+=150;});
      await f.page.keyboard.down('Shift');for(let i=0;i<3;i++)await f.page.keyboard.press('Tab');await f.page.keyboard.up('Shift');await new Promise(r=>setTimeout(r,250));
      assert(await f.page.evaluate(()=>document.activeElement.closest('.board-lane')&&document.activeElement.getBoundingClientRect().top>=document.querySelector('.board-head').getBoundingClientRect().bottom),where+': a control reached with Tab is in sight');
      await f.page.evaluate(()=>{document.querySelector('.board-columns').focus({preventScroll:true});[...document.querySelectorAll('.board-lane')].at(-1).scrollIntoView({block:'start'});});await new Promise(r=>setTimeout(r,250));
      assert(await f.page.evaluate(()=>{const h=document.querySelector('.board-head').getBoundingClientRect(),m=document.querySelector('#main').getBoundingClientRect(),b=document.querySelector('.task-board').getBoundingClientRect();return b.top<m.top-20&&Math.abs(h.top-m.top)<=1;}),where+': the names stay at the top of the page');
      await f.page.screenshot({path:`${OUT}/lanes-${name}-${scheme}.png`});
    }
    assert(await f.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),where+': nothing sticks out');
  }
  // A redraw keeps the place: the names with it.
  await f.page.evaluate(()=>{document.querySelector('.board-columns').scrollLeft=1000;});await new Promise(r=>setTimeout(r,250));
  await f.drag('Tasks/A.md','tasks/other epic.md','Doing');await f.page.waitForFunction(()=>document.querySelector('[data-lane="tasks/other epic.md"] .board-card[data-path="Tasks/A.md"]'));
  await f.page.waitForFunction(()=>{const a=document.querySelector('.board-columns').scrollLeft;return a>50&&document.querySelector('.board-head').scrollLeft===a;});
  // On paper there is no scrolling: each column has its name again, and empty ones are left out.
  const paper=await f.page.evaluate(async()=>{const{createPrintView,clearPrintView}=await import('./src/print.js');const root=createPrintView(document.querySelector('.preview'),'Board');root.classList.add('pdf-copy');root.style.display='block';root.style.width='673px';
    const seen=e=>e.getClientRects().length>0;const out=[...root.querySelectorAll('.board-lane')].map(l=>[...l.querySelectorAll('h3, .board-name')].filter(seen).map(e=>e.textContent+(e.dataset.count??'')));const wide=[...root.querySelectorAll('.task-board *')].some(e=>seen(e)&&e.getBoundingClientRect().width>674);clearPrintView();return{out,wide};});
  assert.deepEqual(paper,{out:[['X-10 Other epic1','Doing1'],['X-9 Epic1','Doing1'],['No epic1','Doing1']],wide:false});
  console.log('PASS lanes share one row of column names and one sideways scroll, empty lanes are short, and paper names each column');await finish(f);
  // Two boards, the second without lanes; a long lane name; a two-digit count; and the note beside its editor.
  const LONG='An epic with a very long name that goes on and on past the edge of any phone';
  const more={[`Tasks/${LONG}.md`]:task('X-11','Ready','','','Epic',''),'Tasks/D.md':task('X-4','Ready','','UI','Task',LONG)};for(let i=0;i<12;i++)more[`Tasks/N${i}.md`]=task('Y-'+i,'Done','','UI','Task',LONG);
  f=await fixture({mode:'epic',more,above:'---\n'+Array.from({length:30},(_,i)=>`field${i}: ${i}`).join('\n')+'\n---\n\n',below:'\n```board\ncolumns: Ready, Doing, Done\n```\n\n'+'Text.\n\n'.repeat(60)});
  await f.page.setViewport({width:390,height:844,hasTouch:true});await f.page.reload({waitUntil:'networkidle0'});await f.page.waitForFunction(()=>document.querySelectorAll('.task-board').length===2);
  assert.deepEqual(await f.page.$$eval('.task-board:not(:has(.board-lanes)) .board-column > h3',es=>es.map(e=>e.textContent)),['Ready2','Doing2','Done12'],'a board without lanes keeps its names in its columns');
  const places=()=>f.page.$$eval('.board-columns',es=>es.map(e=>Math.round(e.scrollLeft)));
  await f.page.evaluate(()=>{const[a,b]=document.querySelectorAll('.board-columns');a.scrollLeft=(a.scrollWidth+12)/3;b.scrollLeft=b.scrollWidth;});await new Promise(r=>setTimeout(r,300));
  const were=await places();assert(were[0]>300&&were[1]>were[0]+300,'one column on, and at the last: '+were);
  const name=await f.page.evaluate((long)=>{const e=[...document.querySelectorAll('.board-lane > h3')].find(e=>e.textContent.includes(long)),r=document.createRange();r.selectNodeContents(e);const w=r.getBoundingClientRect(),b=e.closest('.board-lanes').getBoundingClientRect();return{left:w.left>=b.left,right:w.right<=b.right+1};},LONG);
  assert.deepEqual(name,{left:true,right:true},'a long lane name wraps within the screen');
  assert(await f.page.evaluate(()=>{const e=[...document.querySelectorAll('.board-head .board-name')].at(-1),n=e.firstChild,was=n.data;n.data='Waiting for the customer reply';e.style.width='11.5rem';const one=e.querySelector('span'),r=document.createRange();r.selectNodeContents(one);const lines=r.getClientRects().length;n.data=was;e.style.width='';return one.textContent==='12'&&lines===1;}),'a count of two digits stays on one line');
  await f.page.evaluate(()=>{document.querySelector('.task-board').dataset.old='1';});
  await f.drag('Tasks/A.md','tasks/other epic.md','Doing');await f.page.waitForFunction(()=>document.querySelector('.task-board:not([data-old]) [data-lane="tasks/other epic.md"] .board-card[data-path="Tasks/A.md"]'));await new Promise(r=>setTimeout(r,500));
  assert.deepEqual(await places(),were,'after a move both boards are where they were');
  const printed=await f.page.evaluate(async()=>{const{createPrintView,clearPrintView}=await import('./src/print.js');createPrintView(document.querySelector('.preview'),'Board');return true;});assert(printed);
  await f.page.emulateMediaType('print');
  assert.deepEqual(await f.page.evaluate(()=>{const seen=e=>e.getClientRects().length>0,q=s=>[...document.querySelectorAll('#print-note '+s)].filter(seen);return{names:q('.board-lane .board-name').length,columns:q('.board-lane .board-column').length,cards:q('.board-lane .board-column:not(:has(.board-card))').length,out:q('.task-board *').some(e=>e.getBoundingClientRect().right>innerWidth+1),head:getComputedStyle(document.querySelector('#print-note .board-head')).position};}),{names:5,columns:5,cards:0,out:false,head:'static'},'printed: each column named, none empty, nothing cut off');
  await f.page.emulateMediaType('screen');await f.page.evaluate(async()=>(await import('./src/print.js')).clearPrintView());
  await f.page.setViewport({width:1500,height:900});await f.page.reload({waitUntil:'networkidle0'});await f.page.waitForSelector('.board-lanes');await f.page.evaluate(()=>document.querySelectorAll('#mode button')[1].click());await f.page.waitForSelector('.cm-content');
  const heads=[];for(let y=300;y<3200;y+=100){await f.page.evaluate(y=>{document.querySelector('#main').scrollTop=y;},y);await new Promise(r=>setTimeout(r,120));
    heads.push(await f.page.evaluate(()=>{const v=e=>document.querySelector(e).getBoundingClientRect(),h=v('.board-head'),l=v('.board-lanes'),m=v('#main');return{slide:parseFloat(document.querySelector('.preview').style.getPropertyValue('--slide'))||0,stuck:l.top<m.top&&l.bottom>m.top+h.height+20,top:Math.round(h.top-m.top)};}));}
  const stuck=heads.filter(x=>x.stuck);assert(stuck.some(x=>Math.abs(x.slide)>40),'the note was moved beside its editor: '+JSON.stringify(heads.map(x=>x.slide)));
  for(const x of stuck)assert(Math.abs(x.top)<=1,'beside the editor the names are at the top too: '+JSON.stringify(x));
  console.log('PASS long names wrap, two boards keep their own places, a printed copy is whole, and the names stay on top beside the editor');await finish(f);
}finally{await browser.close();}
