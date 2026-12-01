import {createHmac,createHash} from 'node:crypto';
import {teamSignals} from './team-signals.mjs';
const idOk=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
const clip=(v,n)=>typeof v==='string'?v.trim().slice(0,n):'';
const sha=s=>createHash('sha256').update(s).digest('hex');
const safeEmail=s=>typeof s==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
export const decisions=['pending','retain','reserve','not-retain'];
export const stages=['to-review','rh-to-schedule','rh-scheduled','rh-completed','ismael-to-schedule','ismael-scheduled','ismael-completed','offer','closed'];
export const opportunities=['Stage PFE','CDI','Les deux'];
const followKey=id=>'post-event-followup-v1-'+id,mailKey=id=>'post-event-thanks-v1-'+id;
const feedbackKey=token=>'post-event-feedback-v1-'+sha(token),tokenKey=token=>'post-event-feedback-token-v1-'+sha(token);
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const get=(db,key)=>db.get(key,{type:'json'});
const ok=(value,status=200)=>({value,status}),fail=(error,status=400)=>ok({error},status);
export function feedbackToken(id,secret){return createHmac('sha256',secret).update('post-event-feedback-v1:'+id).digest('hex')}
export function thankYouMail(row,token){
 const name=clip(row.name,150),link='https://ai.hns.ma/feedback/#'+token,subject='H&S AI Talent Challenge — Merci pour votre participation !';
 const paras=['Merci d’avoir consacré votre samedi 28 novembre au H&S AI Talent Challenge. Votre présence, votre énergie, vos échanges et le travail réalisé sur les défis métiers ont donné tout son sens à cette première édition.','Nous tenons également à vous présenter nos excuses pour le retard pris dans le déroulement des pitchs. Nous sommes conscients du temps que vous nous avez accordé et nous voulons tirer les enseignements de cette journée.','Votre retour nous aidera à améliorer les prochaines éditions. Qu’avez-vous apprécié ? Que devrions-nous améliorer ? Le questionnaire prend environ trois minutes et reste facultatif. Vos réponses ne seront pas utilisées pour prendre une décision de recrutement.','Les équipes H&S vous remercient pour votre engagement. Nous reviendrons individuellement vers les candidats concernés par la suite du processus de recrutement.'];
 const greeting=name?'Bonjour '+name+',':'Bonjour,';
 const text=[greeting,...paras.slice(0,3),link,paras[3],'L’équipe H&S AI Talent Challenge'].join('\n\n');
 const html='<!doctype html><html lang="fr"><meta charset="utf-8"><body style="margin:0;background:#edf2f7;font-family:Arial,sans-serif;color:#183553"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 8px"><table role="presentation" width="100%" style="max-width:600px;background:#fff;border-radius:16px;overflow:hidden" cellpadding="0" cellspacing="0"><tr><td bgcolor="#12365d" style="padding:30px;color:white"><p style="letter-spacing:2px;font-size:12px;color:#b9d6ee">H&S INVEST · AI TALENT CHALLENGE 2026</p><h1 style="font-size:32px;margin:12px 0">Merci d’avoir construit avec nous.</h1><p style="color:#d7e8f7">28 novembre · LA BASE, Casablanca</p></td></tr><tr><td style="padding:28px"><h2 style="font-size:20px">'+escape(greeting)+'</h2>'+paras.slice(0,3).map(p=>'<p style="font-size:15px;line-height:1.7">'+escape(p)+'</p>').join('')+'<p style="text-align:center;margin:25px 0"><a href="'+escape(link)+'" style="display:inline-block;padding:15px 23px;background:#12365d;color:white;border-radius:8px;text-decoration:none;font-weight:bold">Donner mon avis sur l’événement</a></p><p style="font-size:15px;line-height:1.7">'+escape(paras[3])+'</p><p><strong>L’équipe H&S AI Talent Challenge</strong></p></td></tr></table></td></tr></table></body></html>';
 return {subject,text,html};
}
async function rowsWithPrefix(db,prefix){let cursor,out=[];do{const page=await db.list({prefix,...(cursor?{cursor}:{})});for(let i=0;i<page.blobs.length;i+=15){const chunk=await Promise.all(page.blobs.slice(i,i+15).map(async x=>({key:x.key,value:await get(db,x.key)})));out.push(...chunk.filter(x=>x.value))}cursor=page.cursor}while(cursor);return out}
export const pitchWeights={technical:30,build:25,business:20,rigor:15,communication:10};
export function pitchAssessment(input){
 if(input==null)return null;
 if(!input||!['project','solo-observation'].includes(input.scope)||!input.scores||typeof input.scores!=='object')throw Error('Évaluation de pitch invalide.');
 const scores={};let covered=0,total=0;
 for(const [k,w] of Object.entries(pitchWeights)){const v=input.scores[k];if(v==null){scores[k]=null;continue}if(!Number.isInteger(v)||v<0||v>10)throw Error('Notes de pitch de 0 à 10 ou non observé.');scores[k]=v;covered+=w;total+=v*w/10}
 return {scope:input.scope,scores,rationale:clip(input.rationale,1800),coverage:covered,score:covered?Math.round(total/covered*100):null,source:'Notes de pitch du 28 novembre 2026 · estimation à valider'};
}
const shortlistName=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const nameTokens=value=>shortlistName(value).split(' ').filter(Boolean).map(t=>/^(moh+a?m+e?d|mouh+a?m+e?d|muh+a?m+a?d|mohammad|mohamed|mohammed|muhammed)$/.test(t)?'mohamed':t.replace(/(.)\1+/g,'$1')).sort();
const nameKey=value=>nameTokens(value).join(' ');
function editDistance(a,b){let row=Array.from({length:b.length+1},(_,i)=>i);for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+Number(a[i-1]!==b[j-1]));row=next}return row[b.length]}
function nameDistance(a,b){
 const x=nameTokens(a),y=nameTokens(b);if(x.length!==y.length||x.length<2||x.length>6)return Infinity;
 function walk(i,left,dist,exact){if(i===x.length)return exact>=1?dist:Infinity;let best=Infinity;for(let j=0;j<left.length;j++){const d=editDistance(x[i],left[j]);if(d>1||d===1&&Math.min(x[i].length,left[j].length)<4)continue;best=Math.min(best,walk(i+1,left.filter((_,k)=>k!==j),dist+d,exact+Number(d===0)))}return best}
 return walk(0,y,0,0)
}
export function matchShortlist(entries,candidates,participants,follow){
 const present=new Set(participants.filter(x=>x.value.checkedInAt).map(x=>x.value.candidateId));
 const pool=candidates.filter(r=>idOk(r.id)&&present.has(r.id));
 const nameCounts=new Map(),rankCounts=new Map();for(const entry of entries){const k=nameKey(entry.name);nameCounts.set(k,(nameCounts.get(k)||0)+1);rankCounts.set(entry.reviewOrder,(rankCounts.get(entry.reviewOrder)||0)+1)}
 const valid=entries.filter(e=>nameTokens(e.name).length>=2&&nameCounts.get(nameKey(e.name))===1&&Number.isInteger(e.reviewOrder)&&e.reviewOrder>=1&&e.reviewOrder<=100&&rankCounts.get(e.reviewOrder)===1);
 const used=new Set(),matches=[],unmatched=[],suggestions=[];
 // Previously imported identity is the authoritative link; never reassign a rank.
 for(const entry of valid){const existing=pool.filter(r=>follow.get(r.id)?.reviewOrder===entry.reviewOrder&&follow.get(r.id)?.shortlistImportedAt);if(existing.length===1){matches.push({entry,id:existing[0].id,method:'existing'});used.add(existing[0].id)}}
 for(const entry of valid.filter(e=>!matches.some(m=>m.entry===e))){
  const exact=pool.filter(r=>nameKey(r.name)===nameKey(entry.name));
  if(exact.length===1&&!used.has(exact[0].id)){matches.push({entry,id:exact[0].id,method:'normalized'});used.add(exact[0].id)}
 }
 // A single spelling edit with another identical token is allowed only if unique in both directions.
 for(const entry of valid.filter(e=>!matches.some(m=>m.entry===e))){
  const near=pool.filter(r=>nameDistance(entry.name,r.name)===1);
  if(near.length!==1||used.has(near[0].id))continue;
  const candidate=near[0],rivals=valid.filter(e=>!matches.some(m=>m.entry===e)&&nameDistance(e.name,candidate.name)<=1);
  if(rivals.length===1){matches.push({entry,id:candidate.id,method:'spelling'});used.add(candidate.id)}
 }
 for(const entry of entries.filter(e=>!matches.some(m=>m.entry===e))){
  unmatched.push(entry.name);
  const options=pool.filter(r=>!used.has(r.id)).map(r=>({id:r.id,name:r.name,school:r.school||r.data?.school||'',distance:nameDistance(entry.name,r.name)})).sort((a,b)=>a.distance-b.distance||a.name.localeCompare(b.name,'fr'));
  suggestions.push({name:entry.name,reviewOrder:entry.reviewOrder,options:options.filter(x=>Number.isFinite(x.distance)).slice(0,4).map(({distance,...x})=>x)});
 }
 return {matches,unmatched,suggestions};
}
export async function applyPrivateShortlist({db,entries,candidates,participants,follow,now}){
 const report={matched:0,applied:0,already:0,unmatched:[],conflicts:[],suggestions:[]};
 if(!Array.isArray(entries)||!entries.length||entries.length>100)return null;
 const matching=matchShortlist(entries,candidates,participants,follow);report.unmatched=matching.unmatched;report.suggestions=matching.suggestions;
 const work=[];
 for(const match of matching.matches){let assessment;try{assessment=pitchAssessment(match.entry.pitchAssessment)}catch{report.unmatched.push(match.entry.name);continue}if(!assessment||assessment.score==null){report.unmatched.push(match.entry.name);continue}report.matched++;work.push({...match,assessment})}
 for(let i=0;i<work.length;i+=6)await Promise.all(work.slice(i,i+6).map(async({entry,assessment,id,method})=>{
  const key=followKey(id),cached=follow.get(id);
  if(cached?.shortlistImportedAt){report.already++;return}
  try{
   const meta=await db.getWithMetadata(key,{type:'json'}),old=meta?.data||emptyFollow();
   if(old.shortlistImportedAt){follow.set(id,old);report.already++;return}
   const accept=entry.decision==='retain'&&old.decision==='pending'&&old.stage==='to-review';
   const note=clip(entry.note,12000),existing=old.pitchNotes||'';
   const next={...old,version:(old.version||0)+1,reviewOrder:old.reviewOrder??entry.reviewOrder,pitchAssessment:old.pitchAssessment?.score!=null?old.pitchAssessment:assessment,pitchNotes:note&&!existing.includes(note)?[existing,note].filter(Boolean).join('\n\n').slice(0,12000):existing,decision:accept?'retain':old.decision,stage:accept?'rh-to-schedule':old.stage,shortlistImportedAt:now().toISOString(),shortlistMatchMethod:method,updatedAt:now().toISOString(),history:[...(old.history||[]),{at:now().toISOString(),decision:old.decision,stage:old.stage,source:'private-shortlist-import'}].slice(-80)};
   const rankLock='post-event-shortlist-manual-v1-'+entry.reviewOrder,locked=await get(db,rankLock);
   if(locked&&locked.candidateId!==id){report.conflicts.push(entry.name);return}
   if(!locked&&!(await db.setJSON(rankLock,{candidateId:id},{onlyIfNew:true}))?.modified){report.conflicts.push(entry.name);return}
   const write=await db.setJSON(key,next,meta?.etag?{onlyIfMatch:meta.etag}:{onlyIfNew:true});
   if(!write?.modified){report.conflicts.push(entry.name);return}
   follow.set(id,next);report.applied++;
  }catch{report.conflicts.push(entry.name)}
 }));
 return report;
}
const emptyFollow=()=>({version:0,decision:'pending',stage:'to-review',targetRole:'',pitchAssessment:null,pitchNotes:'',rhNotes:'',ismaelNotes:'',rhDate:'',ismaelDate:''});
const field=(v,max)=>clip(v,max);
export function validateFollowup(body,old){
 const decision=body.decision,stage=body.stage;
 if(!decisions.includes(decision)||!stages.includes(stage))throw Error('Décision ou étape invalide.');
 if(['ismael-to-schedule','ismael-scheduled','ismael-completed','offer'].includes(stage)&&!['rh-completed','ismael-to-schedule','ismael-scheduled','ismael-completed','offer'].includes(old.stage))throw Error('Terminez et documentez d’abord l’entretien RH.');
 if(['ismael-to-schedule','ismael-scheduled','ismael-completed','offer'].includes(stage)&&decision!=='retain')throw Error('La suite Ismael est réservée aux profils retenus par les RH.');
 if(decision==='not-retain'&&stage!=='closed')throw Error('Clôturez le suivi des profils non retenus.');
 return {decision,stage,targetRole:field(body.targetRole,160),pitchAssessment:Object.hasOwn(body,'pitchAssessment')?pitchAssessment(body.pitchAssessment):old.pitchAssessment||null,pitchNotes:field(body.pitchNotes,12000),rhNotes:field(body.rhNotes,12000),ismaelNotes:field(body.ismaelNotes,12000),rhDate:field(body.rhDate,40),ismaelDate:field(body.ismaelDate,40)};
}
export async function postEventAction({action,body,auth,db,secret,recruitmentRows,recruitmentCandidate,enabled,deliver,live,privateShortlist=null,now=()=>new Date()}){
 if(!live)return fail('Disponible uniquement sur ai.hns.ma.',403);
 if(action==='post-feedback-read'||action==='post-feedback-save'){
  const token=body.token;if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||!await get(db,tokenKey(token)))return fail('Lien de questionnaire invalide.',404);
  const key=feedbackKey(token),previous=await get(db,key);
  if(action==='post-feedback-read')return ok({submitted:!!previous});
  if(previous)return ok({submitted:true,already:true});
  const scores=body.scores,dimensions=['overall','organisation','challenges','mentoring','pitch','platform'];
  if(!scores||!dimensions.every(k=>Number.isInteger(scores[k])&&scores[k]>=1&&scores[k]<=5))return fail('Renseignez les six notes de 1 à 5.');
  const value={scores:Object.fromEntries(dimensions.map(k=>[k,scores[k]])),liked:clip(body.liked,2000),improve:clip(body.improve,2000),other:clip(body.other,1000),submittedAt:now().toISOString()};
  await db.setJSON(key,value,{onlyIfNew:true});return ok({submitted:true});
 }
 if(!['admin','rh'].includes(auth?.role))return fail('Accès RH ou organisation requis.',403);
 const passes=async()=>rowsWithPrefix(db,'participant-');
 const dayEvaluations=async()=>{
  const [evaluations,guests]=await Promise.all([rowsWithPrefix(db,'guest-evaluation-v1-'),rowsWithPrefix(db,'event-guest-v1-')]);
  const names=new Map(guests.map(g=>[g.key.slice('event-guest-v1-'.length),g.value.name||'Invité']));
  const index=new Map();
  for(const {key,value:e} of evaluations){if(typeof e.participantId!=='string'||typeof e.guestId!=='string'||!Number.isFinite(e.total)||e.total<0||e.total>100)continue;
   const row={guestId:e.guestId,guest:names.get(e.guestId)||'Invité',participantId:e.participantId,scores:e.scores||{},total:e.total,comment:e.comment||'',updatedAt:e.updatedAt||null};
   if(!index.has(row.participantId))index.set(row.participantId,[]);
   index.get(row.participantId).push(row);
  }
  return index;
 };
 const evaluationSummary=items=>({count:items.length,average:items.length?Math.round(items.reduce((sum,x)=>sum+x.total,0)/items.length*100)/100:null});
 const evaluationsFor=(index,participants,candidateId)=>{const unique=new Map();for(const p of participants.filter(x=>x.value.candidateId===candidateId)){for(const e of index.get(p.key.slice(12))||[]){const old=unique.get(e.guestId);if(!old||String(e.updatedAt||'')>String(old.updatedAt||''))unique.set(e.guestId,e)}}return [...unique.values()].sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))};

 if(action==='post-shortlist-link'){
  if(body.confirm!==true||!idOk(body.id)||!Number.isInteger(body.reviewOrder))return fail('Confirmez explicitement le rapprochement.');
  const entry=Array.isArray(privateShortlist)&&privateShortlist.find(x=>x.reviewOrder===body.reviewOrder);
  if(!entry)return fail('Note de pitch introuvable.',404);
  const [candidates,participants,existing]=await Promise.all([recruitmentRows(),passes(),rowsWithPrefix(db,'post-event-followup-v1-')]);
  const candidate=candidates.find(r=>r.id===body.id);
  if(!candidate||!participants.some(p=>p.value.candidateId===body.id&&p.value.checkedInAt))return fail('Candidat présent introuvable.',404);
  const follow=new Map(existing.map(x=>[x.key.slice('post-event-followup-v1-'.length),x.value]));
  if(follow.get(body.id)?.shortlistImportedAt||follow.get(body.id)?.reviewOrder!=null||[...follow.values()].some(x=>x.reviewOrder===entry.reviewOrder))return fail('Ce candidat ou cette note est déjà rapproché.',409);
  const lockKey='post-event-shortlist-manual-v1-'+entry.reviewOrder,lock=await get(db,lockKey);
  if(lock&&lock.candidateId!==body.id)return fail('Rapprochement concurrent à vérifier.',409);
  if(!lock&&!(await db.setJSON(lockKey,{candidateId:body.id},{onlyIfNew:true}))?.modified)return fail('Rapprochement concurrent.',409);
  const report=await applyPrivateShortlist({db,entries:[{...entry,name:candidate.name}],candidates:[candidate],participants,follow,now});
  if(!report?.applied&&!report?.already)return fail('Le rapprochement n’a pas été enregistré. Rechargez avant de réessayer.',409);
  return ok({linked:true,reviewOrder:entry.reviewOrder});
 }
 if(action==='post-talent-list'||action==='post-thanks-list'){
  const [candidates,participants,teams,follow,mail,dayIndex]=await Promise.all([recruitmentRows(),passes(),rowsWithPrefix(db,'team-'),rowsWithPrefix(db,'post-event-followup-v1-'),rowsWithPrefix(db,'post-event-thanks-v1-'),action==='post-talent-list'?dayEvaluations():new Map()]);
  const byCandidate=new Map();for(const x of participants){const old=byCandidate.get(x.value.candidateId);if(!old||(!old.value.checkedInAt&&x.value.checkedInAt))byCandidate.set(x.value.candidateId,x)}const byMember=new Map();for(const t of teams)for(const id of t.value.members||[])byMember.set(id,t);
  const fm=new Map(follow.map(x=>[x.key.slice('post-event-followup-v1-'.length),x.value])),mm=new Map(mail.map(x=>[x.key.slice('post-event-thanks-v1-'.length),x.value]));
  const shortlistReport=action==='post-talent-list'?await applyPrivateShortlist({db,entries:privateShortlist,candidates,participants,follow:fm,now}):null;
  const entries=candidates.filter(r=>idOk(r.id)).map(r=>{const p=byCandidate.get(r.id),pid=p?.key.slice(12),t=byMember.get(pid),project=t?.value||p?.value,followup=fm.get(r.id)||emptyFollow(),present=!!p?.value?.checkedInAt;return{id:r.id,name:r.name||'',email:r.email||'',school:r.school||r.data?.school||'',opportunity:opportunities.includes(r.data?.opportunity)?r.data.opportunity:'Non renseignée',track:r.track||'',rhStatus:r.status,present,participantId:pid||null,projectId:project?(t?.key.slice(5)||pid):null,challenge:project?.workspace?.challenge||null,submitted:!!project?.submitted,score:project?.score?.total??null,documented:project?teamSignals(project.workspace).documented:0,decision:followup.decision,stage:followup.stage,targetRole:followup.targetRole,pitchAssessment:followup.pitchAssessment||null,reviewOrder:followup.reviewOrder??null,guestEvaluationSummary:evaluationSummary(evaluationsFor(dayIndex,participants,r.id)),thanksStatus:mm.get(r.id)?.state||'not_sent'}});
  return ok({entries:action==='post-thanks-list'?entries.filter(x=>x.present&&safeEmail(x.email)):entries,enabled:!!enabled,shortlistReport});
 }
 if(action==='post-feedback-report'){
  const rows=await rowsWithPrefix(db,'post-event-feedback-v1-');return ok({responses:rows.map(x=>x.value)});
 }
 if(!idOk(body.id))return fail('Référence candidat invalide.');
 const row=await recruitmentCandidate(body.id);if(!row)return fail('Dossier RH introuvable.',404);
 if(action==='post-talent-detail'){
  const [participants,teams,dayIndex]=await Promise.all([passes(),rowsWithPrefix(db,'team-'),dayEvaluations()]);const linked=participants.filter(x=>x.value.candidateId===row.id),p=linked.find(x=>x.value.checkedInAt)||linked[0],pid=p?.key.slice(12),teamEntry=teams.find(t=>Array.isArray(t.value.members)&&t.value.members.includes(pid)),team=teamEntry?.value,teamId=teamEntry?.key.slice(5),project=team||p?.value;
  const profile=pid?await get(db,'talent-observation-v1-'+pid):null;
  const guestEvaluations=evaluationsFor(dayIndex,participants,row.id);
  const {cvFile,...safe}=row;const {cv,...data}=safe.data||{};
  const followup=await get(db,followKey(row.id))||emptyFollow();
  const holdout=project?.submitted?await get(db,'jury-holdout-v1-'+(team?'team-':'solo-')+(team?teamId:pid)):null;
  return ok({candidate:{...safe,data,cvAvailable:!!cvFile?.url},present:!!p?.value?.checkedInAt,participantId:pid||null,project:project?{id:team?teamId:pid,alias:project.alias,workspace:project.workspace||{},submitted:!!project.submitted,submittedAt:project.submittedAt||null,score:project.score||null,signals:teamSignals(project.workspace),members:(team?.members||[pid]).map(id=>({id,alias:participants.find(x=>x.key==='participant-'+id)?.value.alias||'Participant'})),holdout:holdout?.report||null}:null,talent:profile||{notes:[],followup:{status:'none'}},guestEvaluations,guestEvaluationSummary:evaluationSummary(guestEvaluations),followup});
 }
 if(action==='post-talent-save'){
  const key=followKey(row.id),meta=await db.getWithMetadata(key,{type:'json'}),old=meta?.data||emptyFollow();
  if(body.version!==old.version)return fail('Fiche modifiée : rechargez avant de sauvegarder.',409);
  let value;try{value=validateFollowup(body,old)}catch(e){return fail(e.message)}
  const next={...old,...value,version:old.version+1,updatedAt:now().toISOString(),history:[...(old.history||[]),{at:now().toISOString(),decision:old.decision,stage:old.stage}].slice(-80)};
  if(!(await db.setJSON(key,next,meta?.etag?{onlyIfMatch:meta.etag}:{onlyIfNew:true}))?.modified)return fail('Conflit de sauvegarde.',409);
  return ok({followup:next});
 }
 if(action==='post-thanks-send'){
  if(!enabled||body.confirm!==true)return fail('Envoi non confirmé ou messagerie indisponible.',403);
  const p=(await passes()).find(x=>x.value.candidateId===row.id&&x.value.checkedInAt);
  if(!p||!safeEmail(row.email))return fail('Présence ou adresse non vérifiée.',409);
  const key=mailKey(row.id),existing=await get(db,key);
  if(existing)return ok({state:existing.state,duplicatePrevented:true});
  const lock=await db.setJSON(key,{state:'sending',startedAt:now().toISOString()},{onlyIfNew:true});if(!lock?.modified)return fail('Envoi déjà réservé.',409);
  const token=feedbackToken(row.id,secret);
  try{
   await db.setJSON(tokenKey(token),{valid:true},{onlyIfNew:true});
   const receipt=await deliver({email:row.email,mail:thankYouMail(row,token),id:'post-event-thanks-v1-'+row.id});
   if(!receipt?.id)throw Error('Acceptation non confirmée');
   await db.setJSON(key,{state:'accepted',acceptedAt:now().toISOString(),providerId:receipt.id});
   return ok({state:'accepted'});
  }catch{await db.setJSON(key,{state:'review_required',updatedAt:now().toISOString()});return fail('Envoi incertain. Vérifiez la messagerie avant toute relance.',502)}
 }
 return fail('Action inconnue',404);
}
