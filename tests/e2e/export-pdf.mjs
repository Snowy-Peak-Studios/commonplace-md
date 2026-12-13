// Fictional local notes: verify real direct PDF downloads, without native printing.
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
const BASE=process.env.BASE||"http://127.0.0.1:8850/",OUT=process.argv[2];
if(!OUT)throw Error("Pass an output folder");fs.mkdirSync(OUT,{recursive:true});
const browser=await puppeteer.launch({executablePath:process.env.CHROME||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true,args:["--no-first-run","--no-default-browser-check"]});
const page=await browser.newPage(),errors=[],requests=[];
page.on("dialog",dialog=>dialog.accept());
page.on("pageerror",e=>errors.push(e.message));await page.setBypassServiceWorker(true);
await page.setRequestInterception(true);page.on("request",r=>{if(r.url().startsWith(BASE)||r.url().startsWith("blob:")||r.url().startsWith("data:"))return r.continue();requests.push(r.url());return r.abort();});
await page.evaluateOnNewDocument(()=>{window.__prints=0;window.print=()=>{window.__prints++;};
 // Record how the PDF renderer cuts its canvas into pages: html2canvas's scale, and html2pdf's page slices.
 const scales=new WeakMap(),scale=CanvasRenderingContext2D.prototype.scale,draw=CanvasRenderingContext2D.prototype.drawImage;
 CanvasRenderingContext2D.prototype.scale=function(x,y){if(!scales.has(this.canvas))scales.set(this.canvas,x);return scale.call(this,x,y);};
 CanvasRenderingContext2D.prototype.drawImage=function(src,...a){if(a.length===8&&src instanceof HTMLCanvasElement&&src.height>a[3])(window.__slices||=[]).push({sy:a[1],sh:a[3],width:src.width,height:src.height,scale:scales.get(src)});return draw.call(this,src,...a);};
});
const docs={
 "Print.md":"# Print sample\n\n## Folded heading\n\nFOLDED HEADING CONTENT\n\n```text\nFOLDED BLOCK CONTENT\n```\n\n> [!tip] Keep this callout\n> Its content stays visible on paper.\n\n<details><summary>Closed section</summary>\n\nFOLDED DETAIL CONTENT\n\n</details>\n\n- Parent item\n  - FOLDED LIST CONTENT\n\n```mermaid\nflowchart LR\n  A[Write] --> B[Share]\n```\n\n![[Embedded]]\n\n![[mark.svg]]\n\n| Item | Amount |\n| --- | --- |\n"+Array.from({length:65},(_,i)=>`| Row ${i+1} | ${i+1} |`).join("\n")+"\n\nEND OF PRINT SAMPLE\n",
 "Embedded.md":"# Embedded note\n\nEMBEDDED CONTENT\n",
 "mark.svg":'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="45"><rect width="120" height="45" fill="#ddd"/><text x="10" y="28" fill="#111">Example image</text></svg>',
 "Tasks/Example.md":"---\nstatus: In Progress\npriority: High\nassignee: Example Reader\narea: Setup\n---\n# Example task\n\n```description\nA task to print.\n```\n\n```acceptance-criteria\n- [x] Completed check\n- [ ] Remaining check\n```\n\n```comments\nA saved comment.\n```\n\n```work-history\nSAVED HISTORY CONTENT\n```\n",
 "Broken image.md":"# Broken image\n\n![A broken picture](data:image/png;base64,AAAA)\n\nAFTER THE BROKEN IMAGE\n",
 "Data.csv":"Name,Value\nOne,1\n",
};

docs['Long.md'] = '# Long\n\n' + 'A long paragraph.\n\n'.repeat(1200);
// A note many pages long: paragraphs, a long list, a table, and a code block, a paragraph and a callout taller than a page.
const words=n=>Array.from({length:n},(_,i)=>['alpha','bravo','charlie','delta','echo','foxtrot','golf','hotel'][i%8]).join(' '),id=(c,i,n=2)=>c+String(i).padStart(n,'0');
const markers=[];const mark=m=>(markers.push(m),m);
let long='# Long sample\n\n';
for(let i=1;i<=14;i++)long+=`${mark(id('P',i)+'s')} ${words(70)} ${mark(id('P',i)+'e')}.\n\n`;
long+='## A list\n\n'+Array.from({length:30},(_,i)=>`- ${mark(id('L',i+1)+'s')} ${words(i%3===0?30:6)} ${mark(id('L',i+1)+'e')}`).join('\n')+'\n\n';
long+='## A table\n\n| Key | Text |\n| --- | --- |\n'+Array.from({length:30},(_,i)=>`| ${mark(id('T',i+1)+'s')} | ${words(i%4===0?40:5)} ${mark(id('T',i+1)+'e')} |`).join('\n')+'\n\n';
long+='## A code block taller than a page\n\n```text\n'+Array.from({length:90},(_,i)=>`${mark(id('C',i+1,3))} code line ${words(4)}`).join('\n')+'\n```\n\n';
long+='## One paragraph taller than a page\n\n'+Array.from({length:60},(_,i)=>`${mark(id('Q',i+1))} ${words(9)}.`).join(' ')+'\n\n';
long+='> [!note] A tall callout\n'+Array.from({length:60},(_,i)=>`> ${mark(id('K',i+1))} callout line ${words(5)}\n>`).join('\n')+'\n\n';
long+='## A diagram taller than a page\n\n```mermaid\nflowchart TD\n'+Array.from({length:15},(_,i)=>`  N${i}[Step ${i+1}] --> N${i+1}[Step ${i+2}]`).join('\n')+'\n```\n\n';
for(let i=1;i<=3;i++)long+=`## Heading ${mark(id('H',i))}\n\n${mark(id('R',i))} ${words(40)}\n\n`;
long+=mark('LONGEND')+'\n';
docs['Long export.md']=long;
// A long task in the shape of a real one: its fields box, then its blocks, with long history lines full of code chips and task IDs.
const taskMarkers=[];const tmark=m=>(taskMarkers.push(m),m);
const chips=i=>`\`src/part-${i}/a-longer-file-name-${i}.js\` and \`tests/check-${i}.test.js\`${i%3===0?` (commit \`${(0xa1b2c3d+i*4099).toString(16)}\`), see T-${1+i%5}`:''}`;
let task='---\nid: T-9\nstatus: In Progress\npriority: High\nassignee: Example Writer (Agent)\nreviewer: Example Reviewer\nrequested_by: Example Reviewer\narea: Features\ntype: Bug\ndue: 2026-12-20\nwork_time: 95\n---\n# A long task\n\n';
task+='```description\n'+tmark('TDESC')+' As a reader, I want a long task to print whole. '+words(60)+'\n```\n\n';
task+='```acceptance-criteria\n'+Array.from({length:12},(_,i)=>`- [${i%3?' ':'x'}] ${tmark(id('A',i+1))} ${words(14+i%4*4)} with ${chips(i)}`).join('\n')+'\n```\n\n';
task+='```assets\nsrc/one-file.js\nsrc/another-file.js\ndocs/a-guide.md\n```\n\n';
task+='```review\nchanged:\n- '+words(16)+'\ntest:\n- '+words(20)+'\n```\n\n';
task+='```comments\n'+Array.from({length:8},(_,i)=>`- 2026-11-${10+i} Example Reviewer: ${tmark(id('M',i+1))} ${words(20+i%3*8)}, see ${chips(i)}.`).join('\n')+'\n```\n\n';
task+='```task-history\n'+Array.from({length:40},(_,i)=>`- 2026-11-${String(1+i%28).padStart(2,'0')} Example Writer (Agent): ${tmark(id('W',i+1))} ${words(12+i%6*5)}. Changed ${chips(i)}. Took ${5+i} minutes.`).join('\n')+'\n```\n';
tmark('Took 44 minutes');
// Notes: many paths, hashes, links and highlights in code chips, so dozens of chips wrap at every width.
let seed=7;const rnd=n=>(seed=(seed*1103515245+12345)%2147483648,Math.floor(seed/65536)%n),hex=n=>Array.from({length:n},()=>'abcdef0123456789'[rnd(16)]).join('');
const chip=()=>[()=>`src/part-${rnd(99)}/a-longer-file-name-${rnd(999)}.js`,()=>hex(20+rnd(30)),()=>`https://example.com/${hex(30+rnd(30))}`,()=>`a long highlight ${words(2+rnd(3))} here`][rnd(4)]();
// The app shows a task's work history last, so these notes come before it, in the note and in the markers.
const notes=Array.from({length:30},(_,p)=>id('N',p+1)+' '+Array.from({length:25+rnd(30)},(_,i)=>rnd(5)===0?'`'+chip()+'`':words(1+rnd(2))).join(' ')+'.');
task=task.replace('```task-history','## Notes\n\n'+notes.join('\n\n')+'\n\n```task-history');
// The printed timeline follows saved dates newest first, keeping equal-date entries stable.
const workOrder=Array.from({length:40},(_,i)=>i).sort((a,b)=>(b%28)-(a%28));
taskMarkers.splice(taskMarkers.indexOf('W01'),41,...notes.map(n=>n.slice(0,3)),
 ...workOrder.flatMap(i=>i===39?[id('W',i+1),'Took 44 minutes']:[id('W',i+1)]));
docs['Tasks/Long task.md']=task;
const go=async path=>{await page.goto(BASE+'#/print-local/'+path.split('/').map(encodeURIComponent).join('/'),{waitUntil:'networkidle0'});await page.reload({waitUntil:'networkidle0'});if(path.endsWith('.csv'))await page.waitForFunction(()=>document.querySelector('#export-note-btn')?.hidden);else await page.waitForSelector('.note-body');};
// When the PDF renderer's copy appears, record each line, row and picture box, and what follows each heading.
const watchLayout=()=>page.evaluate(()=>{window.__slices=[];window.__layout=null;const observer=new MutationObserver(()=>{const c=document.querySelector('.html2pdf__container');if(!c||window.__layout)return;observer.disconnect();window.__layout='waiting';
 // The renderer draws once the copy's pictures have loaded again: measure then, while its container is still there.
 Promise.all([...c.querySelectorAll('img')].map(i=>i.decode().catch(()=>{}))).then(()=>{
 const top=c.getBoundingClientRect().top,rel=r=>({top:r.top-top,bottom:r.bottom-top}),items=[],range=document.createRange(),walker=document.createTreeWalker(c,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT);
 for(let n=walker.nextNode();n;n=walker.nextNode()){
  if(n.nodeType===3){if(!n.data.trim()||n.parentElement.closest('svg'))continue;range.selectNodeContents(n);const inHeading=!!n.parentElement.closest('h1,h2,h3,h4,h5,h6');for(const r of range.getClientRects())if(r.height)items.push({kind:'line',inHeading,text:n.data.trim().slice(0,24),...rel(r)});}
  else if(n.matches('h1,h2,h3,h4,h5,h6'))items.push({kind:'heading',text:n.textContent.trim(),...rel(n.getBoundingClientRect())});
  else if(n.matches('tr,img,hr,.callout,.mermaid-diagram')&&!n.matches('.pdf-page-gap')){const r=n.getBoundingClientRect();if(r.height)items.push({kind:'box',text:n.tagName+' '+n.textContent.trim().slice(0,24),...rel(r)});}
 }
 for(const h of items.filter(i=>i.kind==='heading')){const after=items.slice(items.indexOf(h)+1).find(i=>i.kind==='box'||i.kind==='line'&&!i.inHeading);h.next=after?after.top:null;}
 // An inline box with a background (a code chip) that wraps is painted as one box over both lines' text: there must be none.
 const painted=e=>{const s=getComputedStyle(e);return s.display==='inline'&&!/^(transparent|rgba\(0, 0, 0, 0\))$/.test(s.backgroundColor);};
 const wrapped=[...c.querySelectorAll('*')].filter(e=>!e.closest('svg')&&painted(e)&&e.getClientRects().length>1).map(e=>e.textContent.slice(0,30));
 const grid=c.querySelector('.tf-grid'),form=grid?.closest('.task-form');
 const tf=grid&&{columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,grid:grid.getBoundingClientRect().width,form:form.clientWidth-parseFloat(getComputedStyle(form).paddingLeft)-parseFloat(getComputedStyle(form).paddingRight),lines:[...grid.querySelectorAll('.print-field')].map(e=>e.getClientRects().length)};
 const graphics=[...c.querySelectorAll('img,svg')].filter(e=>!e.parentElement.closest('svg')).map(e=>{const f=(e.closest('.mermaid-diagram')||e).getBoundingClientRect();return{height:f.height,width:e.getBoundingClientRect().width,natural:parseFloat(e.style.maxWidth)||null};});
 window.__layout={items,wrapped,tf,graphics,height:c.getBoundingClientRect().height,width:c.getBoundingClientRect().width,text:c.textContent,gaps:[...c.querySelectorAll('.pdf-page-gap')].reduce((s,g)=>s+g.getBoundingClientRect().height,0)};});});observer.observe(document.body,{childList:true,subtree:true});});
// No line, row or picture that fits on a page runs across a page cut, no heading ends a page, and the text is whole and in order.
const checkPages=async(file,label,expected=markers)=>{
 const{layout,slices}=await page.evaluate(()=>({layout:window.__layout,slices:window.__slices}));assert.ok(layout&&layout!=='waiting','the renderer copy was seen');
 const big=Math.max(...slices.map(s=>s.height)),cuts=slices.filter(s=>s.height===big),scale=cuts[0].scale,step=cuts[0].sh/scale;
 assert.ok(scale>=1&&cuts.every((s,i)=>s.sy===i*cuts[0].sh),'one slice per page, in order');
 const pdfPages=(fs.readFileSync(file,'latin1').match(/\/Type\s*\/Page[^s]/g)||[]).length;
 assert.equal(pdfPages,cuts.length,`one PDF page per slice (${pdfPages} pages, ${cuts.length} slices, scale ${scale}, height ${layout.height})`);assert.equal(cuts.length,Math.ceil(Math.floor(Math.ceil(layout.height)*scale)/cuts[0].sh),'the slices cover the whole copy');
 assert.ok(cuts.length<=Math.ceil((layout.height-layout.gaps)/step)+1,`at most one extra page from the gaps (${cuts.length} pages)`);
 const bad=[];for(let k=1;k<cuts.length;k++){const cut=k*step;
  for(const i of layout.items)if(i.kind!=='heading'&&(i.kind==='line'||i.bottom-i.top<=step)&&i.top<cut-0.5&&i.bottom>cut+0.5)bad.push(`page ${k} cut at ${cut.toFixed(1)} runs through ${i.kind} "${i.text}" (${i.top.toFixed(1)}-${i.bottom.toFixed(1)})`);
  for(const h of layout.items.filter(i=>i.kind==='heading'))if(h.bottom<=cut+0.5&&h.top>cut-step+6&&h.next!=null&&h.next>=cut-0.5)bad.push(`heading "${h.text}" ends page ${k}`);}
 assert.deepEqual(bad,[],label);
 assert.deepEqual(layout.wrapped,[],label+': no wrapped code chip painted over the text beside it');
 for(const g of layout.graphics){assert.ok(g.height<=step,`${label}: a picture or diagram fits one page (${g.height.toFixed(0)} px)`);if(g.natural)assert.ok(g.width<=g.natural+0.5,`${label}: a diagram is not drawn bigger than its own size`);}
 let at=-1;for(const m of expected){const i=layout.text.indexOf(m);assert.ok(i>at,`${m} is there, once, in order`);assert.equal(layout.text.indexOf(m,i+1),-1,`${m} is not repeated`);at=i;}
 return{pages:cuts.length,layout,step};
};
const openPdf=async()=>{await page.click('#more > summary');await page.click('#export-note-btn');await page.waitForSelector('#note-copy-format');await page.select('#note-copy-format','pdf');await page.click('dialog[open] .btn.primary');};
const download=async(label)=>{
 const dir=OUT+'/'+label;fs.mkdirSync(dir,{recursive:true});const cdp=await browser.target().createCDPSession();await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path.resolve(dir),eventsEnabled:true});
 await page.evaluate(()=>{window.__pdfSnapshot=null;const observer=new MutationObserver(()=>{const e=document.querySelector('#print-note.pdf-copy');if(e)window.__pdfSnapshot={text:e.textContent,color:getComputedStyle(e).color,buttons:e.querySelectorAll('button,form').length,folded:e.querySelectorAll('.folded,.heading-fold-hidden').length,diagram:!!e.querySelector('.mermaid-diagram svg'),foreign:e.querySelectorAll('.mermaid-diagram foreignObject').length};});observer.observe(document.body,{subtree:true,childList:true,attributes:true});window.__pdfObserver=observer;});
 await openPdf();await page.waitForFunction(()=>!document.querySelector('dialog[open]'),{timeout:60000});
 const file=dir+'/'+await page.$eval('#title .name',e=>e.textContent)+'.pdf';for(const end=Date.now()+5000;Date.now()<end&&!fs.existsSync(file);)await new Promise(r=>setTimeout(r,50));
 if(!fs.existsSync(file))console.log('EXPECTED',file,'ACTUAL',fs.readdirSync(dir));assert.ok(fs.existsSync(file),await page.$eval('#toast',e=>e.textContent));assert.equal(fs.readFileSync(file).subarray(0,5).toString(),'%PDF-');assert.ok(fs.statSync(file).size>5000);assert.equal(await page.evaluate(()=>window.__prints),0,'never opens native printing');
 assert.equal(await page.$('#print-note'),null);assert.equal(await page.$('.html2pdf__overlay'),null);const snapshot=await page.evaluate(()=>{window.__pdfObserver.disconnect();return window.__pdfSnapshot;});await cdp.detach();return{file,snapshot};
};
try{
 await page.setViewport({width:1280,height:900});await page.goto(BASE,{waitUntil:'networkidle0'});
 await page.evaluate(async docs=>{const{LocalSource}=await import('./src/local.js');localStorage.clear();const repo={id:'print-local',label:'PDF example',local:'browser',home:'Print.md',notes:'Tasks',folder:'',owner:'',repo:'',branch:''};await new LocalSource().create(repo,{seed:Object.entries(docs).map(([path,text])=>({path,bytes:new TextEncoder().encode(text)}))});localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));},docs);
 await go('Print.md');await page.waitForSelector('.mermaid-diagram.drawn');
 const cancelledDir=path.resolve(OUT,'cancelled');fs.mkdirSync(cancelledDir,{recursive:true});const cancelCdp=await page.createCDPSession();await cancelCdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:cancelledDir});
 for(const cancel of ['button','Escape']){
  await openPdf();await page.waitForSelector('#print-note');if(cancel==='Escape')await page.keyboard.press('Escape');else await page.click('dialog[open] .modal-foot button:first-child');await page.waitForFunction(()=>!document.querySelector('#export-note-btn').disabled,{timeout:60000});assert.equal(await page.$('dialog[open]'),null);assert.equal(await page.$('#print-note'),null);assert.equal(await page.$('.html2pdf__overlay'),null);assert.deepEqual(fs.readdirSync(cancelledDir),[]);assert.doesNotMatch(await page.$eval('#toast',e=>e.textContent),/PDF download started/);console.log('PASS '+cancel+' cancellation during PDF preparation removes temporary content and starts no download');
 }
 await cancelCdp.detach();
 for(const[width,scheme]of[[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark']]){
  await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await go('Print.md');await page.waitForSelector('.mermaid-diagram.drawn');if(width<700){await page.evaluate(()=>document.getElementById('side-close')?.click());await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
  await page.$eval('.note-body h2 > .fold-part',e=>e.click());const folds=await page.evaluate(()=>localStorage.getItem('commonplace:folds:print-local:Print.md'));
  await watchLayout();const{file,snapshot}=await download(width+'-'+scheme);await checkPages(file,'Print sample at '+width+' '+scheme,['Print sample','EMBEDDED CONTENT','END OF PRINT SAMPLE']);assert.ok(snapshot.text.includes('EMBEDDED CONTENT'));assert.ok(snapshot.text.includes('FOLDED HEADING CONTENT'));assert.ok(snapshot.text.includes('END OF PRINT SAMPLE'));assert.equal(snapshot.color,"rgb(22, 22, 22)");assert.equal(snapshot.buttons,0);assert.equal(snapshot.folded,0);assert.equal(snapshot.diagram,true);assert.equal(snapshot.foreign,0);assert.equal(await page.evaluate(()=>localStorage.getItem('commonplace:folds:print-local:Print.md')),folds);await page.screenshot({path:OUT+'/screen-'+width+'-'+scheme+'.png'});console.log('PASS direct multipage PDF with expanded folds, image, table and SVG labels: '+file);
 }
 for(const width of[1280,390]){await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'light'}]);await go('Long export.md');if(width<700)await page.evaluate(()=>document.getElementById('side-close')?.click());await watchLayout();const{file}=await download('long-'+width);const{pages,layout,step}=await checkPages(file,'long note at '+width);assert.ok(layout.graphics.some(g=>g.height>step*0.8),'the tall diagram is drawn as big as a page allows');console.log(`PASS long note at ${width}px: ${pages} pages, no line, row or code line cut by a page break, no heading alone at a page end, text whole: ${file}`);}
 // A real task's shape: at desktop and phone width, and with the middle column and no line length limit.
 for(const[width,column]of[[1280,false],[390,false],[1280,true]]){await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:'light'}]);
  await page.evaluate(column=>{if(column){localStorage.setItem('commonplace:noteWidth',JSON.stringify('column'));localStorage.setItem('commonplace:lineLength','0');}else{localStorage.removeItem('commonplace:noteWidth');localStorage.removeItem('commonplace:lineLength');}},column);
  await go('Tasks/Long task.md');if(width<700)await page.evaluate(()=>document.getElementById('side-close')?.click());await watchLayout();const label='long task at '+width+(column?' in the middle column':'');
  const{file}=await download('long-task-'+width+(column?'-column':''));const{pages,layout}=await checkPages(file,label,taskMarkers);
  assert.ok(layout.tf,'the task fields box is in the copy');assert.equal(layout.tf.columns,4,label+': the fields box keeps two label and value pairs a row');assert.ok(layout.tf.grid>=layout.tf.form-1,label+': the fields fill the box');assert.ok(layout.tf.lines.every(n=>n===1),label+': each short field value is on one line');
  console.log(`PASS ${label}: ${pages} pages, no line cut at a page break, no code chip painted over text, the fields box whole: ${file}`);}
 await page.evaluate(()=>{localStorage.removeItem('commonplace:noteWidth');localStorage.removeItem('commonplace:lineLength');});
 await page.setViewport({width:1280,height:1000});await go('Tasks/Example.md');const task=await download('task');assert.ok(task.snapshot.text.includes('Example Reader'));assert.ok(task.snapshot.text.includes('SAVED HISTORY CONTENT'));assert.ok(task.snapshot.text.includes('Completed check'));console.log('PASS task fields, criteria and saved comments/history survive');
 await page.click('#mode button:nth-child(2)');await page.click('.editor-pane .cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');await page.keyboard.type('\nUNSAVED PDF TEXT');await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.includes(':draft:')));const before=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes(':draft:')));const draft=await download('unsaved');assert.ok(draft.snapshot.text.includes('UNSAVED PDF TEXT'));assert.equal(await page.$eval('#save-btn',e=>e.disabled),false);assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes(':draft:'))),before);console.log('PASS unsaved text is included without saving or discarding the draft');
 await page.reload({waitUntil:'networkidle0'});await go('Broken image.md');await download('broken');console.log('PASS broken image keeps a readable export');
 await go('Print.md');await page.waitForSelector('.mermaid-diagram.drawn');await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));assert.ok(await page.$('#print-note'));await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await page.$('#print-note'),null);console.log('PASS browser Print preparation remains available and cleans up');
 await go('Long.md');await openPdf();await page.waitForFunction(()=>document.querySelector('dialog[open] [role=status]')?.textContent.includes('too long'));assert.match(await page.$eval('dialog[open] [role=status]',e=>e.textContent),/too long/);await page.click('dialog[open] .modal-foot button:first-child');assert.equal(await page.$('#print-note'),null);assert.equal(await page.$('.html2pdf__overlay'),null);console.log('PASS oversized note refuses a blank or unreadable PDF and removes the temporary copy');
 await go('Data.csv');assert.equal(await page.$eval('#export-note-btn',e=>e.hidden),true);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('PASS no print UI, no remote requests, no page errors, non-note export hidden');
}catch(e){console.log(errors);console.log(await page.evaluate(()=>document.body.innerText));await page.screenshot({path:OUT+'/failure.png'});throw e;}finally{await browser.close();}
