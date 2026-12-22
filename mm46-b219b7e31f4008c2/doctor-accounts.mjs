// Canonical profile = existing users document ID. Never derive a person from their name.
import {nextRevision} from './revision.mjs';
import {accountReadiness} from './account-readiness.mjs';
import {identity} from './access.mjs';
import {SHARED_EMAIL} from './recordings-model.mjs';
export const assigned=x=>typeof x==='string'&&/^[A-H]$/.test(x);
export const key=m=>'invite:'+m;
export function email(raw){
 const m=String(raw??'').trim().toLowerCase();
 if(m.length>254||!/^[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(m)||m.includes('..')||m.startsWith('.')||m.includes('.@'))
   throw Error('請填寫有效的 Google 登入信箱');
 return m;
}
const own=(id,u)=>!!u&&u.role==='doctor'&&u.email!==SHARED_EMAIL&&id===key(u.email)&&
  (u.doctorId===''||assigned(u.doctorId));
export async function resolveLogin(token,uid,read){
 if(!token?.verified||token.provider!=='google.com'||!uid)return null;
 const m=email(token.email),account=await read('users',uid);
 if(account&&(account.enabled!==true||account.email!==m))return null;
 const admin=account?.role==='admin';
 let id=admin?uid:key(m),u=admin?account:await read('users',id),secondary=false;
 if(!u){
   if(account||m===SHARED_EMAIL)return null;
   const link=await read('loginLinks',m);
   if(link?.enabled!==true||typeof link.primaryId!=='string'||!link.primaryId.startsWith('invite:')||link.primaryId.includes('/'))return null;
   id=link.primaryId;u=await read('users',id);secondary=true;
   if(!own(id,u)||u.email===m)return null;
 }
 if(!u||!u.email||(!admin&&id!==key(u.email)))return null;
 if(m===SHARED_EMAIL&&(u.role!=='shared'||secondary||admin||u.email!==m||u.doctorId!==''))return null;
 const profile=identity(token,account,admin?null:u);
 if(!profile)return null;
 return Object.freeze({...profile,name:u.name||'已登入',loginUid:uid,personId:id,secondary,
   preferenceId:assigned(profile.doctorId)?id:null});
}
export function groups(data){
 const rows=[];
 for(const [ref,u] of Object.entries(data)){
   if(!ref.startsWith('users/'))continue;
   const id=ref.slice(6);
   if(!own(id,u))continue;
   const m=data['doctorLinks/'+id]?.secondary,link=m?data['loginLinks/'+m]:null;
   if(m&&(!link||link.primaryId!==id||data['users/'+key(m)]))throw Error('信箱關聯不一致，請先核對帳號');
   rows.push({id,name:u.name,email:u.email,doctorId:u.doctorId,enabled:u.enabled===true,
       eligible:u.enabled===true&&(assigned(u.doctorId)||u.unassignedApproved===true),
       secondary:m||'',secondOn:link?.enabled===true});
 }
 return rows.sort((a,b)=>(a.doctorId||'Z').localeCompare(b.doctorId||'Z')||a.email.localeCompare(b.email));
}
export function shareTargets(data,id){
 const r=groups(data).find(x=>x.id===id);
 if(!r?.eligible||!assigned(r.doctorId))return [];
 return [...new Set([r.email,...(r.secondOn?[r.secondary]:[])])];
}
function ensure(m,policy){
 if(policy?.ready!==true||!Array.isArray(policy.reserved)||!policy.reserved.includes(SHARED_EMAIL))throw Error('尚未確認保留信箱清單，無法儲存');
 if(m===SHARED_EMAIL||policy.reserved.includes(m))throw Error('此信箱另有用途，不能綁定');
}
const same=(a,b)=>['name','email','role','enabled','doctorId','unassignedApproved','mmEditSeq'].every(k=>a?.[k]===b?.[k]);
// Read all documents through the transaction before scheduling any change.
// The returned plan is applied atomically by the injected adapter.
export async function plan(action,view,read){
 const {op,id,enabled}=action;
 const guard=await read('accountPolicy/guard');
 const policyView=accountReadiness({...view,'accountPolicy/guard':guard});
 if(!policyView.accountChangesReady)throw Error('帳號政策或信箱對應尚未確認，目前僅可查閱');
 const vacant=async raw=>{
   const m=email(raw);
   ensure(m,guard);
   if(Object.entries(view).some(([path,v])=>path.startsWith('users/')&&String(v.email||'').trim().toLowerCase()===m)
      ||await read('users/'+key(m))||await read('loginLinks/'+m))throw Error('信箱已登記或已停用，請核對原帳號');
   return m;
 };
 if(op==='pending'){
   const name=typeof action.name==='string'?action.name.trim():'',m=await vacant(action.email);
   if(!name||name.length>80||/[\x00-\x1f\x7f]/u.test(name))throw Error('請檢查姓名。');
   if(await read('doctorLinks/'+key(m)))throw Error('此地址有舊關聯，請先核對。');
   return [{path:'users/'+key(m),set:{name,email:m,mmEditSeq:1,role:'doctor',enabled:false,doctorId:''},stamp:true}];
 }
 if(op==='create'){
   const name=String(action.name||'').trim(),m=await vacant(action.email);
   if(!name||name.length>80)throw Error('請填寫醫師姓名');
   return [{path:'users/'+key(m),set:{name,email:m,mmEditSeq:1,role:'doctor',enabled:true,doctorId:'',unassignedApproved:true},stamp:true}];
 }
 if(typeof id!=='string'||id.includes('/')||!id.startsWith('invite:'))throw Error('請選擇原醫師');
 const path='users/'+id,slot='doctorLinks/'+id,u=await read(path);
 if(!own(id,u)||!same(u,view[path]))throw Error('醫師帳號已更動，請重新載入');
 ensure(email(u.email),guard);
 const binding=await read(slot);
 if(binding?.secondary!==view[slot]?.secondary)throw Error('第二信箱已更動，請重新載入');
 if(op==='doctor'&&typeof enabled==='boolean'){
   // The confirmation refers to the exact login set visible in this tab.
   // Read its current state inside this transaction, even when the slot is unchanged.
   if(enabled&&binding){
     const m=email(binding.secondary),target='loginLinks/'+m,link=await read(target);
     if(m!==binding.secondary||m===u.email||link?.primaryId!==id||view[target]?.primaryId!==id||
        typeof link.enabled!=='boolean'||link.enabled!==view[target].enabled)
       throw Error('第二信箱狀態已變更，請重新載入後再確認啟用範圍');
     if(link.enabled){
       ensure(m,guard);
       if(await read('users/'+key(m)))throw Error('第二信箱已另有帳號，請先核對');
     }
   }
   const update={enabled,mmEditSeq:nextRevision(u)};
   const out=[{path,update,stamp:true}];
   if(!u.doctorId)update.unassignedApproved=true;
   else {
    const directory='directory/'+u.doctorId,entry=await read(directory);
    if(entry&&(entry.refId!==id||entry.doctorId!==u.doctorId))throw Error('代號與原醫師不符，請先核對');
    if(Object.entries(view).some(([k,r])=>k.startsWith('users/')&&k!==path&&r.doctorId===u.doctorId))
      throw Error('代號重複，請先核對');
    if(entry)out.push({path:directory,update:{enabled}});
    else if(enabled)out.push({path:directory,set:{enabled:true,name:u.name,doctorId:u.doctorId,refId:id}});
   }
   return out;
 }
 if(!u.enabled||(!u.doctorId&&!u.unassignedApproved))throw Error('請先啟用醫師');
 if(op==='link'&&!binding){
   const m=await vacant(action.email);
   return [{path:slot,set:{secondary:m}},{path:'loginLinks/'+m,set:{primaryId:id,enabled:true}}];
 }
 if(op==='secondary'&&binding&&typeof enabled==='boolean'){
   const m=email(binding.secondary),target='loginLinks/'+m,link=await read(target);
   if(link?.primaryId!==id||link.enabled!==view[target]?.enabled)throw Error('第二信箱已更動，請重新載入');
   if(enabled)ensure(m,guard);
   return [{path:target,update:{enabled}}];
 }
 throw Error('請重新載入後再操作');
}
