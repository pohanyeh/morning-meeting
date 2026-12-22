import {publishedSchedule} from './schedule-public.mjs';
import {rosterFromSchedule,initialAttendance} from './attendance.mjs';
import {pinned,checked} from './reconcile.mjs';
export const P2=pinned;
export async function preview(bytes,entries,checks){
 if(checks?.meetings!=='server-complete'||checks.meta!=='server-confirmed-absent'||
    checks.report!=='server-confirmed-absent')throw Error('STOP source');
 const v=await checked(bytes,entries,P2);
 if(!v.ok)throw Error('STOP schedule-conflict');
 const {doc,rows,totals,fields}=v,roster=rosterFromSchedule(doc.doctors);
 const meta=Object.fromEntries(['title','version','doctors','meeting_order','meeting_colors','doctor_colors','enabled','locked_empty_dates'].map(k=>[k,doc[k]]));
 const schedule=publishedSchedule(rows,meta);
 if(schedule.meetings.length!==doc.meetings.length)throw Error('STOP render-count');
 const ids=new Map(doc.meetings.map(x=>[x.meeting_id,x]));
 for(const x of schedule.meetings)for(const k of Object.keys(x))
  if(JSON.stringify(x[k])!==JSON.stringify(ids.get(x.meeting_id)?.[k]))throw Error('STOP render-'+k);
 return {schedule,roster,meta,rows:[...rows],totals,fields};
}
export function inspectAttendance(view,id){
 const item=view.schedule.meetings.find(m=>m.meeting_id===id);
 if(!item||item.type==='停會')return {status:'inactive'};
 if(!item.expected_attendees?.length)return {status:'unconfirmed-roster'};
 return {status:'needs-confirmation',rows:initialAttendance('',item.expected_attendees,view.roster,false)};
}
