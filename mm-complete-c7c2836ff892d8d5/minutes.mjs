import {initFiles} from './files.mjs';
let fileControls;
import {openHand} from './hand-gate.mjs';
const handIds=new Set();let handPick=null,manualActive=null;
import * as s from '../mm46-b219b7e31f4008c2/session.mjs';
import {getDocFromServer,doc} from '../mm46-b219b7e31f4008c2/readonly.mjs';
import {matches,normalize,overdue,TYPES} from '../mm46-b219b7e31f4008c2/minutes-model.mjs';
import {attendanceText} from '../mm46-b219b7e31f4008c2/attendance.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {setNavUser,getSharedMonth,setSharedMonth} from './site-nav.js';
import {connect} from '../r4-one-604a7ff11148ab13/connect.mjs';
import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
import {createJobService} from '../r4-one-604a7ff11148ab13/job-service.mjs';
import {openGate} from '../mm-hybrid-d2657716aee1fd5d/transport.mjs';
import {review} from '../mm-hybrid-d2657716aee1fd5d/review.mjs';

const $=id=>document.getElementById(id);
const say=t=>{$('status').textContent=t};
function add(to,tag,text){
 const n=document.createElement(tag);n.textContent=text;to.append(n);return n;
}
const labels={topic:'晨會主題',chair:'主持人',location:'地點',attendees:'實際出席人員',summary:'會議內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
const title=m=>[m.date,m.time,m.type,m.doctorName].join(' · ');
const held=m=>m.date==='2026-12-22';
const present=()=>s.valid&&s.actor&&s.auth.currentUser?.uid===s.actor.loginUid;
const records=new Map(),pending=new Map(),eligible=new Set();
let rows=[],choose,selected='',generation=0,searchId=0,all=false;
const team=()=>s.actor.admin||s.actor.role==='chief';
const monthRows=()=>rows.filter(m=>m.date.startsWith($('month').value));
function clean(m,a){
 if(a===null)return null;
 if(!Number.isSafeInteger(a.version)||a.version<1||['date','time','type','doctorId','doctorName'].some(k=>a[k]!==m[k]))throw Error('version');
 return {date:m.date,time:m.time,type:m.type,doctorName:m.doctorName,version:a.version,content:normalize(a.content)};
}
// RC1 authorizes individual approved records only. Never fetch the draft collection.
async function read(m){
 if(!present())return;
 if(records.has(m.id))return records.get(m.id);
 if(pending.has(m.id))return pending.get(m.id);
 const n=generation,ref=doc(s.db,'minutesApproved',m.id);
 const op=(async()=>{
  try{
   const snap=await getDocFromServer(ref);
   if(!present()||generation!==n||snap.ref.path!==ref.path||
      snap.metadata.fromCache!==false||snap.metadata.hasPendingWrites!==false)return;
   const a=clean(m,snap.exists()?snap.data():null);
   if(!records.has(m.id))records.set(m.id,a);
   return records.get(m.id);
  }catch{return undefined}
 })();
 pending.set(m.id,op);
 try{return await op}finally{if(pending.get(m.id)===op)pending.delete(m.id)}
}
const sections={toggleList:'panel',toggleEditor:'writing',toggleOfficial:'official',togglePdf:'pdfPreview'};
function focusSection(id){
 if(!present())return;
 for(const [button,panel] of Object.entries(sections)){
  $(panel).hidden=id!==panel;
  $(button).setAttribute('aria-expanded',String(id===panel));
  $(button).classList.toggle('active',id===panel);
 }
}
function show(m){
 if(!present())return;
 const a=records.get(m.id),root=$('record');root.replaceChildren();
 if(!a)return;
 focusSection('official');
 add(root,'h3',title(m)+' · 已審核 V'+a.version);
 if(a.content.discussionSuggested)add(root,'p','問答及評語為教學建議，非現場發言。');
 for(const [k,label] of Object.entries(labels)){
  add(root,'strong',label);add(root,'pre',k==='attendees'?attendanceText(a.content[k]):a.content[k]);
 }
 root.scrollIntoView({block:'start'});
}
function results(){
 if(!present())return;
 const list=$('results'),q=$('search').value.trim(),scope=all?rows:monthRows();
 list.replaceChildren();
 let count=0,missing=0;
 for(const m of [...scope].reverse()){
  const a=records.get(m.id);
  if(a===undefined){missing++;continue}
  if(!a||!matches(a,q))continue;
  count++;
  add(add(list,'li',''),'button',title(m)+' · '+a.content.topic+' · V'+a.version).onclick=()=>show(m);
 }
 $('count').textContent=(all?'全部月份':'本月')+' · '+count+' 筆正式紀錄'+(missing?'，'+missing+' 場待確認':'');
}
function render(){
 if(!present())return;
 const scope=monthRows().filter(m=>team()||s.actor.role==='shared'||m.doctorId===s.actor.doctorId||records.get(m.id));
 const f=$('filter').value;
 const current=rows.find(m=>m.id===selected);
 $('workspaceMeeting').textContent=current?title(current):'尚未選定晨會｜請從清單選擇';
 const list=$('meetings');list.replaceChildren();
 let done=0,missing=0;
 for(const m of scope){
  const a=records.get(m.id);
  if(a)done++;else if(a===undefined)missing++;
  const state=a?'已審核 V'+a.version:a===undefined?'待確認':overdue(m.date,new Date())?'逾期未審核':'未審核';
  if(f==='mine'&&m.doctorId!==s.actor.doctorId||f==='approved'&&!a||f==='pending'&&a!==null)continue;
  const el=(p,tag,c,text='')=>{const n=add(p,tag,text);n.className=c;return n};
  const card=el(list,'article','minute-row');card.dataset.meetingId=m.id;
  const info=el(card,'div','minute-info'),head=el(info,'div','minute-head');
  const pick=el(head,'button','meeting-select','選取');pick.type='button';
  const when=el(head,'span','minute-date',m.date);el(when,'small','minute-time',m.time);
  const type=el(head,'span','minute-type',m.type);
  const color=s.view.schedule.meeting_colors?.[m.type];
  if(/^#[a-fA-F0-9]{6}$/.test(color||''))type.style.setProperty('--meeting-color',color);
  const sub=el(head,'div','minute-sub');
  el(el(sub,'div','minute-person'),'span','doctor-name',m.doctorName);
  el(sub,'span','minute-state '+(a?'done':'pending'),state);
  if(m.topic||a?.content.topic)el(head,'div','minute-topic',a?.content.topic||m.topic);
  const li=el(card,'div','minute-actions');
  if(a)add(li,'button','查看紀錄').onclick=()=>show(m);
  if(held(m))add(sub,'small',' 原任務待核對，請勿重送。 ');
  pick.onclick=()=>{
   if(selected===m.id){focusSection('writing');return}
   if(a){show(m);return}
   if(!selected&&s.can(m).draft&&((choose&&eligible.has(m.id))||(handPick&&handIds.has(m.id)))){li.querySelector('button')?.click();return}
   say(selected?'請先關閉目前的紀錄再換場。':held(m)?'原任務待核對，請勿重送。':'此場尚未開放編輯，沒有已核定的紀錄。');
  };
  if(selected===m.id)card.classList.add('selected');
  card.onclick=e=>{if(!e.target.closest('button,a,input,select,textarea'))pick.click()};
  if(!selected&&s.can(m).draft){
   const offer=(label,next,hand)=>{
    const b=add(li,'button',label);
    b.onclick=()=>{
     if(!present()||!next||selected)return;
     selected=m.id;manualActive=hand;setSharedMonth(m.date.slice(0,7));choose=handPick=null;
     $('month').disabled=true;$('editorEmpty').hidden=true;focusSection('writing');render();say('正在核對本場紀錄…');next(selected);
    };
   };
   if(handPick&&handIds.has(m.id)&&!held(m))offer('手動編輯',handPick,true);
   if(choose&&eligible.has(m.id))offer(held(m)?'查詢原任務':'選取錄影／AI 生成',choose,false);
  }
  fileControls?.(li,m,a);
 }
 $('progress').textContent='正式紀錄 '+done+' / '+scope.length+' 場（'+(team()?'全科':'個人')+'）'+(missing?'，'+missing+' 場待確認':'');
 results();
}
async function loadMonth(reset=false){
 if(!present())return;
 if(reset){generation++;records.clear();pending.clear()}
 all=false;searchId++;$('find').disabled=false;
 $('record').replaceChildren();$('search').value='';render();
 await Promise.all(monthRows().map(read));render();
}
async function search(){
 if(!present())return;
 const n=++searchId;
 $('find').disabled=true;$('record').replaceChildren();$('count').textContent='正在查詢正式紀錄…';
 for(let i=0;i<rows.length;i+=6){
  if(n!==searchId||!present())return;
  await Promise.all(rows.slice(i,i+6).map(read));
 }
 if(n!==searchId||!present())return;
 all=true;$('find').disabled=false;results();
}
function closeLink(){
 add($('r34'),'button','返回場次清單').onclick=()=>location.reload();
}
async function edit(hand){
 const gate=await (hand?openHand:openGate)(s,profile,options=>new Promise(resolve=>{
  if(selected||!present())return;
  for(const m of options)(hand?handIds:eligible).add(m.id);
  if(hand)handPick=resolve;else choose=resolve;
  render();
  say('請選擇月份及場次。');
 }));
 if(!gate){if(!selected&&!choose&&!handPick)say('目前沒有已開放編輯的場次，可查閱正式紀錄。');return}
 const {session,host,base,mid}=gate,m=session.view.live.get(mid);
 if(!present()||mid!==selected||!s.can(m).draft)throw Error('scope');
 if(held(m)){
  const jobs=createJobService(session,host.binding,host.send,host.projectId);
  const phase=await jobs.audit(mid);
  if(!session.valid)return;
  const label={reservation:'已有保留紀錄',admission:'已有受理紀錄',queue:'佇列紀錄待核對',claim:'已有領取紀錄',generation:'已有生成紀錄',result:'已有結果紀錄',recorded:'已有存稿紀錄',diverged:'紀錄待核對'};
  say(m.date+' · '+label[phase]+'。僅查原任務，請勿重送。');closeLink();return;
 }
 const pick={value:mid,disabled:false};
 pick.onchange=async()=>{
  try{
   const r=await host.read(mid);
   if(!session.valid||pick.value!==mid)return;
   const a=clean(m,r.documents['minutesApproved/'+mid]??null);
   records.set(mid,a);$('record').replaceChildren();render();
   say('本場紀錄已核對');
  }catch{
   if(session.valid){say('無法核對本場紀錄，請勿重送。');closeLink()}
  }
 };
 connect(session,base,review,pick,host);
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('session-stopped',()=>{generation++;searchId++;records.clear();pending.clear();rows=[];eligible.clear();choose=null},{once:true});
await s.authorize('minutes');
if(present()){
 const u=s.actor;setNavUser(u,u.admin);
 $('loginHome').hidden=true;$('logout').hidden=false;
 $('logout').onclick=async()=>{
  if(selected&&!confirm('確定登出？未儲存的內容將消失。'))return;
  try{await signOut(s.auth);location.replace('./index.html')}catch{if(s.valid)say('尚未登出，請再確認。')}
 };
 rows=s.currentRows().filter(m=>m.active===true&&m.scheduleVisible===true&&m.scheduleCancelled===false&&TYPES.includes(m.type))
  .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
 const months=[...new Set(rows.map(m=>m.date.slice(0,7)))];
 for(const v of months)$('month').add(new Option(v,v));
 const now=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit'}).format(new Date());
 $('month').value=[getSharedMonth(),now,...months].find(v=>months.includes(v))||'';
 $('month').onchange=()=>{setSharedMonth($('month').value);loadMonth()};
 $('refresh').onclick=()=>loadMonth(true);
 $('search').oninput=()=>{$('record').replaceChildren();results()};
 $('search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search()}};
 $('find').onclick=search;
 $('workspaceBar').hidden=$('sectionToggles').hidden=$('filterLabel').hidden=false;
 for(const [button,panel] of Object.entries(sections))$(button).onclick=()=>focusSection(panel);
 $('filter').onchange=render;
 $('filter').querySelector('[value="mine"]').disabled=!u.doctorId;
 $('official').prepend($('record'));
 focusSection('panel');
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>document.documentElement.style.setProperty('--workspace-top',$('workspaceBar').getBoundingClientRect().height+'px')).observe($('workspaceBar'));
 fileControls=initFiles(s,focusSection);
 loadMonth();
 if(location.hash==='#progress'&&team())$('progress').scrollIntoView({block:'start'});
 if(!u.secondary&&!u.unassigned&&['admin','doctor','chief'].includes(u.role)){
  say('正在核對可編輯場次…');
  for(const hand of [true,false])edit(hand).catch(()=>{
   if(!present()||(selected?manualActive!==hand:!!(choose||handPick)))return;
   say(selected?'本場狀態待確認，請勿重送。':'可查閱正式紀錄，目前未取得可編輯場次。');
   if(selected)closeLink();
  });
 }else say('可查閱正式紀錄。');
}
