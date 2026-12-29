import * as session from '../mm-r4-e12b5626c7727e35/ops-session.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {management} from '../mm-r4-414ffba6e63f5eae/manage-client.mjs';
import {setNavUser} from '../mm-r4-e12b5626c7727e35/site-nav.js';
import {jobStatuses,jobText,activeJob} from '../mm-r4-e3287a55404e9c69/admin-jobs.mjs';
import {TYPES} from '../mm46-b219b7e31f4008c2/minutes-model.mjs';
import {displayType} from '../mm-r4-e3287a55404e9c69/report.mjs';
const auth=session.auth,$=id=>document.getElementById(id);
let names={},settings={},tasks=[];
const allowed=()=>session.valid&&session.actor?.admin===true&&!session.actor.secondary&&auth.currentUser?.uid===session.actor.loginUid;
const ui=management(auth,allowed,$('aiOverview'),t=>displayType(t,names));
const tell=t=>{if(allowed())$('status').textContent=t};
const live=()=>allowed()&&admin;
const db=null;
const presSettings=document.createElement('details');presSettings.innerHTML='<summary>簡報附件與 AI 容量設定</summary>'; $('saveDefaults').after(presSettings);const presInputs={};for(const [k,label,def,min,max,scale] of [['maxFiles','每場有效附件份數',3,1,10,1],['maxBytes','單檔容量 MB',100,1,200,1000000],['aiFiles','AI 附件份數',5,1,10,1],['aiPages','AI 文件總頁數',200,1,500,1],['aiBytes','AI 文件合計 MB',100,1,200,1000000]]){const l=document.createElement('label');l.textContent=label+' ';const n=document.createElement('input');n.type='number';n.min=min;n.max=max;n.step=1;n.value=def;l.append(n);presSettings.append(l);presInputs[k]={n,def,scale,min,max};}const presSave=document.createElement('button');presSave.type='button';presSave.textContent='儲存附件設定';presSettings.append(presSave);presSave.onclick=async()=>{if(!admin)return;try{const data={};for(const [k,{n,min,max,scale}] of Object.entries(presInputs)){const v=Number(n.value);if(!Number.isSafeInteger(v)||v<min||v>max)throw Error('附件限制超過允許範圍');data[k]=v*scale;}await saveSettings('presentation',data);$('status').textContent='附件設定已儲存';}catch(e){$('status').textContent=e.message;}};
const features={detect:['自動偵測 Google Meet 錄影',true],pair:['明確時間自動配對（不自動分享）',true],rename:['自動命名及歸檔（尚未開放）',false],ai:['允許已授權的 AI 背景撰寫',true],draft:['無既有草稿時自動儲存 AI 草稿',true],export:['審核後自動 Word/PDF',true],retry:['可安全重試的失敗最多再試兩輪',true],remind:['統計未完成及逾期晨會',true]};
let epoch=0,admin=false,stopJobs=null,meetingNames=new Map();function check(root,id,label,available=true){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.id=id;c.disabled=!available;l.append(c,document.createTextNode(label));$(root).append(l);return c;}
for(const [key,[label,available]] of Object.entries(features))check('features',key,label,available);TYPES.forEach((t,i)=>{check('types','type'+i,t);check('defaultTypes','default'+i,t)});

async function saveSettings(op,value){
 if(!live()||!settings[op])return;
 await ui.write({op,value,prior:settings[op].prior});
 await refresh();
 if(op==='automation'&&live()){
  const p=settings.automation.data;
  if(Object.keys(value).some(k=>JSON.stringify(value[k])!==JSON.stringify(p[k])))throw Error('設定已變更，請重新讀取。');
  tell('已儲存並回讀。'+preference());
 }else tell('已儲存並回讀設定。');
}
$('saveDefaults').onclick=async()=>{try{await saveSettings('defaults',{aiTypes:TYPES.filter((_,i)=>$('default'+i).checked)})}catch(e){tell(e.message)}};
$('save').onclick=async()=>{
 if(!live())return;
 const p={enabled:$('enabled').checked,types:TYPES.filter((_,i)=>$('type'+i).checked)};
 for(const k of Object.keys(features))p[k]=['detect','pair'].includes(k)&&$(k).checked;
 if((p.enabled||p.pair)&&!p.detect)return tell('請勾選自動偵測 Google Meet 錄影。');
 if(p.enabled&&!p.types.length)return tell('請至少選取一種適用晨會類型。');
 if(p.enabled&&!confirm('確認儲存'+(p.pair?'自動偵測及明確時間配對':'自動偵測')+'設定？僅套用於所選類型，不會自動分享或送 AI。'))return;
 $('save').disabled=true;
 try{await saveSettings('automation',p)}catch(e){tell(e.message)}
 finally{if(live())$('save').disabled=false}
};
let detection='錄影偵測設定尚未確認';
const preference=()=>detection+'。排程須另經核准啟用，實際執行請查最近紀錄。';
// Both refresh buttons use the same verified overview. Never infer a policy from an unchecked box.
$('aiOverview').addEventListener('detection-read',e=>{if(live()){detection=e.detail;tell(preference())}});
$('detect').onchange=()=>{if(!$('detect').checked)$('pair').checked=false};
$('pair').onchange=()=>{if($('pair').checked)$('detect').checked=true};
async function revokeJob(_,id){
 const row=tasks.find(j=>j.id===id);
 if(!live()||!row?.prior||row.readOnly||row.hold||row.status!=='queuing')throw Error('此任務已領取或狀態已異動，無法撤銷。');
 await ui.write({op:'revoke',meetingId:row.meetingId,id,prior:row.prior});
 await refresh();tell('已回讀撤銷狀態，保留原任務與費用紀錄。');
}
function renderJobs(rows){const root=$('jobs');root.replaceChildren();for(const j of rows){const div=document.createElement('article');div.style.cssText='padding:12px;border:1px solid #52647e;border-radius:8px;margin:10px 0;overflow-wrap:anywhere';const add=(tag,text,parent=div)=>{const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;};add('strong',meetingNames.get(j.meetingId)||[j.meetingBinding?.date,j.meetingBinding?.type].filter(Boolean).join('｜')||'場次待核對');const status=add('p',`${jobStatuses[j.status]||j.status} · ${j.kind==='ai'?'AI 紀錄':'Word／PDF'} · ${j.createdAt?new Date(j.createdAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'—'}`);status.style.color=j.status==='completed'?'#86efac':j.status==='failed'?'#fca5a5':j.status==='uncertain'?'#fcd34d':'inherit';if(j.hold)add('p','保留場次（HOLD） · 僅可查閱，不可撤銷或重送。');else if(j.marker||j.status==='uncertain'||j.readOnly&&activeJob(j))add('p','原任務待核對 · 僅可查閱，不可撤銷或重送。');const detail=add('details','');add('summary','技術資訊',detail);const d=j.diagnostics||{};add('p',[jobText(j),j.errorCode,d.finishReason||j.usage?.finishReason,`輸入 ${j.usage?.promptTokenCount??'—'}／輸出 ${j.usage?.candidatesTokenCount??'—'}／思考 ${j.usage?.thoughtsTokenCount??'—'}／上限 ${d.maxOutputTokens??j.usage?.maxOutputTokens??'—'}`,d.jsonPosition!=null?'JSON 位置 '+d.jsonPosition:''].filter(Boolean).join('｜'),detail);if(!j.hold&&!j.readOnly&&activeJob(j)&&j.status==='queuing'&&j.prior){const b=add('button','撤銷');b.onclick=async()=>{if(confirm('撤銷此未領取任務？既有費用預留與防重紀錄仍會保留。'))try{await revokeJob(db,j.id)}catch(e){$('status').textContent=e.message}};}root.append(div);}}


function paintJobs(){
 if(!live()||!$('jobHistory').open)return;
 renderJobs(tasks);
 if(!tasks.length)$('jobs').textContent='尚無可查詢的人工任務';
}
function showDetection(x,summary){
 const root=$('runs');
 root.textContent='錄影偵測與配對 · '+summary(x);
 if(x?.status!=='completed'||!x.dailyDate)return;
 const n=x.dailyEligible,m=x.dailyFollowUp;
 if(!Number.isInteger(n)||n>12||!Number.isInteger(m)||m<0||m>n||x.dailyScanned!==(n>0))return;
 if(!n){root.textContent='錄影偵測 · '+x.dailyDate+' 18:00（台灣） · 當日無符合條件的晨會，未查詢錄影。';return}
 root.textContent='錄影偵測 · '+x.dailyDate+' 18:00（台灣） · 已掃描 '+n+' 場 · 新匯入 '+x.imported+' 段 · 已配對 '+x.paired+' 段 · 待配對 '+x.pending+' 段';
 if(m)root.textContent+='\n待補查 '+m+' 場。錄影可能仍在處理或尚未對應，請用已啟用的公用帳號在錄影管理選擇當月，按「偵測新錄影」。';
 if(x.pending)root.textContent+='\n請在錄影管理核對待配對項目，按「配對／確認」。';
 if(m||x.pending||x.paired){
  const link=document.createElement('a');link.href='./recordings.html';link.textContent='前往錄影管理';
  root.append(document.createTextNode(' '),link);
 }
}
async function refresh(){
 if(!live())return;
 const n=++epoch;
 $('bgRuns').textContent=$('runs').textContent='正在讀取最近執行紀錄…';
 const [r,activity]=await Promise.all([ui.refresh(),ui.read({op:'runs'})]).catch(e=>{
  if(live()&&n===epoch)$('bgRuns').textContent=$('runs').textContent='本次執行紀錄尚未確認，請重新讀取。';
  throw e;
 });
 if(!live()||n!==epoch)return;
 settings=r.settings;tasks=r.jobs;names={names:r.names};
 const p=settings.automation.data;
 $('enabled').checked=p.enabled===true;$('enabled').disabled=false;
 for(const [k,[,available]] of Object.entries(features)){
  const on=available&&['detect','pair'].includes(k);
  $(k).disabled=!on;$(k).checked=on&&p[k]===true;
 }
 TYPES.forEach((t,i)=>{
  $('type'+i).checked=(p.types||[]).includes(t);
  $('default'+i).checked=(settings.defaults.data.aiTypes??TYPES).includes(t);
  for(const key of ['type','default'])$(key+i).nextSibling.textContent=displayType(t,names);
 });
 for(const [k,{n,def,scale}] of Object.entries(presInputs))n.value=(settings.presentation.data[k]??def*scale)/scale;
 meetingNames=new Map(session.currentRows().map(m=>[m.id,[m.date,displayType(m.type,names),m.doctorName].filter(Boolean).join('｜')]));
 $('controls').hidden=false;$('save').disabled=false;
 if($('jobHistory').open)await loadHistory();
 if(!live()||n!==epoch)return;
 const summary=x=>x===null?'尚無執行紀錄':x&&['completed','disabled','running','failed','blocked','unknown'].includes(x.status)?[(x.checkedAt?new Date(x.checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'—'),({completed:'完成',disabled:'停用',running:'執行中',failed:'失敗',blocked:'已阻擋',unknown:'待核對'})[x.status],...Object.entries({imported:'新匯入',paired:'本次配對',pending:'尚未配對',overdue:'逾期晨會',failures:'失敗次數',dispatched:'已派送'}).filter(([k])=>Number.isInteger(x[k])).map(([k,t])=>t+' '+x[k])].join(' · '):'執行狀態尚未確認';
 $('bgRuns').textContent='背景派送 · '+summary(activity?.background);showDetection(activity?.automation,summary);
 tell(preference());
}
$('refresh').onclick=()=>refresh().catch(e=>tell(e.message));
$('logout').onclick=()=>signOut(auth);
$('jobHistory').addEventListener('toggle',loadHistory);
async function loadHistory(){
 if(!live()||!$('jobHistory').open)return;
 try{const r=await ui.read({op:'history'});if(live()){tasks=r.jobs;paintJobs()}}
 catch{if(live()){paintJobs();$('jobs').prepend(document.createTextNode('歷史查詢失敗，以下僅顯示已核對的人工任務。'))}}
}
window.addEventListener('session-stopped',()=>{admin=false;settings={};tasks=[];meetingNames.clear();$('runs').textContent='';ui.reset()},{once:true});
await session.authorize('automation');
if(allowed()){
 admin=true;setNavUser(session.navigationUser(),true);
 $('identity').textContent=session.actor.name||'管理員';$('logout').hidden=$('aiOverview').hidden=false;$('loginHome').hidden=true;
 try{await refresh()}catch(e){tell(e.message)}
}else $('status').textContent='請以有權限的管理員主帳號登入。';
