// Offline preview only. A trusted adapter must recheck the server-side job,
// access, current session and ordered source revisions before calling.
// Never pass this preview to flow.save without a manual provenance transaction.
const limits={topic:300,summary:20000,q1:3000,a1:6000,q2:3000,a2:6000,comment:6000};
const names=Object.keys(limits);
const meetingTypes=['科事務會議','RRC會議','VS research meeting','影像討論','綜合大會','Case & Clinical pearls','Video','TransPRK教學','專題演講'];
const check=b=>{if(!b)throw Error('MANUAL_PREVIEW_HOLD')};
const topic=s=>/^(?:未定|尚未設定|待定|tbd)?$/i.test(s.trim())?'':s.trim();
export function previewManual({view,current,job,receipt}){
 const m=view.m;
 check(m.active===true && m.scheduleVisible!==false && m.scheduleCancelled!==true);
 check(meetingTypes.includes(m.type) && typeof m.id==='string' && m.id && !m.id.includes('/'));
 check(view.version===0 && view.approvedContent===undefined && view.review===undefined);
 check(Number.isSafeInteger(view.revision) && view.revision>=0 && receipt.baseRevision===view.revision);
 check(receipt.accessCurrent===true && receipt.sourcesCurrent===true && receipt.manualConfirmed===true);
 check(typeof job.id==='string' && /^[a-f0-9]{32}$/.test(job.id) && receipt.jobId===job.id);
 check(receipt.meetingId===m.id && job.meetingId===m.id && job.kind==='ai');
 check(job.status==='completed' && job.revoked===false && job.savedDraft===false && job.hasDraft===true);
 check(job.automaticFirst===undefined || job.automaticFirst===false);
 check(job.requestedBy!=='automation' && Number.isSafeInteger(job.attachmentCount) && job.attachmentCount>=0 && job.attachmentCount<=10 &&
       job.attachmentCount===(receipt.attachments||[]).length && Number.isInteger(job.fileCount) && job.fileCount>=0 && job.fileCount<=4 &&
       job.fileCount+job.attachmentCount>=1);
 const admin=meetingTypes.slice(0,2).includes(m.type);
 check(job.promptCategory===(admin?'administrative':'academic'));
 check(Object.keys(job.draft).length===names.length && names.every(k=>Object.hasOwn(job.draft,k)));
 const edits={};
 for(const k of names){
  const v=job.draft[k], old=current[k];
  check(typeof v==='string' && v.length<=limits[k] && typeof old==='string' && old.length<=limits[k]);
  if(k==='summary')check(v.trim().length>0);
  // No edit is installed before comparison, explicit adoption, and a fresh reread.
  if(k==='topic'&&topic(m.topic??'')&&old.trim()===topic(m.topic))continue;
  const next=k==='topic'?topic(m.topic??'')||topic(v):k==='summary'?v.replace(/^（僅依簡報資料整理，實際討論與決議待人工確認）\s*/,'').trim():v.trim();
  check(next.length<=limits[k]);
  if(next)edits[k]=next;
 }
 check(Object.keys(edits).length>0);
 return Object.freeze({edits:Object.freeze(edits),suggestedDiscussion:!admin&&!job.fileCount,pdfOnly:!job.fileCount,
   manualSource:Object.freeze({meetingId:m.id,jobId:job.id,baseRevision:view.revision}),
   saveAuthorized:false,approveAuthorized:false});
}
