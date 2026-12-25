// Read-only Meet / Drive discovery. OAuth token is never persisted.
import {validId,meetCode,monthRange,SHARED_EMAIL,matchRecording} from '../mm46-b219b7e31f4008c2/recordings-model.mjs';
export const MEET_SCOPE='https://www.googleapis.com/auth/meetings.space.readonly';
export const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.meet.readonly';
const API='https://meet.googleapis.com/v2/';
async function json(url,token,fetcher){const res=await fetcher(url,{redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token},cache:'no-store'});if(!res.ok){const e=await res.json().catch(()=>({}));throw Error(`Google API ${res.status}：${String(e.error?.message||'請檢查 API 及 OAuth 權限').slice(0,220)}`);}return res.json();}
async function allPages(base,field,token,fetcher,params={},pageSize=100){const items=[],seen=new Set();let next='';for(let i=0;i<30;i++){const url=new URL(base);for(const [k,v] of Object.entries(params))url.searchParams.set(k,v);url.searchParams.set('pageSize',String(pageSize));if(next)url.searchParams.set('pageToken',next);const body=await json(url.toString(),token,fetcher);if(body[field]!==undefined&&!Array.isArray(body[field]))throw Error('Google API 清單格式異常');items.push(...(body[field]||[]));next=body.nextPageToken||'';if(!next)return items;if(seen.has(next))throw Error('Google API 分頁重複');seen.add(next);}throw Error('Google API 分頁過多，請縮小偵測範圍');}
export async function discover({token,meetUrl,month,meetings,driveMetadata=false,fetcher=fetch}){
 if(typeof token!=='string'||!token)throw Error('尚未取得 Google 授權');
 if(driveMetadata)throw Error('scope');
 const who=await json('https://openidconnect.googleapis.com/v1/userinfo',token,fetcher);if(who.email?.toLowerCase()!==SHARED_EMAIL||who.email_verified!==true)throw Error('請使用專用公用帳號授權 Google Meet，不能使用其他 Google 帳號');
 const code=meetCode(meetUrl),range=monthRange(month),lower=Date.parse(range.start),upper=Date.parse(range.end);
 // Resolve the private, admin-configured Meet URL after verified OAuth. Never embed the joining code in public JS.
 const resolved=await json(API+'spaces/'+encodeURIComponent(code),token,fetcher);
 const space=resolved.name;if(!/^spaces\/[A-Za-z0-9_-]{1,128}$/.test(space||'')||(resolved.meetingCode&&resolved.meetingCode.toLowerCase()!==code))throw Error('Google Meet Space ID 無法確認，停止偵測；請檢查管理員設定的固定 Meet 網址');
 const conferences=await allPages(API+'conferenceRecords','conferenceRecords',token,fetcher,{filter:`space.name = "${space}"`});
 const candidates=[],seen=new Set(),seenConferences=new Set(),warnings=[];let processing=0;
 const diagnostics={conferencesReturned:conferences.length,conferencesScanned:0,otherSpace:0,outsideMonth:0,invalidConference:0,duplicateConference:0,noRecordings:0,recordingsReturned:0,generated:0,recordingOutsideMonth:0,invalidRecording:0,duplicateFile:0,excludedDrive:0,driveMetadataRead:0,driveMetadataFailed:0};
 for(const c of conferences){
  if(c.space!==space){diagnostics.otherSpace++;continue;}
  const cs=Date.parse(c.startTime),ce=c.endTime?Date.parse(c.endTime):Infinity;
  if(!/^conferenceRecords\/[A-Za-z0-9_-]{1,200}$/.test(c.name||'')||!Number.isFinite(cs)||Number.isNaN(ce)||ce<cs){diagnostics.invalidConference++;continue;}
  if(seenConferences.has(c.name)){diagnostics.duplicateConference++;continue;}seenConferences.add(c.name);
  if(cs>upper||ce<lower){diagnostics.outsideMonth++;continue;}
  const day=new Date(cs+8*3600000).toISOString().slice(0,10);
  if(!meetings.some(m=>m.date===day)||!Number.isFinite(ce)||new Date(ce+8*3600000).toISOString().slice(0,10)!==day)continue;
  diagnostics.conferencesScanned++;
  const recs=await allPages(API+c.name+'/recordings','recordings',token,fetcher);
  diagnostics.recordingsReturned+=recs.length;if(!recs.length)diagnostics.noRecordings++;
  for(const r of recs){
   const startTime=String(r.startTime||''),endTime=String(r.endTime||''),rs=Date.parse(startTime),re=Date.parse(endTime);
   if(Number.isFinite(rs)&&(rs<lower||rs>upper)){diagnostics.recordingOutsideMonth++;continue;}
   if(r.state!=='FILE_GENERATED'){processing++;continue;}
   diagnostics.generated++;
   const fileId=r.driveDestination?.file;if(!validId(fileId)||!Number.isFinite(rs)||!Number.isFinite(re)||re<=rs){diagnostics.invalidRecording++;warnings.push('一筆已生成錄影缺少有效 File ID 或完整起訖時間，未匯入');continue;}
   if(seen.has(fileId)){diagnostics.duplicateFile++;continue;}seen.add(fileId);
   let originalName='',sizeBytes=-1,sharing='未檢查 Drive 權限';
   if(driveMetadata){try{const url=new URL('https://www.googleapis.com/drive/v3/files/'+fileId);url.searchParams.set('fields','id,name,size,mimeType,trashed,permissions(type,role,deleted)');const f=await json(url.toString(),token,fetcher);diagnostics.driveMetadataRead++;if(f.trashed||!String(f.mimeType||'').startsWith('video/')){diagnostics.excludedDrive++;warnings.push('一筆 Drive 檔案已在垃圾桶或不是影片，不匯入');continue;}originalName=String(f.name||'').slice(0,240);const size=Number(f.size);if(Number.isSafeInteger(size)&&size>=0)sizeBytes=size;sharing=Array.isArray(f.permissions)&&f.permissions.length?(f.permissions.some(p=>!p.deleted&&p.type!=='user')?'含非個別使用者權限；請先在 Drive 修正':'目前回傳個別使用者權限；仍須人工核對白名單'):'未取得完整 Drive 權限資訊';}catch(e){diagnostics.driveMetadataFailed++;sharing='無法取得 Drive metadata；請人工核對';warnings.push('一筆 Drive metadata 讀取失敗；請人工核對權限');}}
   const match=matchRecording({startTime,endTime},meetings);candidates.push({fileId,originalName,sizeBytes,startTime,endTime,meeting:match.meeting,reason:match.reason,sharing});
  }
 }
 return {candidates,processing,warnings,diagnostics,space};
}
export function discoverySummary(result){const d=result.diagnostics;return `會議空間：${result.space}\n查詢會議 ${d.conferencesReturned} 場，本月掃描 ${d.conferencesScanned} 場（跨月排除 ${d.outsideMonth}、其他空間 ${d.otherSpace}、異常 ${d.invalidConference}、重複 ${d.duplicateConference}）；無錄影 ${d.noRecordings} 場。\nAPI 回傳錄影 ${d.recordingsReturned} 段，已生成 ${d.generated} 段，處理中 ${result.processing} 段；排除跨月 ${d.recordingOutsideMonth}、格式異常 ${d.invalidRecording}、重複檔案 ${d.duplicateFile}、Drive 非影片／垃圾桶 ${d.excludedDrive}。\n可配對候選 ${result.candidates.length} 段（明確配對 ${result.candidates.filter(r=>r.meeting).length}）；Drive metadata 成功 ${d.driveMetadataRead}、失敗 ${d.driveMetadataFailed}。`;}
