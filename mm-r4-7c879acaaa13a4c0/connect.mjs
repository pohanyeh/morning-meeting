// The gateway and proof verifier are injected explicitly by a trusted host.
// Never infer "human" from an empty response or a missing client field.
import {boundIO} from '../mm-r4-82dc52ac5481f220/bound-io.mjs';
import {createJobService} from '../mm-r4-e3287a55404e9c69/job-service.mjs';
import {coordinator,workflow} from '../mm-r4-82dc52ac5481f220/flow.mjs';
const require=x=>{if(!x)throw Error('SOURCE_HOLD')};
export function connect(session,base,review,pick,host){
 const actor=session.actor,user=session.auth.currentUser;
 function live(){
  require(session.valid===true&&session.actor===actor&&actor.enabled===true&&session.auth.currentUser===user&&
    !actor.secondary&&actor.loginUid===user.uid&&!actor.unassigned);
 }
 live();
 const read=async (mid,opening=false)=>{
  live();const r=(opening===true?host.takeOpening?.(mid):null)??await host.read(mid);live();
  require((r.calendar??null)===(session.view.calendar??null));
  require(r.meetingId===mid&&['blank','human','bound','proposal'].includes(r.lane));
  require(['blank','human'].includes(r.lane)?r.anchor===null:r.anchor?.meetingId===mid);
  if(r.lane==='human'||r.lane==='bound')require(r.documents['minutesDrafts/'+mid]?.revision>=1);
  else require(!r.documents['minutesDrafts/'+mid]);
  return r;
 };
 const adoptions=new Map();
 const io=boundIO(base,{read,install:host.install,persist:async(mid,anchor,staged)=>{
  live();const result=await host.persist(mid,adoptions.has(mid)?{...anchor,rewriteProof:adoptions.get(mid)}:anchor,staged);live();return result;
 }});
 const app=workflow(session,io,coordinator(localStorage,navigator.locks));
 let ai=null;
 if(typeof host.send==='function'&&typeof host.binding==='function'){
  const offers=new Map(),pdfOffers=new Map();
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
    require(Array.isArray(q.attachments)&&q.attachments.length<=10);
    for(const f of q.attachments){
     const prev=pdfOffers.get(q.meetingId)?.get(f.id);
     require(prev&&prev.revision===f.revision&&prev.sha256===f.sha256&&prev.proof===f.proof);
    }
    body={...body,sourceProofs};
   }
   const reply=await host.send(body,token);
   if(body.command==='sources'&&reply.status===403){
    const why=(await reply.json())?.sourceProblem;live();
    throw Object.assign(Error('SOURCE_DENIED'),{status:403,sourceProblem:['REAUTH','WINDOW','NO_SOURCE'].includes(why)?why:null});
   }
   return reply;
  },host.projectId);
  // Limit this read to the AI editor. Pairing remains a separate workflow.
  const list=async (mid,authorized=null)=>{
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
    require((row.source==='manual-link'?row.pairing==='manual-link-v1':row.pairing==='reviewed-private-manual-v1')&&!current.has(row.fileId)&&/^[0-9a-f]{64}$/.test(row.proof)&&
       Number.isFinite(Date.parse(row.startTime))&&Date.parse(row.endTime)>Date.parse(row.startTime));
    if(prior?.has(row.fileId))require(prior.get(row.fileId).proof===row.proof&&(prior.get(row.fileId).source??'meet')===(row.source??'meet'));
    require(row.source===undefined||['meet','manual-link'].includes(row.source));
    current.set(row.fileId,Object.freeze({...row}));
   }
   const pending=new Map();
   require(data.approvable===undefined||Array.isArray(data.approvable));
   for(const f of data.approvable||[]){
    require(/^[A-Za-z0-9_-]{10,128}$/.test(f.fileId)&&Number.isSafeInteger(f.revision)&&f.revision>0&&
      typeof f.prior==='string'&&/^[a-f0-9]{64}$/.test(f.prior)&&!current.has(f.fileId)&&!pending.has(f.fileId)&&
      Number.isSafeInteger(f.sizeBytes)&&f.sizeBytes>=-1);
    pending.set(f.fileId,Object.freeze({fileId:f.fileId,revision:f.revision,prior:f.prior,sizeBytes:f.sizeBytes}));
   }
   const pdf=new Map(),old=pdfOffers.get(mid);
   require(data.attachments===undefined||Array.isArray(data.attachments));
   for(const f of data.attachments||[]){
    require(typeof f.id==='string'&&/^[a-f0-9]{32}$/.test(f.id)&&!pdf.has(f.id)&&f.mime==='application/pdf'&&
      Number.isSafeInteger(f.revision)&&f.revision>=1&&typeof f.sha256==='string'&&/^[a-f0-9]{64}$/.test(f.sha256)&&
      typeof f.proof==='string'&&/^[a-f0-9]{64}$/.test(f.proof));
    if(old?.has(f.id)){const a=old.get(f.id);require(a.proof===f.proof&&a.sha256===f.sha256&&a.revision===f.revision)}
    pdf.set(f.id,Object.freeze({...f}));
   }
   live();if(!prior){offers.set(mid,current);pdfOffers.set(mid,pdf)}
   if(authorized){
    const next=current.get(authorized.fileId);
    require(prior&&!prior.has(authorized.fileId)&&next?.source==='manual-link'&&
      next.revision===authorized.revision+1&&Date.parse(next.validUntil)>Date.now()&&
      Number.isSafeInteger(next.sizeBytes)&&next.sizeBytes>0&&next.sizeBytes<=300*1024**2&&
      (authorized.sizeBytes<0||next.sizeBytes===authorized.sizeBytes));
    prior.set(next.fileId,next);
   }
   const values=data.rows.map(({fileId,revision,startTime,endTime,pairing,source,sizeBytes,validUntil})=>({fileId,revision,startTime,endTime,meetingId:mid,pairing,source:source||'meet',sizeBytes,validUntil}));
   if(Object.hasOwn(data,'initialLookup')){
    const x=data.initialLookup;
    require(x&&x.state==='empty'&&x.meetingId===mid&&Object.keys(x).sort().join(',')==='meetingId,state');
    values.checkedEmpty=true;
   }
   values.approvable=[...pending.values()];
   values.attachments=[...pdf.values()];values.pdfUnavailable=data.pdfUnavailable===true;
   values.manualUnavailable=data.manualUnavailable===true;values.manualApprovalMissing=data.manualApprovalMissing===true;
   return values;
  };
  app.list=mid=>list(mid);
  async function confirmRecording(mid,source,nonce,checkOnly,guard){
   const p=pick?.approvalProfile;
   const check=()=>{
    live();
    require(guard()&&!document.hidden&&p&&pick.value===mid&&p.site+'minutes.html'===location.href.split(/[?#]/)[0]&&
      p.projectId===host.projectId&&p.projectId===session.db.app.options.projectId&&
      /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(p.gateway)&&/^[0-9a-f]{32}$/.test(nonce));
   };
   check();
   const token=await user.getIdToken();check();require(token);
   const body={command:checkOnly?'record-check':'record-save',operation:'approve',nonce,
     body:{meetingId:mid,fileId:source.fileId,prior:source.prior}};
   const control=new AbortController(),timer=setTimeout(()=>control.abort(),30000);
   try{
    const res=await fetch(p.gateway+'/api/manual-minutes',{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',
      redirect:'error',referrerPolicy:'no-referrer',signal:control.signal,body:JSON.stringify(body),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token}});
    check();require(res.status===200&&!res.redirected&&res.headers.get('Content-Type')?.split(';')[0]==='application/json');
    const a=await res.json();check();require(a.confirmed===true&&a.nonce===nonce);
   }finally{clearTimeout(timer)}
   const rows=await list(mid,source);check();
   return rows.find(r=>r.fileId===source.fileId);
  }
  const receipt=async({meetingId,jobId,uid,files,attachments})=>{
   live();const r=await jobs.lookup(meetingId);
   require(uid===actor.loginUid&&r.state==='found'&&r.id===jobId&&r.meetingId===meetingId&&
    r.files.length===files.length&&files.every((f,i)=>r.files[i].fileId===f.fileId&&r.files[i].revision===f.revision));
   const currentPDF=r.attachments||[];
   require(Array.isArray(currentPDF)&&currentPDF.length===attachments.length&&currentPDF.every((a,i)=>
    a.id===attachments[i].id&&a.revision===attachments[i].revision&&a.sha256===attachments[i].sha256&&a.proof===attachments[i].proof));
   const row=await jobs.status(jobId);live();
   require(row.fileCount===files.length&&row.attachmentCount===attachments.length);
   require(row.meetingId===meetingId&&row.kind==='ai'&&row.status==='completed'&&!row.revoked&&row.savedDraft===false);
   // A different editor may have committed while status was in flight.
   // Consult the trusted minutes route again, outside the local snapshot.
   const fresh=await read(meetingId);
   require(fresh.lane==='proposal'&&fresh.anchor.jobId===jobId&&fresh.anchor.revision===0&&
     fresh.anchor.version===0&&/^[a-f0-9]{64}$/.test(fresh.anchor.seal)&&
     !fresh.documents['minutesApproved/'+meetingId]);
   return {anchor:fresh.anchor,jobId,meetingId,uid,files,attachments,baseRevision:0,saved:false,accessCurrent:true,sourcesCurrent:true,manualConfirmed:true,draft:row.draft};
  };
  ai={jobs,receipt,confirmRecording};
 }
 if(ai||typeof host.retained==='function'&&typeof host.send==='function'){
  const round=async(mid,r=null,active=null)=>{
    live();require(pick.value===mid&&app.allow(mid));
    if(r)require(typeof active==='function'&&active()&&!document.hidden&&!r.blocked&&
     r.meetingId===mid&&r.status==='completed'&&r.ceiling===session.maxCostMicros&&
     Number.isSafeInteger(r.ceiling)&&r.ceiling>0&&r.ceiling<=150000&&/^[a-f0-9]{64}$/.test(r.startProof));
    const token=await user.getIdToken();live();require(pick.value===mid&&app.allow(mid));
    if(document.hidden||!token||(active&&!active()))throw Error('HOLD');
    const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
    const body=r?{command:'start',key:key(),request:{meetingId:mid},
      rewrite:{id:r.id,proof:r.startProof,confirm:true},consent:{manual:true,permission:true,deidentified:true,maxCostMicros:r.ceiling}}
      :{command:'audit',meetingId:mid,rewrite:true};
    const res=await host.send(body,token);live();
    if(res.status!==(r?201:200))throw Object.assign(Error('ROUND_HOLD'),{status:res.status});
    const data=await res.json();live();require(pick.value===mid&&app.allow(mid));
    if(r)require(/^[a-f0-9]{32}$/.test(data?.id)&&data.id!==r.id&&data.id!==r.root);
    return data;
  };
  const roundBase=async(mid,r)=>{
   const current=host.takeAuditBase?.(mid,r)??await read(mid);
   if(host.retained)require(host.retained());
   require(current.anchor?.meetingId===mid&&current.prior===r.base&&current.anchor?.jobId===r.root&&current.anchor.revision===r.revision&&current.anchor.version===r.version);
   return current.anchor;
  };
  ai={...ai,session,retained:host.retained,retainedEmpty:host.retainedEmpty,round,roundBase,openingIdle:host.openingIdle,takeOpeningAudit:host.takeOpeningAudit,bindRewrite:(mid,p)=>{live();if(p)adoptions.set(mid,p);else adoptions.delete(mid)}};

 }
 review(app,pick,ai);
}
