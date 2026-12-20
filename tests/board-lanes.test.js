import { test } from "node:test";
import assert from "node:assert/strict";
import { boardOptions } from "../src/markdown.js";
import { taskSetup, boardColumns, boardLanes, boardLaneEdits, LinkIndex } from "../src/vault.js";
const setup=taskSetup({fields:{status:{prop:"stage",values:["Ready","Doing","Done"]},assignee:{prop:"worker"},area:{prop:"team"},type:{prop:"kind"},part_of:{prop:"parent_task"}}});
const notes=[
  {path:"Tasks/A.md",props:{id:"X-1",stage:"Ready",worker:"Ann Example",team:["UI","Core"],kind:"Story",parent_task:"[[Child]]"}},
  {path:"Tasks/B.md",props:{id:"X-2",stage:"Doing",worker:"Ben Example",team:"Core",kind:"Bug"}},
  {path:"Tasks/Empty.md",props:{id:"X-3",stage:"Ready"}},
  {path:"Tasks/Child.md",props:{stage:"Done",kind:"Task",parent_task:"[[Epic]]"}},
  {path:"Tasks/Epic.md",props:{kind:"Epic",id:"X-9"}},
  {path:"Tasks/Other epic.md",props:{kind:"Epic",id:"X-10"}},
];
const resolve=(target,from)=>new LinkIndex(notes.map(n=>n.path)).resolve(target,from);
const options=boardOptions("");
const columns=()=>boardColumns(notes,options,setup);
test("board options preserve old defaults and parse lane modes and advisory limits",()=>{
  assert.deepEqual(boardOptions(""),{columns:[],areas:[],assignee:"",sprint:"",types:[]});
  assert.deepEqual(boardOptions("swimlanes: area\nlimits: Doing 2, Done 0").limits,{doing:2,done:0});
  for(const mode of ["assignee","area","type","epic"])assert.equal(boardOptions('swimlanes: '+mode).swimlanes,mode);
  for(const input of ["swimlanes: status","limits: Doing -1","limits: Doing 1.5","limits: Doing","limits: Doing 2, doing 3"])assert.throws(()=>boardOptions(input));
});
test("assignee and type lanes include empty values and respect configured properties",()=>{
  const lanes=boardLanes(columns(),notes,"assignee",setup,resolve);
  assert.equal(lanes.find(l=>l.value==='Ann Example').columns[0].cards[0].id,'X-1');
  assert(lanes.find(l=>l.value==='').columns[0].cards.some(c=>c.id==='X-3'));
  const types=boardLanes(columns(),notes,'type',setup,resolve);
  assert(types.some(l=>l.value==='Bug'));assert(!types.some(l=>l.value==='Epic'));assert(types.some(l=>l.value===''));
});
test("multi-area lanes repeat cards without changing global WIP counts or input cards",()=>{
  const cs=columns(), before=JSON.stringify(cs), lanes=boardLanes(cs,notes,'area',setup,resolve);
  assert(lanes.find(l=>l.value==='UI').columns[0].cards.some(c=>c.id==='X-1'));
  assert(lanes.find(l=>l.value==='Core').columns[0].cards.some(c=>c.id==='X-1'));
  assert.equal(cs[0].cards.length,2);assert.equal(JSON.stringify(cs),before);
});
test("epic lanes follow ancestors, keep empty epics as targets and never loop",()=>{
  const lanes=boardLanes(columns(),notes,'epic',setup,resolve);
  assert(lanes.find(l=>l.value==='Tasks/Epic.md').columns[0].cards.some(c=>c.id==='X-1'));
  assert(lanes.some(l=>l.value==='Tasks/Other epic.md'));assert(lanes.some(l=>l.value===''));
});
test("lane edits replace a source area, preserve others, clear none and use custom fields",()=>{
  const lanes=boardLanes(columns(),notes,'area',setup,resolve), from=lanes.find(l=>l.value==='UI'), to=lanes.find(l=>l.value==='Core'), none=lanes.find(l=>!l.value), card=from.columns[0].cards[0];
  assert.deepEqual(boardLaneEdits(card,'area',from,to,setup,notes,resolve),[['team',['Core']]]);
  assert.deepEqual(boardLaneEdits(card,'area',from,none,setup,notes,resolve),[['team',[]]]);
  assert.deepEqual(boardLaneEdits(card,'area',from,from,setup,notes,resolve),[]);
  assert.deepEqual(boardLaneEdits(card,'assignee',{key:'a',value:'Ann Example'},{key:'b',value:'Ben Example'},setup,notes,resolve),[['worker','Ben Example']]);
});
test("epic moves write one parent link and reject cycles and a missing target",()=>{
  const lanes=boardLanes(columns(),notes,'epic',setup,resolve), from=lanes.find(l=>l.value==='Tasks/Epic.md'), to=lanes.find(l=>l.value==='Tasks/Other epic.md'), card=from.columns[0].cards[0];
  assert.deepEqual(boardLaneEdits(card,'epic',from,to,setup,notes,resolve),[['parent_task','[[Tasks/Other epic]]']]);
  assert.throws(()=>boardLaneEdits(card,'epic',from,{key:'missing',value:'missing'},setup,notes,resolve),/no longer/);
  const cyclic=notes.map(n=>n.path===to.value?{...n,props:{...n.props,parent_task:'[[A]]'}}:n);
  assert.throws(()=>boardLaneEdits(card,'epic',from,to,setup,cyclic,resolve),/already under/);
});
