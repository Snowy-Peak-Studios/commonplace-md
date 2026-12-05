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
await page.evaluateOnNewDocument(()=>{window.__prints=0;window.print=()=>{window.__prints++;};});
const docs={
 "Print.md":"# Print sample\n\n## Folded heading\n\nFOLDED HEADING CONTENT\n\n```text\nFOLDED BLOCK CONTENT\n```\n\n> [!tip] Keep this callout\n> Its content stays visible on paper.\n\n<details><summary>Closed section</summary>\n\nFOLDED DETAIL CONTENT\n\n</details>\n\n- Parent item\n  - FOLDED LIST CONTENT\n\n```mermaid\nflowchart LR\n  A[Write] --> B[Share]\n```\n\n![[Embedded]]\n\n![[mark.svg]]\n\n| Item | Amount |\n| --- | --- |\n"+Array.from({length:65},(_,i)=>`| Row ${i+1} | ${i+1} |`).join("\n")+"\n\nEND OF PRINT SAMPLE\n",
 "Embedded.md":"# Embedded note\n\nEMBEDDED CONTENT\n",
 "mark.svg":'<svg xmlns="http://www.w3.org/2000/svg" width="120" height="45"><rect width="120" height="45" fill="#ddd"/><text x="10" y="28" fill="#111">Example image</text></svg>',
 "Tasks/Example.md":"---\nstatus: In Progress\npriority: High\nassignee: Example Reader\narea: Setup\n---\n# Example task\n\n```description\nA task to print.\n```\n\n```acceptance-criteria\n- [x] Completed check\n- [ ] Remaining check\n```\n\n```comments\nA saved comment.\n```\n\n```work-history\nSAVED HISTORY CONTENT\n```\n",
 "Broken image.md":"# Broken image\n\n![A broken picture](data:image/png;base64,AAAA)\n\nAFTER THE BROKEN IMAGE\n",
 "Data.csv":"Name,Value\nOne,1\n",
};

docs['Long.md'] = '# Long\n\n' + 'A long paragraph.\n\n'.repeat(1200);
const go=async path=>{await page.goto(BASE+'#/print-local/'+path.split('/').map(encodeURIComponent).join('/'),{waitUntil:'networkidle0'});await page.reload({waitUntil:'networkidle0'});if(path.endsWith('.csv'))await page.waitForFunction(()=>document.querySelector('#export-pdf-btn')?.hidden);else await page.waitForSelector('.note-body');};
const download=async(label)=>{
 const dir=OUT+'/'+label;fs.mkdirSync(dir,{recursive:true});const cdp=await browser.target().createCDPSession();await cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path.resolve(dir),eventsEnabled:true});
 await page.evaluate(()=>{window.__pdfSnapshot=null;const observer=new MutationObserver(()=>{const e=document.querySelector('#print-note.pdf-copy');if(e)window.__pdfSnapshot={text:e.textContent,color:getComputedStyle(e).color,buttons:e.querySelectorAll('button,form').length,folded:e.querySelectorAll('.folded,.heading-fold-hidden').length,diagram:!!e.querySelector('.mermaid-diagram svg'),foreign:e.querySelectorAll('.mermaid-diagram foreignObject').length};});observer.observe(document.body,{subtree:true,childList:true,attributes:true});window.__pdfObserver=observer;});
 await page.click('#more > summary');await page.click('#export-pdf-btn');await page.waitForFunction(()=>!document.getElementById('export-pdf-btn').disabled,{timeout:60000});
 const file=dir+'/'+await page.$eval('#title .name',e=>e.textContent)+'.pdf';for(const end=Date.now()+5000;Date.now()<end&&!fs.existsSync(file);)await new Promise(r=>setTimeout(r,50));
 if(!fs.existsSync(file))console.log('EXPECTED',file,'ACTUAL',fs.readdirSync(dir));assert.ok(fs.existsSync(file),await page.$eval('#toast',e=>e.textContent));assert.equal(fs.readFileSync(file).subarray(0,5).toString(),'%PDF-');assert.ok(fs.statSync(file).size>5000);assert.equal(await page.evaluate(()=>window.__prints),0,'never opens native printing');
 assert.equal(await page.$('#print-note'),null);assert.equal(await page.$('.html2pdf__overlay'),null);const snapshot=await page.evaluate(()=>{window.__pdfObserver.disconnect();return window.__pdfSnapshot;});await cdp.detach();return{file,snapshot};
};
try{
 await page.setViewport({width:1280,height:900});await page.goto(BASE,{waitUntil:'networkidle0'});
 await page.evaluate(async docs=>{const{LocalSource}=await import('./src/local.js');localStorage.clear();const repo={id:'print-local',label:'PDF example',local:'browser',home:'Print.md',notes:'Tasks',folder:'',owner:'',repo:'',branch:''};await new LocalSource().create(repo,{seed:Object.entries(docs).map(([path,text])=>({path,bytes:new TextEncoder().encode(text)}))});localStorage.setItem('commonplace:repos',JSON.stringify([repo]));localStorage.setItem('commonplace:discovery',JSON.stringify({at:Date.now()}));},docs);
 for(const[width,scheme]of[[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark']]){
  await page.setViewport({width,height:900});await page.emulateMediaFeatures([{name:'prefers-color-scheme',value:scheme}]);await go('Print.md');await page.waitForSelector('.mermaid-diagram.drawn');if(width<700){await page.evaluate(()=>document.getElementById('side-close')?.click());await page.waitForFunction(()=>document.querySelector('#side').getBoundingClientRect().right<=1);}
  await page.$eval('.note-body h2 > .fold-part',e=>e.click());const folds=await page.evaluate(()=>localStorage.getItem('commonplace:folds:print-local:Print.md'));
  const{file,snapshot}=await download(width+'-'+scheme);assert.ok(snapshot.text.includes('EMBEDDED CONTENT'));assert.ok(snapshot.text.includes('FOLDED HEADING CONTENT'));assert.ok(snapshot.text.includes('END OF PRINT SAMPLE'));assert.equal(snapshot.color,"rgb(22, 22, 22)");assert.equal(snapshot.buttons,0);assert.equal(snapshot.folded,0);assert.equal(snapshot.diagram,true);assert.equal(snapshot.foreign,0);assert.equal(await page.evaluate(()=>localStorage.getItem('commonplace:folds:print-local:Print.md')),folds);await page.screenshot({path:OUT+'/screen-'+width+'-'+scheme+'.png'});console.log('PASS direct multipage PDF with expanded folds, image, table and SVG labels: '+file);
 }
 await page.setViewport({width:1280,height:1000});await go('Tasks/Example.md');const task=await download('task');assert.ok(task.snapshot.text.includes('Example Reader'));assert.ok(task.snapshot.text.includes('SAVED HISTORY CONTENT'));assert.ok(task.snapshot.text.includes('Completed check'));console.log('PASS task fields, criteria and saved comments/history survive');
 await page.click('#mode button:nth-child(2)');await page.click('.editor-pane .cm-content');await page.keyboard.down('Control');await page.keyboard.press('End');await page.keyboard.up('Control');await page.keyboard.type('\nUNSAVED PDF TEXT');await page.waitForFunction(()=>Object.keys(localStorage).some(k=>k.includes(':draft:')));const before=await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes(':draft:')));const draft=await download('unsaved');assert.ok(draft.snapshot.text.includes('UNSAVED PDF TEXT'));assert.equal(await page.$eval('#save-btn',e=>e.disabled),false);assert.deepEqual(await page.evaluate(()=>Object.entries(localStorage).filter(([k])=>k.includes(':draft:'))),before);console.log('PASS unsaved text is included without saving or discarding the draft');
 await page.reload({waitUntil:'networkidle0'});await go('Broken image.md');await download('broken');console.log('PASS broken image keeps a readable export');
 await go('Print.md');await page.waitForSelector('.mermaid-diagram.drawn');await page.evaluate(()=>dispatchEvent(new Event('beforeprint')));assert.ok(await page.$('#print-note'));await page.evaluate(()=>dispatchEvent(new Event('afterprint')));assert.equal(await page.$('#print-note'),null);console.log('PASS browser Print preparation remains available and cleans up');
 await go('Long.md');await page.click('#more > summary');await page.click('#export-pdf-btn');await page.waitForFunction(()=>!document.getElementById('export-pdf-btn').disabled);assert.match(await page.$eval('#toast',e=>e.textContent),/too long/);assert.equal(await page.$('#print-note'),null);assert.equal(await page.$('.html2pdf__overlay'),null);console.log('PASS oversized note refuses a blank or unreadable PDF and removes the temporary copy');
 await go('Data.csv');assert.equal(await page.$eval('#export-pdf-btn',e=>e.hidden),true);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('PASS no print UI, no remote requests, no page errors, non-note export hidden');
}catch(e){console.log(errors);console.log(await page.evaluate(()=>document.body.innerText));await page.screenshot({path:OUT+'/failure.png'});throw e;}finally{await browser.close();}
