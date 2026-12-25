import {statusText} from './job-state.mjs';
export {activeJob,blocksSubmission,jobStatuses,jobState,statusText} from './job-state.mjs';
export function newJobId(){return [...crypto.getRandomValues(new Uint8Array(16))].map(v=>v.toString(16).padStart(2,'0')).join('');}
export function jobData({kind,meetingId,user,stamp,files=[],version=0,binding={},download=false,attachments=[]}){
 if(!user?.uid||!user?.email||!(/^[A-Za-z0-9_-]{1,128}$/.test(meetingId)))throw Error('登入或場次不符');
 if(kind==='ai'&&((!files.length&&!attachments.length)||files.length>4||new Set(files.map(f=>f.fileId)).size!==files.length||files.some(f=>!(/^[A-Za-z0-9_-]{10,128}$/.test(f.fileId))||!Number.isSafeInteger(f.revision)||f.revision<1)||!binding.model||!Number.isSafeInteger(binding.promptRevision)))throw Error('請選擇 1–4 段正確版本錄影及模型');
 if(!Array.isArray(attachments)||attachments.length>10||attachments.some(a=>!(/^[a-f0-9]{32}$/.test(a.id))||!Number.isSafeInteger(a.revision)||a.revision<1)||new Set(attachments.map(a=>a.id)).size!==attachments.length)throw Error('附件版本不符');
 if(kind==='docs'&&(!Number.isSafeInteger(version)||version<1||files.length||attachments.length))throw Error('正式文件版本不符');
 if(!['ai','docs'].includes(kind))throw Error('任務類型錯誤');
 return {kind,meetingId,version,fileIds:files.map(f=>f.fileId),revisions:files.map(f=>f.revision),confirmDeidentified:false,createdAt:stamp,requestedBy:user.uid,email:user.email.toLowerCase(),status:'requested',revoked:false,binding:kind==='ai'?binding:{},...(kind==='docs'&&download?{download:true}:{}),...(kind==='ai'&&attachments.length?{attachments}: {})};
}
export function jobText(j){return [j.kind==='ai'?'AI 紀錄':'Word／PDF',statusText(j),j.attempt?'第 '+j.attempt+' 次':'',j.model||j.binding?.model||'',j.promptVersion?'Prompt '+j.promptVersion:'',j.usage?.totalTokenCount!=null?'Token '+j.usage.totalTokenCount:'',j.audioSeconds!=null?'音訊 '+j.audioSeconds+' 秒':'',j.elapsedSeconds!=null?'處理 '+j.elapsedSeconds+' 秒':'',j.status==='completed'&&!j.revoked&&j.kind==='ai'?(j.savedDraft?'已建立草稿':'另存 AI 建議版本'):'',j.error||''].filter(Boolean).join('｜');}
