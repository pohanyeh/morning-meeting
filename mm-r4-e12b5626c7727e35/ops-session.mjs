import {initializeApp} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import {getAuth,onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {getFirestore,doc,onSnapshot} from '../mm46-b219b7e31f4008c2/readonly.mjs';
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
 const p=document.createElement('p');p.textContent=reason;
 const a=document.createElement('a');a.href='./index.html';a.textContent='返回晨會表';
 const retry=document.createElement('button');retry.type='button';retry.textContent='重新載入此頁';
 retry.onclick=()=>window.location.reload();
 box.append(h,p,retry,a);document.body.replaceChildren(box);window.dispatchEvent(new Event('session-stopped'));
 for(const off of subscriptions.splice(0)){try{off()}catch{/* Continue detaching the remaining listeners. */}}
}
function listen(ref){
 return checked((resolve,reject)=>{
  let initial=false,first;
  const fail=()=>{stop();reject(Error('STOP unconfirmed access'))};
  subscriptions.push(onSnapshot(ref,{includeMetadataChanges:true},s=>{
   if(!valid||(!initial&&s.metadata.fromCache))return;
   if(s.metadata.fromCache||s.metadata.hasPendingWrites)return fail();
   const data=s.data(),signature=JSON.stringify(data);
   if(initial){if(first!==signature)fail();return}
   initial=true;first=signature;resolve(data);
  },fail));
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
  subscriptions.push(onAuthStateChanged(auth,u=>{if(seen){stop();return}seen=true;resolve(u)},()=>stop()));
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
