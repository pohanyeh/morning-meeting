import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,onSnapshot,getDocFromServer} from '../mm46-b219b7e31f4008c2/readonly.mjs';
import {firebaseConfig} from '../mm46-b219b7e31f4008c2/firebase-config.js';
import {resolveLogin} from '../mm46-b219b7e31f4008c2/doctor-accounts.mjs';
import {chiefTypes,decisions} from '../mm46-b219b7e31f4008c2/access.mjs';
import {monitor} from '../mm46-b219b7e31f4008c2/monitor.mjs';
import {scheduleBytes} from '../mm46-b219b7e31f4008c2/source.mjs';
export const app=initializeApp(firebaseConfig),db=getFirestore(app),auth=getAuth(app);
export let actor=null,policy,months=[],view=null,valid=true;
// Display only. Do not add doctorId/preferenceId to actor or change permits/can.
let navDoctor='';
export function navigationUser(){
 if(!valid||!actor||auth.currentUser?.uid!==actor.loginUid)return null;
 return navDoctor?Object.freeze({...actor,doctorId:navDoctor}):actor;
}
const subscriptions=[];
const pending=new Set();
function checked(start){
 if(!valid)return Promise.reject(Error('STOP invalidated'));
 return new Promise((resolve,reject)=>{
   const cancel=()=>reject(Error('STOP invalidated'));
   pending.add(cancel);
   const done=value=>{pending.delete(cancel);if(valid)resolve(value);else cancel()};
   const fail=e=>{pending.delete(cancel);reject(e)};
   try{start(done,fail)}catch(e){fail(e)}
 });
}
export const permits=(key,u=actor)=>key==='calendar'||!!u&&(u.unassigned?key==='minutes':(
 (key==='staff'&&(u.preferenceId||u.unassigned))||
 key==='minutes'||key==='recordings'||(['admin','automation'].includes(key)&&u.admin===true)));
export function currentRows(){
 if(!valid||!view)throw Error('STOP invalidated');
 return Array.from(view.live,([id,row])=>({...row,id}));
}
export const can=(meeting,existing=false,record=null)=>decisions(valid?actor:null,meeting,policy,months,existing,record);
export function stop(reason='權限或資料已變更，請重新載入。'){
 if(!valid)return;delete document.body.dataset.ready;valid=false;navDoctor='';actor=null;view=null;
 for(const cancel of pending)cancel();
 pending.clear();
 
 const box=document.createElement('section');box.id='accessStop';box.setAttribute('role','alert');
 const h=document.createElement('h2');h.textContent='已停止載入';
 const p=document.createElement('p');p.textContent=managed?status(reason):reason;
 const a=document.createElement('a');a.href='./index.html';a.textContent='返回晨會表';
 const retry=document.createElement('button');retry.type='button';retry.textContent='重新載入此頁';
 retry.onclick=()=>window.location.reload();
 box.append(h,p,retry,a);document.body.replaceChildren(box);unmask();watched.clear();reviewer=null;primary=null;window.dispatchEvent(new Event('session-stopped'));
 for(const off of subscriptions.splice(0)){try{off()}catch{/* Continue detaching the remaining listeners. */}}
}
export let suspended=false;
let primary=null,managed=false,reviewer=null,generation=0,curtain=null,deadline;
export {generation as pauseEpoch};
const watched=new Map(),reconnecting=new Set();
export function recovery(hook){reviewer=hook}
const signature=value=>JSON.stringify(value,(_,v)=>v&&Object.getPrototypeOf(v)===Object.prototype?
 Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const state=()=>reviewer?.state?.()||'idle';
function status(code){
 const when=new Date().toLocaleTimeString('zh-TW',{hour12:false});
 const receipt={confirmed:'上次儲存已核對',unknown:'原儲存待查帳，請勿重送',pending:'正在核對原儲存，請勿重送',idle:'未送出新操作'};
 return when+' · '+code+' · '+(receipt[state()]||'原狀態待確認');
}
function unmask(){
 clearTimeout(deadline);generation++;
 if(curtain){curtain.remove();curtain=null;document.body.inert=false;document.body.hidden=false;document.body.style.removeProperty('display')}
 suspended=false;
}
function suspend(code){
 if(!valid)return;
 if(!managed||!actor||!primary||auth.currentUser!==primary||!reviewer)return stop('無法核對登入，請重新載入。');
 if(suspended)return;
 suspended=true;
 const epoch=++generation,scope=reviewer.scope(),owner=actor;
 document.body.inert=true;document.body.hidden=true;document.body.style.setProperty('display','none','important');
 curtain=document.createElement('section');curtain.setAttribute('role','alert');
 curtain.textContent=status(code)+'。正在重新核對身分與版本，原輸入暫時保留。';
 document.documentElement.append(curtain);
 const current=()=>valid&&suspended&&generation===epoch;
 const match=()=>current()&&primary===auth.currentUser&&actor===owner&&reviewer.scope()===scope;
 deadline=setTimeout(()=>{if(current())stop('連線核對逾時。請重新登入原場，先查原儲存。')},15000);
 (async()=>{
  for(const delay of [180,700,1700]){
   await new Promise(r=>setTimeout(r,delay));
   if(!current())return;
   if(!match())return stop('登入或場次已變更。');
   try{
    const token=await primary.getIdTokenResult();
    if(!current())return;
    if(!match()||!primary.email||primary.uid!==actor.loginUid||primary.email.toLowerCase()!==actor.email?.toLowerCase()||
       token.claims.email_verified!==true||token.claims.email?.toLowerCase()!==primary.email.toLowerCase()||
       token.signInProvider!=='google.com')return stop('登入核對不符。');
    const controls=[...watched];
    const all=await Promise.all(controls.map(([ref])=>getDocFromServer(ref)));
    if(!current())return;
    if(!match()||controls.length!==watched.size||!all.length)return stop('核對範圍已變更。');
    if(all.some(q=>q.metadata.fromCache!==false||q.metadata.hasPendingWrites!==false))continue;
    if(all.some((q,i)=>q.ref.path!==controls[i][0].path||signature(q.data())!==controls[i][1]))return stop('帳號或權限設定已變更。');
    if(reconnecting.size||state()==='pending')continue;
    const ready=await reviewer.verify();
    if(!current())return;
    if(!match())return stop('登入或選取場次已變更。');
    if(!reconnecting.size&&ready===true&&!['pending','unknown'].includes(state())){
     unmask();
     window.dispatchEvent(new Event('session-reconfirmed'));
     return;
    }
   }catch(e){
    if(!current())return;
    if(['permission-denied','unauthenticated'].includes(e?.code))return stop('原授權已失效。');
   }
  }
  if(current())stop('原身分、存稿或版本無法核對。請重新登入後查詢原場，請勿重送。');
 })();
}
function listen(ref){
 return checked((resolve,reject)=>{
  let initial=false,first,attempts=0;
  const fail=reason=>{stop(reason);reject(Error('STOP unconfirmed access'))};
  function subscribe(){
   if(!valid)return;
   subscriptions.push(onSnapshot(ref,{includeMetadataChanges:true},s=>{
    if(!valid||(!initial&&s.metadata.fromCache))return;
    if(s.metadata.fromCache||s.metadata.hasPendingWrites){
     if(initial&&managed&&reviewer)return suspend('連線狀態待確認');
     return fail('無法核對最新權限。');
    }
    const data=s.data(),sig=signature(data);
    if(initial){reconnecting.delete(ref);if(first!==sig)fail('權限或設定已變更。');return}
    initial=true;first=sig;watched.set(ref,sig);resolve(data);
   },e=>{
    if(!initial||!managed||!reviewer||!['unavailable','deadline-exceeded','network-request-failed'].includes(e?.code)||++attempts>2)
      return fail('權限監聽中止。');
    reconnecting.add(ref);suspend('權限監聽暫時中斷');subscribe();
   }));
  }
  subscribe();
 });
}
function watchSchedule(){
 return checked((resolve,reject)=>{
  const fail=()=>{stop('排程或顯示設定無法持續核對，請重新載入。');reject(Error('STOP schedule'))};
  let received=false;
  subscriptions.push(monitor(db,scheduleBytes,v=>{
   if(!valid)return;
   if(!received){received=true;resolve(v)}else fail();
  },fail));
 });
}
export async function authorize(page){
 const timer=setTimeout(()=>stop('登入狀態未能及時確認，請重新載入頁面。'),15000);
 try{await authorizeOnce(page)}
 catch(e){stop('無法確認登入狀態，請重新載入頁面。');throw e}
 finally{clearTimeout(timer)}
}
async function authorizeOnce(page){
 const session=await checked(resolve=>{
  let seen=false;
  subscriptions.push(onAuthStateChanged(auth,u=>{if(seen){
   if(u&&u===primary&&u.uid===actor?.loginUid&&u.email?.toLowerCase()===actor?.email?.toLowerCase()&&managed){
    if(reviewer)suspend('重新核對同一登入');
    return;
   }
   stop(u?'登入身分已變更。':'已登出。');return
  }
  seen=true;primary=u;managed=page==='minutes';resolve(u)},()=>stop()));
 });
 if(!session){if(page!=='calendar')stop('此頁需要已授權的登入身分。');return}
 const token=await checked((ok,fail)=>session.getIdTokenResult().then(ok,fail));
 const t={email:session.email,verified:token.claims.email_verified===true,provider:token.signInProvider};
 if(token.claims.email?.toLowerCase()!==t.email?.toLowerCase()||!t.verified||t.provider!=='google.com'||!t.email)throw Error('identity');
 let rosterKey='';
 const u=await resolveLogin(t,session.uid,async(collection,id)=>{
   const record=await listen(doc(db,collection,id));
   if(collection==='users'&&id===session.uid&&record?.role==='admin'&&record.enabled===true&&
       typeof record.doctorId==='string'&&/^[A-H]$/.test(record.doctorId))rosterKey=record.doctorId;
   return record;
 });
 if(!valid||!u||!permits(page,u)||auth.currentUser?.uid!==session.uid){stop('此帳號無法使用這個頁面。');return}
 actor=u;
 navDoctor=u.role==='admin'&&u.admin===true&&u.secondary===false&&!u.unassigned&&
    u.personId===session.uid&&u.loginUid===session.uid?rosterKey:'';
 if(u.unassigned){
   if(page!=='calendar'){const snap=await watchSchedule();if(valid)view=snap}
   return;
 }
 const [chief,window,snapshot]=await Promise.all([listen(doc(db,'settings','chiefPermissions')),listen(doc(db,'settings','meetingMonths')),page==='calendar'?null:watchSchedule()]);
 if(!valid||auth.currentUser!==session||actor!==u)throw Error('access');
 if(chief!==undefined&&(!Array.isArray(chief?.allowedTypes)||chiefTypes(chief).length!==chief.allowedTypes.length))throw Error('policy');
 policy=chief;months=window===undefined?['2026-12']:window?.openMonths;
 if(!Array.isArray(months)||months.some(m=>typeof m!=='string'||!/^20\d\d-(0[1-9]|1[0-2])$/.test(m)))throw Error('months');
 if(page!=='calendar')view=snapshot;
}
window.addEventListener('pagehide',()=>stop('頁面已關閉。'),{once:true});
