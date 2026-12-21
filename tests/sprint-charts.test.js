import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.js";
import { taskSetup } from "../src/vault.js";
import { createMarkdown, renderNote } from "../src/markdown.js";
import { sprintChartOptions, burndownDays, burndownSeries, velocitySeries, sprintSnapshotReader, loadSprintChart } from "../src/sprint-charts.js";

const setup = taskSetup({ folder: "Work", fields: { status: { prop: "stage", values: ["Open", "Doing", "Shipped"] }, sprint: { on: true, prop: "iteration", folder: "Cycles" }, estimate: { on: true, prop: "size", unit: "points" }, type: { prop: "kind" } } });
const sprint = { path: "Cycles/First.md", name: "First", start: "2026-01-01", end: "2026-01-03" };
const task = (path, stage = "Open", size = 3, more = {}) => ({ path: `Work/${path}.md`, props: { stage, size, iteration: "[[First]]", ...more } });
test("chart options are explicit, bounded and reject mistakes", () => {
  assert.deepEqual(sprintChartOptions(""), { show: "burndown", sprint: "", range: 6 });
  assert.deepEqual(sprintChartOptions("show: velocity\nrange: 2"), { show: "velocity", sprint: "", range: 2 });
  for (const src of ["show: pie", "range: 0", "range: 13", "range: 1.5", "owner: nobody", "show: burndown\nshow: velocity"]) assert.throws(() => sprintChartOptions(src));
});
test("burndown samples UTC baseline, day ends and no future actual values", () => {
  const days = burndownDays(sprint, "2026-01-02");
  assert.equal(days.length, 3); assert.equal(days[0].until, "2025-12-31T23:59:59.999Z");
  assert.equal(days[1].until, "2026-01-01T23:59:59.999Z"); assert.equal(days[2].date, "2026-01-02");
  assert.equal(burndownDays(sprint, "2026-02-01").length, 4);
  for (const s of [{ ...sprint, start: "2026-02-30" }, { ...sprint, end: "2025-01-01" }, { ...sprint, end: "2026-12-31" }]) assert.throws(() => burndownDays(s, "2026-12-31"));
  assert.throws(() => burndownDays(sprint, "2025-12-31"), /not started/);
});
test("burndown uses historical scope, estimates, custom properties and an ideal from the baseline", () => {
  const a = task("A"), b = task("B", "Open", 2), c = task("Added", "Open", 4);
  const snapshots = burndownDays(sprint, sprint.end).map((day, i) => ({ ...day, notes: i === 0 ? [a,b] : i === 1 ? [a,b,c] : i === 2 ? [{...a,props:{...a.props,stage:"Shipped"}},b] : [] }));
  const chart = burndownSeries(sprint, snapshots, setup);
  assert.equal(chart.unit, "points"); assert.deepEqual(chart.rows.map(r=>r.value), [5,9,2,0]);
  assert.equal(chart.rows[0].ideal, 5); assert.equal(chart.rows.at(-1).ideal, 0); assert(chart.rows[1].ideal < 5);
});
test("missing, negative, boolean and invalid estimates give one task-count unit for the entire chart", () => {
  for (const bad of [undefined, "", "bad", -1, true, Infinity]) {
    const days = burndownDays(sprint, sprint.start).map(day=>({...day,notes:[task("A"),{...task("B"),props:{...task("B").props,size:bad}}]}));
    const chart = burndownSeries(sprint, days, setup);
    assert.equal(chart.unit, "tasks"); assert.equal(chart.fallback,true); assert.deepEqual(chart.rows.map(r=>r.value), [2,2]);
  }
});
test("epics, other folders, other sprints and cancelled open work do not distort burndown", () => {
  const notes=[task("A"),task("Epic","Open",100,{kind:"Epic"}),task("Other","Open",7,{iteration:"[[Second]]"}),task("Cancelled","Cancelled",2),{path:"Notes/Other.md",props:task("Ignored").props}];
  const chart=burndownSeries(sprint,[{...burndownDays(sprint,sprint.start)[0],notes}],setup,[sprint.path,"Cycles/Second.md"]);
  assert.equal(chart.rows[0].value,3);
});
test("velocity uses successful sprint-end snapshots, excludes cancelled/epic work and shares its unit", () => {
  const second={...sprint,path:"Cycles/Second.md",name:"Second"};
  const samples=[{sprint,notes:[task("Later reopened","Shipped",5),task("Not done"),task("Cancelled","Cancelled",9),task("Epic","Shipped",99,{kind:"Epic"})]},
    {sprint:second,notes:[task("Done","Shipped",2,{iteration:"[[Second]]"})]}];
  const chart=velocitySeries(samples,setup);
  assert.equal(chart.unit,"points"); assert.deepEqual(chart.rows.map(r=>r.value),[5,2]);
  samples[1].notes[0].props.size="";
  assert.deepEqual(velocitySeries(samples,setup).rows.map(r=>r.value),[1,1]);
});
test("snapshot reader pins refs, isolates the vault folder, reuses blobs and includes tasks later deleted", async () => {
  const reads=[], refs=[], trees=[];
  const gh={commitBefore:async(r,until,ref)=>{refs.push(ref);return until==='empty'?null:until==='late'?'after':'before';},
    treeAt:async(r,sha)=>{trees.push(sha);return{tree:sha==='after'?[]:[{path:'Vault/Work/A.md',type:'blob',sha:'one'},{path:'Other/Work/Private.md',type:'blob',sha:'secret'},{path:'Vault/Notes/Private.md',type:'blob',sha:'unrelated'}]};},
    blobTextsAt:async(r,shas)=>{reads.push(...shas);return ['---\nstage: Shipped\niteration: "[[First]]"\nsize: 3\n---\n'];}};
  const snapshot=sprintSnapshotReader(gh,{folder:'Vault'},setup,{ref:'pinned'});
  assert.equal((await snapshot('early')).length,1); assert.equal((await snapshot('same')).length,1);
  assert.deepEqual(await snapshot('late'),[]); assert.deepEqual(await snapshot('empty'),[]);
  assert.deepEqual(reads,['one']); assert.deepEqual(trees,['before','after']); assert(refs.every(x=>x==='pinned'));
});
test("incomplete trees, permission errors, invalid YAML and stale selections refuse a partial chart", async () => {
  let live=true;
  const gh={commitBefore:async()=> 'a',treeAt:async()=>({truncated:true,tree:[]})};
  await assert.rejects(sprintSnapshotReader(gh,{},setup,{ref:'head'})('day'),/incomplete/);
  gh.treeAt=async()=>{throw Error('No access');};
  await assert.rejects(sprintSnapshotReader(gh,{},setup,{ref:'head'})('day'),/No access/);
  gh.treeAt=async()=>({tree:[{type:'blob',path:'Work/A.md',sha:'a'}]}); gh.blobTextsAt=async()=> ['---\nbroken: [\n---\n'];
  await assert.rejects(sprintSnapshotReader(gh,{},setup,{ref:'head'})('day'));
  gh.commitBefore=async()=>{live=false;return 'a';};
  await assert.rejects(sprintSnapshotReader(gh,{},setup,{ref:'head',current:()=>live})('day'),/selection changed/);
});
test("velocity loader selects only ended sprints, in date order and within range", async () => {
  const dates=[], gh={commitBefore:async(r,until)=>{dates.push(until);return null;}};
  const past=[{...sprint,name:'First'},{...sprint,name:'Second',path:'Cycles/Second.md',end:'2026-01-08'},{...sprint,name:'Future',end:'2026-03-01'}];
  const chart=await loadSprintChart(gh,{},setup,{options:{show:'velocity',range:1},past,ref:'head',today:'2026-02-01'});
  assert.deepEqual(chart.rows.map(r=>r.label),['Second']); assert.deepEqual(dates,['2026-01-08T23:59:59.999Z']);
});
test("historical commit and tree API reads are GETs with pinned refs and the right owner token", async () => {
  const gh=new GitHub('main',{'other-owner':'owner-token'}), calls=[];
  const original=globalThis.fetch;
  globalThis.fetch=async(url,opts)=>{calls.push({url,opts});return new Response(JSON.stringify(url.includes('/commits?')?[{sha:'old-head'}]:{tree:[]}),{status:200});};
  try {
    const repo={owner:'other-owner',repo:'example',branch:'feature/charts'};
    assert.equal(await gh.commitBefore(repo,'2026-01-01T23:59:59.999Z','pinned'),'old-head');
    await gh.treeAt(repo,'old-head');
    assert.equal(new URL(calls[0].url).searchParams.get('sha'),'pinned'); assert.equal(new URL(calls[0].url).searchParams.get('per_page'),'1');
    assert.match(calls[1].url,/trees\/old-head\?recursive=1$/);
    for(const c of calls){assert.equal(c.opts.method,'GET');assert.equal(c.opts.headers.Authorization,'Bearer owner-token');}
  }finally{globalThis.fetch=original;}
});
test("chart blocks are explicit and preserve escaped source", () => {
  const md=createMarkdown();
  assert.match(renderNote(md,'```sprint-chart\nshow: velocity\n```',{}).html,/class="sprint-chart-block"/);
  assert.doesNotMatch(renderNote(md,'# No chart',{}).html,/sprint-chart-block/);
});

test("velocity flags historical unlinked completions without inventing their sprint", () => {
  const missing = task("Unlinked", "Shipped", 4, { iteration: "" });
  const chart = velocitySeries([{ sprint, notes: [task("Linked", "Shipped", 3), missing] }], setup);
  assert.equal(chart.rows[0].value, 3); assert.equal(chart.unassigned, 1);
  missing.props.iteration = "[[Missing sprint]]";
  assert.equal(velocitySeries([{ sprint, notes: [missing] }], setup).unassigned, 1);
});


const oid = n => n.toString(16).padStart(40, '0');
const historicalText = '---\nstage: Open\niteration: "[[First]]"\nsize: 3\n---\n';
function historyFixture(count=100) {
  const gh=new GitHub('fixture-token'), calls=[];
  let version=0, fail=false;
  gh.commitBefore=async()=> 'commit';
  gh.treeAt=async()=>({tree:Array.from({length:count},(_,i)=>({type:'blob',path:'Work/T'+i+'.md',sha:oid(i+1+(i===0?version:0))}))});
  gh.request=async(method,url,options)=>{
    calls.push({method,url,options});
    if(fail)throw Error('fixture unavailable');
    const repository={};
    for(const m of options.body.query.matchAll(/(b\d+): object\(oid: "([a-f0-9]+)"\)/g))repository[m[1]]={__typename:'Blob',oid:m[2],text:historicalText,isBinary:false,isTruncated:false};
    return {data:{repository}};
  };
  return {gh,calls,change:()=>{version=1000;},fail:value=>{fail=value;}};
}
test('100 historical tasks use two bounded GraphQL reads, reopen reuses blobs and changed OIDs fetch once',async()=>{
  const {gh,calls,change}=historyFixture(),repo={owner:'sample',repo:'notes',branch:'main'};
  const read=()=>sprintSnapshotReader(gh,repo,setup,{ref:'pinned'})('day');
  const notes=await read();assert.equal(notes.length,100);assert.equal(calls.length,2);
  for(const c of calls){assert.equal(c.method,'POST');assert.equal(c.url,'/graphql');assert.equal(c.options.owner,'sample');assert.equal([...c.options.body.query.matchAll(/object\(oid:/g)].length,50);}
  notes[0].props.stage='corrupted';assert.equal((await read())[0].props.stage,'Open');assert.equal(calls.length,2);
  change();await read();assert.equal(calls.length,3);assert.equal([...calls[2].options.body.query.matchAll(/object\(oid:/g)].length,1);
});
test('historical cache is scoped by client, owner, repository, branch and folder',async()=>{
  const {gh,calls}=historyFixture(1),repo={owner:'sample',repo:'notes',branch:'main'};
  for(const variant of [repo,{...repo,owner:'other'},{...repo,repo:'other'},{...repo,branch:'other'}])await sprintSnapshotReader(gh,variant,setup,{ref:'head'})('day');
  assert.equal(calls.length,4);
  const tree=gh.treeAt;gh.treeAt=async()=>({tree:[{type:'blob',path:'Nested/Work/A.md',sha:oid(1)}]});
  await sprintSnapshotReader(gh,{...repo,folder:'Nested'},setup,{ref:'head'})('day');assert.equal(calls.length,5);gh.treeAt=tree;
  const second=historyFixture(1);await sprintSnapshotReader(second.gh,repo,setup,{ref:'head'})('day');assert.equal(second.calls.length,1);
});
test('missing, binary, truncated, wrong object and partial GraphQL answers fail closed',async()=>{
  const gh=new GitHub('fixture'),good={__typename:'Blob',oid:oid(1),text:'',isBinary:false,isTruncated:false};
  const malformed=[null,{...good,__typename:'Tree'},{...good,oid:oid(2)},{...good,text:null},{...good,isBinary:true},{...good,isBinary:null},{...good,isTruncated:true},{...good,isTruncated:undefined}];
  for(const blob of malformed){gh.request=async()=>({data:{repository:{b0:blob}}});await assert.rejects(gh.blobTextsAt({owner:'sample',repo:'notes'},[oid(1)]),/incomplete/);}
  for(const response of [{data:{repository:{} }},{data:{repository:{b0:good}},errors:[{message:'partial fixture'}]},{errors:[{message:'fixture denied'}]}]){
    gh.request=async()=>response;await assert.rejects(gh.blobTextsAt({owner:'sample',repo:'notes'},[oid(1)]));
  }
  gh.request=async()=>({data:{repository:{b0:good}}});assert.deepEqual(await gh.blobTextsAt({},[oid(1)]),['']);
  await assert.rejects(gh.blobTextsAt({},Array(51).fill(oid(1))));await assert.rejects(gh.blobTextsAt({},['bad']));
});
test('failed shared loads evict promises and retry; cancelling one reader preserves another',async()=>{
  const f=historyFixture(2),repo={owner:'sample',repo:'notes'};f.fail(true);
  await assert.rejects(sprintSnapshotReader(f.gh,repo,setup,{ref:'head'})('day'),/unavailable/);
  f.fail(false);assert.equal((await sprintSnapshotReader(f.gh,repo,setup,{ref:'head'})('day')).length,2);assert.equal(f.calls.length,2);
  const g=historyFixture(2);let live=true,release;const original=g.gh.request;
  const gate=new Promise(resolve=>{release=resolve;});g.gh.request=async(...args)=>{await gate;return original(...args);};
  const cancelled=sprintSnapshotReader(g.gh,repo,setup,{ref:'head',current:()=>live})('day');
  const active=sprintSnapshotReader(g.gh,repo,setup,{ref:'head'})('day');
  await new Promise(resolve=>setImmediate(resolve));live=false;release();
  await assert.rejects(cancelled,/selection changed/);assert.equal((await active).length,2);assert.equal(g.calls.length,1);
});
