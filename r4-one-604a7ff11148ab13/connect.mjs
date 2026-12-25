// The gateway and proof verifier are injected explicitly by a trusted host.
// Never infer "human" from an empty response or a missing client field.
import {boundIO} from './bound-io.mjs';
import {createJobService} from './job-service.mjs';
import {coordinator,workflow} from './flow.mjs';
const require=x=>{if(!x)throw Error('SOURCE_HOLD')};
export function connect(session,base,review,pick,host){
 const actor=session.actor,user=session.auth.currentUser;
 function live(){
  require(session.valid===true&&session.actor===actor&&actor.enabled===true&&session.auth.currentUser===user&&
    !actor.secondary&&actor.loginUid===user.uid&&!actor.unassigned);
 }
 live();
 const read=async mid=>{
  live();const r=await host.read(mid);live();
  require((r.calendar??null)===(session.view.calendar??null));
  require(r.meetingId===mid&&['blank','human','bound','proposal'].includes(r.lane));
  require(['blank','human'].includes(r.lane)?r.anchor===null:r.anchor?.meetingId===mid);
  if(r.lane==='human'||r.lane==='bound')require(r.documents['minutesDrafts/'+mid]?.revision>=1);
  else require(!r.documents['minutesDrafts/'+mid]);
  return r;
 };
 const io=boundIO(base,{read,install:host.install,persist:async(mid,anchor,staged)=>{
  live();const result=await host.persist(mid,anchor,staged);live();return result;
 }});
 const app=workflow(session,io,coordinator(localStorage,navigator.locks));
 let ai=null;
 if(typeof host.send==='function'&&typeof host.binding==='function'){
  const offers=new Map();
  const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),n=>n.toString(16).padStart(2,'0')).join('');
  const jobs=createJobService(session,host.binding,async(body,token)=>{
   live();
   if(body.command==='start'){
    const q=body.request,prior=offers.get(q.meetingId);
    require(prior&&q.kind==='ai');
    const sourceProofs=q.fileIds.map((id,i)=>{
     const file=prior.get(id);
     require(file&&file.revision===q.revisions[i]);return file.proof;
    });
    body={...body,sourceProofs};
   }
   return host.send(body,token);
  },host.projectId);
  // Limit this read to the AI editor. Pairing remains a separate workflow.
  app.list=async mid=>{
   live();
   const data=await jobs.sources(mid),m=session.view.live.get(mid);
   const plans=session.view.schedule.meetings.filter(x=>x.meeting_id===mid);
   require(plans.length===1);
   const names=plans[0].expected_attendees;
   require((data.calendar??null)===(session.view.calendar??null)&&
     (data.calendar==null||/^[0-9a-f]{64}$/.test(data.calendar)));
   require(data.session===await hash([mid,m.date,m.time,m.type,m.doctorId,m.doctorName].join('|'))&&
     data.roster===await hash(names.length+'|'+names.join('|')));
   const prior=offers.get(mid),current=new Map();
   for(const row of data.rows){
    require(row.pairing==='reviewed-private-manual-v1'&&!current.has(row.fileId)&&/^[0-9a-f]{64}$/.test(row.proof)&&
       Number.isFinite(Date.parse(row.startTime))&&Date.parse(row.endTime)>Date.parse(row.startTime));
    if(prior?.has(row.fileId))require(prior.get(row.fileId).proof===row.proof);
    current.set(row.fileId,Object.freeze({...row}));
   }
   live();if(!prior)offers.set(mid,current);
   return data.rows.map(({fileId,revision,startTime,endTime,pairing})=>({fileId,revision,startTime,endTime,meetingId:mid,pairing}));
  };
  const receipt=async({meetingId,jobId,uid,files})=>{
   live();const r=await jobs.lookup(meetingId);
   require(uid===actor.loginUid&&r.state==='found'&&r.id===jobId&&r.meetingId===meetingId&&
    r.files.length===files.length&&files.every((f,i)=>r.files[i].fileId===f.fileId&&r.files[i].revision===f.revision));
   const row=await jobs.status(jobId);live();
   require(row.meetingId===meetingId&&row.kind==='ai'&&row.status==='completed'&&!row.revoked&&row.savedDraft===false);
   // A different editor may have committed while status was in flight.
   // Consult the trusted minutes route again, outside the local snapshot.
   const fresh=await read(meetingId);
   require(fresh.lane==='proposal'&&fresh.anchor.jobId===jobId&&fresh.anchor.revision===0&&
     fresh.anchor.version===0&&/^[a-f0-9]{64}$/.test(fresh.anchor.seal)&&
     !fresh.documents['minutesApproved/'+meetingId]);
   return {anchor:fresh.anchor,jobId,meetingId,uid,files,baseRevision:0,saved:false,accessCurrent:true,sourcesCurrent:true,manualConfirmed:true,draft:row.draft};
  };
  ai={session,jobs,receipt};
 }
 review(app,pick,ai);
}
