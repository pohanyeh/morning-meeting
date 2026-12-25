import * as s from '../mm46-b219b7e31f4008c2/session.mjs';
import {driveId,driveLinks,validId,SHARED_EMAIL,scanAllowed} from '../mm46-b219b7e31f4008c2/recordings-model.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
import {getSharedMonth,setSharedMonth,setNavUser} from './site-nav.js';
import {googleClientId} from '../mm46-b219b7e31f4008c2/firebase-config.js';
import {doc,getDocFromServer} from '../mm46-b219b7e31f4008c2/readonly.mjs';
import {discover,MEET_SCOPE} from './meet-recordings.mjs';
const $=k=>document.getElementById(k),tell=t=>$('status').textContent=t;
const need=x=>{if(!x)throw Error('HOLD')};
const add=(p,tag,t,c='')=>{const n=document.createElement(tag);n.className=c;n.textContent=t;p.append(n);return n};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b};
const title=m=>[m.date,m.time,m.type,m.doctorName].join(' · ');
const requests=new Set();let actor,user,scope=[],editable=[],rows=[],current=null,waiting=null,loading=false,writing=false;
const live=()=>s.valid&&s.actor===actor&&actor?.enabled&&!actor.secondary&&s.auth.currentUser===user&&user?.uid===actor.loginUid;
async function call(b){
 need(live()&&profile.site+'recordings.html'===location.href.split(/[?#]/)[0]&&profile.projectId===s.db.app.options.projectId);
 need(/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(profile.gateway));
 const token=await user.getIdToken();need(live());
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);requests.add(c);
 try{
  const r=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',mode:'cors',cache:'no-store',
   credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:c.signal,
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(b)});
  need(live()&&!r.redirected&&r.status===200&&r.headers.get('Content-Type')?.split(';')[0]==='application/json');
  const v=await r.json();need(live());return v;
 }finally{clearTimeout(timer);requests.delete(c)}
}
function closePlayer(){
 $('playerPanel').hidden=true;$('playerFrame').removeAttribute('src');
 for(const k of ['openDrive','downloadDrive'])$(k).removeAttribute('href');
}
function play(r){
 if(!live()||!rows.includes(r)||!r.published)return;
 const u=driveLinks(r.fileId);
 $('openDrive').href=u.view;$('downloadDrive').href=u.download;
 $('playerTitle').textContent=r.name||'錄影';$('playerFrame').src=u.preview;
 $('playerPanel').hidden=false;$('playerPanel').scrollIntoView({block:'start'});
}
function hideForm(){
 current=null;$('editPanel').hidden=true;$('file').value=$('original').value=$('size').value='';
 $('sharedConfirmed').checked=$('keepForever').checked=false;
}
function edit(m,r=null){
 if(!live()||writing||loading||waiting||!editable.includes(m.id))return;clearPreview();
 hideForm();closePlayer();current=r||{meetingId:m.id};
 const meet=r?.source==='meet',sel=$('meeting');sel.replaceChildren();
 for(const x of scope)if(editable.includes(x.id)&&(!meet||x.id===m.id))sel.add(new Option(title(x),x.id));
 sel.value=m.id;sel.disabled=meet;
 $('file').value=r?.fileId||'';$('file').readOnly=!!r;
 $('original').value=r?.name||'';$('size').value=r?.sizeBytes>=0?String(r.sizeBytes/1048576):'';
 $('original').readOnly=$('size').readOnly=meet;
 $('sharedConfirmed').checked=!!r?.published;$('keepForever').checked=!!r?.keepForever;
 sel.onchange=()=>{if(sel.value!==m.id)$('sharedConfirmed').checked=false};
 $('editTitle').textContent=meet?'確認 Meet 錄影配對':r?'編輯錄影資料':'人工補登錄影';
 $('editHint').textContent=meet?'只更新配對及管理資料，保留原始時間與來源。':'人工連結不會送 AI。請勿在檔名或連結中留下個資。';
 $('editPanel').hidden=false;$('editPanel').scrollIntoView({block:'start'});
}
function render(){
 if(!live())return;
 const root=$('records'),q=$('search').value.trim().toLowerCase(),f=$('filter').value||'all';
 root.replaceChildren();let n=0;
 for(const m of scope){
  const files=rows.filter(x=>x.meetingId===m.id);
  if((f==='linked'&&!files.some(r=>r.published))||(f==='missing'&&files.length)||(f==='pending'&&!files.some(r=>!r.published)))continue;
  if(q&&![title(m),...files.map(r=>r.name)].join(' ').toLowerCase().includes(q))continue;
  const card=add(root,'article','','meeting-card'),h=add(card,'div','','meeting-head');
  add(h,'strong',title(m));n++;
  if(editable.includes(m.id))button(h,'補登錄影',()=>edit(m));
  if(!files.length)add(card,'p','尚無已登錄錄影','muted');
  for(const r of files){
   if(f==='pending'&&r.published)continue;
   const item=add(card,'div','','recording-card');
   add(item,'strong',r.name||'錄影');
   add(item,'p',[r.source==='meet'?'Meet 匯入':'人工連結',!r.linked?'待配對':r.published?'已確認分享':'待確認分享',r.keepForever?'永久保留標記':'',r.sizeBytes>0?(r.sizeBytes/1048576).toFixed(1)+' MB':''].filter(Boolean).join(' · '),'muted');
   const a=add(item,'div','','actions');
   if(r.published)button(a,'播放錄影',()=>play(r));
   if(r.edit){
    const link=add(a,'a','在 Drive 核對','inline-link');link.href=driveLinks(r.fileId).view;link.target='_blank';link.rel='noopener noreferrer';
    button(a,r.linked?'編輯錄影':'確認配對',()=>edit(m,r));
   }
  }
 }
 if(!n)add(root,'p','本月沒有符合條件的場次。');
 $('counts').textContent='顯示 '+n+' 場 · 本月已確認 '+rows.filter(r=>r.published).length+' 段 · 待處理 '+rows.filter(r=>!r.published).length+' 段';
}
function locks(){
 const busy=writing||loading;
 for(const k of ['saveRecording','closeEdit','month','add','reloadRegistry','scan','importScanned','closeDiscovery'])$(k).disabled=!!waiting||busy;
 $('checkRegistry').hidden=!waiting;$('checkRegistry').disabled=busy;
}
async function load(message){
 if(!live()||loading||writing||waiting)return;
 loading=true;locks();hideForm();closePlayer();clearPreview();$('scanPanel').hidden=true;
 const month=$('month').value;setSharedMonth(month);rows=[];scope=[];editable=[];
 $('records').replaceChildren();$('counts').textContent='';$('managementButtons').hidden=true;
 tell('正在核對本月錄影…');
 try{
  const r=await call({command:'record-list',month});
  need(r.month===month&&Array.isArray(r.rows)&&Array.isArray(r.meetings)&&Array.isArray(r.writable));
  scope=s.currentRows().filter(m=>m.active&&m.date.startsWith(month+'-')&&r.meetings.includes(m.id)).sort((a,b)=>a.date.localeCompare(b.date));
  editable=scope.filter(m=>s.can(m).pair&&r.writable.includes(m.id)).map(m=>m.id);
  rows=r.rows.filter(x=>validId(x.fileId)&&scope.some(m=>m.id===x.meetingId)&&(x.published||editable.includes(x.meetingId)));
  $('managementButtons').hidden=$('add').hidden=!editable.length;
  $('add').onclick=()=>edit(scope.find(m=>editable.includes(m.id)));
  $('scanPanel').hidden=!(editable.length&&scanAllowed(actor,user.email));render();tell(message||'錄影只在你按下播放後載入。配對或補登不會送出 AI。');
 }catch{if(live())tell((message||'')+' 本月清單未取得，請重新讀取。')}
 finally{loading=false;locks()}
}
async function save(check=false){
 if(!live()||writing||loading||(!check&&waiting)||!current)return;
 if(!check){
  try{
   const f=driveId($('file').value),mid=$('meeting').value,keep=$('keepForever').checked,pub=$('sharedConfirmed').checked;
   need(editable.includes(mid)&&(!current.fileId||current.fileId===f));
   if(current.fileId&&current.meetingId!==mid&&pub){tell('變更場次後請先存為待確認。');return}
   const bytes=current.source==='meet'?current.sizeBytes:$('size').value===''?-1:Math.round(Number($('size').value)*1048576);
   need(Number.isSafeInteger(bytes)&&bytes>=-1);
   const name=$('original').value.trim();need(name.length<=240);
   if(!confirm('確認資料已去識別，且配對至 '+title(scope.find(m=>m.id===mid))+'？'+(pub?'已核對 Drive 權限，同意在院內顯示。':'先保留為待確認。')))return;
   waiting={command:'record-save',meetingId:mid,fileId:f,prior:current.prior??null,sharingConfirmed:pub,keepForever:keep,originalName:name,sizeBytes:bytes};
  }catch{tell('請核對 Drive 檔案連結、場次及檔案欄位。');return}
 }
 if(!waiting)return;
 writing=true;locks();
 const w=waiting;
 try{
  const {row}=await call(check?{command:'record-check',meetingId:w.meetingId,fileId:w.fileId}:w);
  need(row?.fileId===w.fileId&&row.meetingId===w.meetingId&&row.published===w.sharingConfirmed&&row.keepForever===w.keepForever&&row.linked&&
    row.revision===(current.revision||0)+1&&row.name===w.originalName&&row.sizeBytes===w.sizeBytes&&row.prior!==w.prior);
  waiting=null;writing=false;await load(check?'已查到相符的錄影資料，沒有重送。':'已儲存並回讀錄影資料。');
 }catch{if(live())tell('結果待核對，請只查詢原結果，勿重送。')}
 finally{writing=false;locks()}
}
let preview=[];
function clearPreview(){preview=[];$('discoveryPanel').hidden=true;$('discoveryRows').replaceChildren()}
function scan(){
 if(!live()||waiting||writing||loading||!scanAllowed(actor,user.email))return;
 if(!window.google?.accounts?.oauth2){
  if(!$('gisRecords')){
   const js=document.createElement('script');js.id='gisRecords';js.src='https://accounts.google.com/gsi/client';
   js.onload=()=>{if(live())tell('請再次按查找，由公用帳號確認授權。')};
   js.onerror=()=>{js.remove();if(live())tell('授權元件未載入，尚未查詢。')};
   document.head.append(js);
  }
  tell('正在準備 Google 授權…');return;
 }
 clearPreview();hideForm();closePlayer();loading=true;locks();
 const month=$('month').value;
 const done=()=>{loading=false;if(live())locks()};
 const fail=()=>{done();if(live())tell('未能核對本月 Meet 清單，未補登任何錄影。')};
 const callback=async response=>{
  try{
   need(live()&&!response.error&&response.access_token);
   const snap=await getDocFromServer(doc(s.db,'settings','meetPrivate'));
   need(live()&&snap.exists()&&snap.metadata.fromCache===false&&!snap.metadata.hasPendingWrites);
   const meetings=scope.filter(m=>editable.includes(m.id));
   const result=await discover({token:response.access_token,meetUrl:snap.data().url,month,meetings,driveMetadata:false,
    fetcher:(url,opts)=>{need(live()&&month===$('month').value);return fetch(url,opts)}});
   need(live()&&month===$('month').value);
   for(const x of result.candidates){
    if(!x.meeting||rows.some(r=>r.fileId===x.fileId))continue;
    const when=new Date(Date.parse(x.startTime)+28800000).toISOString().slice(0,16);
    if(!when.startsWith(x.meeting.date)||new Date(Date.parse(x.endTime)+28800000).toISOString().slice(0,10)!==x.meeting.date)continue;
    const label=add($('discoveryRows'),'label','','check'),box=add(label,'input','');box.type='checkbox';
    add(label,'span',title(x.meeting)+' · '+when.slice(11)+' 開始');
    preview.push({box,item:{meetingId:x.meeting.id,fileId:x.fileId}});
   }
   $('discoveryPanel').hidden=!preview.length;tell('可補登 '+preview.length+' 段，僅列時間可唯一對應者。尚未儲存。');
  }catch{fail()}finally{done()}
 };
 try{
  window.google.accounts.oauth2.initTokenClient({client_id:googleClientId,scope:'openid email '+MEET_SCOPE,include_granted_scopes:false,
   login_hint:SHARED_EMAIL,prompt:'',callback,error_callback:fail}).requestAccessToken();
 }catch{fail()}
}
async function commitBatch(check){
 if(!live()||writing||loading||!scanAllowed(actor,user.email))return;
 if(!check){
  if(waiting)return;
  const items=preview.filter(x=>x.box.checked).map(x=>x.item);
  if(!items.length||items.length>40){tell('請勾選 1 至 40 段。');return}
  if(!confirm('確認這 '+items.length+' 段的場次及去識別條件？只建立待確認連結，不公開、不送 AI。'))return;
  waiting={command:'record-batch',nonce:crypto.randomUUID().replaceAll('-',''),items,month:$('month').value};
 }
 if(!waiting?.items)return;
 writing=true;locks();
 try{
  const r=await call({...waiting,command:check?'batch-check':'record-batch'});
  need(r.nonce===waiting.nonce&&r.count===waiting.items.length);
  waiting=null;writing=false;await load('已核對 '+r.count+' 段待確認連結。');
 }catch{if(live())tell('補登結果待查，請只查原結果，勿重送。')}finally{writing=false;locks()}
}
window.addEventListener('session-stopped',()=>{for(const c of requests)c.abort();rows=[];scope=[];waiting=null;current=null;user=null;actor=null},{once:true});
await s.authorize('recordings');
if(s.valid&&s.actor&&!s.actor.secondary&&!s.actor.unassigned){
 actor=s.actor;user=s.auth.currentUser;setNavUser(actor,actor.admin);
 $('identity').textContent=actor.name||'已登入';$('logout').hidden=false;
 $('logout').onclick=()=>signOut(s.auth);$('closePlayer').onclick=closePlayer;
 $('filter').onchange=render;$('search').oninput=render;$('month').onchange=()=>load();
 $('recordForm').onsubmit=e=>{e.preventDefault();save()};
 $('closeEdit').onclick=hideForm;$('reloadRegistry').onclick=()=>load();
 $('checkRegistry').onclick=()=>waiting?.items?commitBatch(true):save(true);
 $('scan').onclick=scan;$('importScanned').onclick=()=>commitBatch(false);$('closeDiscovery').onclick=clearPreview;
 const months=[...new Set(s.currentRows().filter(m=>m.active).map(m=>m.date.slice(0,7)))].sort();
 for(const m of months)$('month').add(new Option(m,m));
 if(months.includes(getSharedMonth()))$('month').value=getSharedMonth();
 $('controlsPanel').hidden=$('listPanel').hidden=false;await load();
}else if(s.valid)tell('請以有權限的主帳號登入。');
