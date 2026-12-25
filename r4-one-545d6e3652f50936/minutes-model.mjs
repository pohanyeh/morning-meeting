// V5.110: pure domain logic, no cloud dependency.
import {MARK,decodeAttendance,encodeAttendance} from './attendance.mjs';
export const TYPES = ['科事務會議','RRC會議','VS research meeting','影像討論','綜合大會','Case & Clinical pearls','Video','TransPRK教學','專題演講'];
export const DEFAULT_MONTHS=['2026-12'];
export const DEFAULT_CHIEF_TYPES=['Video','專題演講','影像討論','綜合大會','Case & Clinical pearls'];
export const FIELDS = {topic:300,chair:100,location:100,attendees:1000,summary:20000,q1:3000,a1:6000,q2:3000,a2:6000,comment:6000};
export function canEdit(user,meeting,chiefTypes){return Boolean(user?.enabled&&!user.unassigned&&meeting&&meeting.active===true&&
 (meeting.scheduleVisible===undefined||meeting.scheduleVisible===true)&&
 (meeting.scheduleCancelled===undefined||meeting.scheduleCancelled===false)&&TYPES.includes(meeting.type)&&(user.admin||(user.role==='shared'?!user.doctorId:user.doctorId===meeting.doctorId)||(user.role==='chief'&&chiefTypes.includes(meeting.type))));}
export function canApprove(user,meeting,chiefTypes){return canEdit(user,meeting,chiefTypes);}
export function canStart(user,meeting,openMonths,chiefTypes,existing){return canEdit(user,meeting,chiefTypes)&&(existing||user.admin||openMonths.includes(meeting.date.slice(0,7)));}
export function blank(meeting,expected=[]){return {topic:realTopic(meeting.topic)||'',chair:meeting.chairName||'',location:'13B 討論室',attendees:expected.join('、'),summary:'',q1:'',a1:'',q2:'',a2:'',comment:''};}
export function normalize(input){const o={};for(const [k,n] of Object.entries(FIELDS)){const v=input[k];if(typeof v!=='string'||v.length>n)throw Error('欄位格式或長度不符：'+k);o[k]=v.trim();}if(input.discussionSuggested!==undefined){if(typeof input.discussionSuggested!=='boolean')throw Error('教學建議註記格式錯誤');o.discussionSuggested=input.discussionSuggested;}return o;}
export function ready(data){const o=normalize(data);return Object.keys(FIELDS).every(k=>o[k].length>0);}
export function nextRevision(current,expected){const rev=current?.revision||0;if(rev!==expected)throw Error('VERSION_CONFLICT');return rev+1;}
export function snapshot(meeting,data){return {date:meeting.date,time:meeting.time,type:meeting.type,doctorId:meeting.doctorId,doctorName:meeting.doctorName,content:normalize(data)};}
export function overdue(date,now){const due=new Date(date+'T00:00:00+08:00');due.setUTCDate(due.getUTCDate()+8);return now>=due;}
export function matches(record,q){return Object.values({...record,...record.content,content:''}).filter(v=>typeof v==='string').join(' ').toLocaleLowerCase().includes(q.trim().toLocaleLowerCase());}

// A placeholder is neither a proposed title nor an approved title.
export function realTopic(value){
 const s=typeof value==='string'?value.trim():'';
 return /^(?:未定|尚未設定|待定|tbd)?$/i.test(s)?'':s;
}

export function canDownloadMonth(user, chiefTypes){
 if(!user?.enabled)return false;
 if(user.admin===true)return true;
 if(user.role==='shared')return !user.doctorId;
 return user.role==='chief' && /^[A-H]$/.test(user.doctorId) &&
   Array.isArray(chiefTypes) && chiefTypes.length>0 && chiefTypes.length<=TYPES.length && chiefTypes.every(t=>TYPES.includes(t));
}
export function inMonthScope(user, chiefTypes, meeting, record){
 if(!canDownloadMonth(user,chiefTypes)||!meeting?.active||!record)return false;
 return user.admin===true||user.role==='shared'||
   (TYPES.includes(meeting.type)&&TYPES.includes(record.type)&&
    chiefTypes.includes(meeting.type)&&chiefTypes.includes(record.type));
}

export function formalDocumentState(index,version){
 if(!index||index.version!==version)return {state:'checking',text:'文件狀態確認中'};
 if(index.ready)return {state:'ready',text:'文件已備妥'};
 if(index.error)return {state:'error',text:'文件狀態讀取失敗'};
 if(['failed','revoked','expired','uncertain','completed'].includes(index.status))
   return {state:'failed',text:index.status==='revoked'?'文件已撤銷，可重新生成':index.status==='uncertain'?'文件結果待確認':'文件生成失敗，請重試'};
 if(['running','sending','retrying'].includes(index.status))
   return {state:'working',text:index.status==='retrying'?'文件等待重試':'文件生成中'};
 if(['requested','queued','queuing','duplicate'].includes(index.status))
   return {state:'queued',text:'文件待生成（已排程）'};
 return {state:'pending',text:'文件待生成'};
}

// The caller and Firestore rules also enforce who may write. All current-state
// reads and all writes below run in the same, retryable client transaction.
export async function commitMinutes(tx,{paths,actor,uid,unchanged,now,opened,
                                      approve,review,expectedRevision,expectedApproved,content,roster}){
 const [draft,approved,live,months,chief,materials]=await Promise.all([
   tx.get(paths.draft),tx.get(paths.approved),tx.get(paths.meeting),
   tx.get(paths.months),tx.get(paths.chief),approve?tx.get(paths.materials):null
 ]);
 if(!unchanged())throw Error('登入狀態已變更');
 const meeting=live.data();
 const allowed=chief.exists()?chief.data()?.allowedTypes:DEFAULT_CHIEF_TYPES;
 const openedMonths=months.exists()?months.data()?.openMonths:DEFAULT_MONTHS;
 if(!canStart(actor,meeting,Array.isArray(openedMonths)?openedMonths:[],
              Array.isArray(allowed)?allowed:[],draft.exists()))throw Error('會議或權限已變更');
 if(['doctorId','doctorName','date','time','type','topic'].some(k=>meeting[k]!==opened[k]))
   throw Error('VERSION_CONFLICT');
 if(meeting.scheduleVisible===false||meeting.scheduleCancelled===true||
    !Number.isSafeInteger(expectedRevision)||expectedRevision<0||
    !Number.isSafeInteger(expectedApproved)||expectedApproved<0||
    (approved.exists()?approved.data().version:0)!==expectedApproved||
    (draft.exists()?draft.data().revision:0)!==expectedRevision||
    (!draft.exists()&&approved.exists()))throw Error('VERSION_CONFLICT');
 const known=(v,fields)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>fields.includes(k));
 const draftKeys=['content','revision','updatedAt','updatedBy','aiReview'];
 const approvedKeys=['date','time','type','doctorId','doctorName','content','version','versionKey','approvedAt','approvedBy','draftRevision','hasTeachingMaterials'];
 const editable=[...Object.keys(FIELDS),'discussionSuggested'];
 if(draft.exists()&&(!known(draft.data(),draftKeys)||!known(draft.data().content,editable)||
    (draft.data().aiReview!==undefined&&!known(draft.data().aiReview,['jobId','pdfOnly']))))throw Error('VERSION_CONFLICT');
 if(approved.exists()&&(!known(approved.data(),approvedKeys)||!known(approved.data().content,editable)||
    !Number.isSafeInteger(approved.data().draftRevision)||approved.data().draftRevision>expectedRevision))throw Error('VERSION_CONFLICT');
 const revision=nextRevision(draft.data(),expectedRevision);
 if(!Number.isSafeInteger(revision))throw Error('VERSION_CONFLICT');
 const data=normalize(content);
 if(draft.data()?.content?.discussionSuggested!==undefined&&data.discussionSuggested===undefined)throw Error('VERSION_CONFLICT');
 if(!data.location)throw Error('請選擇或輸入本次紀錄的地點');
 const saved={content:data,revision,updatedAt:now(),updatedBy:uid};
 if(review?.jobId||review?.pdfOnly||draft.data()?.aiReview)saved.aiReview=review;
 if(!approve){tx.set(paths.draft,saved);return {revision};}
 if(!realTopic(data.topic)||!ready(data))throw Error('請完成所有紀錄欄位後再審核');
 // The UI also validates attendance. Do not approve an incomplete encoded draft on a different call path.
 if(data.attendees.startsWith(MARK)){
  if(!Array.isArray(roster)||roster.length!==8||new Set(roster).size!==8)throw Error('請重新核對 A–H 名冊');
  encodeAttendance(decodeAttendance(data.attendees),true,roster);
 }
 if(['科事務會議','RRC會議'].includes(meeting.type)&&
    (data.discussionSuggested===true||data.summary.startsWith('（僅依簡報資料整理，實際討論與決議待人工確認）')||
     [1,2].some(i=>(data['q'+i]==='不適用')!==(data['a'+i]==='不適用'))))
  throw Error('請先核對行政會議的實際討論、決議及問答');
 if(materials.exists()&&typeof materials.data()?.hasTeachingMaterials!=='boolean')
   throw Error('教學附件狀態不完整，請稍後重試。');
 // A missing projection is valid only for a meeting without a catalog. The
 // separate Rules check has server access to that private collection.
 const hasTeachingMaterials=materials.data()?.hasTeachingMaterials===true;
 const backfill=false;
 const version=(approved.data()?.version||0)+1;
 if(!Number.isSafeInteger(version))throw Error('VERSION_CONFLICT');
 const record={...snapshot(meeting,data),hasTeachingMaterials,version,
   versionKey:String(version),approvedAt:now(),approvedBy:uid,draftRevision:revision};
 tx.set(paths.draft,saved);
 tx.set(paths.approved,record);
 tx.set(paths.version(record.versionKey),record);
 // Approval changes only minutes. An unset meeting topic stays unset.
 return {revision,record,backfill};
}
