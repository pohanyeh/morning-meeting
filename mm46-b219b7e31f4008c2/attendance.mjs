export const MARK='TCATT1:';
export const MODES=['實體參加','線上參加','未參加'];
export const MAX_PEOPLE=10;
const invalidName=n=>typeof n!=='string'||!n.trim()||n.length>30||/公用帳號|tucheng\.oph@gmail\.com/i.test(n);
const uniqueNames=names=>[...new Set((Array.isArray(names)?names:[]).filter(n=>!invalidName(n)).map(n=>n.trim()))];
export function rosterFromSchedule(doctors){
  const names=[...'ABCDEFGH'].map(id=>doctors?.[id]);
  if(names.some(invalidName)||new Set(names.map(n=>n.trim())).size!==8)throw Error('排程缺少完整 A–H 醫師名單，請管理員確認正式排程。');
  return names.map(n=>n.trim());
}
export function decodeAttendance(text){if(!text?.startsWith(MARK))return null;const a=JSON.parse(text.slice(MARK.length));if(!Array.isArray(a)||a.length>MAX_PEOPLE||a.some(r=>!r||typeof r.n!=='string'||typeof r.r!=='string'||typeof r.s!=='string'||typeof r.e!=='boolean'))throw Error('出席資料格式錯誤');return a;}
export function encodeAttendance(rows,complete=false,roster=[]){const seen=new Set();const a=rows.map(r=>({n:r.n.trim(),r:r.r.trim(),s:r.s,e:r.e===true}));if(!a.length||a.length>MAX_PEOPLE||!a.some(r=>r.e))throw Error('出席名單需含預期人員，最多10人');for(const r of a){if(invalidName(r.n)||seen.has(r.n)||!r.r||r.r.length>12||(!MODES.includes(r.s)&&(complete||r.s!=='')))throw Error('請確認出席姓名、職類及參加方式（不可重複）');seen.add(r.n);}if(roster.some(n=>!seen.has(n)))throw Error('出席名單缺少 A–H 醫師，請重新確認');const text=MARK+JSON.stringify(a);if(text.length>1000)throw Error('出席資料超過長度限制');return text;}
const rowFor=(n,e,s)=>({n,r:n==='周宏達'?'主任':'醫師',s,e});
// Fresh records default to the requested modes. Existing snapshots never acquire invented attendance.
export function initialAttendance(text,expected,roster=[],fresh=false){
  const scheduled=uniqueNames(expected), names=uniqueNames(roster), saved=decodeAttendance(text);
  if(saved){const present=new Set(saved.map(r=>r.n));return [...saved,...names.filter(n=>!present.has(n)).map(n=>rowFor(n,false,''))];}
  const old=uniqueNames((text||'').split(/[、,，;；\n]/));
  const all=uniqueNames([...scheduled,...names,...old]);
  if(fresh&&(!scheduled.length||scheduled.some(n=>!names.includes(n))))throw Error('預期出席名單缺少或不符合 A–H 醫師排程，請管理員確認排程。');
  return all.map(n=>rowFor(n,scheduled.includes(n),fresh?(scheduled.includes(n)?'實體參加':'線上參加'):''));
}
export function attendanceStats(rows){const expected=rows.filter(r=>r.e),confirmed=expected.every(r=>MODES.includes(r.s));return {physical:rows.filter(r=>r.s==='實體參加').length,online:rows.filter(r=>r.s==='線上參加').length,absent:rows.filter(r=>r.s==='未參加').length,unknown:rows.filter(r=>!MODES.includes(r.s)).length,rate:expected.length&&confirmed?Math.round(1000*expected.filter(r=>r.s!=='未參加').length/expected.length)/10:null};}
export function attendanceText(text){try{const a=decodeAttendance(text);return a?a.map(r=>`${r.r} ${r.n}：${r.s||'未確認'}${r.e?'':'（非預期）'}`).join('\n'):(text||'')+'（舊版：出席方式未記錄）';}catch{return '出席資料格式錯誤';}}
