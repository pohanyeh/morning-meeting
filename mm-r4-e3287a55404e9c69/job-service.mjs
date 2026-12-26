import {pendingReads} from '../r4-one-604a7ff11148ab13/foreground.mjs';
import {requestTask} from '../r4-one-604a7ff11148ab13/task-boundary.mjs';
import {newJobId} from '../r4-one-604a7ff11148ab13/background-model.mjs?v=51206';

const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
function summary(row){
 if(!row||!validId(row.id)||typeof row.meetingId!=='string'||!['docs','ai'].includes(row.kind)||
   typeof row.mayCancel!=='boolean'||typeof row.revoked!=='boolean'||!Number.isSafeInteger(row.createdMs)||
   !Number.isSafeInteger(row.updatedMs))throw Error('任務狀態需要重新確認');
 const time=ms=>({toDate:()=>new Date(ms),toMillis:()=>ms});
 return {...row,createdAt:time(row.createdMs),updatedAt:time(row.updatedMs)};
}
export function createJobService(session,binding,send,projectId){
 if(typeof send!=='function'||typeof binding!=='function'||typeof projectId!=='string'||!projectId.trim())throw Error('未接通人工受理');
 const {db,auth,actor}=session,user=auth?.currentUser;
 const check=()=>{
   if(!user||!actor||actor.enabled!==true||actor.secondary!==false||session.valid!==true||session.db!==db||session.actor!==actor||session.auth!==auth||
      auth.currentUser!==user||actor.loginUid!==user.uid||actor.email!==user.email?.toLowerCase()||actor.unassigned||
      db?.app?.options?.projectId!==projectId)throw Error('登入已變更或服務未接通');
 };
 check();
 const attempted=new Set();
 async function call(body,token,valid=null){
  check();const t=token||await user.getIdToken();check();
  if(!t)throw Error('無法確認登入');
  if(valid&&!valid())throw Error('已停止舊查詢');
  const r=await send(body,t);check();
  if(r.status===409)throw Object.assign(Error('已有任務、版本變更或結果待查，請先更新進度'),{status:r.status});
  if(r.status===403)throw Object.assign(Error('登入、權限或來源版本已變更，請重新核對'),{status:r.status});
  if(r.status!==(body.command==='start'?201:200))throw Error('結果未確認，請先查詢任務');
  const v=await r.json();check();return v;
 }
 async function start(args,confirmation=null,valid=null,consent=null){
   check();
   if(consent?.permission!==true||consent.deidentified!==true||consent.manual!==true||
       consent.maxCostMicros!==session.maxCostMicros||!Number.isSafeInteger(consent.maxCostMicros))
     throw Error('尚未確認操作權、去識別及本場費用上限');
   consent=structuredClone(consent);
   const q=structuredClone(args),mid=q?.meetingId;
   if(!q||Object.keys(q).sort().join(',')!=='attachments,confirmDeidentified,files,kind,meetingId'||
      q.kind!=='ai'||q.confirmDeidentified!==true||!Array.isArray(q.attachments)||q.attachments.length>10||
      !Array.isArray(q.files)||typeof mid!=='string'||confirmation!==null||typeof valid!=='function'||
      !valid()||document.hidden||attempted.has(mid))throw Error('請先核對原任務');
   attempted.add(mid);
   reads.forget(mid);
   return requestTask(session,db,auth,q,binding,async(json,token)=>{
     const request=JSON.parse(json);
     if(request.kind!=='ai'||request.binding?.fallback!==''||document.hidden||!valid())throw Error('請先核對本場設定');
     const data=await call({command:'start',key:newJobId(),request,consent,confirmation:null},token,()=>!document.hidden&&valid());
     reads.forget(mid);
     return {status:201,json:async()=>data};
   });
 }
 async function single(command,id){
   if(!validId(id))throw Error('無效任務');
   const row=summary(await call({command,id}));
   if(row.id!==id)throw Error('無法確認任務異動');
   return row;
 }
 const reads=pendingReads();
 async function list(meetingId){scope(meetingId);
  check();
  if(globalThis.document?.hidden)throw Error('回到畫面後請更新進度');
  return reads.read(meetingId,async live=>{
   const valid=()=>live()&&!globalThis.document?.hidden;
   const hide=()=>{if(globalThis.document?.hidden&&live())reads.forget(meetingId)};
   globalThis.document?.addEventListener('visibilitychange',hide);
   let data;
   try{
    data=await call({command:'list',meetingId},undefined,valid);
    if(!valid())throw Error('進度已變更，請再更新');
   }finally{globalThis.document?.removeEventListener('visibilitychange',hide)}

   if(!Array.isArray(data.jobs))throw Error('無法確認進度');
   const rows=data.jobs.map(summary);
   if(rows.some(r=>'draft' in r))throw Error('收到非預期的清單內容，請重新確認');
   if(meetingId!==null&&rows.some(j=>j.meetingId!==meetingId))throw Error('場次已變更');
   return rows;
  });
 }
 const scope=mid=>{
   if(typeof mid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(mid))throw Error('請選擇單一場次');
   return mid;
 };
 return Object.freeze({start,
   async sources(meetingId){scope(meetingId);
    if(document.hidden)throw Error('請在前景選擇錄影');
    const v=await call({command:'sources',meetingId});
    if(document.hidden||v.meetingId!==meetingId||!Array.isArray(v.rows))throw Error('請重新核對錄影');
    return v;
   },
   async audit(meetingId){scope(meetingId);
    check();
    const visible=()=>!document.hidden;
    const r=await call({command:'audit',meetingId},undefined,visible);
    check();
    if(!visible()||r.meetingId!==meetingId||r.readOnly!==true||
       !['reservation','admission','queue','claim','generation','result','diverged','recorded'].includes(r.phase))
     throw Error('帳本尚待確認');
    return r.phase;
   },
   async lookup(meetingId){scope(meetingId);
    check();
    if(document.hidden)throw Error('回到畫面後再查詢');
    const result=await call({command:'lookup',meetingId});
    check();
    if(document.hidden||result.meetingId!==meetingId)throw Error('請重新核對場次');
    return result;
   },
   list,status:id=>single('status',id)});
}

// Resolve only an explicitly opened result and recheck the view after the server returns.
export async function openDraft(item,read,valid){
 if(!valid())return null;
 if(item.kind!=='ai'||item.status!=='completed'||item.revoked||item.hasDraft!==true)throw Error('此版本目前無法開啟');
 const row=await read(item.id);
 if(!valid())return null;
 if(row.id!==item.id||row.meetingId!==item.meetingId||row.kind!=='ai'||row.status!=='completed'||row.revoked||
     !['administrative','academic'].includes(row.promptCategory)||!row.draft||row.hasDraft!==true||
     row.updatedMs!==item.updatedMs)throw Error('內容或權限有變動，請更新進度');
 return row;
}
