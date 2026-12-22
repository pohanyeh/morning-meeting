// Input is the complete, admin-only account snapshot, never a public user list.
// Decisions here cannot enable a login or write the policy document.
import {SHARED_EMAIL} from './recordings-model.mjs';
const normal=m=>typeof m==='string'?m.trim().toLowerCase():'';
const valid=m=>typeof m==='string'&&normal(m)===m&&m.length<=254&&/^[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9-]+$/.test(m)&&!m.includes('..')&&!m.startsWith('.')&&!m.includes('.@');
const entries=(data,prefix)=>Object.entries(data).filter(([k])=>k.startsWith(prefix+'/')).map(([k,v])=>[k.slice(prefix.length+1),v]);
const invite=m=>'invite:'+m;
export function ownerStatus(data){
 const people=entries(data,'users').filter(([id,u])=>normal(u?.email)===SHARED_EMAIL||id===invite(SHARED_EMAIL)||u?.role==='shared');
 if(people.length!==1)return people.length?'CONFLICT':'MISSING';
 const [[id,u]]=people;
 if(id!==invite(SHARED_EMAIL)||u?.email!==SHARED_EMAIL||u.doctorId!==''||typeof u.enabled!=='boolean'
   ||data['doctorLinks/'+id]||data['loginLinks/'+SHARED_EMAIL])return 'CONFLICT';
 if(u.role==='shared')return u.enabled?'EXPLICIT_SHARED':'DISABLED';
 if(u.role==='doctor'&&!u.enabled)return 'LEGACY_DISABLED';
 return 'CONFLICT';
}
export function accountReadiness(data){
 const owner=ownerStatus(data),required=new Set([SHARED_EMAIL]),issues=new Set(),mails=new Set(),codes=new Set();
 let activeAdmin=false;
 const users=entries(data,'users');
 if(['CONFLICT','MISSING'].includes(owner))issues.add('OWNER_REVIEW');
 for(const [id,u] of users){
   const m=u?.email,isInvite=id.startsWith('invite:');
   if(!valid(m)||!id||id.includes('/')||(isInvite&&id!==invite(m))||typeof u?.enabled!=='boolean'||
       !['doctor','chief','admin','shared'].includes(u.role)){issues.add('PROFILE_REVIEW');continue}
   if(mails.has(m))issues.add('DUPLICATE_ADDRESS');
   mails.add(m);
   if(!isInvite||u.role==='admin'||u.role==='shared')required.add(m);
   if(u.role==='admin'){
     if(isInvite||m===SHARED_EMAIL)issues.add('ADMIN_REVIEW');
     else if(u.enabled)activeAdmin=true;
   }
   if(u.doctorId){
     if(typeof u.doctorId!=='string'||!/^[A-H]$/.test(u.doctorId)||codes.has(u.doctorId))issues.add('CODE_REVIEW');
     codes.add(u.doctorId);
   }else if(u.doctorId!==''&&isInvite||u.role==='chief')issues.add('CODE_REVIEW');
 }
 if(!activeAdmin)issues.add('ADMIN_REVIEW');
 const guard=data['accountPolicy/guard'],list=guard?.reserved;
 const shape=guard?.ready===true&&Array.isArray(list)&&list.every(valid)&&new Set(list).size===list.length;
 if(!shape)issues.add('POLICY_UNCONFIRMED');
 const reserved=new Set(shape?list:[]);
 if([...required].some(m=>!reserved.has(m)))issues.add('RESERVED_MISSING');
 for(const [id,u] of users){
   if(id.startsWith('invite:')&&u?.role==='doctor'&&u.email!==SHARED_EMAIL&&reserved.has(u.email))issues.add('RESERVED_CONFLICT');
 }
 const links=entries(data,'loginLinks'),slots=entries(data,'doctorLinks');
 for(const [m,l] of links){
   const id=l?.primaryId,u=data['users/'+id];
   if(!valid(m)||mails.has(m)||required.has(m)||reserved.has(m)||typeof l?.enabled!=='boolean'||
      !u||id!==invite(u.email)||u.role!=='doctor'||required.has(u.email)||reserved.has(u.email)||
      data['doctorLinks/'+id]?.secondary!==m)issues.add('BINDING_REVIEW');
 }
 for(const [id,d] of slots){
   if(!valid(d?.secondary)||data['loginLinks/'+d.secondary]?.primaryId!==id)issues.add('BINDING_REVIEW');
 }
 return Object.freeze({owner,profiles:users.length,codes:codes.size,aliases:links.length,requiredCount:required.size,
   issues:Object.freeze([...issues].sort()),accountChangesReady:issues.size===0,sharedProfileActive:owner==='EXPLICIT_SHARED',
   productionApproval:false});
}
export function accountNotice(r){
 const owner={EXPLICIT_SHARED:'公用身分已單獨列管。',DISABLED:'公用帳號仍停用。',LEGACY_DISABLED:'舊公用帳號已隔離，維持停用。',CONFLICT:'公用帳號資料待核對。',MISSING:'尚未確認公用帳號。'}[r.owner];
 return owner+(r.accountChangesReady?'':' 目前僅供查閱。請先核對保留信箱、帳號政策與登入對應。');
}
