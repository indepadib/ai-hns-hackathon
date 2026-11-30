import test from 'node:test';import assert from 'node:assert/strict';import {postEventAction,thankYouMail,feedbackToken,validateFollowup,pitchAssessment,applyPrivateShortlist,matchShortlist} from '../lib/post-event.mjs';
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

test('Recover actual guest evaluations by exact candidate-pass linkage, including earlier passes and team project',async()=>{
 const f=fixture(),old='d'.repeat(32),guest='e'.repeat(32),guest2='f'.repeat(32),team='1'.repeat(32);
 await f.db.setJSON('participant-'+old,{candidateId:f.id,workspace:{}});
 await f.db.setJSON('participant-'+f.pid,{candidateId:f.id,checkedInAt:'2026-11-28T10:00Z'});
 await f.db.setJSON('team-'+team,{members:[f.pid],workspace:{challenge:{id:'availability'}},score:{total:91}});
 await f.db.setJSON('event-guest-v1-'+guest,{name:'Invité fictif A'});
 await f.db.setJSON('event-guest-v1-'+guest2,{name:'Invité fictif B'});
 const evalRow=(guestId,participantId,total,updatedAt)=>({guestId,participantId,total,updatedAt,scores:{problem:total},comment:'Commentaire fictif'});
 await f.db.setJSON('guest-evaluation-v1-'+guest+'-'+old,evalRow(guest,old,80,'2026-11-28T11:00Z'));
 await f.db.setJSON('guest-evaluation-v1-'+guest+'-'+f.pid,evalRow(guest,f.pid,90,'2026-11-28T12:00Z'));
 await f.db.setJSON('guest-evaluation-v1-'+guest2+'-'+old,evalRow(guest2,old,70,'2026-11-28T13:00Z'));
 const list=await f.call('post-talent-list');assert.deepEqual(list.value.entries[0].guestEvaluationSummary,{count:2,average:80});assert.equal(list.value.entries[0].score,91);assert.deepEqual(list.value.entries[1].guestEvaluationSummary,{count:0,average:null});
 const detail=await f.call('post-talent-detail',{id:f.id});assert.equal(detail.value.project.id,team);assert.equal(detail.value.guestEvaluations.length,2);assert.equal(detail.value.guestEvaluations[0].guest,'Invité fictif B');assert.equal(detail.value.guestEvaluations[1].total,90);assert.equal(detail.value.guestEvaluations[1].scores.problem,90);
 assert.equal((await f.call('post-talent-detail',{id:f.id},{role:'guest'})).status,403);
});

test('Private shortlist imports only present unique full names and is idempotent; later RH edits persist',async()=>{
 const f=fixture(),other='d'.repeat(64),pid2='e'.repeat(32);
 f.rows.push({id:other,name:'Autre personne fictive',data:{opportunity:'CDI'}});
 const participants=[{key:'participant-'+f.pid,value:{candidateId:f.id,checkedInAt:'2026-11-28T10:00Z'}},{key:'participant-'+pid2,value:{candidateId:other,checkedInAt:'2026-11-28T10:00Z'}}];
 const pitchAssessment={scope:'solo-observation',scores:{technical:9,build:8,business:9,rigor:10,communication:9},rationale:'Évaluation fictive'};
 const entries=[{name:'Participant fictif',reviewOrder:1,note:'Observation privée',decision:'retain',pitchAssessment},{name:'Autre personne fictive',reviewOrder:2,decision:'retain',pitchAssessment},{name:'Prénom',reviewOrder:3,decision:'retain',pitchAssessment},{name:'Absent fictif',reviewOrder:4,decision:'retain',pitchAssessment}];
 const key='post-event-followup-v1-'+other;
 await f.db.setJSON(key,{version:1,decision:'not-retain',stage:'closed',pitchNotes:'Décision existante'});
 const follow=new Map();const run=()=>applyPrivateShortlist({db:f.db,entries,candidates:f.rows,participants,follow,now:()=>new Date('2026-11-30T10:00Z')});
 const first=await run();assert.equal(first.matched,2);assert.equal(first.applied,2);assert.deepEqual(first.unmatched,['Prénom','Absent fictif']);
 const a=follow.get(f.id);assert.equal(a.decision,'retain');assert.equal(a.stage,'rh-to-schedule');assert.equal(a.reviewOrder,1);assert.equal(a.pitchAssessment.score,89);assert.equal(a.pitchNotes,'Observation privée');assert.equal(follow.get(other).decision,'not-retain');
 const updated=await f.call('post-talent-save',{id:f.id,version:a.version,decision:'reserve',stage:'to-review',pitchNotes:'Modifié par RH'});
 assert.equal(updated.status,200);assert.equal(updated.value.followup.reviewOrder,1);assert.ok(updated.value.followup.shortlistImportedAt);
 follow.clear();const second=await run();assert.equal(second.applied,0);assert.equal(second.already,2);assert.equal(follow.get(f.id).decision,'reserve');
});

test('Name matching handles reversed names and constrained spelling without merging ambiguous identities',()=>{
 const candidates=[{id:'1'.repeat(64),name:'Abdallaoui Mohamed'},{id:'2'.repeat(64),name:'aheddar amine'},{id:'3'.repeat(64),name:'Nom Prénom'},{id:'4'.repeat(64),name:'Prénom Nom'},{id:'5'.repeat(64),name:'Hajar Test'}];
 const participants=candidates.map((r,i)=>({key:'participant-'+String(i).repeat(32),value:{candidateId:r.id,checkedInAt:'2026-11-28'}}));
 const entries=['Mohammed Abdellaoui','Ahedar Amine','Nom Prénom','Hajar'].map((name,i)=>({name,reviewOrder:i+1}));
 const result=matchShortlist(entries,candidates,participants,new Map());
 assert.equal(result.matches.length,2);
 assert.equal(result.matches.find(x=>x.entry.reviewOrder===1).id,candidates[0].id);
 assert.equal(result.matches.find(x=>x.entry.reviewOrder===2).id,candidates[1].id);
 assert.deepEqual(result.unmatched,['Nom Prénom','Hajar']);
});
