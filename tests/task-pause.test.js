import { test } from "node:test";
import assert from "node:assert/strict";
import { pauseEdits, pausedMinutes, epicPaused, canPause, resumeStatus, isPaused } from "../src/task-pause.js";
import { activeWorkMinutes, aiTimeSamples } from "../src/ai-time.js";
import { taskSetup, occupies, claimedTasks, suggestTasks, sprintTasks, boardColumns, subtasksOf, linkTarget } from "../src/vault.js";
const setup = taskSetup({});
const now = Date.parse("2026-01-02T12:00:00Z"), minute = 60000;
const apply = (props, edits) => ({ ...props, ...Object.fromEntries(edits) });

test("pause and resume are atomic field edits preserving ownership and exact partial minutes", () => {
 const original={status:"In Progress",assignee:"Example (Agent)",sprint:"[[Sprint]]",body:"keep"};
 const paused=apply(original,pauseEdits(original,{action:"pause",now}));
 assert.equal(paused.status,"Paused");assert.equal(paused.paused_since,"2026-01-02T12:00:00.000Z");assert.equal(paused.paused_from,"In Progress");
 const resumed=apply(paused,pauseEdits(paused,{action:"resume",now:now+1.5*minute}));
 assert.equal(resumed.status,"In Progress");assert.equal(resumed.paused_minutes,1.5);assert.equal(resumed.paused_since,"");assert.equal(resumed.paused_from,"");
 assert.equal(resumed.assignee,original.assignee);assert.equal(resumed.sprint,original.sprint);assert.equal(resumed.body,"keep");
 const twice=apply(resumed,pauseEdits(resumed,{action:"pause",now:now+2*minute}));
 assert.equal(apply(twice,pauseEdits(twice,{action:"resume",now:now+2.5*minute})).paused_minutes,2);
 const custom=apply({stage:"In Progress",status:"unrelated"},pauseEdits({stage:"In Progress"},{statusKey:"stage",action:"pause",now}));assert.equal(custom.stage,"Paused");assert.equal(custom.status,"unrelated");
});
test("invalid and repeated transitions fail without inventing time",()=>{
 for(const props of [{status:"Testing"},{status:"Done"},{status:"Paused"},{status:"Waiting"},{status:"Closed"}]) assert.throws(()=>pauseEdits(props,{action:"pause",now,done:s=>s==="Closed"}));
 for(const props of [{status:"To Do"},{status:"In Progress"},{status:"Paused",paused_since:"bad"},{status:"Paused",paused_since:new Date(now+minute).toISOString()},{status:"Paused",paused_since:new Date(now-minute).toISOString(),paused_minutes:-1}]) assert.throws(()=>pauseEdits(props,{action:"resume",now}));
 for(const value of [-1,Infinity,false,{},"bad"]) assert.throws(()=>pausedMinutes({paused_minutes:value},{now}));
 assert.throws(()=>pausedMinutes({paused_minutes:1},{now,baseline:2}));
});
test("AI duration subtracts only this claim's pauses, including an overlapping open pause",()=>{
 assert.equal(activeWorkMinutes({paused_minutes:17},{startedAt:now-10*minute,now,pausedBefore:12}),5);
 assert.equal(activeWorkMinutes({paused_since:new Date(now-20*minute).toISOString()},{startedAt:now-10*minute,now}),0);
 assert.equal(activeWorkMinutes({paused_since:new Date(now-3*minute).toISOString()},{startedAt:now-10*minute,now,waitMinutes:2}),5);
 assert.equal(activeWorkMinutes({paused_minutes:2/3},{startedAt:now-4*minute,now}),3);
 assert.throws(()=>activeWorkMinutes({paused_minutes:11},{startedAt:now-10*minute,now}));
 const samples=aiTimeSamples([{path:"Tasks/Done.md",props:{status:"Done",type:"Task",area:"Code",work_time:5,paused_minutes:99}}],setup);assert.equal(samples[0].minutes,5,"already-net records are not reduced twice");
});
test("paused work releases assets and leaves queues, active sprint totals and In Progress cards",()=>{
 const notes=[{path:"Tasks/Paused.md",props:{id:"X-1",status:"Paused",assignee:"Example",sprint:"[[Sprint]]",estimate:9}},{path:"Tasks/Active.md",props:{id:"X-2",status:"In Progress",assignee:"Example",sprint:"[[Sprint]]",estimate:2}}];
 assert.equal(occupies(notes[0].props,setup),false);assert.equal(occupies({stage:"Paused",worker:"Example"},taskSetup({fields:{status:{prop:"stage"},assignee:{prop:"worker"}}})),false);
 assert.deepEqual(claimedTasks(notes,"Example").map(n=>n.path),["Tasks/Active.md"]);
 assert.equal(suggestTasks([{...notes[0],props:{...notes[0].props,assignee:""}}]).length,0);
 const sprint=sprintTasks(notes,"Sprint.md",{setup,resolve:()=>"Sprint.md"});assert.equal(sprint.total,1);assert.equal(sprint.paused,1);assert.equal(sprint.points.total,2);assert.equal(sprint.open.length,1);
 const columns=boardColumns(notes,{columns:["In Progress","Paused"],areas:[],types:[],assignee:"",sprint:""},setup);assert.equal(columns[0].cards.length,1);assert.equal(columns[1].cards.length,1);
});
test("epics derive Paused from all open parts, ignore completed parts, and protect cycles",()=>{
 const resolve=target=>target+".md",options={resolve,target:linkTarget,done:status=>status==="Done"};
 const notes=[{path:"Epic.md",props:{type:"Epic",status:"In Progress"}},{path:"A.md",props:{status:"Paused",part_of:"[[Epic]]"}},{path:"B.md",props:{status:"Done",part_of:"[[Epic]]"}}];
 assert.equal(epicPaused(notes,"Epic.md",options),true);assert.equal(notes[0].props.status,"In Progress","the derived label never rewrites an epic or its children");
 notes[2].props.status="In Progress";assert.equal(epicPaused(notes,"Epic.md",options),false);
 notes[0].props.status="Paused";assert.equal(epicPaused(notes,"Epic.md",options),true);
 const cycle=[{path:"A.md",props:{type:"Epic",status:"In Progress",part_of:"[[B]]"}},{path:"B.md",props:{type:"Epic",status:"In Progress",part_of:"[[A]]"}}];assert.equal(epicPaused(cycle,"A.md",options),false);
 notes[0].props.status="In Progress";notes[2].props.status="Done";
 const parent=[{path:"Root.md",props:{type:"Epic"}},...notes.map(n=>n.path==="Epic.md"?{...n,props:{...n.props,part_of:"[[Root]]"}}:n)];assert.equal(subtasksOf(parent,"Root.md",{resolve,setup}).tasks[0].status,"Paused");
});

test("one Pause flow from any open state, back to the state it left",()=>{
 const done=s=>s==="Closed";
 for(const status of ["To Do","In Progress","Blocked",""]) assert.equal(canPause({status},{done}),true,status||"blank");
 for(const status of ["Testing","Review","Done","Closed","Paused","Waiting"]) assert.equal(canPause({status},{done}),false,status);
 const todo={status:"To Do",assignee:"Ann Example",sprint:"[[Sprint]]"};
 const paused=apply(todo,pauseEdits(todo,{action:"pause",now}));
 assert.equal(paused.status,"Paused");assert.equal(paused.paused_from,"To Do");assert.equal(paused.assignee,"Ann Example","a claimed task keeps who has it");
 const back=apply(paused,pauseEdits(paused,{action:"resume",now:now+5*minute}));
 assert.equal(back.status,"To Do");assert.equal(back.assignee,"Ann Example");assert.equal(back.paused_since,"");
 assert.equal(apply({status:"Blocked"},pauseEdits(apply({status:"Blocked"},pauseEdits({status:"Blocked"},{action:"pause",now})),{action:"resume",now})).status,"Blocked");
 // An older Waiting note: the same state, resumed to To Do with its date cleared and no time invented.
 assert.equal(isPaused({status:"Waiting"}),true);
 assert.deepEqual(pauseEdits({status:"Waiting",waiting_since:"2026-11-10"},{action:"resume",now}),[["status","To Do"],["waiting_since",""]]);
 // A paused_from that can't be resumed to falls back to To Do.
 for(const from of ["","Paused","Testing","Closed",undefined]) assert.equal(resumeStatus({paused_from:from},{done}),"To Do",String(from));
});
