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
    blobTextAt:async(r,sha)=>{reads.push(sha);return '---\nstage: Shipped\niteration: "[[First]]"\nsize: 3\n---\n';}};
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
  gh.treeAt=async()=>({tree:[{type:'blob',path:'Work/A.md',sha:'a'}]}); gh.blobTextAt=async()=> '---\nbroken: [\n---\n';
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
