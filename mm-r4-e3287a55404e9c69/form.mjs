import {FIELDS,normalize,realTopic} from '../r4-one-604a7ff11148ab13/minutes-model.mjs';
import {initialAttendance,encodeAttendance,attendanceStats,MAX_PEOPLE,MODES} from '../r4-one-604a7ff11148ab13/attendance.mjs';
import {AI_FIELDS,cleanSuggestion,hasSuggestionPrefix} from '../r4-one-604a7ff11148ab13/suggestions.mjs';
export function form(box,view){
 const $=id=>box.querySelector('#'+id),current=view.m;
 const expected=new Map([[current.id,view.planned]]),doctorRoster=view.roster;
 const el=(tag,value,parent)=>{const n=document.createElement(tag);n.textContent=value;parent.append(n);return n};
 const txt=(id,value)=>$(id).textContent=value;
 let timer,conflict=false,dirty=false,generation=0,sourceReminder=false,reviewedJobId=view.review?.jobId??null;
 const setSection=()=>{};
 const isAdminMeeting=t=>['科事務會議','RRC會議'].includes(t);
 const summaryLabel=t=>isAdminMeeting(t)?'中文會議紀錄':'英文學術內容';
 const labels={topic:'晨會主題',chair:'主持人',location:'地點',attendees:'實際出席人員',summary:'英文學術內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
for(const [k,max] of Object.entries(FIELDS)){if(k==='attendees')continue;
 if(k==='location'){
  const locationLabel=el('label','地點 *',$('fields'));
  const select=el('select','',locationLabel);
  select.id='location';
  select.required=true;
  const other=el('label','其他地點 *',$('fields'));
  const input=el('input','',other);
  input.id='locationCustom';
  input.maxLength=max;
  input.placeholder='請輸入本場紀錄的地點';
  input.addEventListener('input',changed);
  select.addEventListener('change',()=>{toggleCustomLocation();changed();});
  toggleCustomLocation();
  el('small','僅適用本次紀錄，排程地點維持原設定。',locationLabel);
  continue;
 }
 const l=el('label',labels[k]+' *',$('fields')),f=el(['topic','chair','location','attendees'].includes(k)?'input':'textarea','',l);f.id=k;f.maxLength=max;f.setAttribute('aria-required','true');f.addEventListener('input',changed);}
function toggleCustomLocation(){
 const f=$('locationCustom'), custom=$('location').value==='__other__';
 f.parentElement.hidden=!custom;
 f.disabled=!custom;
 f.required=custom;
}
function fillLocation(value){
 const select=$('location'), input=$('locationCustom');
 select.replaceChildren(new Option('請選擇地點',''));
 const places=['13B 討論室','眼科門診區'];
 for(const place of places)select.add(new Option(place,place));
 select.add(new Option('其他（自訂）','__other__'));
 const custom=!!value&&!places.includes(value);
 select.value=custom?'__other__':value||'';
 input.value=custom?value:'';
 toggleCustomLocation();
}
function fieldValue(k){
 return k==='location'&&$('location').value==='__other__'?$('locationCustom').value:$(k).value;
}
let discussionState;const discussionMeta=el('div','',$('fields'));discussionMeta.className='discussion-meta';$('fields').insertBefore(discussionMeta,$('q1').parentElement);const discussionLabel=el('label','',discussionMeta);const discussionSuggested=el('input','',discussionLabel);discussionSuggested.type='checkbox';discussionSuggested.id='discussionSuggested';discussionLabel.append(document.createTextNode(' 問答及評語為教學建議（非現場發言）'));el('small','註記僅顯示於文件標題旁，不混入問答／評語正文。確認為實際發言後才能取消。',discussionMeta);const cleanOld=el('button','清理舊版 AI 標註',discussionMeta);cleanOld.type='button';cleanOld.hidden=true;cleanOld.onclick=()=>{if(isAdminMeeting(current?.type))return;for(const k of ['q1','a1','q2','a2','comment'])$(k).value=cleanSuggestion($(k).value);discussionSuggested.checked=true;discussionState=true;updateMeetingFields();cleanOld.hidden=true;changed();};discussionSuggested.onchange=()=>{if(!discussionSuggested.checked&&!confirm('確認問答與主任評語均已核實為實際發言？如未核實，請保留教學建議註記。')){discussionSuggested.checked=true;return;}discussionState=discussionSuggested.checked;changed();};
const adminDiscussionWarning=el('div','',discussionMeta);adminDiscussionWarning.id='adminDiscussionWarning';adminDiscussionWarning.hidden=true;el('p','此舊版紀錄包含教學建議。請改成實際問答及主任評語，沒有則填「不適用」，確認後才能審核。',adminDiscussionWarning);const verifyAdministrative=el('button','確認已改為實際會議內容',adminDiscussionWarning);verifyAdministrative.type='button';verifyAdministrative.onclick=()=>{if(!confirm('已逐項確認，沒有實際問答或主任評語的欄位已填不適用？'))return;for(const k of ['q1','a1','q2','a2','comment'])$(k).value=cleanSuggestion($(k).value);discussionState=false;discussionSuggested.checked=false;updateMeetingFields();changed();};
function updateMeetingFields(){const admin=isAdminMeeting(current?.type),label=$('summary').parentElement;labels.summary=summaryLabel(current?.type);label.firstChild.textContent=labels.summary+' *';$('summary').placeholder=admin?'會議摘要、主要討論事項、會議決議及後續執行事項':'英文學術摘要';for(const k of ['q1','a1','q2','a2','comment'])$(k).placeholder=admin?'僅限實際內容；無則填不適用':'';discussionLabel.hidden=admin;discussionMeta.querySelector('small').hidden=admin;adminDiscussionWarning.hidden=!admin||discussionState!==true;discussionMeta.hidden=admin&&discussionState!==true;cleanOld.hidden=admin||!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix($(k).value));}
let attendanceRows=[];
const attendanceBox=document.createElement('fieldset');attendanceBox.id='attendanceBox';const legend=el('legend','實際出席人員 *',attendanceBox);$('fields').insertBefore(attendanceBox,$('summary').parentElement);
function formFingerprint(){return JSON.stringify([Object.keys(FIELDS).filter(k=>k!=='attendees').map(fieldValue),attendanceRows,discussionState??null,sourceReminder,reviewedJobId]);}
let savedFingerprint='';
function changed(){refreshValidation();dirty=formFingerprint()!==savedFingerprint;generation++;txt('editStatus',conflict?'版本衝突：未存內容保留':dirty?'尚未儲存':'未修改');clearTimeout(timer);}
function updateAttendanceStats(){const a=attendanceStats(attendanceRows);const p=$('attendanceStats');if(p) p.textContent=`實體 ${a.physical} 人 · 線上 ${a.online} 人 · 未參加 ${a.absent} 人 · 未確認 ${a.unknown} 人｜預期出席率：${a.rate===null?'待確認':a.rate+'%'}`;}
function renderAttendance(){
 attendanceBox.replaceChildren(legend);el('p','請逐一核對此次出席方式。非預期出席及額外人員不列入預期出席率。',attendanceBox);
 if(current&&!attendanceRows.some(r=>r.e)){const p=el('p','缺少預期出席名單，請先確認排程同步。',attendanceBox);p.className='attendance-warning';}
 if(attendanceRows.length>MAX_PEOPLE){const p=el('p','名單超過 10 人，無法保留兩行空白於第一頁。請確認額外人員，不會自動刪減。',attendanceBox);p.className='attendance-warning';}
 const groups=[['預期出席醫師',attendanceRows.filter(r=>r.e)],['其他醫師',attendanceRows.filter(r=>!r.e&&doctorRoster.includes(r.n))],['額外參加人員',attendanceRows.filter(r=>!r.e&&!doctorRoster.includes(r.n))]];
 for(const [label,rows] of groups){if(!rows.length)continue;const h=el('h3',label,attendanceBox);h.className='attendance-group';for(const r of rows){
  const row=el('div','',attendanceBox);row.className='attendance-row';const fixed=r.e||doctorRoster.includes(r.n);
  for(const [key,label] of [['n','姓名'],['r','職類']]){const f=el('input','',row);f.value=r[key];f.placeholder=label;f.setAttribute('aria-label',label);f.maxLength=key==='n'?30:12;f.readOnly=fixed;f.oninput=()=>{r[key]=f.value;changed();};}
  const sel=el('select','',row);sel.setAttribute('aria-label',r.n+' 出席方式');for(const v of ['',...MODES])sel.add(new Option(v||'請確認',v));sel.value=r.s;sel.onchange=()=>{r.s=sel.value;updateAttendanceStats();changed();};
  if(!fixed){const b=el('button','移除',row);b.type='button';b.onclick=()=>{attendanceRows=attendanceRows.filter(x=>x!==r);renderAttendance();changed();};}else el('small',r.e?'預期':'非預期',row);
 }}
 const b=el('button','新增額外人員',attendanceBox);b.type='button';b.disabled=attendanceRows.length>=MAX_PEOPLE;b.onclick=()=>{attendanceRows.push({n:'',r:'醫師',s:'',e:false});renderAttendance();changed();};const stats=el('p','',attendanceBox);stats.id='attendanceStats';stats.className='attendance-stats';stats.setAttribute('aria-live','polite');updateAttendanceStats();
}
function getForm(approve=false){if(isAdminMeeting(current?.type)){const v=splitSourceSummary($('summary').value);if(v.reminder){$('summary').value=v.summary;sourceReminder=true;paintSourceReminder();}}return normalize({...Object.fromEntries(Object.keys(FIELDS).map(k=>[k,k==='attendees'?encodeAttendance(attendanceRows,approve,doctorRoster):fieldValue(k)])),discussionSuggested:discussionState});}
function putForm(data,fresh=false){clearValidation();sourceReminder=false;const separated=isAdminMeeting(current?.type)?splitSourceSummary(data.summary):{summary:data.summary,reminder:false};if(separated.reminder){data={...data,summary:separated.summary};sourceReminder=true;}paintSourceReminder();for(const k of Object.keys(FIELDS))if(k==='location')fillLocation(data[k]);else if(k!=='attendees')$(k).value=data[k]||'';cleanOld.hidden=!['q1','a1','q2','a2','comment'].some(k=>hasSuggestionPrefix(data[k]));discussionState=!cleanOld.hidden?true:(data.discussionSuggested??(isAdminMeeting(current?.type)?false:undefined));discussionSuggested.checked=discussionState===true;updateMeetingFields();attendanceRows=current?initialAttendance(data.attendees,expected.get(current.id)||[],doctorRoster,false):[];renderAttendance();}
const validationBox=document.createElement('div');validationBox.id='approvalErrors';validationBox.setAttribute('role','alert');validationBox.hidden=true;$('fields').after(validationBox);
let showValidation=false;
function fieldNode(k){return k==='attendees'?attendanceBox:k==='location'&&$('location').value==='__other__'?$('locationCustom'):$(k);}
function validationIssues(approve=true){const issues=[];const admin=approve&&isAdminMeeting(current?.type);for(const [k,max] of Object.entries(FIELDS)){if(k==='attendees'){try{encodeAttendance(attendanceRows,approve,doctorRoster);}catch(e){issues.push([k,e.message]);}continue;}const v=fieldValue(k);if(k==='location'&&!v.trim())issues.push([k,'請選擇或輸入本次紀錄的地點']);else if(approve&&k==='topic'&&!realTopic(v))issues.push([k,'請填寫正式紀錄標題']);else if(admin&&k==='q1'&&discussionState===true)issues.push([k,'舊版教學建議須先改為實際內容並確認']);else if(admin&&['q1','q2'].includes(k)&&((v.trim()==='不適用')!==($('a'+k.slice(1)).value.trim()==='不適用')))issues.push([k,'問題及回答需同時為不適用，或同時填入實際問答']);else if(approve&&!v.trim())issues.push([k,'必填，請輸入內容']);else if(v.length>max)issues.push([k,`最多 ${max} 字元`]);else if(approve&&['q1','a1','q2','a2','comment'].includes(k)&&hasSuggestionPrefix(v))issues.push([k,'請先清理舊版 AI 標註並確認來源']);}return issues;}
function clearValidation(){showValidation=false;validationBox.hidden=true;validationBox.replaceChildren();for(const k of [...Object.keys(FIELDS),'locationCustom']){const n=k==='location'?$('location'):fieldNode(k);n.classList.remove('invalid-field');n.removeAttribute('aria-invalid');n.removeAttribute('aria-describedby');document.getElementById('fieldError-'+k)?.remove();}}
function renderValidation(issues,focus=false){clearValidation();showValidation=!!issues.length;if(!issues.length)return;validationBox.hidden=false;el('strong',`目前無法審核／儲存：${issues.length} 項內容需確認`,validationBox);for(const [k,msg] of issues){const n=fieldNode(k);n.classList.add('invalid-field');n.setAttribute('aria-invalid','true');const err=document.createElement('small');err.id='fieldError-'+k;err.className='field-error';err.textContent=msg;n.after(err);n.setAttribute('aria-describedby',err.id);const b=el('button',labels[k]+'：'+msg,validationBox);b.type='button';b.onclick=()=>goField(k);}if(focus){txt('editStatus','請修正 '+issues.length+' 項內容；已標示問題欄位。');goField(issues[0][0]);}}
function goField(k){setSection('editor',true,false);const n=fieldNode(k);for(let p=n.parentElement;p;p=p.parentElement)if(p.tagName==='DETAILS')p.open=true;const f=k==='attendees'?n.querySelector('select,input,button'):n;f?.focus({preventScroll:true});n.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});}
function refreshValidation(){if(showValidation){const issues=validationIssues();renderValidation(issues);if(!issues.length)txt('editStatus','必填內容已完成，可再次審核。');}}
const SOURCE_NOTICE='（僅依簡報資料整理，實際討論與決議待人工確認）';
function splitSourceSummary(value){const text=typeof value==='string'?value:'';return text.startsWith(SOURCE_NOTICE)?{summary:text.slice(SOURCE_NOTICE.length).replace(/^\s*\n?/,''),reminder:true}:{summary:text,reminder:false};}
const sourceNotice=el('div','',$('fields'));sourceNotice.id='aiSourceNotice';sourceNotice.hidden=true;sourceNotice.textContent='AI 資料來源提醒：僅依簡報資料整理，實際討論與決議待人工確認。正式文件不包含此提醒。';$('summary').parentElement.before(sourceNotice);
function paintSourceReminder(){sourceNotice.hidden=!sourceReminder;}
 $('fields').onsubmit=e=>e.preventDefault();
 putForm(!view.revision&&!view.version&&!view.original&&realTopic(view.m.topic)?{...view.content,topic:realTopic(view.m.topic)}:view.content,false);savedFingerprint=formFingerprint();
 return {
  readFields:()=>Object.fromEntries(Object.keys(FIELDS).filter(k=>k!=='attendees').map(k=>[k,fieldValue(k)])),
  adopt(proposal){
   for(const k of Object.keys(proposal.edits))if(!AI_FIELDS.includes(k)||typeof proposal.edits[k]!=='string'||proposal.edits[k].length>FIELDS[k])throw Error('changed');
   sourceReminder=!!proposal.pdfOnly;paintSourceReminder();
   for(const [k,v] of Object.entries(proposal.edits))$(k).value=v;
   if(proposal.suggestedDiscussion){discussionState=true;discussionSuggested.checked=true}
   updateMeetingFields();changed();
  },
  dirty:()=>formFingerprint()!==savedFingerprint,
  saved:()=>{savedFingerprint=formFingerprint();dirty=false},
  validate(approve){
   const issues=validationIssues(approve);
   if(issues.length){renderValidation(issues,true);return null}
   if(approve)clearValidation();return getForm(approve);
  }
 };
}
