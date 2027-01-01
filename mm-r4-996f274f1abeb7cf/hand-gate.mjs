import {canHand} from '../mm-r4-82dc52ac5481f220/common.mjs';
// Credentials go only to the release-bound gateway origin, never to a URL from a request.
const need=ok=>{if(!ok)throw Error('MANUAL_HOLD')};
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const stable=x=>Array.isArray(x)?x.map(stable):object(x)?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const nni=x=>Number.isSafeInteger(x)&&x>=0;
const fresh=x=>nni(x)&&x>0;
const candidateDay=d=>typeof d==='string'&&/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(d);
// A preserved AI record is manually revisable only with explicit server
// evidence. The separate rewrite capability never turns this into a blank or human-origin record.
export const legacyEdit=z=>z?.auditOnly===true&&z.reason==='written'&&z.historicalAI===true&&
 z.legacyEdit===true&&fresh(z.approved)&&fresh(z.draft)&&z.draft>=z.approved&&typeof z.revision==='boolean';
const SCOPE=['date','time','period','type','doctorId','doctorName','topic','active','scheduleVisible','scheduleCancelled'];
const project=r=>[r.meetingId,r.meeting,r.expected,r.roster,r.calendar,r.chairName];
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
  r.mode==='hand'&&seal(r.prior)&&object(r.documents));
 const legacy=r.legacyEdit===true;
 need(legacy?r.lane==='bound'&&object(r.anchor)&&seal(r.previous):r.anchor===null&&['blank','human'].includes(r.lane));
 const dk='minutesDrafts/'+mid,ak='minutesApproved/'+mid,d=r.documents[dk],a=r.documents[ak];
 const paths=[];
 if(r.lane==='human'||legacy){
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
 if(legacy){
  const h=r.anchor;
  need(a&&object(a.content)&&(a.meetingId==null||a.meetingId===mid)&&h.meetingId===mid&&
   typeof h.jobId==='string'&&/^[a-f0-9]{32}$/.test(h.jobId)&&seal(h.seal)&&h.seal!==r.previous&&
   h.version===a.version&&h.revision===d.revision);
 }
 need(same(Object.keys(r.documents).sort(),paths.sort()));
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
  need(r.legacyEdit===true&&r.lane==='bound'&&r.previous===anchor.seal&&
   r.anchor.meetingId===anchor.meetingId&&r.anchor.jobId===anchor.jobId&&
   r.anchor.revision===anchor.revision+1&&r.anchor.version===anchor.version+Number(!!a));
  return;
 }
 need(anchor===null&&r.lane==='human'&&r.prior!==old.prior&&d.revision===(old.documents[dk]?.revision??0)+1);
}
export async function openHand(s,profile,choose,stateFor){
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
 const minutes=async body=>{
  const r=await post('/api/manual-minutes',body);
  need(r.status===200);
  const v=await r.json();check();return verify(v,s);
 };
 const listing=await post('/api/manual-minutes',{command:'human-list'});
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
 const state=()=>stateFor(mid),legacy=legacyEdit(state());
 const allowed=()=>legacy?legacyEdit(state()):canHand(state());need(allowed());
 const selected=state(),epoch=s.pauseEpoch;
 const stableOpening=()=>!s.suspended&&s.pauseEpoch===epoch&&same(selected,state());
 need(stableOpening());
 const first=await minutes({command:'human-read',meetingId:mid});
 need(first.meetingId===mid&&stableOpening()&&legacy===(first.legacyEdit===true));
 // The server's verified single-meeting response already includes the approved
 // document AND its matching version history. A list entry is never write proof.
 if(Number.isSafeInteger(selected?.approved)&&selected.approved>=0){
  const a=first.documents['minutesApproved/'+mid],d=first.documents['minutesDrafts/'+mid];
  need((a?.version??0)===selected.approved);
  if(selected.approved>0)need(d?.revision===selected.draft&&
       (a.meetingId==null||a.meetingId===mid)&&object(a.content));
 }
 const fixed=stable(project(first));
 let latest=first;
 const retained=r=>legacy&&actor.admin===true&&r.retainedRewrite===true&&typeof r.retainedPending==='boolean'&&
  fresh(r.maxCostMicros)&&r.maxCostMicros===first.maxCostMicros&&[150000,300000].includes(r.maxCostMicros);
 const consistent=r=>{check();need(same(project(r),fixed)&&legacy===(r.legacyEdit===true)&&
    (!legacy||r.anchor.jobId===first.anchor.jobId));return r};
 const freshRead=async()=>latest=consistent(await minutes({command:'human-read',meetingId:mid}));
 const read=async key=>{need(key===mid);return freshRead()};
 // Only the synchronous handoff to the initial editor may consume this proof.
 let available=allowed();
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
  need(!legacy&&canHand(state()));
  const body={command:'human-save',meetingId:mid,anchor,staged};
  need(anchor===null);body.prior=old.prior;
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
   const guard=()=>{check();need(!s.suspended&&epoch===s.pauseEpoch&&allowed())};
   guard();return guard;
  },
  // In-memory CAS input only. The server rechecks every write and returns a separate readback.
  approvalEpoch(){
   check();
   return !s.suspended&&(!legacy&&allowed())&&Number.isSafeInteger(s.pauseEpoch)?s.pauseEpoch:null;
  },
  async transaction(run,received,basis){
   const old=basis?consistent(basis):await freshRead(),staged=Object.create(null);
   need(old.lane==='blank'||old.lane==='human');
   const result=await run({get:async k=>snap(old,k),set:(k,v)=>{need(!Object.hasOwn(staged,k));staged[k]=structuredClone(v)}});
   const ack=await save(old,null,staged);
   need(ack.documents[draft].updatedAt>(old.documents[draft]?.updatedAt??0)&&
    (staged[approved]||same(ack.documents[approved],old.documents[approved])));
   received?.(ack);
   return result;
  }
 };
 const host={projectId,read,takeOpening,install:()=>check()};
 // The retained editor can only audit or confirm one new child of this approved root.
 if(retained(first)){
  session.maxCostMicros=first.maxCostMicros;
  host.retained=()=>retained(latest)&&!latest.retainedPending;
  host.retainedEmpty=()=>host.retained()&&latest===first&&latest.retainedEmpty===true&&stableOpening();
  let bound=null;
  host.takeAuditBase=(key,row)=>{
   check();const b=bound;bound=null;
   if(!b||b.row!==row||b.at!==latest||!host.retained()||key!==mid||s.suspended||s.pauseEpoch!==b.epoch||!allowed())return null;
   return consistent(latest);
  };
  host.send=async(body,token)=>{
   const epoch=s.pauseEpoch;check();
   need(allowed()&&!s.suspended&&!document.hidden&&retained(latest));
   bound=null;
   if(body.command==='start'){
    need(first.maxCostMicros===300000&&host.retained()&&typeof body.key==='string'&&/^[a-f0-9]{32}$/.test(body.key)&&seal(body.rewrite?.proof)&&
     same(body,{command:'start',key:body.key,request:{meetingId:mid},
      rewrite:{id:first.anchor.jobId,proof:body.rewrite.proof,confirm:true},
      consent:{manual:true,permission:true,deidentified:true,maxCostMicros:first.maxCostMicros}}));
   }else need(same(body,{command:'audit',meetingId:mid,rewrite:true}));
   const response=await post('/api/background-jobs',body,token);
   check();need(allowed()&&epoch===s.pauseEpoch&&!s.suspended);
   if(body.command==='audit'&&response.status===200){
    const a=await response.json();
    need(a.base===latest.prior&&a.root===first.anchor.jobId&&a.revision===latest.anchor.revision&&a.version===latest.anchor.version);
    bound={row:a,at:latest,epoch};
   }
   return response;
  };
 }
 if(legacy)host.persist=async(key,anchor,staged)=>{
  check();need(key===mid&&allowed()&&!s.suspended&&anchor?.meetingId===mid&&
    anchor.jobId===first.anchor.jobId&&(!Object.hasOwn(anchor,'rewriteProof')||host.retained?.()&&seal(anchor.rewriteProof)));
  const epoch=s.pauseEpoch;
  const r=latest=consistent(await minutes({command:'human-save',meetingId:mid,anchor,staged}));
  check();need(!s.suspended&&epoch===s.pauseEpoch&&allowed());
  inspectCommit(null,r,anchor,staged,user.uid);
  return r;
 };
 check();return {session,mid,host,base};
}
