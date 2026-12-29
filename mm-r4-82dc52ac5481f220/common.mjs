const rules={
 pdfUnavailable:'PDF 來源尚未接通，請先用人工編輯',missing:'尚無配對錄影，請先新增或確認配對',share:'尚未確認 Drive 分享',owner:'此來源尚未獲授權',
 closed:'目前暫停人工 AI 新送件，可使用人工編輯',hold:'保留原狀，不開放重新送件',locked:'已有任務，請查原結果，勿重送',
 written:'已有草稿或核定版本，請開啟原紀錄',budget:'剩餘額度不足',revoked:'來源核准已撤銷、異動或逾時',
 readonly:'目前帳號或月份未開放編輯',changed:'場次或來源版本待確認',check:'需核對來源與權限',
 future:'場次尚未結束',result:'讀取同一任務的稿件',task:'已有任務，只查原結果'
};
// State comes from authenticated record-list, never from URL, file name or date.
export const auditTask=z=>z?.reason==='task'||(z?.reason==='hold'&&z.auditOnly===true&&!z.approved);
export const noRecording=z=>z?.noRecording===true||z?.reason==='noRecording';
const mutable=z=>!!z&&z.auditOnly!==true&&!['hold','locked','task','changed'].includes(z.reason);
export const aiOpen=z=>mutable(z)&&(!noRecording(z)||z.pdfOnly===true)&&(z.reason==='result'||(z.reason==='check'&&!z.approved&&!z.draft));
export const canHand=z=>mutable(z)&&['check','written','noRecording','missing','share','pdfUnavailable','owner','closed','budget','revoked','future'].includes(z.reason);
export const canAttach=z=>canHand(z)||aiOpen(z);
export const pairState=z=>mutable(z)&&!noRecording(z)&&!['result','future'].includes(z.reason)&&
 (z.reason==='readonly'||canHand(z)); // A shared recording manager may lack access to minutes.
export const resumed=z=>['task','result'].includes(z?.reason);
export function reason(m,z){
 if(z?.auditOnly===true&&z.approved>0)return '保留既有核定紀錄';
 if(auditTask(z))return '原任務待核對，請勿重送';
 if(z?.auditOnly===true)return '此場僅供查閱';
 if(noRecording(z)&&z.reason==='noRecording')return '無錄影，可人工編輯。要使用 AI，請附上可讀取的 PDF 簡報。';
 if(noRecording(z)&&z.reason==='check'&&z.pdfOnly===true)return '無錄影，可選擇 PDF 簡報供 AI 整理';
 return rules[z?.reason]||'目前未取得人工送件資格';
}
export const label=z=>resumed(z)?z.reason==='result'?'開啟 AI 稿件':'查看撰寫進度':'AI 撰寫晨會紀錄';
// A link is a hint. Discard the query before the unmodified exact-address and identity checks.
export function takeRoute(page){
 const url=new URL(location.href);
 if(!url.search)return {};
 const q=url.searchParams,k=[...q.keys()];
 const invalid={invalid:true};
 const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
 const single=x=>k.length===1&&id(q.get(x));
 if(url.hash||url.pathname.split('/').pop()!==page+'.html')return invalid;
 history.replaceState(null,'',url.pathname);
 if(page==='recordings')return single('meeting')?{mid:q.get('meeting')}:invalid;
 if(single('editMeeting'))return {mid:q.get('editMeeting'),mode:'edit'};
 if(single('handMeeting'))return {mid:q.get('handMeeting'),mode:'hand'};
 if(single('record'))return {mid:q.get('record'),mode:'record'};
 if(single('aiMeeting')||(k.length===2&&id(q.get('aiMeeting'))&&/^[A-Za-z0-9_-]{10,128}$/.test(q.get('aiFile')||''))){
   return {mid:q.get('aiMeeting'),mode:'ai',file:q.get('aiFile')||''};
 }
 return invalid;
}
