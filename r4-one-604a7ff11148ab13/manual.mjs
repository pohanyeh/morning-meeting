// R4 manual adapter. Uses the original job-service API, never opens an endpoint.
// A single instance accepts at most one submission. The server must independently
// validate identity, meeting, recordings, policy and duplicate/billing state.
const need=ok=>{if(ok!==true)throw Error('請先核對場次、錄影與原任務，勿重複送件。')};
const hex=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export function manual({app,session,jobs,openDraft,meetingId,stillCurrent}){
 const uid=session.actor?.loginUid, actor=session.actor, user=session.auth?.currentUser;
 const live=()=>!!(typeof uid==='string'&&uid&&user?.uid===uid&&session.valid===true&&
   actor===session.actor&&user===session.auth.currentUser&&actor.enabled===true&&
   !actor.unassigned&&!actor.secondary&&((actor.role==='admin'&&actor.admin===true)||
   (['doctor','chief'].includes(actor.role)&&/^[A-H]$/.test(actor.doctorId)))&&
   app.alive()&&app.allow(meetingId)&&stillCurrent()===true);
 need(typeof meetingId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(meetingId)&&live());
 let phase='ready', id=null, chosen, original;
 const check=()=>need(live());
 function pick(rows,files){
   need(Array.isArray(rows)&&Array.isArray(files)&&files.length>0&&files.length<=4);
   need(new Set(files.map(x=>x.fileId)).size===files.length);
   return files.map(({fileId,revision})=>{
     need(typeof fileId==='string'&&/^[A-Za-z0-9_-]{10,128}$/.test(fileId)&&Number.isSafeInteger(revision)&&revision>=1);
     const matched=rows.filter(r=>r.fileId===fileId);
     need(matched.length===1);
     const r=matched[0];
     need(r.meetingId===meetingId&&r.revision===revision&&r.pairing==='reviewed-private-manual-v1');
     return {fileId,revision};
   });
 }
 function before(v){
   need(v.m?.id===meetingId&&v.revision===0&&v.version===0&&!v.original&&!v.approvedContent&&!v.review);
   need(Array.isArray(v.planned)&&v.planned.length>0&&new Set(v.planned).size===v.planned.length);
   return JSON.stringify([v.m.date,v.m.time,v.m.type,v.m.doctorId,v.m.doctorName,v.m.topic,v.planned]);
 }
 async function sources(){
   check();const rows=await app.list(meetingId);check();
   return rows.filter(r=>r.meetingId===meetingId&&r.pairing==='reviewed-private-manual-v1').map(({fileId,revision,startTime})=>({fileId,revision,startTime}));
 }
 async function start(files,{deidentified,permission,cost}={}){
   check();need(phase==='ready'&&deidentified===true&&permission===true&&cost===true);
   phase='checking';
   try{
     const selected=structuredClone(files);
     const [view,rows,history]=await Promise.all([app.open(meetingId),app.list(meetingId),jobs.list(meetingId)]);
     check();original=before(view);chosen=pick(rows,selected);
     // First manual draft only. No unsolicited rewrite, resume, cancel or retry.
     need(Array.isArray(history)&&history.every(j=>j.meetingId===meetingId&&j.kind==='docs'));
     phase='submitting';
     const accepted=await jobs.start({kind:'ai',meetingId,files:structuredClone(chosen),attachments:[],confirmDeidentified:true},null,()=>live()&&phase==='submitting'&&!globalThis.document?.hidden,
      {manual:true,permission,deidentified,maxCostMicros:cost===true?session.maxCostMicros:null});
     need(hex(accepted));id=accepted;check();phase='accepted';
     return {id,phase};
   }catch(e){phase=phase==='checking'?'blocked':'unknown';throw e}
 }
 async function read(){
   check();need(phase==='accepted'&&hex(id));phase='reading';
   try{
     const [history,rows]=await Promise.all([jobs.list(meetingId),app.list(meetingId)]);
     check();pick(rows,chosen);
     const ai=history.filter(r=>r.kind==='ai');
     need(ai.length===1&&ai[0].meetingId===meetingId&&ai[0].id===id&&ai[0].revoked===false);
     const item=ai[0];
     if(['requested','queuing','queued','running','sending'].includes(item.status)){
       phase='accepted';return {id,phase,status:item.status};
     }
     need(item.status==='completed'&&item.fileCount===chosen.length&&item.attachmentCount===0);
     const row=await openDraft(item,j=>jobs.status(j),live);check();
     need(row?.id===id&&row.meetingId===meetingId&&row.fileCount===chosen.length&&row.attachmentCount===0&&
       typeof row.savedDraft==='boolean'&&row.revoked===false&&row.status==='completed'&&!row.automaticFirst);
     const view=await app.open(meetingId);check();
     pick(await app.list(meetingId),chosen);check();
     // A pre-existing server save must be independently reconciled with its receipt.
     // Never synthesize a fresh draft on top of it.
     if(row.savedDraft){phase='reconcile';return {phase,id}}
     need(before(view)===original);phase='proposal';
     return {phase,id,view,proposal:row,sources:structuredClone(chosen)};
   }catch(e){phase='unknown';throw e}
 }
 async function lookup(){
   check();need(['ready','unknown','blocked','accepted','proposal','reconcile'].includes(phase));
   const initial=phase==='ready';phase='looking';
   try{
     const r=await jobs.lookup(meetingId);check();
     need(r.meetingId===meetingId);
     if(r.state==='empty'){
       need(initial&&!id&&!chosen);phase='ready';return null;
     }
     need(r.state==='found'&&hex(r.id)&&(!id||id===r.id));
     const [v,rows]=await Promise.all([app.open(meetingId),app.list(meetingId)]);check();
     const stamp=before(v),files=pick(rows,r.files);
     need((!original||stamp===original)&&(!chosen||JSON.stringify(chosen)===JSON.stringify(files)));
     id=r.id;original=stamp;chosen=files;phase='accepted';
     return {id,files:structuredClone(chosen)};
   }catch(e){phase='unknown';throw e}
 }
 return Object.freeze({lookup,sources,start,read,state:()=>({phase,id})});
}
