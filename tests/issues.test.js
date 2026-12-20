import { test } from "node:test";
import assert from "node:assert/strict";
import { GitHub } from "../src/github.js";
import { issueReference, issueBlockReference, issueMetadata, readIssueMetadata } from "../src/issues.js";
import { createMarkdown, renderNote } from "../src/markdown.js";

test("issue references accept one explicit repository/number or HTTPS issue address",()=>{
  assert.equal(issueReference('Example-Org/project.name#001').key,'example-org/project.name#1');
  assert.deepEqual(issueReference('https://github.com/Example-Org/project.name/issues/1?view=1#issuecomment-2'),issueReference('Example-Org/project.name#1'));
  for(const value of [null,undefined,'','  '])assert.equal(issueReference(value),null);
});
test("invalid or unsafe issue references never become requests",()=>{
  for(const value of ['#1','owner/repo','owner/repo#0','owner/repo#-1','owner/repo#1.2','owner/repo#9007199254740993',
    'https://github.com/owner/repo/pull/1','http://github.com/owner/repo/issues/1','https://github.com.evil.example/o/r/issues/1',
    'https://token@github.com/o/r/issues/1','https://github.com:444/o/r/issues/1','https://github.com/o%2Fr/r/issues/1',
    'javascript:alert(1)','owner/repo#1<script>',[],{}])assert.throws(()=>issueReference(value),String(value));
});
test("block reference is explicit and can use or override a note's property",()=>{
  assert.equal(issueBlockReference('', 'owner/repo#2').number,2);
  assert.equal(issueBlockReference('issue: other/repo#3','owner/repo#2').owner,'other');
  assert.equal(issueBlockReference('issue:','owner/repo#2'),null);
  assert.throws(()=>issueBlockReference('task: Example','owner/repo#2'));
  assert.throws(()=>issueBlockReference('issue: o/r#1\nissue: o/r#2'));
});
test("metadata contains only title, state, assignees and label names",()=>{
  const data={title:'<img src=x onerror=alert(1)>',state:'closed',body:'never cache or copy',comments:10,assignees:[{login:'example-user'}],labels:[{name:'bug'},'review']};
  assert.deepEqual(issueMetadata(data),{title:data.title,state:'closed',assignees:['example-user'],labels:['bug','review']});
  assert.deepEqual(issueMetadata({title:'No assignments',state:'open'}),{title:'No assignments',state:'open',assignees:[],labels:[]});
  assert.throws(()=>issueMetadata({...data,pull_request:{}}),/pull request/);
  assert.throws(()=>issueMetadata({title:'Incomplete'}),/incomplete/);
});
test("issue requests use only GET and select the target owner's token",async()=>{
  const original=globalThis.fetch,calls=[],client=new GitHub('main',{'other-owner':'owner-token'});
  globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({title:'Example issue',state:'open',labels:[],assignees:[]}),{status:200});};
  try{
    const ref=issueReference('Other-Owner/example-repo#7');
    assert.equal((await readIssueMetadata(client,ref)).title,'Example issue');
    assert.equal(calls[0].url,'https://api.github.com/repos/Other-Owner/example-repo/issues/7');
    assert.equal(calls[0].options.method,'GET');assert.equal(calls[0].options.headers.Authorization,'Bearer owner-token');assert.equal(calls[0].options.body,undefined);
  }finally{globalThis.fetch=original;}
});
test("a missing personal token refuses the read before any request",async()=>{
  let requests=0;const client={tokenFor:()=>'',issue:()=>{requests++;}};
  await assert.rejects(readIssueMetadata(client,issueReference('o/r#1')),/token in Settings/);assert.equal(requests,0);
});
test("permission and network errors propagate without creating or changing an issue",async()=>{
  for(const status of [0,401,403,404,429]){
    const client={tokenFor:()=> 'fixture',issue:async()=>{throw Object.assign(Error('Unavailable'),{status});}};
    await assert.rejects(readIssueMetadata(client,issueReference('o/r#1')),e=>e.status===status);
  }
});
test("github-issue blocks are explicit and preserve escaped source",()=>{
  const md=createMarkdown();
  assert.match(renderNote(md,'```github-issue\nissue: owner/repo#1\n```',{}).html,/class="github-issue-block"/);
  assert.doesNotMatch(renderNote(md,'---\nissue: owner/repo#1\n---\n# Plain task',{}).html,/github-issue-block/);
});
