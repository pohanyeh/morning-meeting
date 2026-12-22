// Pure, non-persistent view. No clock, SDK, network, storage or task dependency.
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const bad=()=>{throw Error('STOP source-shape')};
const isObj=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const eq=(a,b)=>Array.isArray(a)&&Array.isArray(b)?
  a.length===b.length&&a.every((item,i)=>item===b[i]):a===b;
function day(d){
 if(typeof d!=='string'||!/^20\d\d-\d\d-\d\d$/.test(d))bad();
 const instant=new Date(d+'T00:00:00Z');
 if(!Number.isFinite(+instant)||instant.toISOString().slice(0,10)!==d)bad();
 return d;
}
export const pinned='08470c1e237d8b18f28cac468297fc0e51bce04eb141291bb96fefaaa5a209b9';
export const optional=Object.freeze(['expectedAttendees','locked','period','scheduleVisible','scheduleCancelled']);
export function kind(obj,key){
 if(!own(obj,key))return 'absent';
 const v=obj[key];
 if(v===null)return 'null';
 if(typeof v==='boolean')return String(v);
 if(Array.isArray(v))return v.length?'list':'emptyList';
 if(typeof v==='string')return v.length?'text':'emptyString';
 return 'invalid';
}
export function decode(raw){
 const doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
 if(!Array.isArray(doc.meetings)||!doc.meetings.length||!Array.isArray(doc.locked_empty_dates)||!isObj(doc.doctors))bad();
 const names=new Set(Object.values(doc.doctors));
 if(Object.keys(doc.doctors).sort().join('')!=='ABCDEFGH'||names.size!==8||
   [...names].some(n=>typeof n!=='string'||!n.trim()))bad();
 const ids=new Set(),dates=new Set(doc.locked_empty_dates.map(day));
 if(dates.size!==doc.locked_empty_dates.length)bad();
 for(const m of doc.meetings){
  const id=m.meeting_id,p=m.period,att=m.expected_attendees;
  if(typeof id!=='string'||!id||ids.has(id)||dates.has(day(m.date))||
     typeof m.locked!=='boolean'||typeof m.type!=='string'||!m.type||
     ![null,'am','pm'].includes(p))bad();
  if(m.type==='停會'){
   if(m.doctor_id!==null||m.doctor_name!==''||p!==null||att!==null||m.time!=='')bad();
  }else{
   if(!own(doc.doctors,m.doctor_id)||doc.doctors[m.doctor_id]!==m.doctor_name)bad();
   if(p===null){if(m.time!=='未定'||att!==null)bad()}
   else{
    if(!/^(?:[01]\d|2[0-3]):[0-5]\d–(?:[01]\d|2[0-3]):[0-5]\d$/.test(m.time)
     ||m.time.slice(0,5)>=m.time.slice(6)||((m.time.slice(0,5)<'12:00')!==(p==='am')))bad();
    if(att!==null&&(!Array.isArray(att)||new Set(att).size!==att.length||att.some(n=>!names.has(n))))bad();
   }
  }
  ids.add(id);dates.add(m.date);
 }
 return doc;
}
export function reconcile(doc,entries){
 if(!Array.isArray(entries))bad();
 const live=new Map(),projected=new Map(),diff=[],fields=Object.fromEntries(optional.map(k=>[k,{}]));
 const problem=(row,key,observed,expected)=>diff.push({row,key,observed,expected});
 for(const entry of entries){
  if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||!isObj(entry[1]))bad();
  const [id,data]=entry;
  if(live.has(id))problem(-1,'id','duplicate','unique');
  live.set(id,data);
 }
 const totals={meetings:doc.meetings.length,active:0,stopped:0,rosters:0,locked:0,
   lockedActive:0,lockedStopped:0,timed:0,undecided:0,emptyDays:doc.locked_empty_dates.length};
 for(const [row,x] of doc.meetings.entries()){
  const id=x.meeting_id,data=live.get(id),active=x.type!=='停會';
  if(!data){problem(row,'id','absent','present');continue}
  live.delete(id);
  const required={date:x.date,type:x.type,active,doctorId:x.doctor_id??'',doctorName:x.doctor_name,time:x.time};
  const fallback={expectedAttendees:x.expected_attendees,locked:x.locked,period:x.period,scheduleVisible:true,scheduleCancelled:false};
  const view={};
  for(const [k,value] of Object.entries(required)){
   const stopAlias=!active&&((k==='time'&&data[k]==='未定')||(k==='doctorId'&&data[k]===null));
   if(!own(data,k)||(!stopAlias&&!eq(data[k],value)))problem(row,k,kind(data,k),kind(required,k));
   view[k]=data[k];
  }
  for(const k of optional){
   const shape=kind(data,k);
   fields[k][shape]=(fields[k][shape]??0)+1;
   // Explicit null, false, empty lists and intentionally blank text are never missing.
   if(own(data,k)&&!eq(data[k],fallback[k]))problem(row,k,shape,kind(fallback,k));
   const value=own(data,k)?data[k]:fallback[k];
   view[k]=Array.isArray(value)?[...value]:value;
  }
  projected.set(id,view);
  totals[active?'active':'stopped']++;
  if(view.locked===true){totals.locked++;totals[active?'lockedActive':'lockedStopped']++}
  if(active){
   totals[view.period===null?'undecided':'timed']++;
   if(Array.isArray(view.expectedAttendees)&&view.expectedAttendees.length)totals.rosters++;
  }
 }
 for(const _ of live.keys())problem(-1,'id','extra','absent');
 // Refuse the entire view on conflicts; no partial data, identifiers or content in diagnostics.
 return {ok:!diff.length, totals:diff.length?null:totals, fields, diff, rows:diff.length?null:projected};
}
export async function checked(bytes,entries,pin){
 const copy=new Uint8Array(bytes).slice();
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',copy)),v=>v.toString(16).padStart(2,'0')).join('');
 if(digest!==pin)throw Error('STOP snapshot');
 const doc=decode(copy);
 return {doc,...reconcile(doc,entries)};
}
