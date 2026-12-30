import {followAccepted} from '../mm-r4-82dc52ac5481f220/panel.mjs';
import {googleClientId} from '../mm46-b219b7e31f4008c2/firebase-config.js';
import {mountPresentations,clearPresentationPreviews} from '../mm-r4-e3287a55404e9c69/presentation-client.mjs';
import {initFiles} from '../mm-r4-82dc52ac5481f220/files.mjs';
let fileControls;
import {openHand,legacyEdit} from '../mm-r4-82dc52ac5481f220/hand-gate.mjs';
const handIds=new Set();let handPick=null,manualActive=null;
import * as s from '../mm-r4-e12b5626c7727e35/session.mjs';
import {getDocFromServer,doc} from '../mm46-b219b7e31f4008c2/readonly.mjs';
import {matches,normalize,overdue,TYPES} from '../mm46-b219b7e31f4008c2/minutes-model.mjs';
import {attendanceText} from '../mm46-b219b7e31f4008c2/attendance.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {setNavUser,getSharedMonth,setSharedMonth} from '../mm-r4-e12b5626c7727e35/site-nav.js';
import {connect} from './connect.mjs';
import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
import {createJobService} from '../mm-r4-e3287a55404e9c69/job-service.mjs';
import {openGate} from './round-transport.mjs';
import {review} from './review.mjs';

const $=id=>document.getElementById(id);
const say=t=>{$('status').textContent=t};
function add(to,tag,text){
 const n=document.createElement(tag);n.textContent=text;to.append(n);return n;
}
const labels={topic:'晨會主題',chair:'主持人',location:'地點',attendees:'實際出席人員',summary:'會議內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
const title=m=>[m.date,m.time,m.type,m.doctorName].join(' · ');
const held=m=>auditTask(states[m.id]);
let principal,identity;
const present=()=>s.valid&&s.actor&&s.actor===identity&&s.auth.currentUser===principal&&principal?.uid===s.actor.loginUid;
const records=new Map(),pending=new Map(),eligible=new Set();
// A header can drive the list, never preview text, export, or authority.
const headers=new Map(),seenVersions=new Map();
let previewIntent=0,inputSeq=0;
const listing=id=>records.has(id)?records.get(id):headers.get(id);
const readers=[];
let busy=0,checking=false;
let rows=[],choose,selected='',generation=0,searchId=0,all=false;
const team=()=>s.actor.admin||s.actor.role==='chief';
const monthRows=()=>rows.filter(m=>m.date.startsWith($('month').value));
function clean(m,a){
 if(a===null)return null;
 if(!a||typeof a.content!=='object'||!a.content||Array.isArray(a.content)||
    (a.meetingId!=null&&a.meetingId!==m.id)||(a.versionKey!=null&&a.versionKey!==String(a.version))||
    !Number.isSafeInteger(a.version)||a.version<1||['date','time','type','doctorId','doctorName'].some(k=>a[k]!==m[k]))throw Error('version');
 return {date:m.date,time:m.time,type:m.type,doctorName:m.doctorName,version:a.version,content:normalize(a.content)};
}
// RC1 authorizes individual approved records only. Never fetch the draft collection.
async function read(m,expectedVersion=null){
 if(!present())return;
 if(records.has(m.id))return records.get(m.id);
 if(pending.has(m.id))return pending.get(m.id);
 const n=generation,ref=doc(s.db,'minutesApproved',m.id);
 const op=(async()=>{
  // Shared cap for the monthly list and explicit cross-month searches.
  if(busy<4)busy++;
  else await new Promise(resolve=>readers.push(resolve));
  try{
   let snap;
   try{
    if(!present()||generation!==n)return;
    if(records.has(m.id))return records.get(m.id);
    snap=await getDocFromServer(ref);
   }finally{if(readers.length)readers.shift()();else busy--}
   if(!present()||generation!==n||snap.ref.path!==ref.path||
      snap.metadata.fromCache!==false||snap.metadata.hasPendingWrites!==false)return;
   const a=clean(m,snap.exists()?snap.data():null);
   if(expectedVersion!==null&&a?.version!==expectedVersion)return;
   if(!a&&(states[m.id]?.approved>0||loaded&&editorAccess(m)&&
      (!Number.isSafeInteger(states[m.id]?.approved)||!Number.isSafeInteger(states[m.id]?.draft))))return;
   if(seenVersions.has(m.id)&&(!a||a.version<seenVersions.get(m.id)))return;
   if(headers.has(m.id)&&headers.get(m.id).version!==a?.version)return;
   if(!records.has(m.id))records.set(m.id,a);
   return records.get(m.id);
  }catch{return undefined}
 })();
 pending.set(m.id,op);
 try{return await op}finally{if(pending.get(m.id)===op)pending.delete(m.id)}
}
const sections={toggleList:'panel',toggleEditor:'writing',toggleOfficial:'official',togglePdf:'pdfWorkspace'};
let previewChoice=null;
function choosePreview(m,a,old=false){
 const pane=$('pdfActions');pane.replaceChildren();
 previewChoice=m&&a?{m,a,old}:null;
 $('pdfEmpty').textContent=!m?'請先選定晨會。':a===undefined?'正式紀錄待核對。':!a?'此場晨會尚未審核，請先完成正式紀錄。':
    m.date+' · '+m.type+' · 已審核 V'+a.version;
 if(previewChoice)fileControls?.(pane,m,a,true,old);
}
async function verifyRecord(q){
 const m=rows.find(x=>x.id===q.id);
 if(!present()||!m||s.suspended||listing(m.id)?.version!==q.version)return false;
 const n=generation,epoch=s.pauseEpoch,intent=++previewIntent,priorFocus=focusId;
 const a=await read(m,q.version);
 if(!present()||s.suspended||epoch!==s.pauseEpoch||n!==generation||intent!==previewIntent||priorFocus!==focusId)return false;
 if(!a||a.version!==q.version||records.get(m.id)!==a){
  headers.delete(m.id);render();
  $('exportStatus').textContent='此版本尚未核對，請重新整理。';return false;
 }
 return true;
}
function openPdfTab(){
 if(!present())return;
 const m=rows.find(x=>x.id===focusId);
 if(!m||previewChoice?.m.id!==m.id||(!previewChoice.old&&previewChoice.a.version!==listing(m.id)?.version))
    choosePreview(m,listing(m?.id));
 const choice=previewChoice;
 const k=choice?choice.m.id+'@'+choice.a.version:'';
 if($('pdfPreview').dataset.key!==k)$('pdfPreview').hidden=true;
 focusSection('pdfWorkspace');
 if(!choice)return;
 if($('pdfPreview').dataset.key===k&&$('previewFrame').getAttribute('src'))$('pdfPreview').hidden=false;
 else $('pdfActions').querySelector('button')?.click();
}
function selectFile(q,preview,ready=false){
 if(!present()||!preview)return;
 if(ready&&(q.id!==focusId||q.version!==previewChoice?.a.version))return false;
 const m=rows.find(x=>x.id===q.id);
 if(!m)return;
 if(q.mode==='record'){
  const v=records.get(m.id);if(!v||v.version!==q.version)return;
  choosePreview(m,v);
 }else if(previewChoice?.m.id!==m.id||previewChoice?.a.version!==q.version)return;
 focusId=q.id;render();return true;
}
function tabs(){
 $('togglePdf').onclick=openPdfTab;
 $('toggleOfficial').onclick=()=>{
  lookupTitles();
  const m=rows.find(x=>x.id===focusId);
  if(m&&previewChoice?.m.id===m.id&&previewChoice.old)show(m,previewChoice.a);
  else if(m&&listing(m.id))show(m);
  else{focusSection('official');$('record').replaceChildren();say(!m?'請先選定晨會。':records.has(m.id)?'此場晨會尚未審核。':'正式紀錄待核對。')}
 };
 $('toggleEditor').onclick=()=>{
  const m=rows.find(x=>x.id===focusId);
  if(m&&editorLane(m))return openEditor(m);
  if(selected)return chooseMeeting(selected);
  focusSection('writing');
  $('editorEmpty').textContent=m?(states[m.id]?.auditOnly?'此場保留原紀錄，只能查詢。':held(m)||states[m.id]?.reason==='locked'?'原任務待核對，請查詢原進度，勿重送。':'此場目前沒有可用的編輯權限，請查閱清單提示。'):'請先選定晨會。';
 };
}
let previousRow=null;
function memoPosition(id){
 const list=$('meetings');
 if($('panel').hidden||!list||typeof window.scrollBy!=='function')return;
 const row=Array.from(list.children).find(r=>r.dataset.meetingId===id);
 if(!row)return;
 const top=row.getBoundingClientRect().top;
 if(Number.isFinite(top)&&top<window.innerHeight&&top+row.getBoundingClientRect().height>0)
  previousRow={id,top,month:$('month').value,filter:$('filter').value};
}
function returnToRow(){
 const pos=previousRow;
 if(!pos||pos.id!==focusId||pos.month!==$('month').value||pos.filter!==$('filter').value||
   !present()||s.suspended||$('panel').hidden||typeof window.scrollBy!=='function')return;
 const row=Array.from($('meetings').children).find(r=>r.dataset.meetingId===focusId);
 if(row){
  const d=row.getBoundingClientRect().top-pos.top;
  if(Number.isFinite(d)&&Math.abs(d)>1)window.scrollBy(0,d);
 }
}
function focusSection(id){
 if(!present())return;
 if(id!=='official')previewIntent++;
 if(id==='writing')memoPosition(focusId);
 for(const [button,panel] of Object.entries(sections)){
  $(panel).hidden=id!==panel;
  $(button).setAttribute('aria-expanded',String(id===panel));
  $(button).classList.toggle('active',id===panel);
 }
 if(id==='panel'){if(deferredList&&selected)render();returnToRow()}
}
async function show(m,historical=null){
 if(!present()||s.suspended)return;
 const intent=++previewIntent;
 if(!historical&&!records.has(m.id)&&headers.has(m.id)){
  const stub=headers.get(m.id),n=generation,epoch=s.pauseEpoch;
  focusId=m.id;focusSection('official');$('record').textContent='正在核對本場核定版本…';
  const actual=await read(m,stub.version);
  if(!present()||n!==generation||intent!==previewIntent||focusId!==m.id||$('official').hidden)return;
  if(s.suspended||epoch!==s.pauseEpoch||!actual||actual.version!==stub.version||records.get(m.id)!==actual){
   if(!s.suspended&&epoch===s.pauseEpoch){headers.delete(m.id);render()}
   $('record').textContent='核定版本已變動或未能核對，請重新整理。';return;
  }
  results();
 }
 const a=historical||records.get(m.id),root=$('record');root.replaceChildren();
 if(!a)return;
 focusId=m.id;choosePreview(m,a,!!historical&&a.version!==records.get(m.id)?.version);focusSection('official');
 add(root,'h3',title(m)+' · 已審核 V'+a.version);

 for(const [k,label] of Object.entries(labels)){
  if(k==='q1')add(root,'h4','Q&A');
  add(root,'strong',k==='summary'?(['科事務會議','RRC會議'].includes(m.type)?'中文會議紀錄':'英文學術內容'):label);add(root,'pre',k==='attendees'?attendanceText(a.content[k]):a.content[k]);
 }
 const bar=add(root,'div','');bar.className='actions';
 fileControls?.(bar,m,a,true,!!historical&&a.version!==records.get(m.id)?.version);
 const link=add(bar,'a','查看錄影管理');link.href='./recordings.html?meeting='+encodeURIComponent(m.id);
 const history=add(bar,'button','查看歷史版本');
 const latest=records.get(m.id)?.version;
 history.onclick=()=>{
   if(!present()||!bar.isConnected||!Number.isSafeInteger(latest))return;
   const principal=s.auth.currentUser,n=generation;
   const valid=()=>present()&&principal===s.auth.currentUser&&n===generation&&bar.isConnected;
   history.remove();let v=latest;
   const more=add(bar,'button','更多歷史版本');
   function versions(){
    const count=Math.min(20,v);
    for(let j=0;j<count;j++){
     const version=v--,b=add(bar,'button','V'+version);
     b.onclick=async()=>{
      if(!valid()||b.disabled)return;b.disabled=true;
      try{
       const endpoint=new URL(profile.gateway);
       if(!principal||profile.site+'minutes.html'!==location.href.split(/[?#]/)[0]||profile.projectId!==s.db.app.options.projectId||
          endpoint.protocol!=='https:'||endpoint.origin!==profile.gateway||!endpoint.hostname.endsWith('.run.app'))throw Error();
       const token=await principal.getIdToken();if(!valid()||!token)return;
       const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
       let data;
       try{
        const response=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',mode:'cors',cache:'no-store',credentials:'omit',
         referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal,
         headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
         body:JSON.stringify({command:'record-list',history:{mid:m.id,version}})});
        if(!valid()||response.status!==200||response.redirected||response.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw Error();
        data=await response.json();
       }finally{clearTimeout(timer)}
       if(!valid()||data.mid!==m.id||data.version!==version||!data.row)throw Error();
       const raw=data.row,old=clean(m,raw);
       if(old.version!==version||(raw.versionKey!=null&&raw.versionKey!==String(version))||(raw.meetingId!=null&&raw.meetingId!==m.id))throw Error();
       show(m,old);
      }catch{if(valid())say('歷史版本未取得，請核對此版本與權限。')}
      finally{if(valid())b.disabled=false}
     };
    }
    if(v>0)bar.append(more);else more.remove();
   }
   more.onclick=versions;versions();
 };
 root.scrollIntoView({block:'start'});
}
function results(){
 if(!present())return;
 const list=$('results'),q=$('search').value.trim(),scope=all?rows:monthRows();
 list.replaceChildren();
 let count=0,missing=0;
 for(const m of [...scope].reverse()){
  const a=records.get(m.id);
  if(a===undefined){
   const h=headers.get(m.id);
   if(!h||q){missing++;continue}
   count++;add(add(list,'li',''),'button',title(m)+' · 主題待核對 · V'+h.version).onclick=()=>show(m);
   continue;
  }
  if(!a||!matches(a,q))continue;
  count++;
  add(add(list,'li',''),'button',title(m)+' · '+a.content.topic+' · V'+a.version).onclick=()=>show(m);
 }
 $('count').textContent=(all?'全部月份':'本月')+' · '+(count||!missing?count+' 筆正式紀錄':'正式紀錄核對中')+(missing?'，'+missing+' 場待確認':'');
}
import {displayType,locationFor,effectiveCourse} from '../mm-r4-e3287a55404e9c69/report.mjs';
import {reason,resumed,takeRoute,auditTask,aiOpen,canHand,canAttach,pairState} from '../mm-r4-82dc52ac5481f220/common.mjs';
const el=(tag,t,p)=>add(p,tag,t),route=takeRoute('minutes');
let hospitalPolicy={},hospitalMeet=false,states={},loaded=false,focusId='',requested=route.mid;
let runningExport='',metadataAbort;
const savedFiles=new Map();
function docKey(q){return q.id+'@'+q.version}
function docState(q,phase){
 if(!present()||q.mode!=='record'||records.get(q.id)?.version!==q.version)return;
 const k=docKey(q);
 runningExport=phase==='start'?k:'';
 if(phase==='ready'){
  if(!savedFiles.has(k))savedFiles.set(k,new Set());
  savedFiles.get(k).add(q.format);
 }
 render();
}
async function metadata(ym,n){
 if(!present()||s.actor.secondary||s.actor.unassigned)return;
 const user=s.auth.currentUser,act=s.actor;
 if(profile.site+'minutes.html'!==location.href.split(/[?#]/)[0]||profile.projectId!==s.db.app.options.projectId||
    !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(profile.gateway))return;
 const control=new AbortController();metadataAbort=control;
 const timer=setTimeout(()=>control.abort(),20000);
 const valid=()=>n===generation&&present()&&s.actor===act&&user===s.auth.currentUser&&ym===$('month').value;
 try{
  const token=await user.getIdToken();if(!valid())return;
  const r=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',mode:'cors',cache:'no-store',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    signal:control.signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({command:'record-list',month:ym,summary:true,...(route.file&&requested===route.mid?{hint:{mid:requested,file:route.file}}:{})})});
  if(!valid()||r.status!==200||r.redirected||r.headers.get('Content-Type')?.split(';')[0]!=='application/json')return;
  const data=await r.json();
  if(!valid()||data.month!==ym||!data.states||typeof data.states!=='object'||Array.isArray(data.states))return;
  states=data.states;hospitalPolicy=data.hospital||{};hospitalMeet=data.online===true;
 }catch{}finally{clearTimeout(timer)}
}
// The two gate promises each bind exactly one meeting. A new selection must
// obtain a fresh one-meeting session, with no source hint or draft in the URL.
const waitingFor=new Set([true,false]);
let gateLife=new AbortController();
let activePick=null,navLocked=true,switching=false,activeRevision=0;
// Same authenticated document only. Never persist an ID or accept it as a proof.
const followingJobs=new Map();
const editorAccess=m=>!!m&&['admin','chief','doctor'].includes(s.actor.role)&&!s.actor.secondary&&!s.actor.unassigned&&s.can(m).draft;
function editorLane(m,handOnly=false){
 if(!loaded||!present()||!editorAccess(m))return '';
 if(m.id===selected&&!handOnly)return 'current';
 const z=states[m.id],ai=eligible.has(m.id),hand=handIds.has(m.id);
 if(Number.isSafeInteger(z?.approved)&&records.has(m.id)&&
    (records.get(m.id)?.version??0)!==z.approved)return '';
 if(held(m))return !handOnly&&ai?'audit':'';
 if(!Number.isSafeInteger(z?.approved)||z.approved<0||!Number.isSafeInteger(z?.draft)||z.draft<0)return '';
 // An earlier check-only summary must not resurrect a manual fallback.
 if(followingJobs.has(m.id)&&!z?.draft&&(handOnly||!ai))return '';
 if(!records.has(m.id)&&!headers.has(m.id))return '';
 if(z?.auditOnly===true){
  return hand&&legacyEdit(z)&&listing(m.id)?.version===z.approved?'hand':'';
 }
 if(!canHand(z)&&!aiOpen(z))return '';
 if(resumed(z))return !handOnly&&ai&&aiOpen(z)?'ai':'';
 if(!handOnly&&aiOpen(z)){
  if(waitingFor.has(false))return '';
  if(ai)return 'ai';
 }
 return hand?'hand':'';
}
// The initial lists guide navigation only. Every later selection obtains
// its own current eligibility and proof, never the previous editor's session.
function attachmentsBusy(){
 return [...($('presentationsEditor')?.querySelectorAll('button,input')||[])].some(b=>b.disabled);
}
async function leaveEditor(){
 const old=activePick,life=gateLife,epoch=s.pauseEpoch;
 if(switching||navLocked||s.suspended||!present())return false;
 if(attachmentsBusy()){say('請等本場附件操作完成再切換。');return false}
 switching=true;
 try{
  if(old&&!await old.leave())return false;
  if(!present()||s.suspended||epoch!==s.pauseEpoch||activePick!==old||life!==gateLife||navLocked||attachmentsBusy()){
   old?.cancelLeave?.();return false;
  }
  const follow=old?.acceptedJob?.();
  if(follow){
   // Detach only after confirmed acceptance. Reopening now routes to audit,
   // not the original source selector. No follow-up in a closed editor.
   if(!states[selected]||!eligible.has(selected)||manualActive!==false){old?.cancelLeave?.();return false}
   followingJobs.set(selected,follow);
   states[selected]={...states[selected],reason:'task'};
  }
  old?.dispose?.();life.abort();gateLife=new AbortController();
  activePick=null;choose=handPick=null;selected='';manualActive=null;
  activeRevision=0;navLocked=true;requested=null;route.file='';
  $('r34').replaceChildren();$('record').replaceChildren();choosePreview(null,null);
  $('month').disabled=false;$('editorEmpty').hidden=false;
  for(const hand of waitingFor)arm(hand);
  return true;
 }catch{old?.cancelLeave?.();if(present())say('無法切換，請保留本頁並核對目前修改。');return false}
 finally{switching=false}
}
async function closeEditor(){
 if(!selected||!await leaveEditor()||!present())return;
 focusSection('panel');render();returnToRow();say('請選擇月份及場次。');
}
async function openEditor(m,handOnly=false){
 const lane=editorLane(m,handOnly);
 if(!lane||switching||s.suspended)return;
 if(lane==='current')return chooseMeeting(m.id);
 if(!/^[A-Za-z0-9_-]{1,128}$/.test(m.id))return;
 if(selected&&!await leaveEditor()){
  if(present()&&selected&&!switching)chooseMeeting(selected);
  return;
 }
 if(!present()||s.suspended||selected)return;
 if(editorLane(m,handOnly)!==lane){focusSection('panel');render();say('場次或權限已變更，請重新核對。');return}
 launch(m,lane==='hand');
}
function chooseMeeting(id){
 focusId=id;render();
 if(selected===id)focusSection('writing');
}
function launch(m,hand){
 const next=hand?handPick:choose;
 if(!present()||s.suspended||selected||!editorAccess(m)||!(hand?handIds:eligible).has(m.id))return;
 if(hand?editorLane(m,true)!=='hand':!['ai','audit'].includes(editorLane(m)))return;
 requested=null;
 if(route.mid!==m.id||hand)route.file='';
 selected=focusId=m.id;manualActive=hand;setSharedMonth(m.date.slice(0,7));choose=handPick=null;
 $('month').disabled=true;$('editorEmpty').hidden=true;focusSection('writing');say('正在核對本場紀錄…');
 if(next)next(selected);else arm(hand,selected);
 render(true);
}
let deferredList=false;
function render(editorOnly=false){
 if(!present())return;
 const scope=monthRows().filter(m=>team()||s.actor.role==='shared'||m.doctorId===s.actor.doctorId||records.get(m.id));
 const f=$('filter').value,colors=s.view.schedule.meeting_colors||{},ym=$('month').value;
 const workspaceMeeting=$('workspaceMeeting'),current=scope.find(m=>m.id===focusId);
 const meetings=scope,selectedId=focusId,selectedRecord={record:listing(focusId)};
 const draftInfo=new Map(scope.filter(m=>Number.isSafeInteger(states[m.id]?.draft)).map(m=>[m.id,states[m.id].draft]));
 if(selected&&activeRevision>0)draftInfo.set(selected,activeRevision);
 const realTopic=t=>typeof t==='string'&&!['未定','待定','尚未決定'].includes(t.trim())?t.trim():'';
 const todayTW=new Date(Date.now()+28800000).toISOString().slice(0,10);
 function notYet(m,a){
  const z=states[m.id];
  return a===null&&s.months.includes(ym)&&m.date?.slice(0,7)===ym&&m.date>todayTW&&
   !draftInfo.get(m.id)&&!held(m)&&!resumed(z)&&!z?.auditOnly&&
   !['locked','hold','written','changed','task','result','revoked'].includes(z?.reason)&&
   !z?.approved&&(!editorAccess(m)||z?.draft===0);
 }
 function workspaceInfo(){
 const m=meetings.find(x=>x.id===selectedId)||selectedRecord?.record;workspaceMeeting.replaceChildren();
 if(!m){el('span','尚未選定晨會｜請從清單選擇',workspaceMeeting).className='workspace-empty';return;}
 const info=el('div','',workspaceMeeting);info.className='workspace-main';el('small','目前選定的晨會',info);const title=el('strong',`${m.date} ｜ ${displayType(m.type,hospitalPolicy)}`,info);title.className='workspace-title';if(/^#[0-9a-f]{3,8}$/i.test(colors[m.type]||''))title.style.setProperty('--meeting-color',colors[m.type]);el('div',`${m.doctorName}　${m.time||''}`,info).className='workspace-sub';
 const state=el('div','',workspaceMeeting);state.className='workspace-state';const official=selectedRecord?.record;el('strong',official?`已審核 V${official.version}`:official===undefined?'待核對':draftInfo.get(selectedId)>0?'草稿':notYet(m,official)?'日期未到':'未審核',state);if(official&&listing(selectedId)?.version!==official.version)el('small','歷史版本',state);if(realTopic(m.topic))el('small',realTopic(m.topic),info).className='workspace-topic';
}

 workspaceInfo();
 if(current){
  const a=el('a','返回錄影管理',workspaceMeeting);
  a.href='./recordings.html?meeting='+encodeURIComponent(current.id);a.className='inline-link';
 }
 $('monthExportDetails').querySelector('summary').textContent=ym?ym.slice(0,4)+' 年 '+Number(ym.slice(5))+' 月｜整月文件下載':'整月文件下載';
 const list=$('meetings');
 // Only selection/lock changed. Refresh the visible heading now. Keep existing
 // actions in sync, and rebuild the month on return, before it is displayed.
 if(editorOnly&&selected&&$('panel').hidden){
  deferredList=true;
  for(const b of list.querySelectorAll('button'))if(b.dataset.editMeeting)
   b.disabled=b.dataset.editMeeting!==selected&&navLocked;
  return;
 }
 deferredList=false;
 list.replaceChildren();
 const writing=rows.find(m=>m.id===selected);
 if(writing){
  const note=el('div','',list);note.className='actions';
  el('span',(held(writing)?'原任務查詢':'編輯中')+' · '+title(writing),note);
  el('button','返回本場',note).onclick=()=>chooseMeeting(selected);
  if(navLocked)el('small','請先完成本場核對，再切換編輯。',note).setAttribute('role','status');
 }
 let done=0,missing=0,ready=0,docsUnknown=0;
 for(const original of scope){
  const m={...original,courseCategory:states[original.id]?.fields?.courseCategory??original.courseCategory,location:states[original.id]?.fields?.location??original.location};
  const a=listing(m.id),z=states[m.id],k=m.id+'@'+a?.version;
  const proof=a&&z?.approved===a.version;
  const docs=a&&(proof&&z.ready===true||savedFiles.get(k)?.size===2);
  if(a)done++;else if(a===undefined)missing++;
  const unverified=a&&!docs&&(!proof||typeof z.ready!=='boolean');
  if(docs)ready++;else if(unverified)docsUnknown++;
  if(f==='mine'&&m.doctorId!==s.actor.doctorId||f==='approved'&&!a||f==='pending'&&a!==null||f==='generating'&&k!==runningExport)continue;
   const row=el('article','',$('meetings'));row.className='minute-row';row.dataset.meetingId=m.id;const info=el('div','',row);info.className='minute-info';const head=el('div','',info);head.className='minute-head';const pick=el('button','選取',head);pick.type='button';pick.className='meeting-select';pick.setAttribute('aria-label','選取 '+m.date+' '+displayType(m.type,hospitalPolicy));pick.onclick=()=>chooseMeeting(m.id);row.onclick=ev=>{if(!ev.target.closest('button,a,input,select,textarea'))chooseMeeting(m.id);};const when=el('span',m.date,head);when.className='minute-date';if(m.time)el('small',m.time,when).className='minute-time';const type=el('span',displayType(m.type,hospitalPolicy),head);type.className='minute-type';if(/^#[0-9a-f]{3,8}$/i.test(colors[m.type]||''))type.style.setProperty('--meeting-color',colors[m.type]);const sub=el('div','',head);sub.className='minute-sub';const person=el('div','',sub);person.className='minute-person';
 el('span',m.doctorName,person).className='doctor-name';
 const details=el('div','',sub);details.className='minute-meta';
 const course=effectiveCourse(m,hospitalPolicy);
 if(course)el('small','課程：'+course,details);
 if(hospitalPolicy.showList===true)el('small',locationFor(m,hospitalPolicy,hospitalMeet),details).className='minute-location';

  if(m.id===focusId)row.classList.add('selected');
  pick.setAttribute('aria-pressed',String(m.id===focusId));
  const overdueNow=overdue(m.date,new Date());
  const draft=a===null&&selected===m.id&&activeRevision>0?activeRevision:a===null&&z?.approved===0&&Number.isSafeInteger(z.draft)?z.draft:null;
  const future=notYet(m,a);
  const state=future?'日期未到':a?'已審核 V'+a.version+(proof&&z.revision?' · 修訂中':''):a===undefined?checking?'核對中':'待確認':
   draft===null?(editorAccess(m)?'待確認':'未審核'):draft>0?'草稿'+(overdueNow?' · 逾期':''):overdueNow?'逾期未建立':'未建立';
  const status=el('span',a?'':state,sub);status.className='minute-state '+(a?'done':future?'future':draft?'draft':'pending');
  const view=()=>{if(!present()||!row.isConnected||s.suspended)return;focusId=m.id;render();show(m)};
  if(a){
   const sbtn=el('button',state,status);sbtn.className='minute-status';sbtn.onclick=view;
   const ds=el('small',runningExport===k?'正在生成文件':docs?'文件已備妥':savedFiles.get(k)?.has('pdf')?'PDF 已備妥':savedFiles.get(k)?.has('docx')?'Word 已備妥':unverified?'文件狀態待確認':'可選取文件核對',sub);
   ds.className='document-progress';ds.dataset.documentId=m.id;ds.dataset.version=String(a.version);ds.setAttribute('role','status');
  }
  if(realTopic(m.topic))el('div',realTopic(m.topic),head).className='minute-topic';
  const actions=el('div','',row);actions.className='minute-actions';
  const access=editorAccess(m),lane=editorLane(m);
  if(access&&lane){
   const existing=!!a||draft>0||resumed(z)||z?.reason==='written';
   const text=held(m)?'查詢原任務':existing?'編輯晨會紀錄':'建立晨會紀錄';
   const b=el('button',text,actions);b.type='button';
   b.dataset.editMeeting=m.id;b.disabled=!!selected&&selected!==m.id&&navLocked;
   b.onclick=()=>openEditor(m);
  }
  if(a)el('button','查看晨會紀錄',actions).onclick=view;
  fileControls?.(actions,m,a);
  if(access&&a&&z?.auditOnly===true){
   const msg=lane==='hand'||lane==='current'&&legacyEdit(z)?'原核定版本保留，可人工修訂。':
    waitingFor.has(true)?'正在核對歷史紀錄…':'歷史紀錄可查閱，修訂資格或原任務待核對。';
   el('small',msg,status).className='ai-list-state';
  }
  if(access&&(!a||resumed(z)||held(m)||z?.reason==='locked')&&!(a&&z?.reason==='result'&&z.afterApproval==='absorbed')){
   const note=!loaded?'正在核對可用來源…':!z?'來源狀態待確認':held(m)?reason(m,z):resumed(z)?
     z.reason==='result'?(a?({pending:'核定後的重寫進行中',ready:'核定後的新稿待比較',adopted:'已存修訂待核定',withdrawn:'重寫已撤回'})[z.afterApproval]||'新版狀態待核對':'AI 稿件已完成'):'已有 AI 任務，只查原進度':
     z?.reason==='check'&&eligible.has(m.id)?'可在編輯器選擇 AI 撰寫':reason(m,z);
   if(!future)el('small',note,status).className='ai-list-state';
   if(pairState(z)&&s.can(m).pair&&['share','missing'].includes(z.reason)){
    const link=el('a',z.reason==='missing'?'＋ 新增錄影':'配對／確認',actions);
    link.href='./recordings.html?meeting='+encodeURIComponent(m.id);link.className='inline-link';
   }
  }
 }
 fileControls?.reanchor?.();
 const unknown=missing>0||monthRows().some(m=>!records.has(m.id)&&!headers.has(m.id));
 const progress=$('progress');
 const noSummary=scope.some(m=>editorAccess(m)&&(!states[m.id]?.reason||
  !Number.isSafeInteger(states[m.id].approved)||!Number.isSafeInteger(states[m.id].draft)));
 progress.dataset.phase=checking?'checking':unknown||docsUnknown||noSummary?'partial':'ready';
 progress.textContent=unknown?
  (done?'已核對 '+done+' 場審核完成，':'')+(checking?'正式紀錄與文件核對中…':'仍有場次待確認，請重新整理。'):
  '已審核紀錄 '+done+' / '+scope.length+' 場｜正式文件 '+(docsUnknown?(ready?ready+' 場已備妥，':'')+docsUnknown+' 場待確認':ready+' / '+scope.length+' 場')+(noSummary?'｜場次摘要待確認':'');
 results();
 if(loaded&&requested&&!selected&&(!checking||records.has(requested)||headers.has(requested))){
  const m=scope.find(m=>m.id===requested);
  if(!m){requested=null;say('無法開啟該場，請核對月份及權限。');return}
  if(route.mode==='edit'||route.mode==='hand'){
   const hand=route.mode==='hand';
   if(!editorLane(m,hand)){
    if(editorAccess(m)&&waitingFor.size)return;
    requested=null;focusId=m.id;say('場次或權限已變更，請重新核對後從清單選擇。');return;
   }
   requested=null;
   queueMicrotask(()=>{if(present()&&!selected&&ym===$('month').value)openEditor(m,hand)});
   return;
  }
  if(route.mode==='ai'&&route.file&&!resumed(states[m.id])&&states[m.id]?.hint!==true){
   requested=null;focusId=m.id;route.file='';say('此來源已異動、未確認分享或不符合資格。請在原場重新核對。');
   queueMicrotask(()=>{render();list.querySelector('.selected')?.scrollIntoView({block:'center'})});return;
  }
  if(route.mode==='ai'&&editorAccess(m)&&waitingFor.size)return;
  if(route.mode==='ai'&&(!choose||!eligible.has(m.id)||(!aiOpen(states[m.id])&&!held(m)))){
   focusId=m.id;const sameRow=[...list.children].find(x=>x.dataset.meetingId===m.id);
   sameRow?.classList.add('selected');sameRow?.scrollIntoView({block:'center'});say(reason(m,states[m.id]));return;
  }
  requested=null;
  
  queueMicrotask(()=>{
   if(!present()||selected||ym!==$('month').value)return;
   focusId=m.id;
   if(route.mode==='ai')launch(m,false);
   else{render();if(listing(m.id))show(m);else list.querySelector('.selected')?.scrollIntoView({block:'center'})}
  });
 }
}
async function loadMonth(reset=false){
 if(!present())return;
 metadataAbort?.abort();generation++;const n=generation,ym=$('month').value,batch=monthRows();
 const current=()=>present()&&n===generation&&ym===$('month').value;
 if(reset){records.clear();savedFiles.clear()}
 if(reset)seenVersions.clear();
 else for(const [id,a] of [...headers,...records])if(a)seenVersions.set(id,Math.max(a.version,seenVersions.get(id)||0));
 const prior=seenVersions;
 headers.clear();previewIntent++;
 for(const m of batch)records.delete(m.id);
 states={};loaded=false;checking=true;hospitalPolicy={};hospitalMeet=false;pending.clear();runningExport='';
 if(!selected)focusId='';choosePreview(null,null);
 all=false;searchId++;$('find').disabled=false;
 $('record').replaceChildren();$('search').value='';
 const summary=metadata(ym,n);
 await Promise.resolve();
 if(!current())return;
 render();
 // Actors without a monthly projection still need their original document checks.
 let repaint=false;
 const progress=()=>{if(!current()||repaint)return;repaint=true;
  queueMicrotask(()=>{repaint=false;if(current()&&!s.suspended&&checking)render(true)});
 };
 const early=new Map(batch.filter(m=>!editorAccess(m)).map(m=>[m.id,read(m).finally(progress)]));
 // Keep a read-only escape at 1.5 s. Prioritize an explicitly selected meeting,
 // otherwise show the first verified row. No fan-out across every editable row.
 const fallback=setTimeout(()=>{
  if(!current()||loaded)return;
  const m=batch.find(x=>x.id===(requested||focusId))||batch[0];
  if(!m||early.has(m.id))return;
  if(prior.has(m.id))return;
  const job=read(m);early.set(m.id,job);
  job.then(row=>{if(current()&&!loaded&&row)render()});
 },1500);
 try{await summary}finally{clearTimeout(fallback)}
 if(!current())return;
 for(const m of batch){
  const z=states[m.id],v=z?.approved;
  // Recheck only an earlier positive head which the newer summary has advanced.
  if(early.has(m.id)&&Number.isSafeInteger(v)&&v>0){
   const first=early.get(m.id);
   const older=records.get(m.id)?.version<v;
   if(older)dropHead(m);
   early.set(m.id,first.then(a=>{
    if(!current())return;
    if((a&&a.version<v)||a===undefined){
     dropHead(m);return read(m,v);
    }
    return a;
   }));
  }
 }
 function dropHead(m){
  records.delete(m.id);
  if(focusId===m.id){previewIntent++;$('record').replaceChildren();choosePreview(null,null);$('pdfPreview').hidden=true}
 }
 // A late positive head must never be treated as an empty slot.
 for(const m of batch)if(records.get(m.id)===null&&states[m.id]?.approved>0){
  records.delete(m.id);
  const version=states[m.id].approved;
  // The first read ended empty. Wait for its pending slot to clear, then
  // recheck just this approved head once through the same bounded reader.
  if(early.has(m.id)&&Number.isSafeInteger(version)){
   const first=early.get(m.id);
   early.set(m.id,first.then(()=>current()?read(m,version):undefined));
  }
 }
 const remaining=[];
 for(const m of batch){
  if(early.has(m.id)){
   if(!records.has(m.id))remaining.push(early.get(m.id));
   continue;
  }
  const z=Object.hasOwn(states,m.id)&&states[m.id];
  // panel.status verified the keyed meeting, role, identity fields and approved
  // version on the server. Only use a complete positive projection to draw a row.
  if(z&&z.approved>=(prior.get(m.id)||0)&&editorAccess(m)&&(legacyEdit(z)||(!z.auditOnly&&['written','result','locked'].includes(z.reason)))&&
     Number.isSafeInteger(z.approved)&&z.approved>0&&Number.isSafeInteger(z.draft)&&z.draft>0&&
     typeof z.revision==='boolean'&&typeof z.ready==='boolean'&&!records.has(m.id)&&!pending.has(m.id)){
   headers.set(m.id,{version:z.approved});continue;
  }
  if(z&&prior.has(m.id)&&z.approved<prior.get(m.id)){
   remaining.push(read(m).then(a=>{if(current()&&(!a||a.version<prior.get(m.id)))records.delete(m.id)}));continue;
  }
  if(z&&z.approved===0&&z.ready===false&&Number.isSafeInteger(z.draft)&&z.draft>=0&&
     !z.auditOnly&&(canHand(z)||aiOpen(z)||['locked','task'].includes(z.reason))&&
     !records.has(m.id)&&!pending.has(m.id))records.set(m.id,null);
  else remaining.push(read(m));
 }
 loaded=true;
 if(!requested&&!selected&&(choose||handPick))say('請選擇月份及場次。');
 if(remaining.length){
  render();
  await Promise.all(remaining.map(job=>job.finally(progress)));
  if(!current())return;
 }
 checking=false;render();if($('search').value.trim())$('search').oninput();
}
// The full approved titles belong to the explicit search view, not the landing list.
async function lookupTitles(){
 if(!present()||s.suspended||!headers.size)return;
 const n=++inputSeq,g=generation,epoch=s.pauseEpoch;
 await Promise.all(monthRows().filter(m=>headers.has(m.id)&&!records.has(m.id)).map(m=>read(m,headers.get(m.id).version)));
 if(present()&&generation===g&&inputSeq===n&&s.pauseEpoch===epoch&&!s.suspended)results();
}
async function search(){
 if(!present())return;
 previewIntent++;
 const n=++searchId;
 $('find').disabled=true;$('record').replaceChildren();$('count').textContent='正在查詢正式紀錄…';
 for(let i=0;i<rows.length;i+=6){
  if(n!==searchId||!present())return;
  await Promise.all(rows.slice(i,i+6).map(m=>read(m)));
 }
 if(n!==searchId||!present())return;
 all=true;$('find').disabled=false;results();
}
function closeLink(){
 add($('r34'),'button','返回場次清單').onclick=closeEditor;
}
function arm(hand,target=''){
 const signal=gateLife.signal;
 const scoped=Object.create(s,{editorSignal:{value:signal},valid:{get:()=>!signal.aborted&&present()}});
 edit(hand,target,scoped).catch(()=>{
  if(!scoped.valid)return;
  if(waitingFor.delete(hand)&&loaded)render();
  if(selected?manualActive!==hand:!!(choose||handPick))return;
  say(selected?'本場狀態待確認，請勿重送。':'可查閱正式紀錄，目前未取得可編輯場次。');
  if(selected){navLocked=false;closeLink();render()}
 });
}
async function edit(hand,target,scoped){
 const gate=await (hand?openHand:openGate)(scoped,profile,options=>new Promise((resolve,reject)=>{
  if(!scoped.valid)return reject(Error('session'));
  if(target){
   if(s.suspended||target!==selected||!options.some(m=>m.id===target)||!editorAccess(s.view.live.get(target)))return reject(Error('scope'));
   return resolve(target);
  }
  waitingFor.delete(hand);
  for(const m of options)(hand?handIds:eligible).add(m.id);
  if(!selected){if(hand)handPick=resolve;else choose=resolve;}
  if(loaded)render();
  if(!requested&&!selected)say(loaded?'請選擇月份及場次。':'正在核對本月場次…');
 }),id=>states[id]);
 if(!scoped.valid)return;
 if(!gate&&target)throw Error('scope');
 if(!gate){if(waitingFor.delete(hand)&&present()&&loaded)render();if(!selected&&!choose&&!handPick)say('目前沒有已開放編輯的場次，可查閱正式紀錄。');return}
 const {session,host,base,mid}=gate,m=session.view.live.get(mid);
 if(!present()||mid!==selected||!s.can(m).draft)throw Error('scope');
 if(held(m)){
  const jobs=createJobService(session,host.binding,host.send,host.projectId);
  const label={reservation:'已有保留紀錄',admission:'已有受理紀錄',queue:'佇列紀錄待核對',claim:'已有領取紀錄',generation:'已有生成紀錄',result:'已有結果紀錄',recorded:'已有存稿紀錄',diverged:'紀錄待核對'};
  const initial=states[mid],ordinary=initial?.reason==='task'&&!initial.auditOnly&&!initial.approved&&!initial.draft;
  const current=()=>present()&&session.valid&&!s.suspended&&selected===mid&&activePick===pendingPick&&
    states[mid]===initial&&s.can(m).draft&&!switching;
  let watch,more=true;
  const pendingPick={leave:async()=>present(),dispose:()=>{more=false;watch?.stop()}};
  activePick=pendingPick;navLocked=false;render();
  const phase=await jobs.audit(mid);
  if(!current())return;
  say(m.date+' · '+label[phase]+'。僅查原任務，請勿重送。');closeLink();
  if(!ordinary||phase==='diverged')return;
  let previous=phase;
  watch=followAccepted(current,()=>more,async fresh=>{
   try{
    const next=previous==='recorded'?previous:await jobs.audit(mid);
    if(!fresh())return;
    if(next==='diverged'){more=false;watch.stop();say('紀錄待核對，請勿重送。');return}
    if(next!=='recorded'){say(m.date+' · '+label[next]+'。只查原任務。');return}
    previous=next;
    const receipt=await host.read(mid);
    if(!fresh())return;
    if((followingJobs.has(mid)&&followingJobs.get(mid)!==receipt.anchor?.jobId)||
       receipt.meetingId!==mid||receipt.lane!=='proposal'||receipt.anchor?.meetingId!==mid||
       !/^[a-f0-9]{32}$/.test(receipt.anchor.jobId)||receipt.anchor.revision!==0||receipt.anchor.version!==0){
     more=false;watch.stop();say('原任務或稿件版本已變動，請重新開啟本場。');return;
    }
    more=false;watch.stop();
    states[mid]={...initial,reason:'result'};
    navLocked=true;render();startEditor(receipt.anchor.jobId);
   }catch{if(fresh())say('原結果待核對，請勿重送。')}
  });
  watch.begin(phase==='recorded'?0:1500);return;
 }
 startEditor();
 function startEditor(expectedJob=null){
 const pick={expectedJob:expectedJob||followingJobs.get(mid)||null,googleClientId,approvalProfile:hand?null:profile,value:mid,disabled:false,attach:(root,guard,changed)=>mountPresentations(root,{auth:s.auth,meetingId:mid,editable:s.can(m).upload&&canAttach(states[mid]),admin:s.actor.admin,guard:()=>!s.suspended&&guard()&&present()&&session.valid&&mid===selected,onChange:changed}),clearFiles:clearPresentationPreviews,file:!hand&&typeof route!=='undefined'?route?.file:null};
 let approvedRevision=null;
 activePick=pick;
 pick.close=()=>activePick===pick&&closeEditor();
 pick.unavailable=()=>{if(activePick===pick&&session.valid){navLocked=false;closeLink();render()}};
 pick.navState=({locked,revision,bound})=>{
  if(!present()||activePick!==pick||selected!==mid)return;
  const r=Number.isSafeInteger(revision)&&revision>=0?revision:activeRevision;
  if(navLocked===!!locked&&r===activeRevision)return;
  if(!locked&&r>(states[mid]?.draft??0)&&states[mid]){
   const z=states[mid];
   // Only the editor's validated revision may change this local status.
   // A saved draft opened from the source picker must return to its original lane.
   const reason=z.reason==='check'?(bound?'result':'written'):z.reason;
   states[mid]={...z,draft:r,reason,revision:approvedRevision===null?z.revision:r>approvedRevision};
  }
  navLocked=!!locked;activeRevision=r;render(true);
 };
 if(hand)pick.aiReason=legacyEdit(states[mid])?'保留原 AI 任務及核定版本，不會重送 AI。':states[mid]?.reason==='check'?'目前使用人工編輯模式。':reason(m,states[mid]);
 else if(states[mid]?.reason==='check'&&editorLane(m,true)==='hand')pick.enterHand=()=>openEditor(m,true);
 pick.onchange=async receipt=>{
  try{
   const r=receipt?.documents?receipt:await host.read(mid);
   if(!session.valid||!present()||activePick!==pick||selected!==mid||pick.value!==mid||r.meetingId!==mid)return;
   const head=r.documents['minutesApproved/'+mid]??null,a=clean(m,head);
   approvedRevision=Number.isSafeInteger(head?.draftRevision)?head.draftRevision:null;
   if(a&&receipt?.documents&&a.version>(states[mid]?.approved??0)){
    states[mid]={...states[mid],approved:a.version,ready:false,revision:false,afterApproval:'absorbed'};
   }
   const changed=listing(mid)?.version!==a?.version||(!a&&listing(mid)===undefined);
   headers.delete(mid);records.set(mid,a);choosePreview(m,a);$('record').replaceChildren();
   if(changed)render();
   say('本場紀錄已核對');return r;
  }catch{
   if(session.valid&&activePick===pick){say('無法核對本場紀錄，請勿重送。');pick.unavailable()}
  }
 };
 connect(session,base,review,pick,host);
 }
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('session-stopped',()=>{followingJobs.clear();gateLife.abort();generation++;searchId++;records.clear();headers.clear();seenVersions.clear();pending.clear();rows=[];metadataAbort?.abort();states={};savedFiles.clear();handIds.clear();handPick=null;eligible.clear();choose=null},{once:true});
await s.authorize('minutes');
identity=s.actor;principal=s.auth.currentUser;
s.recovery({
 scope:()=>[selected,generation,$('month').value].join('|'),
 state:()=>activePick?.mutationState?.()||'idle',
 verify:async()=>{
  if(!present())return false;
  if(!selected)return true;
  const pick=activePick,m=s.view.live.get(selected);
  if(!m||!pick?.reverify||!s.can(m).draft)return false;
  if(pick.mutationState?.()==='unknown')await pick.checkReceipt?.();
  return pick===activePick&&await pick.reverify()&&pick===activePick;
 }
});
if(present()){
 const u=s.actor;setNavUser(s.navigationUser(),u.admin);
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
 $('month').onchange=()=>{previousRow=null;requested=null;setSharedMonth($('month').value);loadMonth()};
 $('refresh').onclick=()=>loadMonth(true);
 // Repaint at midnight only. Never reload, query, interrupt an edit or renew a grant.
 if(typeof window.setTimeout==='function'){
  let timer;
  const tick=()=>{
   if(!present())return;
   const wait=86400000-(Date.now()+28800000)%86400000+100;
   timer=window.setTimeout(()=>{
    if(!present())return;
    if(!s.suspended)render(true);
    tick();
   },wait);
  };
  window.addEventListener('session-stopped',()=>window.clearTimeout(timer),{once:true});
  tick();
 }
 $('search').oninput=async()=>{
  $('record').replaceChildren();previewIntent++;
  results();
  if($('search').value.trim())await lookupTitles();
 };
 $('search').onfocus=lookupTitles;
 $('search').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();search()}};
 $('find').onclick=search;
 $('workspaceBar').hidden=$('sectionToggles').hidden=$('filterLabel').hidden=false;
 for(const [button,panel] of Object.entries(sections))$(button).onclick=()=>focusSection(panel);
 $('filter').onchange=()=>{previousRow=null;render()};
 $('filter').querySelector('[value="mine"]').disabled=!u.doctorId;
 $('official').prepend($('record'));
 focusSection('panel');
 if(typeof ResizeObserver!=='undefined')new ResizeObserver(()=>document.documentElement.style.setProperty('--workspace-top',$('workspaceBar').getBoundingClientRect().height+'px')).observe($('workspaceBar'));
 fileControls=initFiles(s,focusSection,docState,selectFile,id=>canAttach(states[id]),verifyRecord);tabs();
 if(route.invalid)say('場次連結無效，請從清單手動選擇。');
 const target=rows.find(m=>m.id===requested);
 if(target)$('month').value=target.date.slice(0,7);
 loadMonth();
 if(location.hash==='#progress'&&team())$('progress').scrollIntoView({block:'start'});
 if(!u.secondary&&!u.unassigned&&['admin','doctor','chief'].includes(u.role)){
  say('正在核對可編輯場次…');
  for(const hand of [true,false])arm(hand);
 }else say('可查閱正式紀錄。');
}
