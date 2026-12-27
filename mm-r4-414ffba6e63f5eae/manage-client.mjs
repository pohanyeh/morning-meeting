import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
import {mountOverview,taipeiMonth} from './ai-overview.mjs';
import {jobStatuses} from '../mm-r4-e3287a55404e9c69/admin-jobs.mjs';
export function management(auth,alive,root,name){
 let cache=null,uid=null,seq=0,waiting=null,busy=false;
 const check=user=>{
  if(!alive()||!user||user!==auth.currentUser||profile.site+location.pathname.split('/').pop()!==location.href||
     !['automation.html','admin.html'].includes(location.pathname.split('/').pop())||
     !/^https:\/\/[a-z0-9.-]+\.run\.app$/.test(profile.gateway))throw Error('請重新核對管理員登入');
 };
 async function call(body){
  const user=auth.currentUser,n=seq;check(user);
  const token=await user.getIdToken();check(user);
  if(n!==seq)throw Error('頁面已更新');
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),35000);
  try{
   const r=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:abort.signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
   check(user);
   if(n!==seq||!r.ok||r.redirected||!r.headers.get('Content-Type')?.startsWith('application/json')){
    const e=Error(r.status===409?'版本或任務狀態已變，請重新讀取。':'權限或設定待核對。');e.refused=[400,403,409].includes(r.status);throw e;
   }
   const v=await r.json();check(user);if(n!==seq)throw Error('登入狀態已更新');return v;
  }finally{clearTimeout(timer)}
 }
 const read=adminPanel=>call({command:'record-list',adminPanel});
 const status=document.createElement('p');status.setAttribute('role','status');const retry=document.createElement('button');retry.type='button';retry.textContent='只核對原設定結果';retry.hidden=true;
 async function verify(){
  if(!waiting||uid!==auth.currentUser?.uid)throw Error('請核對原帳號。');
  const b=waiting,a=await call({...b,command:'record-check'});
  if(b!==waiting||!a.confirmed||b.nonce!==a.nonce)throw Error('結果尚待核對。');
  waiting=null;retry.hidden=true;cache=null;status.textContent='設定已回讀，無須重送。';
 }
 retry.onclick=async()=>{if(busy)return;busy=true;try{await verify();location.reload()}catch{status.textContent='查帳結果尚不明確，未重送。'}finally{busy=false}};
 async function write(adminPanel){
  check(auth.currentUser);
  if(busy||waiting)throw Error('請先查核原設定結果。');
  busy=true;uid=auth.currentUser.uid;
  const b={adminPanel,nonce:crypto.randomUUID().replaceAll('-',''),command:'record-save'};
  waiting=b;status.textContent='儲存中…';
  try{
   try{await call(b)}catch(e){if(e.refused&&waiting===b)waiting=null;throw e}
   await verify();
  }catch(e){
   if(waiting===b){retry.hidden=false;status.textContent='儲存狀態待核對，請勿重送。';throw Error(status.textContent)}
   status.textContent=e.message;throw e;
  }finally{busy=false}
 }
 function snapshot(){
  check(auth.currentUser);
  if(!cache)cache=read({op:'overview',month:taipeiMonth()}).catch(e=>{cache=null;throw e});
  return cache;
 }
 const ui=mountOverview(root,{
  allowed:alive,displayName:name,labels:jobStatuses,
  recent:async()=>(await snapshot()).jobs.slice(0,5),
  read:async(collection,id)=>{
   const data=await snapshot();
   if(collection==='autoFirstBudget')return data.ledger;
   if(id==='aiPolicy')return data.settings.model.data;
   if(id==='automation')return data.settings.automation.data;
   return {enabled:false};
  }
 });
 root.append(status,retry);
 root.querySelector('button').addEventListener('click',()=>{cache=null},true);
 return {read,write,snapshot,async refresh(){cache=null;await ui.refresh();return snapshot()},reset(){cache=null;waiting=null;uid=null;retry.hidden=true;status.textContent='';seq++;ui.reset()}};
}
