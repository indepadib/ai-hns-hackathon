import test from 'node:test';import assert from 'node:assert/strict';import {postEventAction,thankYouMail,feedbackToken,validateFollowup,pitchAssessment} from '../lib/post-event.mjs';
function fixture(){
 const m=new Map();let rev=0,sends=0;
 const db={get:async k=>m.has(k)?structuredClone(m.get(k).value):null,getWithMetadata:async k=>m.has(k)?{data:structuredClone(m.get(k).value),etag:m.get(k).etag}:null,list:async({prefix=''})=>({blobs:[...m.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}),setJSON:async(k,value,opts={})=>{const old=m.get(k);if(opts.onlyIfNew&&old||opts.onlyIfMatch&&old?.etag!==opts.onlyIfMatch)return{modified:false};m.set(k,{value:structuredClone(value),etag:String(++rev)});return{modified:true}}};
 const id='a'.repeat(64),absent='b'.repeat(64),pid='c'.repeat(32),secret='synthetic-secret',rows=[{id,name:'Participant fictif',email:'present@example.invalid',data:{opportunity:'Les deux'},status:'selected'},{id:absent,name:'Absent fictif',email:'absent@example.invalid',data:{opportunity:'CDI'}}];
 const call=(action,body={},auth={role:'rh'})=>postEventAction({action,body,auth,db,secret,recruitmentRows:async()=>rows,recruitmentCandidate:async id=>rows.find(r=>r.id===id),enabled:true,live:true,deliver:async x=>{assert.equal(x.email,rows[0].email);assert.match(x.mail.text,/excuses/);assert.match(x.mail.text,/https:\/\/ai\.hns\.ma\/feedback\/#/);sends++;return{id:'mock'}}});
 return {db,id,absent,pid,secret,rows,call,sends:()=>sends};
}
test('Post-event directory joins actual attendance, projects, opportunities and notes; guest denied',async()=>{
 const f=fixture();await f.db.setJSON('participant-'+f.pid,{candidateId:f.id,checkedInAt:'2026-11-28T10:00Z',workspace:{challenge:{id:'availability'}}});
 const list=await f.call('post-talent-list');assert.equal(list.status,200);assert.equal(list.value.entries.length,2);assert.equal(list.value.entries[0].opportunity,'Les deux');assert.equal(list.value.entries[0].present,true);assert.equal(list.value.entries[0].challenge.id,'availability');
 assert.equal((await f.call('post-talent-list',{}, {role:'guest'})).status,403);
 const detail=await f.call('post-talent-detail',{id:f.id});assert.equal(detail.value.project.workspace.challenge.id,'availability');
 assert.equal((await f.call('post-talent-save',{id:f.id,version:0,decision:'retain',stage:'ismael-scheduled'})).status,400);
 assert.equal((await f.call('post-talent-save',{id:f.id,version:0,decision:'retain',stage:'rh-to-schedule',pitchNotes:'Décision RH'})).status,200);
 assert.equal((await f.call('post-talent-save',{id:f.id,version:0,decision:'reserve',stage:'to-review'})).status,409);
 assert.equal((await f.call('post-talent-save',{id:f.id,version:1,decision:'retain',stage:'rh-completed'})).status,200);
 assert.equal((await f.call('post-talent-save',{id:f.id,version:2,decision:'retain',stage:'ismael-to-schedule'})).status,200);
});
test('Thanks campaign is attendance-bound, deduplicated, and feedback is separate',async()=>{
 const f=fixture();await f.db.setJSON('participant-'+f.pid,{candidateId:f.id,checkedInAt:'2026-11-28T10:00Z'});
 assert.equal((await f.call('post-thanks-list')).value.entries.length,1);
 assert.equal((await f.call('post-thanks-send',{id:f.absent,confirm:true})).status,409);
 assert.equal((await f.call('post-thanks-send',{id:f.id,confirm:false})).status,403);
 const res=await Promise.all([f.call('post-thanks-send',{id:f.id,confirm:true}),f.call('post-thanks-send',{id:f.id,confirm:true})]);assert.equal(f.sends(),1);assert.ok(res.some(x=>x.value.state==='accepted'));
 const token=feedbackToken(f.id,f.secret);assert.equal((await f.call('post-feedback-read',{token:'0'.repeat(64)},null)).status,404);
 const scores={overall:5,organisation:4,challenges:5,mentoring:4,pitch:3,platform:4};
 assert.equal((await f.call('post-feedback-save',{token,scores,liked:'Les projets',improve:'Horaires'},null)).status,200);
 assert.equal((await f.call('post-feedback-save',{token,scores,liked:'Modification'},null)).value.already,true);
 const report=await f.call('post-feedback-report');assert.equal(report.value.responses.length,1);assert.equal(report.value.responses[0].liked,'Les projets');assert.ok(!Object.hasOwn(report.value.responses[0],'candidateId'));assert.ok(!Object.hasOwn(report.value.responses[0],'email'));
});

test('Pitch assessment uses observed criteria only, distinguishes collective work, and preserves explicit recruitment decisions',()=>{
 const v=pitchAssessment({scope:'project',scores:{technical:8,build:9,business:9,rigor:null,communication:8},rationale:'Projet collectif',score:100});
 assert.equal(v.coverage,85);assert.equal(v.score,85);assert.equal(v.scope,'project');assert.equal(v.scores.rigor,null);assert.equal(v.rationale,'Projet collectif');
 assert.throws(()=>pitchAssessment({scope:'project',scores:{technical:11}}));
 const x=validateFollowup({decision:'pending',stage:'to-review',pitchAssessment:v},{stage:'to-review'});
 assert.equal(x.decision,'pending');assert.equal(x.pitchAssessment.score,85);
 assert.equal(validateFollowup({decision:'retain',stage:'rh-to-schedule'},{stage:'to-review',pitchAssessment:v}).pitchAssessment.score,85);
});
