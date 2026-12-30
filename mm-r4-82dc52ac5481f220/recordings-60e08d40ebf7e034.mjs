import * as s from '../mm-r4-e12b5626c7727e35/ops-session.mjs';
import {driveId,driveLinks,validId,SHARED_EMAIL,scanAllowed,formal,due,expiresOn,policyFrom,suggestedName,localDateTime} from '../mm46-b219b7e31f4008c2/recordings-model.mjs';
import {signOut} from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
import {getSharedMonth,setSharedMonth,setNavUser} from '../mm-r4-e12b5626c7727e35/site-nav.js';
import {googleClientId} from '../mm46-b219b7e31f4008c2/firebase-config.js';
import {doc,getDocFromServer} from '../mm46-b219b7e31f4008c2/readonly.mjs';
const MEET_SCOPE='https://www.googleapis.com/auth/meetings.space.readonly';
const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.meet.readonly';
const $=k=>document.getElementById(k),tell=t=>$('status').textContent=t;
const need=x=>{if(!x)throw Error('HOLD')};
const add=(p,tag,t,c='')=>{const n=document.createElement(tag);n.className=c;n.textContent=t;p.append(n);return n};
const button=(p,t,fn)=>{const b=add(p,'button',t);b.type='button';b.onclick=fn;return b};
const title=m=>[m.date,m.time,m.type,m.doctorName].join(' · ');
const requests=new Set();let actor,user,scope=[],editable=[],rows=[],current=null,waiting=null,loading=false,writing=false;
let epoch=0,reading=false,loadedMonth='',allMonths=false,monthArchive=[];
const live=()=>s.valid&&s.actor===actor&&actor?.enabled&&!actor.secondary&&s.auth.currentUser===user&&user?.uid===actor.loginUid;
async function call(b,seq=epoch){
 need(live()&&profile.site+'recordings.html'===location.href.split(/[?#]/)[0]&&profile.projectId===s.db.app.options.projectId);
 need(/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.run\.app$/.test(profile.gateway));
 const token=await user.getIdToken();need(live()&&seq===epoch);
 const c=new AbortController(),timer=setTimeout(()=>c.abort(),45000);requests.add(c);
 try{
  const r=await fetch(profile.gateway+'/api/manual-minutes',{method:'POST',mode:'cors',cache:'no-store',
   credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:c.signal,
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(b)});
  need(live()&&!r.redirected&&r.status===200&&r.headers.get('Content-Type')?.split(';')[0]==='application/json');
  const v=await r.json();need(live()&&seq===epoch);return v;
 }finally{clearTimeout(timer);requests.delete(c)}
}
function closePlayer(){
 $('playerPanel').hidden=true;$('playerFrame').removeAttribute('src');
 for(const k of ['openDrive','downloadDrive'])$(k).removeAttribute('href');
}
function play(r){
 if(!live()||!rows.includes(r)||(!r.published&&!canChange(r)))return;
 const u=driveLinks(r.fileId);
 $('openDrive').href=u.view;$('downloadDrive').href=u.download;
 $('playerTitle').textContent=r.name||'錄影';$('playerFrame').src=u.preview;
 $('playerPanel').hidden=false;$('playerPanel').scrollIntoView({block:'start'});
}
function hideForm(){
 current=null;$('keepForever').disabled=false;$('sharedConfirmed').disabled=false;$('editPanel').hidden=true;$('file').value=$('original').value=$('size').value='';
 $('sharedConfirmed').checked=$('keepForever').checked=$('bgConsent').checked=false;
}
const manager=()=>actor?.role==='admin'||actor?.role==='shared';
const canConfirm=(r,id)=>manager()&&r?.linked===true&&r.meetingId===id&&r.edit===true&&
 Number.isSafeInteger(r.revision)&&r.revision>0&&/^[a-f0-9]{64}$/.test(r.prior)&&editable.includes(id);
function edit(m,r=null){
 if(!live()||writing||loading||waiting||!m||!editable.includes(m.id)||(r?.published&&!manager()))return;clearPreview();
 hideForm();closePlayer();current=r||{meetingId:m.id};
 const meet=r?.source==='meet',sel=$('meeting');sel.replaceChildren();
 for(const x of scope)if(editable.includes(x.id)&&(!meet||x.id===m.id))sel.add(new Option(title(x),x.id));
 sel.value=m.id;sel.disabled=meet;
 $('file').value=r?.fileId||'';$('file').readOnly=!!r;
 $('original').value=r?.name||'';$('size').value=r?.sizeBytes>=0?String(r.sizeBytes/1048576):'';
 $('original').readOnly=$('size').readOnly=meet;
 $('sharedConfirmed').checked=!!r?.published;$('keepForever').checked=!!r?.keepForever;
 function paintHandoff(){
 const m=selectedMeeting($('meeting').value);
 const share=$('sharedConfirmed');share.disabled=!canConfirm(r,m?.id);
 if(share.disabled)share.checked=false;
 const eligible=!!m&&canPair(m)&&s.can(m).draft&&owner&&$('sharedConfirmed').checked&&!['hold','locked','task','written','result'].includes(states[m.id]?.reason);
 $('bgConsentPanel').hidden=!eligible;
 if(!eligible)$('bgConsent').checked=false;
 const extra=$('bgOtherFiles');extra.replaceChildren();
 if(eligible&&$('bgConsent').checked)el('small','下一步會重新核對本場可用的錄影與 PDF，再由您確認內容及費用。',extra,'muted');
}

 sel.onchange=()=>{if(sel.value!==m.id)$('sharedConfirmed').checked=false;paintHandoff()};
 $('sharedConfirmed').onchange=$('bgConsent').onchange=paintHandoff;paintHandoff();
 $('editTitle').textContent=meet?'確認 Meet 錄影配對':r?'編輯錄影資料':'人工補登錄影';
 $('editHint').textContent=meet?'只更新配對及管理資料，保留原始時間與來源。':'請貼上原歸檔 PDF 內的 Drive 影片連結或檔案 ID，不必重傳。儲存不會送 AI，須另行核准及確認。大小上限 '+policy.maxUploadMB+' MB。請勿在檔名或連結中留下個資。';
 if(!canConfirm(r,m.id))$('editHint').textContent+=' 新增或改配時先存為待確認，再由管理員或公用帳號核對原檔及分享權限。';
 $('editPanel').hidden=false;$('editPanel').scrollIntoView({block:'start'});
}
import {displayType} from '../mm-r4-e3287a55404e9c69/report.mjs';
import {reason,resumed,label,takeRoute,pairState,aiOpen,auditTask} from './common.mjs';
const el=(tag,t,p,c)=>add(p,tag,t,c),text=(id,t)=>$(id).textContent=t;
const selectedMeeting=id=>scope.find(m=>m.id===id);
const canPair=m=>!!m&&editable.includes(m.id),canChange=r=>(!r.published||manager())&&r.edit&&(r.detected?scope.some(m=>m.date===r.date&&canPair(m)):canPair(selectedMeeting(r.meetingId)));
const openEditor=(r,id)=>{
 if(!live()||writing||waiting||loading||r&&(!rows.includes(r)||!canChange(r)))return;
 if(r?.detected){
  const available=scope.filter(m=>m.date===r.date&&canPair(m));
  if(!available.length)return;
  edit(available[0],r);
  const sel=$('meeting');sel.replaceChildren();sel.add(new Option('請選擇場次',''));
  for(const m of available)sel.add(new Option(title(m),m.id));
  sel.value='';sel.disabled=false;$('sharedConfirmed').checked=false;$('sharedConfirmed').disabled=true;
  $('editTitle').textContent='配對／確認';
  $('editHint').textContent='請核對錄影時段，選擇正確場次。配對儲存後再確認分享。';
  return;
 }
 edit(selectedMeeting(id||r.meetingId),r);
};
const route=takeRoute('recordings');
let policy=policyFrom(),hospitalPolicy={},states={},owner=false,prior,focusId=route.mid;
// The protected route accepts only the exact file of a proved single-source task.
function retention(m){
 const z=states[m.id];
 return live()&&actor.role==='admin'&&actor.admin&&s.can(m).pair&&s.can(m).draft&&
   z?.auditOnly===true&&z.reason==='written'&&z.historicalAI===true&&Number.isSafeInteger(z.approved)&&z.approved>0&&
   ['unpaired','pending'].includes(z.sourceState)&&/^[a-f0-9]{64}$/.test(z.retainedPrior)?z:null;
}
function editRetained(m){
 const z=retention(m);
 if(!z||loading||writing||waiting||selectedMeeting(m.id)!==m)return;
 clearPreview();hideForm();closePlayer();
 const share=z.sourceState==='pending';
 current={meetingId:m.id,retained:z,share};
 const sel=$('meeting');sel.replaceChildren();sel.add(new Option(title(m),m.id));sel.value=m.id;sel.disabled=true;
 $('file').readOnly=false;$('original').readOnly=$('size').readOnly=true;
 $('sharedConfirmed').disabled=!share;$('keepForever').disabled=true;
 $('bgConsentPanel').hidden=true;$('bgOtherFiles').replaceChildren();
 sel.onchange=$('sharedConfirmed').onchange=$('bgConsent').onchange=null;
 $('editTitle').textContent=share?'確認原錄影分享':'補登原錄影';
 $('editHint').textContent='只接受原任務的同一檔案。'+(share?'請再次貼入原檔並核對 Drive 限制分享後勾選。':'先儲存為待確認，不變更分享。')+'保留核定版本，不送 AI。';
 $('editPanel').hidden=false;$('editPanel').scrollIntoView({block:'start'});
}
async function saveRetained(check){
 if(!live()||writing||loading)return;
 if(!check){
  if(waiting||!current?.retained)return;
  const {meetingId:id,retained:z,share}=current,m=selectedMeeting(id);
  if(!m||retention(m)!==z||$('meeting').value!==id)return;
  let file;
  try{file=driveId($('file').value);need(validId(file))}catch{tell('請填入原任務正確的 Drive 影片連結或檔案 ID。');return}
  if($('sharedConfirmed').checked!==share){tell('請先確認原檔為限制分享，且名單正確。');return}
  if(!confirm('已確認資料去識別及原錄影與此場相符？'+title(m)+(share?' 已核對限定分享。':' 僅補登待確認。')+'不更動核定版或重送 AI。'))return;
  waiting={command:'record-save',operation:share?'retained-confirm':'retained-associate',nonce:crypto.randomUUID().replaceAll('-',''),
    body:{meetingId:id,fileId:file,prior:z.retainedPrior,deidentified:true,sharingConfirmed:share}};
 }
 if(!waiting?.operation?.startsWith('retained-'))return;
 const w=waiting,share=w.operation==='retained-confirm';
 writing=true;locks();
 try{
  const a=await call({...w,command:check?'record-check':'record-save'});
  need(a.confirmed===true&&a.nonce===w.nonce&&a.stage===(share?'paired':'pending'));
  waiting=null;writing=false;
  await load(share?'原錄影配對與分享確認已回讀，未送 AI。':'原錄影待確認，未變更分享或送 AI。');
 }catch{if(live())tell('原錄影結果待核對，請僅查原結果。若未確認，重新讀取清單後再核對原檔與權限。')}
 finally{writing=false;locks()}
}
function meetingAI(parent,m,files){
 if(!m)return;
 const id=encodeURIComponent(m.id),z=states[m.id],dest='./minutes.html?';
 const jump=(t,url,cls='')=>{const a=link(parent,t,dest+url+id);a.removeAttribute('target');a.classList.add(cls||'record-link');return a};
 if(z?.approved||!z||!canPair(m)||z.reason==='written')jump('查看晨會紀錄','record=');
 if(actor.role==='shared'){el('small','公用帳號只管理錄影，請用有權主帳號送 AI',parent,'muted');return}
 if(!s.can(m).draft)return;
 if(aiOpen(z)||auditTask(z)){
   const a=jump(label(z),'aiMeeting=','record-ai');
   if(files.length===1&&!resumed(z))a.href+='&aiFile='+encodeURIComponent(files[0].fileId);
  }
 else{
  const b=button(parent,'AI 撰寫晨會紀錄',()=>{});b.disabled=true;
  el('small',reason(m,z),parent,'muted');
 }
}
const link=(parent,s,href)=>{const a=el('a',s,parent,'inline-link');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a;};
const today=()=>localDateTime(new Date().toISOString()).slice(0,10);
function displaySize(bytes){return bytes<0?'大小未記錄':bytes>=1024**3?`${(bytes/1024**3).toFixed(2)} GB`:`${(bytes/1024**2).toFixed(1)} MB`;}
function matching(r,m,q){return !q||[r?.originalName,r?.fileId,r?.date,r?.type,displayType(r?.type,hospitalPolicy),r?.doctorName,m?.date,m?.type,displayType(m?.type,hospitalPolicy),m?.doctorName,m?.topic].some(v=>String(v||'').toLowerCase().includes(q));}
let extraIndex=0;
function renderFile(r,root,group=null){const records=rows,suggestion=suggestedName(r,records);
 const row=el('div','',root,'file-row');row.dataset.fileId=r.fileId;
 const info=el('div','',row),multi=group&&group.files.length>1;
 const name=el('div',r.detected?'待配對 · '+localDateTime(r.startTime)+'–'+localDateTime(r.endTime).slice(-5):multi?'錄影 '+(group.files.indexOf(r)+1):suggestion,info,'file-title');
 if(multi&&r.startTime)name.textContent+=' · '+localDateTime(r.startTime).slice(-5)+(r.endTime?'–'+localDateTime(r.endTime).slice(-5):'');
 name.title='建議歸檔名稱，尚未改動 Google Drive 原始檔';
 const state=el('small',r.published?'已配對'+(r.source==='meet'?' · Google Meet':r.source==='manual-link'?' · 人工補登':''):r.linked?'已配對 · 待確認分享':'待配對',info,r.published?'success':'warning');
 if(due(r,policy,today()))state.textContent+=' · 待清理';
 if(!r.published)el('small','尚未提供全科查閱；請先確認配對及 Drive 限制分享。',info,'warning');
 const acts=el('div','',row,'actions');button(acts,'播放',()=>play(r));
 const l=driveLinks(r.fileId);link(acts,'下載',l.download);
 if(!r.published&&canChange(r))button(acts,'配對／確認',()=>openEditor(r));
 if(r.published&&!multi)meetingAI(acts,selectedMeeting(r.meetingId),[r]);
 const more=el('details','',acts,'record-more'),summary=el('summary','⋯ 更多',more);
 summary.setAttribute('aria-label','更多操作：'+suggestion);
 // Keep the disclosure in the toolbar. Its panel occupies a separate full-width grid row.
 const extra=el('div','',row,'record-extra');
 extra.id='record-extra-'+(++extraIndex);extra.hidden=true;
 summary.setAttribute('aria-controls',extra.id);
 more.addEventListener('toggle',()=>{
  extra.hidden=true;
  if(!more.open||!live()||records!==rows||!more.isConnected||!records.includes(r))return;
  extra.replaceChildren();detailsForCurrentFile();
  extra.hidden=false;
 });
 function detailsForCurrentFile(){
 const meta=el('div','',extra,'record-detail');
 if(multi)el('small',suggestion,meta);
 el('small',`${r.source==='meet'?'Google Meet':'人工補登'}${r.originalName?' · 原始檔名：'+r.originalName:''} · ${displaySize(r.sizeBytes??-1)}`,meta);
 if(r.startTime)el('small',`錄影時間（台灣）：${localDateTime(r.startTime)}${r.endTime?' ～ '+localDateTime(r.endTime):''}`,meta);
 const expiration=expiresOn(r,policy);el('small',r.keepForever?'重要錄影 · 永久保留':!r.meetingId?'未配對 · 暫不計保存期限':!policy.retentionMonths?'依保存政策永久保留':expiration?'保存至 '+expiration:'日期不明 · 暫無法計算期限',meta);
 const menu=el('div','',extra,'actions');link(menu,'Drive 播放',l.view);
 if(group&&!multi&&canPair(group.m)&&!rows.some(x=>x.meetingId===group.m.id&&!x.published))button(menu,'＋ 新增錄影',()=>openEditor(null,group.m.id));
 if(canChange(r)&&r.published)button(menu,'編輯錄影',()=>openEditor(r));

 if(r.source==='manual-link'&&r.published&&r.edit&&canPair(selectedMeeting(r.meetingId))&&owner&&!['hold','task','result','locked','written'].includes(states[r.meetingId]?.reason)){
  const ok=r.consentState==='approve'&&Date.parse(r.consentUntil)>Date.now();
  el('small',ok?'AI 已核准 · 至 '+localDateTime(r.consentUntil):r.consentState?'核准未生效':'未另設 24 小時核准，送件前須本人確認',meta);
  button(menu,'核准 AI（24 小時）',()=>manage('approve',r));
  button(menu,'撤銷核准',()=>manage('revoke',r));
 }
 if(actor.admin&&canChange(r)&&r.linked)button(menu,'移除索引',()=>manage('remove',r)).className='remove-index';
 }
}
// Only the authenticated registry can attest a pairing. A version, time or
// task alone never identifies a Drive file. Never keep filtered file metadata.
let registryState=new Map();
function historicalSource(m){
 const z=states[m.id];
 if(actor.role==='shared'||!s.can(m).draft||z?.auditOnly!==true||z.reason!=='written'||
    !Number.isSafeInteger(z.approved)||z.approved<1||z.historicalAI!==true)return null;
 return ['paired','pending','unpaired'].includes(z.sourceState)?z.sourceState:'unknown';
}
function timingLabel(m,z){
 if(!m.date||m.date<=today()||z?.auditOnly||z?.approved||z?.draft||
    ['task','locked','result','written','hold','noRecording'].includes(z?.reason))return '';
 return '日期未到';
}
function pairingLabel(m,files){
 const z=states[m.id],flag=registryState.get(m.id);
 const permitted=actor.role!=='shared'&&s.can(m).draft;
 const version=permitted&&Number.isSafeInteger(z?.approved)&&z.approved>0?'已核定 V'+z.approved+' · ':'';
 if(files.some(r=>r.linked))return version+'已配對 · 待確認分享';
 if(files.length)return version+'已登記 · 待配對';
 const timing=timingLabel(m,z);
 if(timing&&flag==='listed'&&z?.reason==='future')return timing;
 if(flag==='unknown')return version+'錄影配對待核對';
 if(flag==='archived')return version+'索引已封存';
 if(flag==='pending')return version+'配對或分享待核對';
 const original=historicalSource(m);
 if(original)return version+({
  paired:'已有 AI 紀錄，原錄影已確認配對 · 本頁無播放連結',
  unpaired:'已有 AI 紀錄，尚未正式配對',
  pending:'已有 AI 紀錄，原錄影待確認配對或分享',
  unknown:'已有 AI 紀錄，原錄影配對待核對'
 })[original];
 if(permitted&&z?.auditOnly===true)return version+(version?'歷史錄影來源待核對':'保留原任務 · 錄影來源待核對');
 if(!z||flag!=='listed'||z.reason==='changed')return version+'錄影配對待核對';
 if(z.noRecording===true||z.reason==='noRecording')return version+'此場未錄影';
 if(permitted&&z.reason==='result'&&Number.isSafeInteger(z.draft)&&z.draft>0&&
    Number.isSafeInteger(z.approved)&&z.approved>=0)
  return version+'已有 AI 紀錄，未見確認配對';
 if(z.reason==='locked'||z.reason==='task'||z.reason==='hold')return version+'原任務與錄影來源待核對';
 return version+'未見確認配對';
}
let lastSearch=null;
function render(){
 if(!live()){discard();return}
 const month=$('month').value,filter=$('filter').value,q=$('search').value.trim().toLowerCase();
 if(!loadedMonth||month!==loadedMonth||allMonths!==(filter==='due'))return;
 const stamp=JSON.stringify([month,filter,q,today()]);
 if(lastSearch===stamp)return;
 lastSearch=stamp;
 const meetings=scope,records=rows,root=$('records');root.replaceChildren();
 const mrows=meetings.filter(m=>formal(m)&&String(m.date).startsWith(month+'-'));
 const paired=records.filter(r=>r.published&&mrows.some(m=>m.id===r.meetingId)),count=new Set(paired.map(r=>r.meetingId)).size;
 const pending=records.filter(r=>!r.published&&r.date?.startsWith(month+'-')),expired=records.filter(r=>due(r,policy,today()));
 const historic=new Set(mrows.filter(m=>historicalSource(m)==='paired'&&
  !records.some(r=>r.meetingId===m.id)&&!['archived','pending','unknown'].includes(registryState.get(m.id))).map(m=>m.id));
 const summary=allMonths?'全部月份 · 待清理 '+expired.length+' 段':
  month+' 全月 · '+(count+historic.size)+'/'+mrows.length+' 場已確認配對'+(historic.size?'（含歷史核對 '+historic.size+' 場）':'')+' · 清單可見 '+paired.length+' 段 · 可見待確認 '+pending.length+' 段 · 待清理 '+expired.length+' 段';
 const counts=t=>text('counts',summary+' ｜ 篩選結果 · '+t);
 const pendRoot=$('pendingRows');pendRoot.replaceChildren();
 const visiblePending=pending.filter(r=>matching(r,selectedMeeting(r.meetingId),q));
 $('pendingPanel').hidden=filter!=='all';text('pendingTitle','待處理錄影（篩選後 '+visiblePending.length+' 段）');
 if(filter==='all'){for(const r of visiblePending)renderFile(r,pendRoot);if(!visiblePending.length)el('p',q?'沒有符合搜尋條件的待處理錄影。':'目前沒有待處理錄影。',pendRoot,'muted');}
 if(!meetings.some(formal))el('p','尚無 Firestore 正式晨會排程，請先由管理員同步完整 Python 排程。',root,'warning');
 if(filter==='pending'||filter==='due'){const rows=(filter==='pending'?pending:expired).filter(r=>matching(r,selectedMeeting(r.meetingId),q));counts(rows.length+' 段');for(const r of rows){const parent=el('div','',root,'meeting-card');el('h3',r.meetingId?`${r.date} · ${displayType(r.type,hospitalPolicy)} · ${r.doctorName}`:'尚未配對場次',parent);renderFile(r,parent);}if(!rows.length)el('p',filter==='pending'?'目前沒有可見的待配對／待確認錄影。':'目前沒有符合條件的待清理錄影。',root,'muted');locks();return;}
 let shown=0;for(const m of mrows){const files=records.filter(r=>r.meetingId===m.id),has=files.some(r=>r.published),confirmed=has||historic.has(m.id);if((filter==='linked'&&!confirmed)||(filter==='missing'&&confirmed)||(!matching(null,m,q)&&!files.some(r=>matching(r,m,q))))continue;shown++;const box=el('div','',root,'meeting-card');box.dataset.meetingId=m.id;const heading=el('div','',box,'meeting-head');el('strong',`${m.date} · ${m.time} · ${displayType(m.type,hospitalPolicy)} · ${m.doctorName}`,heading);const actions=el('div','',heading,'actions');const pairing=has?`${files.filter(r=>r.published).length} 段錄影`:pairingLabel(m,files);
 const timing=timingLabel(m,states[m.id]);
 el('span',timing&&timing!==pairing?timing+' · '+pairing:pairing,actions,confirmed?'success':'muted');const published=files.filter(r=>r.published);
 if(!has&&s.can(m).draft&&actor.role!=='shared'){
  const z=states[m.id];
  if(!files.length&&retention(m))button(actions,z.sourceState==='pending'?'確認原錄影分享':'補登原錄影',()=>editRetained(m));
  if(z?.approved)link(actions,'查看晨會紀錄','./minutes.html?record='+encodeURIComponent(m.id)).removeAttribute('target');
  if(!(timing&&z?.reason==='future')&&!z?.approved&&z?.reason!=='result'&&(z?.reason!=='missing'||canPair(m)))
   el('small',z?.reason==='missing'?(files.length?'待確認原配對和分享狀態':'請核對原檔後再補登。'):reason(m,z),actions,'muted');
 }
 const unconfirmed=files.filter(r=>!r.published);
 if(canPair(m)&&unconfirmed.length){
  if(filter!=='missing')unconfirmed.forEach((r,i)=>{
   if(canChange(r))button(actions,'配對／確認'+(unconfirmed.length>1?' 第 '+(i+1)+' 段':''),()=>openEditor(r));
  });
 }else if(!has&&canPair(m))button(actions,'＋ 新增錄影',()=>openEditor(null,m.id));
 for(const r of files)if(r.published||filter==='missing')renderFile(r,box,r.published?{m,files:published}:null);
 if(published.length>1){
  const footer=el('div','',box,'actions record-group-actions');
  meetingAI(footer,m,published);if(canPair(m)&&!unconfirmed.length)button(footer,'＋ 新增錄影',()=>openEditor(null,m.id));
 }
 }
 const orphan=records.filter(r=>r.meetingId&&r.date?.startsWith(month)&&!mrows.some(m=>m.id===r.meetingId)&&matching(r,null,q)&&filter!=='missing'&&r.published);for(const r of orphan){shown++;const b=el('div','',root,'meeting-card');el('h3',`${r.date} · ${displayType(r.type,hospitalPolicy)} · ${r.doctorName}（歷史場次）`,b);renderFile(r,b);}
 counts(shown+' 場'+(filter==='all'?' · 待確認 '+visiblePending.length+' 段':''));
 if(!shown)el('p','本月沒有符合篩選條件的場次。',root,'muted');locks();
}

function locks(){
 if(!live()||!$('month'))return;
 const busy=writing||loading;
 for(const k of ['saveRecording','closeEdit','month','filter','add','reloadRegistry','scan','importScanned','closeDiscovery','savePolicy','scanDrive'])$(k).disabled=!!waiting||busy;
 if(reading&&!writing&&!waiting)$('month').disabled=$('filter').disabled=false;
 $('checkRegistry').hidden=!waiting;$('checkRegistry').disabled=busy;
}
function setup(r){
 const has=editable.length>0;
 $('managementButtons').hidden=$('add').hidden=!has;
 $('add').onclick=()=>edit(scope.find(m=>editable.includes(m.id)&&m.date.startsWith($('month').value))||scope.find(canPair));
 $('driveFolder').hidden=!(has&&policy.folderId);
 if(!$('driveFolder').hidden)$('driveFolder').href='https://drive.google.com/drive/folders/'+policy.folderId;
 else $('driveFolder').removeAttribute('href');
 const canScan=has&&scanAllowed(actor,user.email);
 for(const k of ['scanPanel','scan','scanOptions','diagnosticsPanel'])$(k).hidden=!canScan;
 $('importScanned').hidden=!canScan;
 $('manageSettings').hidden=!(actor.admin&&prior);
 if(actor.admin&&prior){
  $('retention').value=String(policy.retentionMonths);$('uploadLimit').value=String(policy.maxUploadMB);
  $('folder').value=policy.folderId?'https://drive.google.com/drive/folders/'+policy.folderId:'';
  $('savePolicy').onclick=()=>manage('policy');
  $('archived').replaceChildren();
  for(const x of r.archived||[])if(editable.includes(x.meetingId))button($('archived'),'復原索引 · '+title(selectedMeeting(x.meetingId))+' · '+(x.name||'錄影'),()=>manage('restore',x));
 }
}
function resetList(){
 lastSearch=null;
 loadedMonth='';allMonths=false;monthArchive=[];registryState.clear();rows=[];scope=[];editable=[];states={};prior=null;owner=false;policy={};hospitalPolicy={};
 if(!$('records'))return; // session.stop may already have replaced the document
 hideForm();closePlayer();clearPreview();
 for(const k of ['records','pendingRows','archived','meeting'])$(k).replaceChildren();
 for(const k of ['pendingTitle','counts','playerTitle','diagnostics'])text(k,'');
 for(const k of ['managementButtons','manageSettings','pendingPanel','scanPanel'])$(k).hidden=true;
 $('driveFolder').removeAttribute('href');$('folder').value='';$('returnToMinutes')?.remove();
 $('meeting').onchange=$('sharedConfirmed').onchange=$('bgConsent').onchange=null;
}
function discard(){
 ++epoch;for(const c of requests)c.abort();
 user=actor=waiting=current=continueMid=null;reading=loading=false;preview=[];resetList();
 if(!$('records'))return;
 $('search').value='';$('controlsPanel').hidden=$('listPanel').hidden=true;
 $('month').replaceChildren();$('logout').hidden=true;
 $('identity').textContent='';setNavUser();tell('登入狀態已變更，請重新登入後再讀取。');
}
function changeFilter(){
 if(!live()){discard();return}
 if(waiting||writing||(loading&&!reading))return;
 const month=$('month').value,dueMode=$('filter').value==='due';
 if(reading&&month===reading.month&&dueMode===reading.due)return;
 if(!reading&&!loadedMonth)return;
 if(month!==loadedMonth||dueMode&&!allMonths)return load();
 if(allMonths&&!dueMode){
  // Leave the cross-month view with the selected month's response only.
  hideForm();closePlayer();clearPreview();
  scope=scope.filter(m=>m.date.startsWith(month+'-'));
  rows=rows.filter(r=>r.date.startsWith(month+'-'));
  editable=editable.filter(id=>selectedMeeting(id));
  states=Object.fromEntries(Object.entries(states).filter(([id])=>selectedMeeting(id)));
  allMonths=false;setup({archived:monthArchive});
 }
 render();
}
async function load(message){
 if(!live()){discard();return}
 if(loading&&!reading||writing||waiting)return;
 const seq=++epoch,month=$('month').value,dueMode=$('filter').value==='due';
 if(reading)for(const c of requests)c.abort(); // only a superseded list read, never a write or scan
 reading={month,due:dueMode};loading=true;locks();resetList();setSharedMonth(month);
 tell('正在核對錄影…');
 const matches=()=>seq===epoch&&live()&&month===$('month').value&&dueMode===($('filter').value==='due');
 try{
  const months=[month];
  if(dueMode)for(const o of $('month').options)if(o.value!==month)months.push(o.value);
  let first;
  const next={scope:[],editable:[],rows:[],states:{},registryState:new Map()};
  for(const ym of months){
   const r=await call({command:'record-list',month:ym},seq);
   need(matches()&&r.month===ym&&Array.isArray(r.rows)&&Array.isArray(r.meetings)&&Array.isArray(r.writable));
   first??=r;
   const part=s.currentRows().filter(m=>formal(m)&&m.scheduleVisible!==false&&!m.scheduleCancelled&&m.date.startsWith(ym+'-')).sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time));
   next.scope.push(...part);
   if(ym===month){
    for(const id of r.meetings)next.registryState.set(id,'listed');
    if(actor.admin)for(const x of r.archived||[])if(x.archived===true&&validId(x.fileId))next.registryState.set(x.meetingId,'archived');
   }
   for(const m of part)if(r.states&&Object.hasOwn(r.states,m.id))next.states[m.id]=r.states[m.id];
   next.editable.push(...part.filter(m=>s.can(m).pair&&r.writable.includes(m.id)&&pairState(next.states[m.id])).map(m=>m.id));
   if(ym===month)for(const x of r.detected||[]){
    if(x.detected&&validId(x.fileId)&&x.date.startsWith(month+'-')&&part.some(m=>m.date===x.date&&next.editable.includes(m.id)))
      next.rows.push({...x,originalName:'',sharingConfirmed:false});
   }
   for(const x of r.rows){
    const m=part.find(m=>m.id===x.meetingId);
    if(!m)continue;
    if(!validId(x.fileId)||typeof x.published!=='boolean'){
     if(ym===month)next.registryState.set(m.id,'unknown');
     continue;
    }
    if(!x.published&&!next.editable.includes(m.id)){
     if(ym===month&&x.edit===true&&actor.admin)next.registryState.set(m.id,'pending');
     continue;
    }
    next.rows.push({...x,date:m.date,type:m.type,doctorName:m.doctorName,originalName:x.name,sharingConfirmed:x.published});
   }
  }
  need(matches());
  ({scope,editable,rows,states,registryState}=next);loadedMonth=month;allMonths=dueMode;monthArchive=first.archived||[];
  policy=policyFrom(first.policy);prior=first.policy?.prior;owner=first.isOwner;hospitalPolicy=first.hospital||{};
  reading=loading=false;setup(first);render();tell(message||'清單只顯示可見的錄影配對，未列出不代表 Drive 沒有原檔。按播放才載入錄影，配對或補登不會送 AI。');
  if(route.invalid)tell('場次連結無效，請從清單手動選擇。');
  if(focusId){
   const target=[...document.querySelectorAll('[data-meeting-id]')].find(e=>e.dataset.meetingId===focusId);
   if(target){
    target.scrollIntoView({block:'center'});
    const a=link($('managementButtons'),'返回此場晨會紀錄','./minutes.html?'+(states[focusId]?.reason==='check'||resumed(states[focusId])?'aiMeeting':'record')+'='+encodeURIComponent(focusId));a.id='returnToMinutes';a.removeAttribute('target');
    const pending=rows.filter(r=>r.meetingId===focusId&&!r.published);
    if(pending.length===1&&canChange(pending[0]))openEditor(pending[0]);
   }else tell('原場次未開放或已異動，未選取其他場次。');
   focusId=null;
  }
 }catch{
  if(seq!==epoch)return;
  if(!live()){discard();return}
  resetList();tell((message||'')+' 錄影清單未取得，請重新讀取。');
 }finally{if(seq===epoch){reading=loading=false;if(live())locks()}}
}
async function manage(operation,x,check=false){
 if(!live()||writing||loading||(!check&&waiting))return;
 if(!check){
  let body;
  try{
   if(operation==='policy'){
    const val=$('folder').value.trim();
    body={prior,policy:{retentionMonths:Number($('retention').value),maxUploadMB:Number($('uploadLimit').value),folderId:val?driveId(val,true):''}};
   }else body={prior:x.prior,meetingId:x.meetingId,fileId:x.fileId};
  }catch{tell('請核對 Google Drive 資料夾連結。');return}
  const ask={remove:'移除本次索引？保留 Drive 原檔，可在保存設定復原。',restore:'復原為待確認？請重新核對分享。',policy:'儲存設定？不會自動刪除或移動錄影。',approve:'已確認此錄影去識別且獲院方許可，核准此版本 24 小時？仍須另行選取與確認才送出。',revoke:'撤銷這段錄影的 AI 核准？'};
  if(!confirm(ask[operation]))return;
  waiting={command:'record-save',nonce:crypto.randomUUID().replaceAll('-',''),operation,body};
 }
 if(!waiting?.operation)return;
 writing=true;locks();
 try{
  const a=await call({...waiting,command:check?'record-check':'record-save'});
  need(a.confirmed&&a.nonce===waiting.nonce);waiting=null;writing=false;await load('已儲存並核對。');
 }catch{if(live())tell('結果待核對，請只查原結果，勿重送。')}
 finally{writing=false;locks()}
}
async function save(check=false){
 if(current?.retained)return saveRetained(check);
 if(!live()||writing||loading||(!check&&waiting)||!current)return;
 if(!check){
  try{
   const f=driveId($('file').value),mid=$('meeting').value,keep=$('keepForever').checked,pub=$('sharedConfirmed').checked;
   need(editable.includes(mid)&&(!current.fileId||current.fileId===f)&&s.can(selectedMeeting(mid)).pair);
   if(!current.fileId&&rows.some(r=>r.fileId===f)){tell('這段錄影已列入清單，請回原項目配對／確認，勿重複補登。');return}
   if(current.published&&!manager())return;
   if(pub&&(!canConfirm(current,mid)||current.fileId!==f)){tell('請先存為待確認，再由管理員或公用帳號確認同場原檔。');return}
   const bytes=current.source==='meet'?current.sizeBytes:$('size').value===''?-1:Math.round(Number($('size').value)*1048576);
   need(Number.isSafeInteger(bytes)&&bytes>=-1);if(current.source!=='meet'&&bytes!==current.sizeBytes&&bytes>policy.maxUploadMB*1048576){tell('檔案超過目前大小設定。');return}
   const name=$('original').value.trim();need(name.length<=240);
   if(pub&&(name!==current.name||bytes!==current.sizeBytes)){tell('資料已變更，請先存為待確認，再核對分享。');return}
   if(!confirm('確認資料已去識別，且配對至 '+title(scope.find(m=>m.id===mid))+'？'+(pub?'已核對 Drive 權限，同意在院內顯示。':'先保留為待確認。')))return;
   continueMid=pub&&!$('bgConsentPanel').hidden&&$('bgConsent').checked?mid:null;waiting={command:'record-save',meetingId:mid,fileId:f,prior:current.prior??null,sharingConfirmed:pub,keepForever:keep,originalName:name,sizeBytes:bytes};
  }catch{tell('請核對 Drive 檔案連結、場次及檔案欄位。');return}
 }
 if(!waiting)return;
 writing=true;locks();
 const w=waiting;
 try{
  const {row}=await call(check?{command:'record-check',meetingId:w.meetingId,fileId:w.fileId}:w);
  need(row?.fileId===w.fileId&&row.meetingId===w.meetingId&&row.published===w.sharingConfirmed&&row.keepForever===w.keepForever&&row.linked&&
    row.revision===(current.revision||0)+1&&row.name===w.originalName&&row.sizeBytes===w.sizeBytes&&row.prior!==w.prior);
  const jump=continueMid===w.meetingId&&row.published&&live();continueMid=null;
  waiting=null;writing=false;
  if(jump){location.assign('./minutes.html?aiMeeting='+encodeURIComponent(w.meetingId)+'&aiFile='+encodeURIComponent(row.fileId));return}
  await load(check?'已查到相符的錄影資料，沒有重送。':row.published?'已儲存並回讀錄影資料。':'已儲存為待確認。請至待處理錄影核對分享，尚未送 AI。');
 }catch{if(live())tell('結果待核對，請只查詢原結果，勿重送。')}
 finally{writing=false;locks()}
}
let preview=[],continueMid=null;
function clearPreview(){preview=[];$('discoveryPanel').hidden=true;$('discoveryRows').replaceChildren()}
function scan(){
 if(!live()||waiting||writing||loading||!scanAllowed(actor,user.email))return;
 if(!window.google?.accounts?.oauth2){
  if(!$('recordingGIS')){
   const js=document.createElement('script');js.id='recordingGIS';js.src='https://accounts.google.com/gsi/client';
   js.onload=()=>{if(live())tell('請再次按查找，由公用帳號確認授權。')};
   js.onerror=()=>{js.remove();if(live())tell('授權元件未載入，尚未查詢。')};
   document.head.append(js);
  }
  tell('正在準備 Google 授權…');return;
 }
 clearPreview();hideForm();closePlayer();loading=true;locks();
 const month=$('month').value;
 const metadata=$('scanDrive').checked;const done=()=>{loading=false;if(live())locks()};
 const fail=()=>{done();if(live())tell('未能核對本月 Meet 清單，未補登任何錄影。')};
 const callback=async response=>{
  try{
   need(live()&&!response.error&&response.access_token);
   const [snap,discovery]=await Promise.all([
    getDocFromServer(doc(s.db,'settings','meetPrivate')),
    import('../mm-r4-e3287a55404e9c69/meet-recordings.mjs')
   ]);
   need(live()&&month===$('month').value&&scanAllowed(actor,user.email)&&discovery.MEET_SCOPE===MEET_SCOPE&&discovery.DRIVE_SCOPE===DRIVE_SCOPE);
   const {discover}=discovery;
   need(live()&&snap.exists()&&snap.metadata.fromCache===false&&!snap.metadata.hasPendingWrites);
   const meetings=scope.filter(m=>editable.includes(m.id));
   const result=await discover({token:response.access_token,meetUrl:snap.data().url,month,meetings,driveMetadata:metadata,
    fetcher:(url,opts)=>{need(live()&&month===$('month').value);return fetch(url,opts)}});
   need(live()&&month===$('month').value);
   text('diagnostics','本月掃描 '+result.diagnostics.conferencesScanned+' 場 · 已產生 '+result.diagnostics.generated+' 段 · 處理中 '+result.processing+' 段');
   for(const x of result.candidates){
    if(!x.meeting||rows.some(r=>r.fileId===x.fileId))continue;
    const when=new Date(Date.parse(x.startTime)+28800000).toISOString().slice(0,16);
    if(!when.startsWith(x.meeting.date)||new Date(Date.parse(x.endTime)+28800000).toISOString().slice(0,10)!==x.meeting.date)continue;
    const label=add($('discoveryRows'),'label','','check'),box=add(label,'input','');box.type='checkbox';
    add(label,'span',title(x.meeting)+' · '+when.slice(11)+' 開始'+(metadata?' · '+[x.originalName,displaySize(x.sizeBytes),x.sharing].filter(Boolean).join(' · '):''));
    preview.push({box,item:{meetingId:x.meeting.id,fileId:x.fileId}});
   }
   $('discoveryPanel').hidden=!preview.length;tell('可補登 '+preview.length+' 段，僅列時間可唯一對應者。尚未儲存。');
  }catch{fail()}finally{done()}
 };
 try{
  window.google.accounts.oauth2.initTokenClient({client_id:googleClientId,scope:'openid email '+MEET_SCOPE+(metadata?' '+DRIVE_SCOPE:''),include_granted_scopes:false,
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
window.addEventListener('session-stopped',discard,{once:true});
await s.authorize('recordings');
if(s.valid&&s.actor&&!s.actor.secondary&&!s.actor.unassigned){
 actor=s.actor;user=s.auth.currentUser;setNavUser(s.navigationUser(),actor.admin);
 $('identity').textContent=actor.name||'已登入';$('logout').hidden=false;
 $('logout').onclick=()=>signOut(s.auth);$('closePlayer').onclick=closePlayer;
 $('filter').onchange=changeFilter;$('search').oninput=render;$('month').onchange=()=>load();
 $('recordForm').onsubmit=e=>{e.preventDefault();save()};
 $('closeEdit').onclick=hideForm;$('reloadRegistry').onclick=()=>load();
 $('checkRegistry').onclick=()=>waiting?.operation?.startsWith('retained-')?saveRetained(true):waiting?.operation?manage(null,null,true):waiting?.items?commitBatch(true):save(true);
 $('scan').onclick=scan;$('importScanned').onclick=()=>commitBatch(false);$('closeDiscovery').onclick=clearPreview;
 const months=[...new Set(s.currentRows().filter(m=>m.active).map(m=>m.date.slice(0,7)))].sort();
 for(const m of months)$('month').add(new Option(m,m));
 const ym=s.currentRows().find(m=>m.id===focusId)?.date.slice(0,7)||getSharedMonth();
 if(months.includes(ym))$('month').value=ym;
 $('controlsPanel').hidden=$('listPanel').hidden=false;await load();
}else if(s.valid)tell('請以有權限的主帳號登入。');
