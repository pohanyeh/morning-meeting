import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
export async function reports(auth,guard){
 const u=auth.currentUser;
 const ensure=()=>{if(!u||auth.currentUser!==u||!guard()||new URL('.',location.href).href!==profile.site||!/^https:\/\/[a-z0-9.-]+\.run\.app$/.test(profile.gateway))throw Error('登入或頁面已變更')};
 async function call(data){
  ensure();const token=await u.getIdToken();ensure();
  const r=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(data)});
  if(r.status!==200)throw Error('申報資料未確認');const j=await r.json();ensure();return j;
 }
 const state=await call({command:'record-list',reportPanel:'load'});
 if(!state.policy||!state.fields||!state.prior)throw Error('無法核對申報設定');
 let waiting;
 state.save=async(reportPanel,body)=>{
  if(waiting)throw Error('請重新讀取上次結果，不要重送');
  waiting={reportPanel,body,nonce:crypto.randomUUID().replaceAll('-','')};
  let j;
  try{j=await call({...waiting,command:'record-save'})}
  catch{j=await call({...waiting,command:'record-check'})}
  if(j.nonce!==waiting.nonce||!j.confirmed)throw Error('申報異動待查，請勿重送');
  waiting=null;
  const latest=await call({command:'record-list',reportPanel:'load'});
  Object.assign(state,latest);
 };
 return state;
}
