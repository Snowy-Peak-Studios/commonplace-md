import { test } from 'node:test';
import assert from 'node:assert/strict';
import { overviewOptions, overviewPath, sourceKey, resolveOverviewSource, overviewSource, overviewBlock, overviewContents, writeOverviewNote, overviewCaptures, overviewRows, overviewEach, overviewOwnerProblem } from '../src/inbox-overview.js';
import { taskSetup, assignmentTasks, findMentions, mentionKey, addComment } from '../src/vault.js';
import { noteProps } from '../src/bases.js';
import { upgradeInboxOverview, migrateInboxOverview } from '../src/store.js';

const source = { kind:'github',owner:'alpha-example',repo:'journal',branch:'main',folder:'Wiki',inbox:'Inbox.md',person:'Ana Lee',login:'ana-example' };
const options = (sources=[source], extra={}) => ({context:'Personal',show:['reviews','questions','assignments','mentions','new-tasks'],refresh:'manual',limit:50,reviewStatuses:['Testing'],sources,...extra});
const parse = o => overviewOptions(overviewContents(overviewBlock(o))[0]);
const note = (path,text,sha='1') => ({path,text,sha,props:noteProps(text)});
const task = (name,props,body='') => note('Work/'+name+'.md', '---\n'+Object.entries(props).map(([k,v])=>`${k}: ${JSON.stringify(v)}`).join('\n')+'\n---\n'+body);

test('overview recognizes the selected owner’s linked comment answer',()=>{
 const n=task('Question',{id:'X-1',status:'To Do',requested_by:'Ana Lee',question:'Which one?'},'## Question\n\nWhich one?\n\n**Answer:**\n\n```comments\n```\n');
 const lines=n.text.split('\n'),start=lines.indexOf('```comments');
 const saved=addComment(n.text,start,start+1,'@anas-agent The first one.','ana-example');
 const args={notes:[note(n.path,saved)],setup:taskSetup({fields:[],folder:'Work'}),source,options:{show:['questions']},inboxProps:{owner:'Ana Lee',github:'ana-example',agent_mention:'anas-agent'}};
 assert.equal(overviewRows(args)[0].status,'Answered, waiting for the agent');
 assert.equal(overviewRows({...args,inboxProps:{...args.inboxProps,agent_mention:'different-agent'}})[0].status,'Waiting for your answer');
});

test('overview defaults are explicit and an empty source list reads none',()=>{
 const o=overviewOptions('');assert.deepEqual(o.sources,[]);assert.equal(o.refresh,'manual');assert.equal(o.limit,50);assert(o.defaults.includes('show'));assert.deepEqual(o.reviewStatuses,['Testing']);
 assert.deepEqual(parse(options()).sources,[source]);
 for(const s of ['sources: https://example.com','refresh: every-minute','limit: 0','show: [unknown]','token: secret','sources:\n- kind: github\n  token: secret'])assert.throws(()=>overviewOptions(s));
 for(const path of ['../Inbox.md','/Inbox.md','C:/Inbox.md','Notes/.hidden.md','a//b.md'])assert.throws(()=>overviewPath(path));
 assert.equal(overviewPath('Notes\\Inbox.md'),'Notes/Inbox.md');
 assert.throws(()=>parse(options([source,source])),/once/);
});

test('source binding requires exact storage, branch, folder and local ID without discovering substitutes',()=>{
 const r={id:'a',owner:source.owner.toUpperCase(),repo:source.repo,branch:'main',folder:'Wiki'};
 const b={...r,id:'b',branch:'draft'},c={...r,id:'c',folder:'Other'};
 assert.equal(resolveOverviewSource(source,[b,c,r]),r);
 assert.throws(()=>resolveOverviewSource(source,[b,c]),/not configured/);
 assert.throws(()=>resolveOverviewSource(source,[r,{...r,id:'duplicate'}]),/ambiguous/);
 assert.notEqual(sourceKey(source),sourceKey({...source,branch:'draft'}));
 assert.notEqual(sourceKey(source),sourceKey({...source,folder:'Other'}));
 const local={id:'private-id',label:'Same label',local:'browser',inbox:'Inbox.md'};
 const s=overviewSource(local,{person:'Ana Lee'});assert.equal(resolveOverviewSource(s,[local]),local);
 assert.throws(()=>resolveOverviewSource(s,[{...local,id:'another-id'}]));
 assert.throws(()=>resolveOverviewSource({...s,kind:'folder'},[local]));
});

test('setup preserves unrelated note text and ignores blocks inside documentation fences',()=>{
 const example='````markdown\n```inbox-overview\ncontext: Example\n```\n````\n';
 const original='# Dashboard\n\n'+example+'\nPrivate prose.\n'+overviewBlock(options());
 const changed=writeOverviewNote(original,options([], {context:'Family'}));
 assert(changed.startsWith('# Dashboard\n\n'+example));assert(changed.includes('Private prose.'));assert.equal(overviewContents(changed).length,1);assert.equal(overviewOptions(overviewContents(changed)[0]).context,'Family');
 assert.throws(()=>writeOverviewNote(overviewBlock(options())+overviewBlock(options()),options()),/one overview/);
 assert.throws(()=>writeOverviewNote('```inbox-overview\ncontext: incomplete',options()),/Close/);
});

test('owned captures skip code examples and other people while retaining duplicate item identities and EOF fences',()=>{
 const text='---\nowner: Someone else\n---\n````markdown\n```new-tasks\nowner: Ana Lee\nFake item\n```\n````\n```description\n```new-tasks\nowner: Ana Lee\nSame\nSame\n```\n```\n```new-tasks\nowner: Other\nWrong\n```\n~~~new-tasks\nowner: Ana Lee\nLast';
 const found=overviewCaptures(text,'ana lee');assert.deepEqual(found.map(x=>x.text),['Same','Same','Last']);assert.notEqual(found[0].occurrence,found[1].occurrence);assert.notEqual(found[0].block,found[2].block);
});

test('custom task fields, review precedence, questions, Seen and source-local identities determine rows',()=>{
 const setup=taskSetup({folder:'Work',fields:{status:{prop:'state',values:['To Do','In Progress','Testing','Done']},reviewer:{on:true,prop:'checker'},assignee:{prop:'worker'},requested_by:{prop:'requester'}}});
 const notes=[task('Review',{id:'N-1',state:'Testing',checker:'Ana Lee',worker:'Ana Lee',question:'Approve?'}),task('Other',{id:'N-2',state:'Testing',checker:'Other',worker:'Other'}),task('Assigned',{id:'N-3',state:'To Do',worker:'Ana Lee'}),task('Question',{id:'N-4',state:'To Do',requester:'Ana Lee',question:'Which?'}),task('Done',{state:'Done',checker:'Ana Lee',question:'Old?'}),note('Notes.md','# Notes\n@ana-example Please read\n\n```new-tasks\nowner: Ana Lee\nSame\nSame\n```')];
 let rows=overviewRows({notes,setup,source,options:options()});
 assert.equal(rows.filter(r=>r.kind==='reviews').length,1);assert.equal(rows.filter(r=>r.path==='Work/Review.md').length,1);assert.equal(rows.filter(r=>r.kind==='questions').length,1);assert.equal(rows.filter(r=>r.kind==='mentions').length,1);assert.equal(rows.filter(r=>r.kind==='new-tasks').length,2);assert.equal(new Set(rows.map(r=>r.key)).size,rows.length);
 const seen_assignments=assignmentTasks(notes,setup,{name:'Ana Lee',login:source.login}).map(t=>t.key);
 const mentions=findMentions(notes.at(-1).text).map(m=>({...m,path:'Notes.md'}));
 rows=overviewRows({notes,setup,source,options:options(),inboxProps:{seen_assignments,seen_mentions:mentions.map(m=>mentionKey(m.path,m))}});
 assert(!rows.some(r=>r.kind==='assignments'||r.kind==='mentions'));assert(rows.some(r=>r.kind==='reviews'));
 const other=overviewRows({notes,setup,source:{...source,branch:'draft'},options:options()});assert.notEqual(rows[0].key,other[0].key);
 const revised=overviewRows({notes:notes.map(n=>({...n,sha:'2'})),setup,source,options:options()});assert.notEqual(revised.find(r=>r.kind==='new-tasks').key,overviewRows({notes,setup,source,options:options()}).find(r=>r.kind==='new-tasks').key);
});

test('a group mention reaches a source inbox that declares its login, once',()=>{
 const notes=[{path:'Notes.md',text:'@all read this\n\n@allagents not for people',props:{},sha:'1'}],show={...options(),show:['mentions']};
 const rows=(inboxProps)=>overviewRows({notes,setup:taskSetup(null),source,options:show,inboxProps}).map(r=>r.detail);
 assert.deepEqual(rows({owner:source.person,github:source.login}),['@all read this']);
 assert.deepEqual(rows({owner:source.person}),[]);
 notes.push({path:source.inbox.replace(/[^/]*$/,'Al.md'),text:'',props:{github:'all'},sha:'2'});
 assert.deepEqual(rows({owner:source.person,github:source.login}),[],'someone called all keeps the name');
});

test('source workers have bounded concurrency and stop starting reads after invalidation',async()=>{
 let active=0,max=0,started=0,current=true;
 await overviewEach([1,2,3,4,5,6],3,async()=>{active++;started++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,5));current=false;active--;},()=>current);
 assert.equal(max,3);assert.equal(started,3);
});

test('overview preference migration never enables missing, legacy or malformed settings',()=>{
 const valid={version:1,enabled:true,repo:'private-dashboard',path:'Notes/Inbox.md'};assert.deepEqual(upgradeInboxOverview(valid),valid);
 for(const value of [null,true,{enabled:true},{...valid,enabled:'true'},{...valid,path:'../Inbox.md'},{...valid,path:'https://example.com/a.md'}])assert.equal(upgradeInboxOverview(value).enabled,false);
 const m=new Map([['commonplace:inboxOverview','{"enabled":true}'],['other','keep']]);const storage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};
 assert.equal(migrateInboxOverview(storage),true);assert.equal(JSON.parse(m.get('commonplace:inboxOverview')).enabled,false);assert.equal(migrateInboxOverview(storage),false);assert.equal(m.get('other'),'keep');
 assert.equal(migrateInboxOverview({getItem:()=>{throw Error('blocked')}}),false);
});

test('overview owner checks accept name variants but retain exact diagnostics for a real mismatch',()=>{
 const source={person:'Zoe Lukasz',inbox:'Notes/Inbox.md'};
 assert.equal(overviewOwnerProblem({owner:'  Zoë  Łukasz  '},source),'');
 const problem=overviewOwnerProblem({owner:'Different Person'},source);
 for(const text of ['Zoe Lukasz','Different Person','Notes/Inbox.md','Check inbox'])assert(problem.includes(text));
 assert.equal(overviewOwnerProblem({},source),'','an explicit person can retain the existing shared-inbox workflow');
 assert(overviewOwnerProblem({owner:['One','Two']},source).includes('one text name'));
 assert(overviewOwnerProblem({owner:42},source).includes('one text name'));
});

test('review rows carry the task review summary, or null for an older task without one',()=>{
 const setup=taskSetup({folder:'Work'});
 const notes=[task('New',{id:'N-2',status:'Testing',reviewer:'Ana Lee'},'```review\nchanged:\n- A thing\ntest:\n- Open it\n```'),task('Old',{id:'N-1',status:'Testing',reviewer:'Ana Lee'},'```work-history\n- Done.\n```')];
 const rows=overviewRows({notes,setup,source,options:options()}).filter(r=>r.kind==='reviews');
 assert.deepEqual(rows.map(r=>[r.label,r.review]),[['N-2 New',{where:[],screenshot:[],tried:[],changed:['A thing'],test:['Open it'],commit:[],result:[],decision:[]}],['N-1 Old',null]]);
});


test('overview labels disambiguate all selected sources and preserve unique fallback names', async()=>{
 const { overviewSourceLabels } = await import('../src/inbox-overview-view.js');
 const a={...source}, b={...source,branch:'draft'}, c={kind:'browser',vault:'device-one'}, d={kind:'browser',vault:'device-two'};
 const repos=[{id:'a',label:'Team notes',owner:a.owner,repo:a.repo,branch:a.branch,folder:a.folder},
  {id:'b',label:'  TEAM  notes ',owner:b.owner,repo:b.repo,branch:b.branch,folder:b.folder},
  {id:c.vault,label:'Personal',local:'browser'},{id:d.vault,label:'personal',local:'browser'}];
 const labels=overviewSourceLabels([a,b,c,d],repos);
 assert.equal(labels[0].name,'Team notes');
 assert.match(labels[0].detail,/main · Wiki/);assert.match(labels[1].detail,/draft · Wiki/);
 assert.match(labels[2].detail,/device-one/);assert.match(labels[3].detail,/device-two/);
 assert.deepEqual(overviewSourceLabels([a,c],repos),[{name:'Team notes',detail:''},{name:'Personal',detail:''}]);
 assert.deepEqual(overviewSourceLabels([a,c],[]),[{name:'alpha-example/journal',detail:''},{name:'device-one',detail:''}]);
});


test('shared scanner preserves section capture lines, ordinals and open captures',()=>{
 const lines=['---','example: |','  ~~~new-tasks','  owner: Ana Lee','  hidden','  ~~~','---',
  '````markdown','```new-tasks','owner: Ana Lee','example','```','````',
  '~~~~description','~~~new-tasks','owner: Someone Else','- other','~~~',
  '~~~new-tasks','owner: Ana Lee','- first','~~~','~~~~',
  '~~~new-tasks','owner: Ana Lee','- last'];
 assert.deepEqual(overviewCaptures(lines.join('\r\n'),'Ana Lee'),[
  {text:'first',line:21,block:2,occurrence:0},
  {text:'last',line:26,block:3,occurrence:0},
 ]);
});
