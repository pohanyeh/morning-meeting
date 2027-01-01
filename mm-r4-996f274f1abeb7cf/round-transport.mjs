import {aiOpen,auditTask} from '../mm-r4-82dc52ac5481f220/common.mjs';
// Credentials go only to the release-bound gateway origin, never to a URL from a request.
const need=ok=>{if(!ok)throw Error('MANUAL_HOLD')};
const id=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const stable=x=>Array.isArray(x)?x.map(stable):object(x)?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const nni=x=>Number.isSafeInteger(x)&&x>=0;
const fresh=x=>nni(x)&&x>0;
const candidateDay=d=>typeof d==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(d);
const SCOPE=['date','time','period','type','doctorId','doctorName','topic','active','scheduleVisible','scheduleCancelled'];
const project=r=>[r.meetingId,r.meeting,r.expected,r.roster,r.calendar,r.binding,r.maxCostMicros,r.chairName];
function verify(r,s){
 const mid=r?.meetingId,m=r?.meeting;
 need(typeof mid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(mid)&&m?.id===mid);
 const local=s.view.live.get(mid),plan=s.view.schedule.meetings.filter(x=>x.meeting_id===mid);
 need(local&&plan.length===1&&seal(r.calendar)&&candidateDay(m.date));
 need(SCOPE.every(k=>k==='topic'?(m[k]??'')===(local[k]??''):
   (['period','scheduleVisible','scheduleCancelled'].includes(k)&&!Object.hasOwn(local,k))||m[k]===local[k]));
 need(m.active===true&&m.scheduleVisible===true&&m.scheduleCancelled===false&&
  ['am','pm'].includes(m.period)&&s.months.includes(m.date.slice(0,7)));
 need(Array.isArray(r.roster)&&r.roster.length===8&&new Set(r.roster).size===8&&
  same(r.roster,[...'ABCDEFGH'].map(k=>s.view.schedule.doctors[k])));
 need(r.roster.every(x=>typeof x==='string'&&x.trim()===x&&x.length>0)&&
  r.roster['ABCDEFGH'.indexOf(m.doctorId)]===m.doctorName);
 need(Array.isArray(r.expected)&&r.expected.length&&new Set(r.expected).size===r.expected.length&&
  r.expected.every(x=>r.roster.includes(x))&&same(r.expected,plan[0].expected_attendees));
 need((r.calendar===null||seal(r.calendar))&&typeof r.hasTeachingMaterials==='boolean'&&
  (r.chairName==null||typeof r.chairName==='string'&&r.chairName.length<=100)&&
  fresh(r.maxCostMicros)&&[150000,300000].includes(r.maxCostMicros)&&seal(r.prior));
 const b=r.binding;
 need(object(b)&&b.fallback===''&&typeof b.model==='string'&&b.model.trim()&&nni(b.promptRevision)&&
  b.promptCategory===(['科事務會議','RRC會議'].includes(m.type)?'administrative':'academic'));
 need(object(r.documents)&&['blank','proposal','bound','human'].includes(r.lane));
 const dk='minutesDrafts/'+mid,ak='minutesApproved/'+mid,d=r.documents[dk],a=r.documents[ak];
 const paths=[];
 if(['bound','human'].includes(r.lane)){
  need(d&&fresh(d.revision)&&fresh(d.updatedAt)&&!d.aiReview&&object(d.content));
  paths.push(dk);
  if(a){
   const hk=ak+'/versions/'+a.version;
   need(fresh(a.version)&&a.versionKey===String(a.version)&&fresh(a.approvedAt)&&fresh(a.draftRevision)&&
    a.draftRevision<=d.revision&&same(a,r.documents[hk])&&
    ['date','time','type','doctorId','doctorName'].every(k=>m[k]===a[k]));
   paths.push(ak,hk);
  }
 }
 need(same(Object.keys(r.documents).sort(),paths.sort()));
 if(['proposal','bound'].includes(r.lane)){
  const h=r.anchor;
  need(h?.meetingId===mid&&id(h.jobId)&&seal(h.seal)&&h.revision===(d?.revision??0)&&h.version===(a?.version??0));
  if(r.lane==='bound')need(seal(r.previous)&&r.previous!==h.seal);
 }else need(r.anchor===null);
 return r;
}
function inspectCommit(old,r,anchor,staged,uid){
 const mid=r.meetingId,dk='minutesDrafts/'+mid,ak='minutesApproved/'+mid;
 const d=staged[dk],a=staged[ak],next=r.documents[dk];
 need(d.updatedBy===uid&&d.updatedAt===null&&same({...d,updatedAt:next.updatedAt},next));
 const paths=[dk];
 if(a){
  const hk=ak+'/versions/'+a.version;
  need(a.approvedAt===null&&a.approvedBy===uid&&a.draftRevision===d.revision&&same(a,staged[hk])&&
   same({...a,approvedAt:next.updatedAt},r.documents[ak])&&same(a.content,d.content));
  paths.push(ak,hk);
 }
 need(same(Object.keys(staged).sort(),paths.sort()));
 if(anchor){
  need(r.lane==='bound'&&r.previous===anchor.seal&&r.anchor.jobId===anchor.jobId&&
   r.anchor.revision===anchor.revision+1&&r.anchor.version===anchor.version+Number(!!a));
 }else{
  need(r.lane==='human'&&r.prior!==old.prior&&d.revision===(old.documents[dk]?.revision??0)+1);
 }
}
export async function openGate(s,profile,choose,stateFor){
 const {projectId,gateway,site}=profile;
 need(typeof gateway==='string'&&/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(gateway)&&
  gateway===new URL(gateway).origin&&[site+'minutes.html',site+'minutes.html#progress'].includes(location.href)&&
  typeof site==='string'&&new URL('.',location.href).href===site&&new URL(site).protocol==='https:'&&
  typeof projectId==='string'&&/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId));
 const {actor,auth,db,view}=s,user=auth.currentUser;
 const check=()=>need(!s.editorSignal?.aborted&&s.valid===true&&actor===s.actor&&auth===s.auth&&db===s.db&&view===s.view&&
  user&&auth.currentUser===user&&actor?.loginUid===user.uid&&actor.enabled===true&&actor.secondary===false&&
  !actor.unassigned&&['admin','chief','doctor'].includes(actor.role)&&
  actor.email===user.email?.toLowerCase()&&db.app.options.projectId===projectId);
 check();
 const opened=new Set();
 const abort=()=>{for(const c of opened)c.abort()};
 window.addEventListener('session-stopped',abort,{once:true,signal:s.editorSignal});
 s.editorSignal?.addEventListener('abort',abort,{once:true});
 async function post(path,body,bearer){
  const epoch=s.pauseEpoch;check();const token=bearer??await user.getIdToken();check();
  if(s.suspended||epoch!==s.pauseEpoch)need(['read','human-read','lookup','audit','status','list'].includes(body.command));
  need(typeof token==='string'&&/^[A-Za-z0-9_.-]{1,8192}$/.test(token));
  const control=new AbortController(),timer=setTimeout(()=>control.abort(),45000);
  opened.add(control);
  try{
   const response=await fetch(gateway+path,{method:'POST',mode:'cors',credentials:'omit',redirect:'error',
    cache:'no-store',referrerPolicy:'no-referrer',signal:control.signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
   check();need(!response.redirected&&response.headers.get('Content-Type')?.split(';')[0]==='application/json');
   const data=await response.json();check();need(object(data));
   return {status:response.status,json:async()=>{check();return data}};
  }finally{clearTimeout(timer);opened.delete(control)}
 }
 const minutes=async (body,bearer)=>{
  const r=await post('/api/manual-minutes',body,bearer);
  need(r.status===200);
  const v=await r.json();check();return verify(v,s);
 };
 const listing=await post('/api/manual-minutes',{command:'eligible'});
 need(listing.status===200);
 const {meetings}=await listing.json();
 need(Array.isArray(meetings)&&new Set(meetings).size===meetings.length);
 const options=meetings.map(k=>{
  need(typeof k==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(k));
  const m=s.view.live.get(k);
  need(m&&m.active===true&&candidateDay(m.date)&&s.months.includes(m.date.slice(0,7)));
  return {id:k,label:[m.date,m.time,m.type,m.doctorName].join('　')};
 });
 if(!options.length)return null;
 const mid=await choose(options);check();need(meetings.includes(mid));
 const state=()=>stateFor(mid);need(aiOpen(state())||auditTask(state()));
 const selected=state(),epoch=s.pauseEpoch;
 const stableOpening=()=>!s.suspended&&s.pauseEpoch===epoch&&same(selected,state());
 need(stableOpening());
 // Authenticated read-only audit, only for an already saved and owned AI head.
 // No initial generation, source check, rewrite request or mutation is speculated.
 const auditEligible=selected?.reason==='result'&&!selected.auditOnly&&fresh(selected.draft)&&
    nni(selected.approved)&&s.can(view.live.get(mid)).draft&&!document.hidden;
 // Resolve the signed-in user's SDK session once for this pair only.
 // Every response still has its own scope, version, cancellation and timeout checks.
 let openingAudit=null;
 const detail=(async()=>{
  const body={command:'read',meetingId:mid};
  if(!auditEligible)return minutes(body);
  const token=await user.getIdToken();
  check();need(stableOpening()&&typeof token==='string'&&token.length>0);
  const draft=await minutes(body,token);
  check();need(stableOpening());
  if(draft.rewriteIdle!==true&&!document.hidden)openingAudit=post('/api/background-jobs',{command:'audit',meetingId:mid,rewrite:true},token)
    .then(response=>({response}),()=>({response:null}));
  return draft;
 })();
 const first=await detail;
 need(first.meetingId===mid&&stableOpening());
 // The server's verified single-meeting response already includes the approved
 // document AND its matching version history. A list entry is never write proof.
 if(Number.isSafeInteger(selected?.approved)&&selected.approved>=0){
  const a=first.documents['minutesApproved/'+mid],d=first.documents['minutesDrafts/'+mid];
  need((a?.version??0)===selected.approved);
  if(selected.approved>0)need(d?.revision===selected.draft&&
       (a.meetingId==null||a.meetingId===mid)&&object(a.content));
 }
 const fixed=stable(project(first));
 const consistent=r=>{check();need(same(project(r),fixed));return r};
 const freshRead=async()=>consistent(await minutes({command:'read',meetingId:mid}));
 const read=async key=>{need(key===mid);return freshRead()};
 // Only the synchronous handoff to the initial editor may consume this proof.
 let available=aiOpen(selected);
 setTimeout(()=>{available=false},0);
 const takeOpening=key=>{
  check();need(key===mid);
  if(!available)return null;
  available=false;need(stableOpening());
  return consistent(first);
 };
 const draft='minutesDrafts/'+mid,approved='minutesApproved/'+mid;
 const session={
  get valid(){try{check();return true}catch{return false}},actor,db,auth,months:s.months,policy:s.policy,
  maxCostMicros:first.maxCostMicros,
  view:{calendar:first.calendar,live:new Map([[mid,{...first.meeting,chairName:first.chairName??''}]]),
   schedule:{doctors:s.view.schedule.doctors,meetings:[{meeting_id:mid,expected_attendees:[...first.expected]}]}}
 };
 function snap(r,k){
  let v;
  if(k===draft||k===approved||k.startsWith(approved+'/versions/'))v=r.documents[k];
  else if(k==='meetings/'+mid)v=r.meeting;
  else if(k==='settings/meetingMonths')v={openMonths:s.months};
  else if(k==='settings/chiefPermissions')v=s.policy;
  else if(k==='presentationFlags/'+mid)v={hasTeachingMaterials:r.hasTeachingMaterials};
  else throw Error('MANUAL_SCOPE');
  return {ref:{path:k},metadata:{fromCache:false,hasPendingWrites:false},exists:()=>v!=null,data:()=>structuredClone(v)};
 }
 // Concurrent projection reads use one server response. Nothing survives the pending call.
 let pending;
 const current=()=>pending??=(freshRead().finally(()=>{pending=null}));
 async function save(old,anchor,staged){
  check();
  need(aiOpen(state()));
  const body={command:'persist',meetingId:mid,anchor,staged};
  if(!anchor)body.prior=old.prior;
  const r=consistent(await minutes(body));
  inspectCommit(old,r,anchor,staged,user.uid);
  return r;
 }
 const base={
  now:()=>null,
  project:(r,k)=>{need(r?.meetingId===mid);return snap(consistent(r),k)},
  read:async k=>{const r=await current();check();return snap(r,k)},
  // This particular gateway returns the result of its second, independent read transaction.
  commitGuard(){
   const epoch=s.pauseEpoch;
   const guard=()=>{check();need(!s.suspended&&epoch===s.pauseEpoch&&aiOpen(state()))};
   guard();return guard;
  },
  // In-memory CAS input only. The server rechecks every write and returns a separate readback.
  approvalEpoch(){
   check();
   return !s.suspended&&(aiOpen(state()))&&Number.isSafeInteger(s.pauseEpoch)?s.pauseEpoch:null;
  },
  async transaction(run,received,basis){
   const old=basis?consistent(basis):await freshRead(),staged=Object.create(null);
   need(old.lane==='blank'||old.lane==='human'||old.lane==='proposal');
   const result=await run({get:async k=>snap(old,k),set:(k,v)=>{need(!Object.hasOwn(staged,k));staged[k]=structuredClone(v)}});
   const ack=await save(old,null,staged);
   need(ack.documents[draft].updatedAt>(old.documents[draft]?.updatedAt??0)&&
    (staged[approved]||same(ack.documents[approved],old.documents[approved])));
   received?.(ack);
   return result;
  }
 };
 const host={
  projectId,read,takeOpening,
  openingIdle(snapshot){
   check();
   return auditEligible&&first.rewriteIdle===true&&first.lane==='bound'&&stableOpening()&&
    snapshot?.lineage&&same(snapshot.lineage,first.anchor);
  },
  takeOpeningAudit(snapshot){
   const promise=openingAudit;openingAudit=null;
   if(!promise||!snapshot.lineage)return null;
   check();need(stableOpening()&&first.lane==='bound'&&same(snapshot.lineage,first.anchor));
   // The round response and the detail must independently attest the same head.
   let consumed=false;
   return async()=>{
    need(!consumed);consumed=true;
    const {response}=await promise;
    check();need(stableOpening()&&aiOpen(state())&&!document.hidden);
    if(response?.status!==200)throw Object.assign(Error('ROUND_HOLD'),{status:response?.status});
    const value=await response.json();check();
    need(stableOpening()&&value.meetingId===mid&&value.root===first.anchor.jobId&&
     value.base===first.prior&&value.revision===first.anchor.revision&&value.version===first.anchor.version);
    return value;
   };
  },
  // Nothing is written to a client cache. The editor obtains a fresh proof after each commit.
  install:()=>check(),
  binding:async (dbRef,key)=>{check();need(dbRef===db&&key===mid);return structuredClone(first.binding)},
  persist:async(key,anchor,staged)=>{need(key===mid&&anchor?.meetingId===mid);return save(null,anchor,staged)},
  async send(body,token){
   check();const op=body.command;
   if(auditTask(state()))need(op==='audit');else need(aiOpen(state()));
   if(op==='start')need(first.maxCostMicros===300000&&same(body.consent,{manual:true,permission:true,deidentified:true,maxCostMicros:300000}));
   if(op==='start'&&!Object.hasOwn(body,'rewrite'))need(state().reason==='check'&&first.lane==='blank');
   if(op==='status'){need(id(body.id));body={...body,meetingId:mid}}
   else if(op==='start'&&Object.hasOwn(body,'rewrite')){
    const x=body.rewrite,c=body.consent;
    need(!document.hidden&&candidateDay(first.meeting.date)&&aiOpen(state())&&
     same(Object.keys(body).sort(),['command','consent','key','request','rewrite'])&&id(body.key)&&
     same(body.request,{meetingId:mid})&&object(x)&&id(x.id)&&seal(x.proof)&&
     same(x,{id:x.id,proof:x.proof,confirm:true})&&first.maxCostMicros===300000&&
     same(c,{manual:true,permission:true,deidentified:true,maxCostMicros:first.maxCostMicros}));
   }
   else if(op==='start')need(body.request?.meetingId===mid&&body.request.kind==='ai'&&
     same(body.request.binding,first.binding)&&body.confirmation===null&&body.request.confirmDeidentified===true&&
     Array.isArray(body.sourceProofs)&&body.sourceProofs.length===body.request.fileIds.length&&body.sourceProofs.every(seal));
   else need(['list','sources','lookup','audit'].includes(op)&&body.meetingId===mid);
   const response=await post('/api/background-jobs',body,token);
   if(op==='sources'&&response.status===200)need((await response.json()).maxCostMicros===first.maxCostMicros);
   if(op==='status'&&response.status===200){
    const item=await response.json();need(item.meetingId===mid&&item.id===body.id&&item.kind==='ai');
   }
   return response;
  }
 };
 check();return {session,mid,host,base};
}
