import {googleClientId} from '../mm46-b219b7e31f4008c2/firebase-config.js';
import {mountPresentations,clearPresentationPreviews} from '../mm-r4-e3287a55404e9c69/presentation-client.mjs';
import {initFiles} from '../mm-r4-e3287a55404e9c69/files.mjs';
let fileControls;
import {openHand} from '../mm-r4-e3287a55404e9c69/hand-gate.mjs';
const handIds=new Set();let handPick=null,manualActive=null;
import * as s from '../mm46-b219b7e31f4008c2/session.mjs';
import {getDocFromServer,doc} from '../mm46-b219b7e31f4008c2/readonly.mjs';
import {matches,normalize,overdue,TYPES} from '../mm46-b219b7e31f4008c2/minutes-model.mjs';
import {attendanceText} from '../mm46-b219b7e31f4008c2/attendance.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {setNavUser,getSharedMonth,setSharedMonth} from '../mm-r4-e3287a55404e9c69/site-nav.js';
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
const sections={toggleList:'panel',toggleEditor:'writing',toggleOfficial:'official',togglePdf:'pdfWorkspace'};
let previewChoice=null;
function choosePreview(m,a,old=false){
 const pane=$('pdfActions');pane.replaceChildren();
 previewChoice=m&&a?{m,a,old}:null;
 $('pdfEmpty').textContent=!m?'請先選定晨會。':!a?'此場晨會尚未審核，請先完成正式紀錄。':
    m.date+' · '+m.type+' · 已審核 V'+a.version;
 if(previewChoice)fileControls?.(pane,m,a,true,old);
}
function openPdfTab(){
 if(!present())return;
 const m=rows.find(x=>x.id===focusId);
 if(!m||previewChoice?.m.id!==m.id||(!previewChoice.old&&previewChoice.a.version!==records.get(m.id)?.version))
    choosePreview(m,records.get(m?.id));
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
  const m=rows.find(x=>x.id===focusId);
  if(m&&previewChoice?.m.id===m.id&&previewChoice.old)show(m,previewChoice.a);
  else if(m&&records.get(m.id))show(m);
  else{focusSection('official');$('record').replaceChildren();say(m?'此場晨會尚未審核。':'請先選定晨會。')}
 };
 $('toggleEditor').onclick=()=>{
  const m=rows.find(x=>x.id===focusId);
  if(m&&editorLane(m))return openEditor(m);
  if(selected)return chooseMeeting(selected);
  focusSection('writing');
  $('editorEmpty').textContent=m?'此場目前沒有可用的編輯權限，請查閱清單提示。':'請先選定晨會。';
 };
}
function focusSection(id){
 if(!present())return;
 for(const [button,panel] of Object.entries(sections)){
  $(panel).hidden=id!==panel;
  $(button).setAttribute('aria-expanded',String(id===panel));
  $(button).classList.toggle('active',id===panel);
 }
}
function show(m,historical=null){
 if(!present())return;
 const a=historical||records.get(m.id),root=$('record');root.replaceChildren();
 if(!a)return;
 focusId=m.id;choosePreview(m,a,!!historical&&a.version!==records.get(m.id)?.version);focusSection('official');
 add(root,'h3',title(m)+' · 已審核 V'+a.version);
 if(a.content.discussionSuggested)add(root,'p','問答及評語為教學建議，非現場發言。');
 for(const [k,label] of Object.entries(labels)){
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
  if(a===undefined){missing++;continue}
  if(!a||!matches(a,q))continue;
  count++;
  add(add(list,'li',''),'button',title(m)+' · '+a.content.topic+' · V'+a.version).onclick=()=>show(m);
 }
 $('count').textContent=(all?'全部月份':'本月')+' · '+count+' 筆正式紀錄'+(missing?'，'+missing+' 場待確認':'');
}
import {displayType,locationFor,effectiveCourse} from '../mm-r4-e3287a55404e9c69/report.mjs';
import {reason,resumed,takeRoute} from './common.mjs';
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
  if(!valid()||data.month!==ym)return;
  states=data.states||{};hospitalPolicy=data.hospital||{};hospitalMeet=data.online===true;
 }catch{}finally{clearTimeout(timer)}
}
// The two gate promises each bind exactly one meeting. A new selection must
// obtain a fresh one-meeting session, with no source hint or draft in the URL.
const waitingFor=new Set([true,false]);
let activePick=null,navLocked=true,switching=false,activeRevision=0;
const editorAccess=m=>!!m&&['admin','chief','doctor'].includes(s.actor.role)&&!s.actor.secondary&&!s.actor.unassigned&&s.can(m).draft;
function editorLane(m,handOnly=false){
 if(!loaded||!present()||!editorAccess(m))return '';
 if(m.id===selected&&!handOnly)return 'current';
 const z=states[m.id],ai=eligible.has(m.id),hand=handIds.has(m.id);
 if(held(m))return !handOnly&&ai&&(!z||resumed(z)||z.reason==='check')?'audit':'';
 if(z?.reason==='locked'||m.date==='2026-12-23')return '';
 if(resumed(z))return !handOnly&&ai?'ai':'';
 if(!handOnly&&(!z||z.reason==='check')){
  if(waitingFor.has(false)||waitingFor.has(true))return '';
  if(ai)return 'ai';
 }
 return hand?'hand':'';
}
async function openEditor(m,handOnly=false){
 const lane=editorLane(m,handOnly);
 if(!lane||switching)return;
 if(lane==='current')return chooseMeeting(m.id);
 if(!selected)return launch(m,lane==='hand');
 if(navLocked||!activePick?.leave||!/^[A-Za-z0-9_-]{1,128}$/.test(m.id))return;
 switching=true;
 try{
  if(await activePick.leave()&&present()){
   location.replace('./minutes.html?'+(handOnly?'handMeeting':'editMeeting')+'='+encodeURIComponent(m.id));
   return;
  }
 }catch{say('無法切換，請保留本頁並核對目前修改。')}
 switching=false;
 if(present())chooseMeeting(selected);
}
function chooseMeeting(id){
 focusId=id;render();
 if(selected===id)focusSection('writing');
}
function launch(m,hand){
 const next=hand?handPick:choose;
 if(!present()||selected||!next||!editorAccess(m)||!(hand?handIds:eligible).has(m.id))return;
 if(hand?editorLane(m,true)!=='hand':!['ai','audit'].includes(editorLane(m)))return;
 requested=null;
 if(route.mid!==m.id||hand)route.file='';
 selected=focusId=m.id;manualActive=hand;setSharedMonth(m.date.slice(0,7));choose=handPick=null;
 $('month').disabled=true;$('editorEmpty').hidden=true;focusSection('writing');render();say('正在核對本場紀錄…');next(selected);
}
function render(){
 if(!present())return;
 const scope=monthRows().filter(m=>team()||s.actor.role==='shared'||m.doctorId===s.actor.doctorId||records.get(m.id));
 const f=$('filter').value,colors=s.view.schedule.meeting_colors||{},ym=$('month').value;
 const workspaceMeeting=$('workspaceMeeting'),current=scope.find(m=>m.id===focusId);
 const meetings=scope,approved=records,selectedId=focusId,selectedRecord={record:approved.get(focusId)};
 const draftInfo=new Map(scope.filter(m=>Number.isSafeInteger(states[m.id]?.draft)).map(m=>[m.id,states[m.id].draft]));
 if(selected&&activeRevision>0)draftInfo.set(selected,activeRevision);
 const realTopic=t=>typeof t==='string'&&!['未定','待定','尚未決定'].includes(t.trim())?t.trim():'';
 function workspaceInfo(){
 const m=meetings.find(x=>x.id===selectedId)||selectedRecord?.record;workspaceMeeting.replaceChildren();
 if(!m){el('span','尚未選定晨會｜請從清單選擇',workspaceMeeting).className='workspace-empty';return;}
 const info=el('div','',workspaceMeeting);info.className='workspace-main';el('small','目前選定的晨會',info);const title=el('strong',`${m.date} ｜ ${displayType(m.type,hospitalPolicy)}`,info);title.className='workspace-title';if(/^#[0-9a-f]{3,8}$/i.test(colors[m.type]||''))title.style.setProperty('--meeting-color',colors[m.type]);el('div',`${m.doctorName}　${m.time||''}`,info).className='workspace-sub';
 const state=el('div','',workspaceMeeting);state.className='workspace-state';const official=selectedRecord?.record;el('strong',official?`已審核 V${official.version}`:draftInfo.get(selectedId)>0?'草稿':'未審核',state);if(official&&approved.get(selectedId)?.version!==official.version)el('small','歷史版本',state);if(realTopic(m.topic))el('small',realTopic(m.topic),info).className='workspace-topic';
}

 workspaceInfo();
 if(current){
  const a=el('a','返回錄影管理',workspaceMeeting);
  a.href='./recordings.html?meeting='+encodeURIComponent(current.id);a.className='inline-link';
 }
 $('monthExportDetails').querySelector('summary').textContent=ym?ym.slice(0,4)+' 年 '+Number(ym.slice(5))+' 月｜整月文件下載':'整月文件下載';
 const list=$('meetings');list.replaceChildren();
 const writing=rows.find(m=>m.id===selected);
 if(writing){
  const note=el('div','',list);note.className='actions';
  el('span',(held(writing)?'原任務查詢':'編輯中')+' · '+title(writing),note);
  el('button','返回本場',note).onclick=()=>chooseMeeting(selected);
  if(navLocked)el('small','請先完成本場核對，再切換編輯。',note).setAttribute('role','status');
 }
 let done=0,missing=0,ready=0;
 for(const original of scope){
  const m={...original,courseCategory:states[original.id]?.fields?.courseCategory??original.courseCategory,location:states[original.id]?.fields?.location??original.location};
  const a=records.get(m.id),z=states[m.id],k=m.id+'@'+a?.version;
  const proof=a&&z?.approved===a.version;
  const docs=a&&(proof&&z.ready===true||savedFiles.get(k)?.size===2);
  if(a)done++;else if(a===undefined)missing++;
  if(docs)ready++;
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
  const state=a?'已審核 V'+a.version+(proof&&z.revision?' · 修訂中':''):a===undefined?'待確認':
   draft===null?'未審核':draft>0?'草稿'+(overdueNow?' · 逾期':''):overdueNow?'逾期未建立':'未建立';
  const status=el('span',a?'':state,sub);status.className='minute-state '+(a?'done':draft?'draft':'pending');
  const view=()=>{focusId=m.id;render();show(m)};
  if(a){
   const sbtn=el('button',state,status);sbtn.className='minute-status';sbtn.onclick=view;
   const ds=el('small',runningExport===k?'正在生成文件':docs?'文件已備妥':savedFiles.get(k)?.has('pdf')?'PDF 已備妥':savedFiles.get(k)?.has('docx')?'Word 已備妥':'選取文件即可產生',sub);
   ds.className='document-progress';ds.dataset.documentId=m.id;ds.dataset.version=String(a.version);ds.setAttribute('role','status');
  }
  if(realTopic(m.topic))el('div',realTopic(m.topic),head).className='minute-topic';
  const actions=el('div','',row);actions.className='minute-actions';
  const access=editorAccess(m),lane=editorLane(m);
  if(access&&lane){
   const existing=!!a||draft>0||resumed(z)||z?.reason==='written';
   const text=held(m)?'查詢原任務':existing?'編輯晨會紀錄':'建立晨會紀錄';
   const b=el('button',text,actions);b.type='button';
   b.disabled=!!selected&&selected!==m.id&&navLocked;
   b.onclick=()=>openEditor(m);
  }
  if(a)el('button','查看晨會紀錄',actions).onclick=view;
  fileControls?.(actions,m,a);
  if(access&&(!a||resumed(z)||held(m)||z?.reason==='locked')){
   const note=!loaded?'正在核對可用來源…':held(m)?reason(m,z):resumed(z)?
     z.reason==='result'?'AI 稿件已完成':'已有 AI 任務，只查原進度':
     z?.reason==='check'&&eligible.has(m.id)?'可在編輯器選擇 AI 撰寫':reason(m,z);
   el('small',note,status).className='ai-list-state';
   if(!held(m)&&s.can(m).pair&&['share','missing'].includes(z?.reason)){
    const link=el('a',z.reason==='missing'?'＋ 新增錄影':'配對／確認',actions);
    link.href='./recordings.html?meeting='+encodeURIComponent(m.id);link.className='inline-link';
   }
  }
 }
 $('progress').textContent='已審核紀錄 '+done+' / '+scope.length+' 場｜正式文件 '+ready+' / '+scope.length+' 場'+(missing?'，'+missing+' 場待確認':'');
 results();
 if(loaded&&requested&&!selected){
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
  if(route.mode==='ai'&&(!choose||!eligible.has(m.id)||(states[m.id]&&!['check','task','result'].includes(states[m.id].reason)))){
   focusId=m.id;const sameRow=[...list.children].find(x=>x.dataset.meetingId===m.id);
   sameRow?.classList.add('selected');sameRow?.scrollIntoView({block:'center'});say(reason(m,states[m.id]));return;
  }
  requested=null;
  
  queueMicrotask(()=>{
   if(!present()||selected||ym!==$('month').value)return;
   focusId=m.id;
   if(route.mode==='ai')launch(m,false);
   else{render();if(records.get(m.id))show(m);else list.querySelector('.selected')?.scrollIntoView({block:'center'})}
  });
 }
}
async function loadMonth(reset=false){
 if(!present())return;
 metadataAbort?.abort();generation++;const n=generation;
 if(reset){records.clear();savedFiles.clear()}
 states={};loaded=false;hospitalPolicy={};hospitalMeet=false;pending.clear();runningExport='';
 if(!selected)focusId='';choosePreview(null,null);
 all=false;searchId++;$('find').disabled=false;
 $('record').replaceChildren();$('search').value='';render();
 await Promise.all([...monthRows().map(read),metadata($('month').value,n)]);
 if(!present()||n!==generation)return;loaded=true;render();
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
  if(!present())return;
  waitingFor.delete(hand);
  for(const m of options)(hand?handIds:eligible).add(m.id);
  if(!selected){if(hand)handPick=resolve;else choose=resolve;}
  render();
  if(!requested&&!selected)say('請選擇月份及場次。');
 }));
 if(!gate){if(waitingFor.delete(hand)&&present())render();if(!selected&&!choose&&!handPick)say('目前沒有已開放編輯的場次，可查閱正式紀錄。');return}
 const {session,host,base,mid}=gate,m=session.view.live.get(mid);
 if(!present()||mid!==selected||!s.can(m).draft)throw Error('scope');
 if(held(m)){
  const jobs=createJobService(session,host.binding,host.send,host.projectId);
  const phase=await jobs.audit(mid);
  if(!session.valid)return;
  const label={reservation:'已有保留紀錄',admission:'已有受理紀錄',queue:'佇列紀錄待核對',claim:'已有領取紀錄',generation:'已有生成紀錄',result:'已有結果紀錄',recorded:'已有存稿紀錄',diverged:'紀錄待核對'};
  activePick={leave:async()=>present()};navLocked=false;render();
  say(m.date+' · '+label[phase]+'。僅查原任務，請勿重送。');closeLink();return;
 }
 const pick={googleClientId,approvalProfile:hand?null:profile,value:mid,disabled:false,attach:(root,guard,changed)=>mountPresentations(root,{auth:s.auth,meetingId:mid,editable:s.can(m).upload&&!['2026-12-22','2026-12-23'].includes(m.date),admin:s.actor.admin,guard:()=>guard()&&present()&&session.valid&&mid===selected,onChange:changed}),clearFiles:clearPresentationPreviews,file:!hand&&typeof route!=='undefined'?route?.file:null};
 activePick=pick;
 pick.navState=({locked,revision})=>{
  if(!present()||activePick!==pick||selected!==mid)return;
  const r=Number.isSafeInteger(revision)&&revision>=0?revision:activeRevision;
  if(navLocked===!!locked&&r===activeRevision)return;
  navLocked=!!locked;activeRevision=r;render();
 };
 if(hand)pick.aiReason=states[mid]?.reason==='check'?'目前使用人工編輯模式。':reason(m,states[mid]);
 else if(states[mid]?.reason==='check'&&editorLane(m,true)==='hand')pick.enterHand=()=>openEditor(m,true);
 pick.onchange=async()=>{
  try{
   const r=await host.read(mid);
   if(!session.valid||pick.value!==mid)return;
   const a=clean(m,r.documents['minutesApproved/'+mid]??null);
   records.set(mid,a);choosePreview(m,a);$('record').replaceChildren();render();
   say('本場紀錄已核對');
  }catch{
   if(session.valid){say('無法核對本場紀錄，請勿重送。');closeLink()}
  }
 };
 connect(session,base,review,pick,host);
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
window.addEventListener('session-stopped',()=>{generation++;searchId++;records.clear();pending.clear();rows=[];metadataAbort?.abort();states={};savedFiles.clear();handIds.clear();handPick=null;eligible.clear();choose=null},{once:true});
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
 $('month').onchange=()=>{requested=null;setSharedMonth($('month').value);loadMonth()};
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
 fileControls=initFiles(s,focusSection,docState,selectFile);tabs();
 if(route.invalid)say('場次連結無效，請從清單手動選擇。');
 const target=rows.find(m=>m.id===requested);
 if(target)$('month').value=target.date.slice(0,7);
 loadMonth();
 if(location.hash==='#progress'&&team())$('progress').scrollIntoView({block:'start'});
 if(!u.secondary&&!u.unassigned&&['admin','doctor','chief'].includes(u.role)){
  say('正在核對可編輯場次…');
  for(const hand of [true,false])edit(hand).catch(()=>{
   if(waitingFor.delete(hand)&&present())render();
   if(!present()||(selected?manualActive!==hand:!!(choose||handPick)))return;
   say(selected?'本場狀態待確認，請勿重送。':'可查閱正式紀錄，目前未取得可編輯場次。');
   if(selected)closeLink();
  });
 }else say('可查閱正式紀錄。');
}
