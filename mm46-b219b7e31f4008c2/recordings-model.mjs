// V5.112: recording registry helpers. No patient content or OAuth credentials.
import {TYPES,canEdit} from './minutes-model.mjs?v=51206';
export const SHARED_EMAIL='tucheng.oph@gmail.com';
export const DEFAULT_POLICY=Object.freeze({retentionMonths:0,maxUploadMB:2048,folderId:''});
export const RETENTION_OPTIONS=[0,6,12,24,36,60];
export const UPLOAD_OPTIONS=[500,1024,2048,5120];
export const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{10,128}$/.test(id);
export const manager=u=>!!u?.enabled&&(u.admin===true||(u.role==='shared'&&!u.doctorId));
export const scanAllowed=(u,email)=>manager(u)&&u.role==='shared'&&!u.doctorId&&String(email).toLowerCase()===SHARED_EMAIL;
export const formal=m=>m?.active===true&&TYPES.includes(m.type);
export function mayPair(u,m,types){return manager(u)?formal(m):canEdit(u,m,types);}
export function mayChange(u,r,meetings,types){return manager(u)||mayPair(u,meetings.find(m=>m.id===r.meetingId),types);}
export function driveId(input,folder=false){
 const value=String(input||'').trim();if(validId(value))return value;
 let url;try{url=new URL(value)}catch{throw Error('請輸入有效的 Google Drive 檔案'+(folder?'資料夾':'')+'連結或 ID');}
 if(url.origin!=='https://drive.google.com'||url.username||url.password)throw Error('僅接受 Google Drive HTTPS 連結');
 const m=folder?url.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([\w-]+)\/?$/):url.pathname.match(/^\/file\/d\/([\w-]+)(?:\/(?:view|preview|edit))?\/?$/);
 const id=m?.[1]||(!folder&&url.pathname==='/open'?url.searchParams.get('id'):'');
 if(!validId(id))throw Error(folder?'請輸入 Google Drive 資料夾連結':'請輸入單一 Google Drive 錄影檔案連結（不是資料夾）');return id;
}
export function driveLinks(id){if(!validId(id))throw Error('無效的 Drive 檔案 ID');return {view:`https://drive.google.com/file/d/${id}/view`,preview:`https://drive.google.com/file/d/${id}/preview`,download:`https://drive.google.com/uc?export=download&id=${id}`};}
export function meetCode(url){const m=String(url||'').match(/^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/);if(!m)throw Error('尚未設定有效的固定 Google Meet 網址');return m[1];}
export function monthRange(month){if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))throw Error('月份格式錯誤');const [y,m]=month.split('-').map(Number),start=new Date(`${month}-01T00:00:00+08:00`),end=new Date(Date.UTC(y,m,1)-8*3600000);return {start:start.toISOString(),end:new Date(end.getTime()-1).toISOString()};}
export function localDateTime(iso){if(!iso||!Number.isFinite(Date.parse(iso)))return '';return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));}
export function matchRecording(recording,meetings){
 const start=Date.parse(recording.startTime),end=Date.parse(recording.endTime);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)return {meeting:null,reason:'缺少完整錄影起訖時間'};
 const hits=[];for(const m of meetings){if(!formal(m)||!/^20\d\d-\d\d-\d\d$/.test(m.date))continue;const t=String(m.time||'').match(/^([01]\d|2[0-3]):([0-5]\d)\s*[-–—~～]\s*([01]\d|2[0-3]):([0-5]\d)$/);if(!t)continue;const a=Date.parse(`${m.date}T${t[1]}:${t[2]}:00+08:00`),b=Date.parse(`${m.date}T${t[3]}:${t[4]}:00+08:00`);if(b<=a)continue;const overlap=Math.min(end,b)-Math.max(start,a);if(overlap>0)hits.push({m,overlap,duration:b-a});}
 if(hits.length!==1)return {meeting:null,reason:hits.length?'跨越多場會議，須人工確認':'錄影時間未與正式晨會重疊'};
 const h=hits[0];if(h.overlap<60000||h.overlap<Math.min(end-start,h.duration)*.5)return {meeting:null,reason:'時間重疊不足，須人工確認'};
 return {meeting:h.m,reason:'錄影時間與唯一場次明確重疊'};
}
export const snapshot=m=>m?{meetingId:m.id,date:m.date,type:m.type,doctorName:m.doctorName||''}:{meetingId:'',date:'',type:'',doctorName:''};
export function policyFrom(raw){const p=raw||{};return {retentionMonths:RETENTION_OPTIONS.includes(p.retentionMonths)?p.retentionMonths:0,maxUploadMB:UPLOAD_OPTIONS.includes(p.maxUploadMB)?p.maxUploadMB:2048,folderId:validId(p.folderId)?p.folderId:''};}
export function expiresOn(r,policy){const n=policy.retentionMonths;if(r.keepForever||!n||!r.meetingId||!/^20\d\d-\d\d-\d\d$/.test(r.date))return '';const [y,m,d]=r.date.split('-').map(Number),last=new Date(Date.UTC(y,m-1+n+1,0)).getUTCDate();return new Date(Date.UTC(y,m-1+n,Math.min(d,last))).toISOString().slice(0,10);}
export function due(r,policy,today){const date=expiresOn(r,policy);return !!date&&date<=today;}
export function suggestedName(r,records){if(!r.meetingId)return r.originalName||'未配對錄影';const group=records.filter(x=>x.meetingId===r.meetingId).sort((a,b)=>String(a.startTime||'9999').localeCompare(String(b.startTime||'9999'))||a.fileId.localeCompare(b.fileId));const i=group.findIndex(x=>x.fileId===r.fileId);const suffix=group.length>1?'_'+String(i+1).padStart(2,'0'):'';const ext=(r.originalName||'').match(/\.(mp4|mov|webm)$/i)?.[1]?.toLowerCase()||'mp4';return `${r.date}_${r.type}_錄影${suffix}.${ext}`;}
export function cleanName(s){s=String(s||'').trim();if(s.length>240)throw Error('原始檔名不可超過 240 字');if(/[\x00-\x1f\x7f]/.test(s))throw Error('原始檔名格式不符');return s;}
// Only an unpaired, server-imported recording can receive a first manual pairing.
// Its Drive origin, real timestamps, filename and creator are never client inputs.
export function pendingPair({fileId,meeting,sharingConfirmed,keepForever,uid,stamp}){
 if(!validId(fileId)||!meeting||!formal(meeting)||!meeting.id||!uid||!stamp)throw Error('請選擇有權限的原晨會場次');
 return {...snapshot(meeting),sharingConfirmed:!!sharingConfirmed,published:!!sharingConfirmed,
   keepForever:!!keepForever,updatedBy:uid,updatedAt:stamp,revision:2,pairedFromPending:true};
}
export function verifiedRecording(r){
 return r?.source==='meet'&&r?.createdBy==='automation';
}
export function updateData(old,{meeting,originalName,sharingConfirmed,keepForever,uid,stamp}){
 if(!verifiedRecording(old))throw Error("僅限系統匯入的 Meet 錄影");
 // Preserve source, recording times, original filename once captured, creator, and file identity.
 if(meeting&&!formal(meeting))throw Error('無法配對非正式或已停用的會議');
 const snap=meeting===undefined?{meetingId:old.meetingId,date:old.date,type:old.type,doctorName:old.doctorName}:snapshot(meeting);
 if(!snap.meetingId&&sharingConfirmed)throw Error('未配對錄影不可發布');
 const name=old.originalName||cleanName(originalName);
 return {...old,...snap,originalName:name,sharingConfirmed:!!sharingConfirmed,published:!!snap.meetingId&&!!sharingConfirmed,keepForever:!!keepForever,updatedBy:uid,updatedAt:stamp,revision:old.revision+1};
}
