export const COURSE=['病人安全','醫療品質','醫病溝通','醫學倫理','醫事法規','感染控制','實證醫學','病歷寫作','跨領域','政策推廣'];
export const HOSPITAL_TYPES=['Mortality & Morbidity','Case Conference','Journal Meeting','Combined Meeting','Morning Meeting','特別演講','其他'];
export const TYPE_MAP={'Video':'Morning Meeting','專題演講':'特別演講','綜合大會':'Combined Meeting','Case & Clinical pearls':'Case Conference','VS research meeting':'其他：Research Meeting','影像討論':'Case Conference','科事務會議':'其他：行政會議','RRC會議':'其他：RRC 會議','TransPRK教學':'Morning Meeting'};
export const HEADERS=['日期（星期）','時間','學術活動主題類型','課程分類','晨會主題','負責醫師','地點','人數','備註'];
export const WIDTHS=[12,10,15,8,22,8,10,5,10];
export function locationFor(m,p={},meetEnabled=false){const locs=Array.isArray(p.locations)?p.locations:['13B 討論室','眼科門診區'];const def=locs.includes(p.defaultLocation)?p.defaultLocation:'13B 討論室';const loc=p.individual===true&&locs.includes(m.location)?m.location:def;return loc+(p.includeMeet!==false&&meetEnabled?'與 Google Meet 線上會議':'');}
export function displayType(type,p={}){const n=p.names?.[type];return typeof n==='string'&&n.trim()?n.trim():type;}
export function hospitalType(type,p={}){const t=p.mapping?.[type];return typeof t==='string'&&(HOSPITAL_TYPES.slice(0,-1).includes(t)||/^其他：\S/.test(t))?t:TYPE_MAP[type]||type;}
export function expectedCount(m){if(!Array.isArray(m.expectedAttendees))return '未定';return String(new Set(m.expectedAttendees.filter(x=>typeof x==='string'&&x.trim()&&!/公用帳號|tucheng\.oph@gmail\.com/i.test(x)).map(x=>x.trim())).size);}
export function reportRow(m,p={},meetEnabled=false){const day='日一二三四五六'[new Date(m.date+'T00:00:00Z').getUTCDay()]||'—';const date=m.date+'（'+day+'）';if(m.active!==true)return [date,'—','停會','—','—','—','—','—','—'];return [date,m.time||'未定',hospitalType(m.type,p),effectiveCourse(m,p)||'—',m.topic?.trim()||'未定',m.doctorName||'—',locationFor(m,p,meetEnabled),expectedCount(m),typeof m.notes==='string'?m.notes.replace(/https?:\/\/[^\s<>"'，。；、]+/g,'').trim()||'—':'—'];}
// Missing/empty legacy values inherit. Explicitly choosing no category must survive
// a later change to the type default without rewriting any existing documents.
export const NO_COURSE='__none__';
export function effectiveCourse(m,p={}){
 const value=m.courseCategory==null||m.courseCategory===''?p.courseDefaults?.[m.type]:m.courseCategory;
 return COURSE.includes(value)?value:'';
}
function element(tag,text,parent){
 const n=document.createElement(tag);n.textContent=text;parent.append(n);return n;
}
export function reportControls(card,m,policy,onChange){
 const wrap=element('details','',card);wrap.className='report-controls';
 const summary=element('summary','課程分類',wrap);
 const selection=element('p','',wrap);selection.className='course-description';
 const label=element('label','課程分類',wrap);
 const sel=element('select','',label);
 sel.setAttribute('aria-label','課程分類');
 let inherited=effectiveCourse({type:m.type},policy)||'未指定';
 sel.add(new Option('沿用預設（'+inherited+'）',''));
 for(const v of COURSE)sel.add(new Option(v,v));
 sel.add(new Option('未指定（不沿用預設）',NO_COURSE));
 sel.value=COURSE.includes(m.courseCategory)||m.courseCategory===NO_COURSE?m.courseCategory:'';
 function describe(){
  selection.textContent=(sel.value===NO_COURSE?'未指定（個別設定）':sel.value?sel.value+'（個別設定）':inherited+'（沿用預設）');
 }
 describe();
 sel.onchange=()=>{describe();onChange()};
 let loc=null;
 if(policy.individual===true){
  const l=element('label','晨會表地點（選填）',card);
  loc=element('select','',l);loc.add(new Option('使用預設',''));
  for(const v of policy.locations||[])loc.add(new Option(v,v));
  loc.value=(policy.locations||[]).includes(m.location)?m.location:'';
  loc.onchange=onChange;
 }
 const read=()=>({courseCategory:sel.value,...(loc?{location:loc.value}:{})});
 let original=read();
 return {
  patch:()=>Object.fromEntries(Object.entries(read()).filter(([k,v])=>v!==original[k])),
  commit:()=>{original=read()},
  refreshDefault(p){
   inherited=effectiveCourse({type:m.type},p)||'未指定';
   sel.options[0].textContent='沿用預設（'+inherited+'）';describe();
  },
  enable:ok=>{sel.disabled=!ok;if(loc)loc.disabled=!ok}
 };
}

