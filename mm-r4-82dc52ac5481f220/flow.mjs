// No SDK imports. The host supplies the verified NAV session, the scoped store and a browser lock.
import {canEdit,commitMinutes,DEFAULT_CHIEF_TYPES,normalize,blank,realTopic} from '../r4-one-604a7ff11148ab13/minutes-model.mjs';
import {formal} from '../r4-one-604a7ff11148ab13/recordings-model.mjs';
import {decodeAttendance,encodeAttendance,rosterFromSchedule} from '../r4-one-604a7ff11148ab13/attendance.mjs';
const err=(msg,code='blocked')=>Object.assign(Error(msg),{code});
const check=(x,msg='權限、資料或場次已變更，請重新核對。')=>{if(!x)throw err(msg)};
export function primary(u){
 return u?.enabled===true&&!u.secondary&&!u.unassigned&&(
  (u.role==='admin'&&u.admin===true)||(['doctor','chief'].includes(u.role)&&/^[A-H]$/.test(u.doctorId)));
}
const text=val=>typeof val==='string'&&val.trim().length>0;
function safeSession(s,u){
 return s.valid===true&&s.actor===u&&primary(u)&&text(u.loginUid)&&s.auth.currentUser?.uid===u.loginUid;
}
function clean(x){
 if(Array.isArray(x))return x.map(clean);
 if(x!==null&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,clean(x[k])]));
 return x;
}
const bytes=x=>new TextEncoder().encode(JSON.stringify(clean(x)));
async function digest(x){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes(x))),n=>n.toString(16).padStart(2,'0')).join('')}
function normalizeReceipt(rows){
 return rows.map(([path,value])=>{
  const t={...value};
  for(const k of ['updatedAt','approvedAt','createdAt'])delete t[k];
  return [path,t];
 });
}
const evidence=normalizeReceipt;
export function coordinator(store,locks){
 // Only digests plus path count and version. No file name, content, UID or record path at rest.
 return async (scope,operation)=>{
  check(store&&locks?.request,'此瀏覽器無法確認跨頁狀態，暫停儲存。');
  const name='mm-r34-pending-'+await digest(scope);
  return locks.request(name,{mode:'exclusive',ifAvailable:true},async token=>{
   check(token,'另一分頁正在處理這筆資料，未再送出。');
   const pending=store.getItem(name);
   return operation({
    prior:pending?JSON.parse(pending):null,
    remember:item=>{check(!store.getItem(name));const data=JSON.stringify(item);store.setItem(name,data);check(store.getItem(name)===data)},
    clear:item=>{check(store.getItem(name)===JSON.stringify(item));store.removeItem(name);check(store.getItem(name)===null)}
   });
  });
 };
}
export function workflow(s,io,exclusive){
 const u=s.actor;
 // Only this editor's authenticated opening or independently confirmed save may supply a
 // one-use approval precondition. Never use it for writes after attachment changes,
 // recovery, adoption or a session interruption. No localStorage copy of draft data.
 let basis=null;
 const clearApproval=()=>{basis=null};
 function rememberApproval(proof,epoch){
  clearApproval();
  if(epoch==null||epoch!==io.approvalEpoch?.()||!proof||proof.legacyEdit||
      !['human','bound'].includes(proof.lane))return;
  basis={proof:structuredClone(proof),epoch};
 }
 function takeApproval(view,approve,adopted,origin){
  const entry=basis;clearApproval();
  if(!approve||!entry||adopted||origin||entry.epoch!==io.approvalEpoch?.())return;
  const p=entry.proof,id=view.m.id;
  if(p.meetingId===id&&p.documents['minutesDrafts/'+id]?.revision===view.revision&&
    (p.documents['minutesApproved/'+id]?.version??0)===view.version&&
    (view.lineage?view.lineage.seal===p.anchor?.seal:p.anchor===null))return p;
 }
 const alive=()=>safeSession(s,u);
 const path=(group,id)=>group+'/'+id;
 function target(id){
  check(alive()&&text(id)&&!id.includes('/'));
  const m=s.view.live.get(id);
  check(m&&formal(m));return {...m,id};
 }
 const types=()=>s.policy===undefined?DEFAULT_CHIEF_TYPES:s.policy.allowedTypes;
 function allow(id){return canEdit(u,target(id),types())}
 async function server(key,scope){
  check(alive());
  const snap=scope?scope.snap(key):await io.read(key);
  check(alive()&&snap.ref?.path===key&&snap.metadata?.fromCache===false&&snap.metadata?.hasPendingWrites===false,'伺服器回讀未確認。');
  return snap.exists()?snap.data():null;
 }
 function paths(doc,stamp){

  const approved='minutesApproved/'+doc.split('/')[1];
  return stamp.count===1?[doc]:[doc,approved,approved+'/versions/'+stamp.version];
 }
 const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
 const link=(mid,job,previous,revision,version)=>digest(['minutes-v1',mid,job,previous,revision,version]);
 // The pending entry stores digests only. The independent receipt must
 // describe exactly the next transition, including the original task.
 async function matchBound(doc,item,r){
  const mid=doc.split('/')[1],a=r.anchor,k=path('minutesApproved',mid),rows=r.documents;
  check(r.lane==='bound'&&a?.meetingId===mid&&/^[a-f0-9]{32}$/.test(a.jobId)&&
   seal(a.seal)&&seal(r.previous)&&a.seal!==r.previous&&seal(item.binding)&&
   Number.isSafeInteger(a.revision)&&a.revision>=1&&Number.isSafeInteger(a.version)&&a.version>=0);
  check(item.binding===await link(mid,a.jobId,r.previous,a.revision,a.version));
  const d=rows[doc],v=rows[k];
  check(d?.revision===a.revision&&d.updatedBy===u.loginUid&&d.updatedAt!=null&&!d.aiReview);
  check((v?.version??0)===a.version&&(!a.version||await digest(v)===await digest(rows[k+'/versions/'+a.version])));
  check(item.count===1?item.version===0&&(!v||v.draftRevision<a.revision):
   item.count===3&&item.version===a.version&&v?.draftRevision===a.revision&&v.approvedBy===u.loginUid&&
   v.approvedAt===d.updatedAt&&await digest(v.content)===await digest(d.content));
  const keys=paths(doc,item);
  check(await digest(evidence(keys.map(key=>[key,rows[key]])))===item.digest&&alive()&&allow(mid));
  return {confirmed:keys.map(key=>rows[key]),lineage:a};
 }
 async function reconcile(view,base,approve,uncertain,body){
  clearApproval();
  const mid=view.m.id,doc=path('minutesDrafts',mid);
  if(!base&&uncertain&&allow(mid)){
   return exclusive([u.loginUid,doc],async lock=>{
    const item=lock.prior;
    check(item?.human===true&&!item.binding&&item.count===(approve?3:1));
    const scope=await io.projection?.(mid);
    const confirmed=await verify(doc,item,scope);
    const [d,a]=confirmed;
    check(d.revision===view.revision+1&&d.updatedBy===u.loginUid&&
     (approve?a.version===view.version+1&&a.draftRevision===d.revision&&a.approvedBy===u.loginUid:item.version===0)&&
     await digest(normalize(body))===await digest(d.content)&&alive()&&allow(mid));
    lock.clear(item);
    return {confirmed,revision:d.revision,record:a};
   });
  }
  check(allow(mid)&&base?.meetingId===mid&&base.revision===view.revision&&base.version===view.version&&seal(base.seal));
  return exclusive([u.loginUid,doc],async lock=>{
   const r=await io.readProof(mid);
   check(alive()&&allow(mid));
   if(!lock.prior){
    // Only a proven pre-write failure may resume editing with no receipt.
    check(!uncertain&&r.lane===(base.revision?'bound':'proposal')&&await digest(r.anchor)===await digest(base));
    check(alive()&&allow(mid));return null;
   }
   const item=lock.prior;
   check(item.count===(approve?3:1)&&item.binding===await link(mid,base.jobId,base.seal,base.revision+1,base.version+Number(approve)));
   const found=await matchBound(doc,item,r);
   // A second tab can share this pending slot. Never mark its different
   // submission as the text still visible in this editor.
   check(await digest(normalize(body))===await digest(found.confirmed[0].content)&&alive()&&allow(mid));
   io.acceptProof(r.documents);lock.clear(item);
   return {...found,revision:found.lineage.revision,record:found.confirmed[1]};
  });
 }
 async function verify(doc,item,scope){
  check([1,3].includes(item?.count)&&Number.isSafeInteger(item.version)&&item.version>=0&&/^[0-9a-f]{64}$/.test(item.digest));
  const keys=paths(doc,item);
  check(keys.length===item.count);
  const values=await Promise.all(keys.map(k=>server(k,scope)));
  check(values.every((v,i)=>v&&v[i?'approvedAt':'updatedAt']!=null));
  if(item.count===3){
   const t=values[0].updatedAt;
   check(values.slice(1).every(v=>typeof t?.isEqual==='function'?t.isEqual(v.approvedAt):t===v.approvedAt));
  }

  const result=await digest(evidence(keys.map((k,i)=>[k,values[i]])));
  check(alive()&&result===item.digest);
  if(item.human===true){
   // Check independent classification before clearing the pending receipt,
   // including recovery when the previous write response was lost.
   const mid=doc.split('/')[1];
   const proof=await io.provenance(mid,values[0],values[1]||await server(path('minutesApproved',mid),scope),scope);
   check(alive()&&proof===null);
  }
  return values;
 }
 async function change(doc,perform,human=false,binding=null){
  check(alive());
  return exclusive([u.loginUid,doc],async lock=>{
   check(alive());
   // Even an exact recovery is read-only. Require fresh input for a separate change.
   if(lock.prior){
    if(lock.prior.binding)throw err('前次任務仍待查帳，勿重送。','unresolved');
    try{await verify(doc,lock.prior);lock.clear(lock.prior)}
    catch{throw err('前次結果仍未核實，請保留輸入交由管理員對帳，勿重送。','unresolved')}
    throw err('已核實前次寫入。這次沒有再送出，請重新載入。','recovered');
   }
   let item,ack=false,guard;
   const stamp=io.approvalEpoch?.();
   async function remember(rows,version=0){
    check(!item&&rows[0][0]===doc&&alive());
    const proposed={count:rows.length,version,digest:await digest(evidence(rows))};
    if(human)proposed.human=true;
    if(binding)proposed.binding=binding;
    guard?.();check(alive());lock.remember(proposed);item=proposed;
   }
   try{
    // Local to this locked attempt. Lost or mismatched receipts stay pending for a fresh audit.
    const mid=doc.split('/')[1];guard=io.commitGuard?.();
    let post;
    const result=await perform(remember,proof=>{
     if(!guard)return;
     guard();check(item&&!post&&proof?.meetingId===mid&&proof.lane===(binding?'bound':'human'));
     post={proof,snap:key=>io.project(proof,key)};
    });
    ack=true;check(item&&alive());
    if(guard){guard();check(post)}
    const scope=post??await io.projection?.(mid);
    const confirmed=await verify(doc,item,scope);
    let lineage;
    if(binding){
     const receipt=scope?.proof??await io.readProof(doc.split('/')[1]);
     const verified=await matchBound(doc,item,receipt);
     check(await digest(confirmed)===await digest(verified.confirmed)&&alive());
     lineage=verified.lineage;
    }
    guard?.();check(alive()&&allow(mid));
    lock.clear(item);rememberApproval(post?.proof,stamp);return {...result,confirmed,lineage};
   }catch(e){
    if(!item)throw e;
    if(!ack&&['permission-denied','invalid-argument','unauthenticated','not-found','failed-precondition','aborted'].includes(e?.code)){
     lock.clear(item);throw err('伺服器拒絕寫入，請先重新讀取並核對權限與版本。','denied');
    }
    throw err(ack?'已有回執，回讀仍待核對。請保留輸入，勿重送。':'寫入結果未明，請保留輸入並核對，勿重送。',ack?'readback':'uncertain');
   }
  });
 }
 async function open(id,display=null,recheck=false){
  const m=target(id);check(allow(id));
  if(display)clearApproval();
  const stamp=display?io.approvalEpoch?.():null;
  const scope=await io.projection?.(id,!!display&&!recheck);
  const [d,a]=await Promise.all([server(path('minutesDrafts',id),scope),server(path('minutesApproved',id),scope)]);
  check(allow(id)&&(!a||d));
  const schedule=s.view.schedule;
  const roster=rosterFromSchedule(schedule.doctors);
  const planned=schedule.meetings.find(v=>v.meeting_id===id)?.expected_attendees;
  check(Array.isArray(planned)&&planned.length&&planned.every(v=>roster.includes(v))&&new Set(planned).size===planned.length,'請先確認本場預期出席名冊。');
  if(!d)check(u.admin||s.months?.includes(m.date.slice(0,7)),'本月尚未開放建立草稿。');
  const lineage=d&&io.provenance?await io.provenance(id,d,a,scope):null;
  if(lineage)check(alive()&&lineage.meetingId===id&&lineage.revision===d.revision&&
   lineage.version===(a?.version??0)&&/^[a-f0-9]{32}$/.test(lineage.jobId)&&
   /^[a-f0-9]{64}$/.test(lineage.seal)&&!d.aiReview);
  if(recheck){
   await exclusive([u.loginUid,path('minutesDrafts',id)],async lock=>check(!lock.prior));
  }else if(lineage){
   // After a reload only an exact, current bound revision clears a pending entry.
   const doc=path('minutesDrafts',id);
   await exclusive([u.loginUid,doc],async lock=>{
    if(!lock.prior?.binding)return;
    const r=await io.readProof(id);
    check(r.anchor?.seal===lineage.seal);
    await matchBound(doc,lock.prior,r);
    lock.clear(lock.prior);
   });
  }
  const review=d?.aiReview;
  check(d?.updatedBy!=='automation'||review,'自動首稿缺少任務來源，請先核對。');
  if(review)check(/^[0-9a-f]{32}$/.test(review.jobId)&&review.pdfOnly===false);
  if(a)check(['date','time','type','doctorId','doctorName'].every(k=>a[k]===m[k]));
  check(alive()&&allow(id));
  if(display)await display({meetingId:id,documents:{[path('minutesApproved',id)]:a}});
  check(alive()&&allow(id));
  if(display&&!recheck)rememberApproval(scope?.proof,stamp);
  return {m,lineage,revision:d?.revision??0,version:a?.version??0,review,roster,planned,approvedContent:a?.content,
   content:d?normalize(d.content):blank(m),original:d?.content};
 }
 async function save(view,body,approve,adopted=null,origin=null){
  const id=view.m.id,doc=path('minutesDrafts',id);
  check(allow(id)&&typeof approve==='boolean');
  const rows=decodeAttendance(body.attendees);check(Array.isArray(rows));
  if(approve)check(rows.every(r=>!/["\\\x00-\x1f]/.test(r.n+r.r)),'請先核對出席姓名與職類的特殊字元。');
  check(rows.every(r=>r.e===view.planned.includes(r.n)),'預期出席名單和排程不符。');
  check(encodeAttendance(rows,approve,view.roster)===body.attendees);
  if(approve){
   check(realTopic(body.topic));
   check(JSON.stringify(clean(normalize(body)))!==JSON.stringify(clean(view.approvedContent)),'本場已核定相同內容。');
  }
  const jobId=view.lineage?.jobId||adopted;
  if(jobId)check(typeof io.provenance==='function'&&typeof io.boundTransaction==='function'&&
    (!adopted||jobId===adopted)&&/^[a-f0-9]{32}$/.test(jobId));
  const base=view.lineage||origin;
  if(jobId)check(base?.meetingId===id&&base.jobId===jobId&&seal(base.seal)&&base.version===view.version&&base.revision===view.revision);
  const binding=jobId?await link(id,jobId,base.seal,view.revision+1,view.version+Number(approve)):null;
  const transact=(received,run)=>{
   const input=takeApproval(view,approve,adopted,origin);
   return jobId?io.boundTransaction(id,jobId,base,run,received,input):io.transaction(run,received,input);
  };
  const resultSaved=await change(doc,(remember,received)=>transact(received,async tx=>{
   const staged=[];
   const keys={draft:doc,approved:path('minutesApproved',id),meeting:path('meetings',id),months:'settings/meetingMonths',
    chief:'settings/chiefPermissions',materials:path('presentationFlags',id),version:v=>path('minutesApproved',id)+'/versions/'+v};
   const proxy={get:async key=>{
    const snap=await tx.get(key);
    if(key===doc){
     check(JSON.stringify(clean(snap.data()?.aiReview))===JSON.stringify(clean(view.review)),'任務來源已變更。');
     check(JSON.stringify(clean(snap.data()?.content))===JSON.stringify(clean(view.original)),'草稿內容已變更。');
    }
    if(key===keys.approved)check(JSON.stringify(clean(snap.data()?.content))===JSON.stringify(clean(view.approvedContent)));
    return snap;
   },set:(k,v)=>staged.push([k,v])};
   const result=await commitMinutes(proxy,{paths:keys,actor:u,uid:u.loginUid,unchanged:()=>alive()&&allow(id),now:io.now,opened:view.m,
    approve,review:view.review,expectedRevision:view.revision,expectedApproved:view.version,content:body,roster:view.roster});
   check(staged.length===(approve?3:1));
   await remember(staged,result.record?.version??0);
   check(alive());for(const [key,v] of staged)tx.set(key,v);
   return result;
  }),!jobId&&typeof io.provenance==='function',binding);
  return resultSaved;
 }
 return {alive,allow,open,save,reconcile,clearApproval};
}
