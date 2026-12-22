import {TYPES,DEFAULT_CHIEF_TYPES,canEdit,canStart,canDownloadMonth,inMonthScope} from './minutes-model.mjs';
import {mayPair,scanAllowed} from './recordings-model.mjs';
export function identity(token,uidUser,invite){
 if(token?.verified!==true||token.provider!=='google.com'||typeof token.email!=='string'||!/^[a-z0-9_.+-]+@[a-z0-9.-]+$/i.test(token.email))return null;
 const email=token.email.toLowerCase();
 if(email==='tucheng.oph@gmail.com'&&(invite?.role!=='shared'||uidUser?.role==='admin'))return null;
 if(uidUser?.enabled===true&&uidUser.role==='admin')return {admin:true,role:'admin',enabled:true,email};
 if(uidUser?.enabled===false)return null;
 if(invite?.enabled!==true)return null;
 const {role,doctorId}=invite;
 if(role==='doctor'&&doctorId===''&&invite.unassignedApproved===true)
   return {enabled:true,admin:false,role,doctorId,email,unassigned:true};
 if(role==='shared'? email!=='tucheng.oph@gmail.com'||doctorId!=='':
    !['chief','doctor'].includes(role)||typeof doctorId!=='string'||!/^[A-H]$/.test(doctorId))return null;
 return {enabled:true,admin:false,role,doctorId,email};
}
export function chiefTypes(policy){
 const types=policy==null?DEFAULT_CHIEF_TYPES:policy?.allowedTypes;
 return Array.isArray(types)&&new Set(types).size===types.length&&types.every(t=>TYPES.includes(t))?[...types]:[];
}
export function decisions(user,meeting,policy,months,existing,record){
 const t=chiefTypes(policy),m=meeting,who=user;
 const active=m?.active===true&&m.scheduleVisible===true&&m.scheduleCancelled===false&&TYPES.includes(m.type);
 const open=typeof m?.date==='string'&&Array.isArray(months)&&months.includes(m.date.slice(0,7));
 const editor=!!(active&&canEdit(who,m,t));
 const start=!!(editor&&canStart(who,m,open?months:[],t,existing===true));
 return {approved:!!who,draft:editor,start,pair:!!(active&&mayPair(who,m,t)),
  upload:editor&&open,manualAI:start,month:canDownloadMonth(who,t),
  include:!!(active&&inMonthScope(who,t,m,record)),scan:scanAllowed(who,who?.email),
  settings:who?.admin===true,writeSchedule:false};
}
