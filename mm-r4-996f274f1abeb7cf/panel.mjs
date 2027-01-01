export function googleToken(clientId,email){return new Promise((resolve,reject)=>{if(!globalThis.google?.accounts?.oauth2)return reject(Error('Google 授權元件尚未載入，請稍後再點擊'));const scope='openid email https://www.googleapis.com/auth/meetings.space.readonly https://www.googleapis.com/auth/drive.meet.readonly';const client=google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,login_hint:email,prompt:'',callback:r=>{if(r.error||!r.access_token||!scope.split(' ').slice(2).every(s=>String(r.scope||'').split(' ').includes(s)))reject(Error('未取得完整 Google 唯讀授權'));else resolve(r.access_token);},error_callback:()=>reject(Error('Google 授權未完成'))});client.requestAccessToken();});}
// Only the original Google client and the current primary may approve a manual source.
// No bearer token is persisted or passed to the job service.
function prepareGoogle(){
 if(globalThis.google?.accounts?.oauth2||document.getElementById('aiGIS'))return;
 const js=document.createElement('script');js.id='aiGIS';js.src='https://accounts.google.com/gsi/client';
 js.async=true;js.onerror=()=>js.remove();document.head.append(js);
}
async function verifyOwner(session,client){
 const user=session.auth.currentUser;
 ensure(user&&user.uid===session.actor.loginUid&&!session.actor.secondary&&user.email&&client);
 if(!globalThis.google?.accounts?.oauth2){prepareGoogle();throw Error('Google 授權元件未載入')}
 const token=await googleToken(client,user.email);
 ensure(session.valid&&user===session.auth.currentUser);
 const r=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+token},credentials:'omit',mode:'cors',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
 ensure(r.ok&&!r.redirected);
 const who=await r.json();
 ensure(session.valid&&user===session.auth.currentUser&&who.email_verified===true&&who.email?.toLowerCase()===user.email.toLowerCase());
}
// Single-meeting gateway. The host must provide a trusted receipt reader AND an atomic save validator.
import {manual} from '../mm-r4-82dc52ac5481f220/manual.mjs';
import {previewManual} from '../mm-r4-82dc52ac5481f220/merge.mjs';
import {openDraft} from './job-service.mjs';
const ensure=x=>{if(!x)throw Error('MANUAL_HOLD')};
const labels={topic:'主題',summary:'會議內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const snapshot=v=>JSON.stringify([v.m.id,v.m.type,v.m.date,v.m.time,v.m.topic,v.m.doctorName,v.m.doctorId,v.roster,v.planned]);
// Read-only foreground follow-up. One call in flight, no overlap or timer catch-up.
export function followAccepted(active,again,lookup){
 const delays=[1500,2500,4000,6500,10000,15000,20000,30000];
 let timer=null,stopAt=0,attempt=0,flight=false,ended=false,serial=0;
 function visible(){return !ended&&!document.hidden&&active()}
 function cancel(){clearTimeout(timer);timer=null}
 function arm(ms){
  cancel();
  if(!visible()||flight||!again()||attempt>=12||Date.now()+ms>=stopAt)return;
  timer=setTimeout(async()=>{
   timer=null;
   if(!visible()||flight||!again()||Date.now()>=stopAt)return;
   const ticket=serial;
   flight=true;attempt++;
   try{await lookup(()=>ticket===serial&&visible()&&Date.now()<stopAt)}
   finally{flight=false;arm(delays[Math.min(attempt-1,delays.length-1)])}
  },ms);
 }
 function change(){serial++;cancel();if(!document.hidden)arm(0)}
 function stop(){
  ended=true;serial++;cancel();
  document.removeEventListener('visibilitychange',change);
  window.removeEventListener('pagehide',stop);window.removeEventListener('session-stopped',stop);
 }
 document.addEventListener('visibilitychange',change);
 window.addEventListener('pagehide',stop);window.addEventListener('session-stopped',stop);
 return {stop,begin(ms=0){if(ended)return;attempt=0;stopAt=Date.now()+240000;arm(ms)}};
}
export function mount({app,ai,host,initial,googleClientId,hint,form,current,writable,state,install,enterHand,expectedJob}){
 const meetingId=initial.m.id, original=snapshot(initial), uid=ai.session.actor.loginUid;
 const $=id=>host.querySelector('#'+id),root=$('aiPanel');root.hidden=false;root.open=true;
 let mode='loading',pendingConsent=null,autoCurrent=null,touched=false,interrupted=false;
 const markEdit=()=>{touched=true};
 for(const event of ['input','change'])$('fields').addEventListener(event,markEdit);
 const handle=manual({app,session:ai.session,jobs:ai.jobs,openDraft,meetingId,stillCurrent:()=>mode!=='done'&&current()&&root.isConnected&&(!autoCurrent||autoCurrent())});

 function add(tag,text,id='',parent=root){
  const el=document.createElement(tag);el.textContent=text;if(id)el.id=id;parent.append(el);
  if(tag==='button')el.type='button';return el;
 }
 const hand=add('button','改用人工填寫（不送 AI）','handOnly');
 hand.hidden=true;hand.onclick=()=>{if(!hand.hidden&&current()&&writable())return enterHand()};
 const pick=add('fieldset','','aiSources',$('aiFiles'));
 const attachmentBox=add('fieldset','','aiPresentations',$('aiFiles'));attachmentBox.hidden=true;
 add('legend','已確認配對的錄影','',pick);add('legend','簡報附件（有效 PDF）','',attachmentBox);
 function box(text,id,parent){
  const line=add('label',text,'',parent),b=document.createElement('input');b.type='checkbox';b.id=id;line.prepend(b);return b;
 }
 const approve=$('aiConfirm'),safe=approve,cost=approve;
 const start=$('aiGenerate'),inspect=$('aiInspect'),read=add('button','查看撰寫進度','aiRead',start.parentElement);
 const status=$('aiStatus'),proposal=$('aiResult'),apply=$('aiApply'),discard=$('aiDiscard');
 $('aiRecordingLink').hidden=false;
 const approveGenerate=document.createElement('button');
approveGenerate.type='button';approveGenerate.id='aiApproveGenerate';
approveGenerate.hidden=approveGenerate.disabled=true;
$('aiGenerate').after(approveGenerate);
const sourceNote=document.createElement('p');sourceNote.id='sourceNote';sourceNote.setAttribute('role','status');
$('aiFiles').after(sourceNote);

 const el=(tag,t,p)=>add(tag,t,'',p);
 const jobsSection=document.createElement('details');jobsSection.id='jobsSection';const jobsTitle=el('summary','AI 任務紀錄與文件進度',jobsSection);const jobsRoot=el('div','',jobsSection);jobsRoot.id='backgroundJobs';root.after(jobsSection);

 const notice=document.getElementById('aiCompletionNotice');
 const limit=ai.session.maxCostMicros;
 ensure([150000,300000].includes(limit));
 const canSpend=()=>limit===300000&&ai.session.maxCostMicros===limit;
 approve.parentElement.append(document.createTextNode(canSpend()?'，並同意本次最高 US$0.30。':'。目前僅可查閱原任務，未開放新送件。'));
 let options=[],pdf=[],chosen=[],attached=[],job,seen,jobId,origin,applied=false;
 const selectedPDF=()=>pdf.filter(o=>o.box.checked).map(o=>o.file);
 const projection=p=>({id:p.id,revision:p.revision,sha256:p.sha256,proof:p.proof});
 const permitted=()=>{
  const parts=options.filter(o=>o.box.checked),extra=selectedPDF().length;
  return parts.length+extra>0&&parts.length<=4&&extra<=10&&(!parts.some(x=>x.manual)||(parts.length===1&&extra===0));
 };
 const selected=()=>options.filter(o=>o.box.checked).map(o=>o.file);
 const locked=()=>['loading','checking','submitting','sent','reading','preview','applying','hold','consentHold'].includes(mode);
 const plainManual=()=>options.find(o=>o.manual&&o.box.checked);
 const effective=o=>!o.pending&&Date.parse(o.until)>Date.now();
 const manualLabel=o=>'人工補登 · 第 '+o.seq+' 段'+(o.bytes>0?' · '+(o.bytes/1048576).toFixed(1)+' MB':'')+' · '+
    (o.pending?'待核准':effective(o)?'核准至 '+new Date(o.until).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'核准已逾期');
 function manualState(o){
  o.box.dataset.validUntil=String(Date.parse(o.until)||0);
  o.box.dataset.revision=String(o.file.revision);
  const label=o.box.parentElement;
  label.textContent=manualLabel(o);label.prepend(o.box);
 }
 function render(text){
  hand.hidden=!enterHand||!['ready','none','sourceError'].includes(mode);
  if(text)status.textContent=text;
 
  for(const x of [approve,pick,attachmentBox,inspect])x.disabled=mode!=='ready';
  if(!canSpend())approve.disabled=true;
  start.disabled=!canSpend()||mode!=='ready'||!permitted()||!approve.checked;
  const selectedManual=plainManual(),anyManual=!!selectedManual,reuse=anyManual&&effective(selectedManual);
  start.hidden=anyManual||!['ready','loading','none'].includes(mode);
  approveGenerate.hidden=!anyManual||mode!=='ready';approveGenerate.disabled=approveGenerate.hidden||start.disabled;
  approveGenerate.textContent=reuse?'AI 撰寫晨會紀錄':'核准並開始撰寫';approveGenerate.dataset.mode=reuse?'reuse':'approve';
  sourceNote.textContent=anyManual?(permitted()?(reuse?'沿用有效的 24 小時核准，須本人登入 Google 授權。':'人工補登須本人 Google 授權，核准有效 24 小時。'):'人工補登每次限一段，請取消其他錄影與附件。'):'可選最多 4 段 Meet 錄影及有效 PDF。';
  if(text)jobsRoot.textContent=text;
  if(['sent','reading','hold','preview'].includes(mode))jobsSection.open=true;
  if(notice){
    notice.hidden=mode!=='preview';
    notice.textContent=notice.hidden?'':initial.m.date+' · '+initial.m.type+' ｜ AI 草稿已備妥，請核對後再採用。';
  }
  read.hidden=!['sent','hold','consentHold'].includes(mode);read.disabled=read.hidden;
  read.textContent=mode==='consentHold'?'只查核准結果':mode==='hold'?'只查原任務，勿重送':'查詢本次進度';
  apply.hidden=proposal.hidden=discard.hidden=mode!=='preview';apply.disabled=discard.disabled=apply.hidden;
  if(mode!=='preview')proposal.replaceChildren();

  if(mode==='done')root.hidden=true;
  state();
 }
 function hold(){if(mode==='done')return;mode='hold';if(root.isConnected)render('請保留畫面及原稿，核對任務、回執與來源。請勿重送。')}
 function valid(){ensure((!autoCurrent||autoCurrent())&&mode!=='done'&&current()&&root.isConnected&&ai.session.actor.loginUid===uid)}
 async function checkView(){
  valid();const v=await app.open(meetingId);valid();ensure(snapshot(v)===original);return v;
 }
 async function evidence(){
  const receipt=await ai.receipt({meetingId,jobId,uid,files:structuredClone(chosen),attachments:structuredClone(attached)});
  valid();ensure(receipt.jobId===jobId&&receipt.meetingId===meetingId&&receipt.uid===uid&&receipt.accessCurrent===true&&
    receipt.sourcesCurrent===true&&receipt.manualConfirmed===true&&receipt.baseRevision===0&&same(receipt.files,chosen)&&same(receipt.attachments,attached));
  ensure(receipt.anchor?.jobId===jobId&&receipt.anchor.meetingId===meetingId&&
    receipt.anchor.revision===0&&receipt.anchor.version===0&&/^[a-f0-9]{64}$/.test(receipt.anchor.seal));
  if(origin)ensure(origin.seal===receipt.anchor.seal);
  else origin=Object.freeze({...receipt.anchor});
  return receipt;
 }
 function display(p){
  proposal.replaceChildren();
  const root=proposal,current=initial.m,category=job.promptCategory,source='已核對本場錄影 '+chosen.length+' 段 · PDF '+attached.length+' 份';
  const AI_FIELDS=Object.keys(labels),aiProposal=job.draft,aiProposalReminder=p.pdfOnly;
  const isAdminMeeting=t=>['科事務會議','RRC會議'].includes(t);
  const realTopic=t=>typeof t==='string'&&!/^(未定|待定|尚未設定|tbd)$/i.test(t.trim())?t.trim():'';
  const el=(tag,t,parent)=>add(tag,t,'',parent);
   const heading=el('div','',root);heading.className='compare-head';for(const [label,cls] of [['目前編輯版本','compare-current'],['新 AI 撰寫版本','compare-new']]){const h=el('strong',label,heading);h.className=cls;}
 el('small',source,root).className='compare-source';el('p',isAdminMeeting(current?.type)!==(category==='administrative')?'此歷史 AI 版本屬於不同類型，僅供查看，不可直接套用。':category==='administrative'?'行政紀錄依來源整理；實際發言、決議及主任身分仍須人工核實。':aiProposalReminder?'問答與評語依簡報擬寫，請逐項核實。':'請依錄影核對問答與評語，另行擬寫的內容請標示為教學建議。',root).className='compare-notice';
 if(realTopic(current?.topic)&&realTopic(current.topic)!==aiProposal.topic)el('p','套用時會沿用排程主題「'+realTopic(current.topic)+'」。',root).className='compare-notice';
 if(aiProposalReminder)el('p','AI 資料來源提醒：僅依簡報資料整理，實際討論與決議待人工確認。',root).className='compare-notice';
 for(const k of AI_FIELDS){el('h4',labels[k],root);const pair=el('div','',root);pair.className='compare-pair';for(const [label,v,cls] of [['目前編輯版本',$(k).value,'compare-current'],['此 AI 版本',aiProposal[k],'compare-new']]){const col=el('div','',pair);col.className=cls;el('small',label,col);el('pre',v||'（空白）',col);}}

  proposal.scrollIntoView({block:'nearest'});
 }
 async function preview(){
  const v=await checkView(),receipt=await evidence();
  ensure(!v.original&&!v.review&&v.revision===0&&v.version===0&&receipt.saved===false);
  ensure(Object.keys(labels).every(k=>job.draft[k]===receipt.draft[k]));
  return previewManual({view:v,current:form().readFields(),job,receipt});
 }
 async function recover(){
  const v=await checkView();
  // Never treat a legacy worker's savedDraft flag or matching text as proof.
  ensure(v.lineage?.jobId===jobId&&v.lineage.meetingId===meetingId&&
   v.lineage.revision===v.revision&&v.revision>=1&&v.lineage.version===v.version&&
   !v.review&&v.original&&!form().dirty());
  valid();install(v);applied=true;mode='adopted';render('原任務已儲存草稿，已核對後載入。');
 }
 function consentHold(){
  if(!current()||mode==='done')return;
  mode='consentHold';approve.checked=false;
  render('此筆核准結果待核對，未送 AI。請只查核准結果，勿重新核准。');
 }
 async function acceptConsent(checkOnly){
  const {item,nonce}=pendingConsent;
  const guard=()=>mode==='checking'&&current()&&writable()&&root.isConnected&&item===plainManual()&&
    (checkOnly||approve.checked)&&same(chosen,selected())&&!selectedPDF().length;
  ensure(guard());
  const fresh=await ai.confirmRecording(meetingId,item.pending,nonce,checkOnly,guard);
  valid();ensure(guard()&&fresh.meetingId===meetingId&&fresh.source==='manual-link'&&fresh.pairing==='manual-link-v1'&&
   fresh.fileId===item.file.fileId&&fresh.revision===item.file.revision+1&&Date.parse(fresh.validUntil)>Date.now());
  item.file={fileId:fresh.fileId,revision:fresh.revision};item.pending=null;item.until=fresh.validUntil;
  item.bytes=fresh.sizeBytes;manualState(item);chosen=selected();pendingConsent=null;
 }
 start.onclick=async()=>{
  if(!canSpend()||!writable()||mode!=='ready'||start.disabled)return;
  if(document.hidden||!permitted()||!approve.checked)return;
  const manualSelected=plainManual();
  if(manualSelected&&!manualSelected.pending&&!effective(manualSelected)){
   approve.checked=false;mode='none';render('核准期限已到，請重新讀取後核准。未送件。');return;
  }
  chosen=selected();attached=selectedPDF();mode='checking';render('正在核對錄影與任務…');
  if(manualSelected){
    try{
     await verifyOwner(ai.session,googleClientId);valid();
     ensure(!document.hidden&&approve.checked&&permitted()&&same(chosen,selected())&&!selectedPDF().length);
    }catch{
     if(current()&&mode==='checking'){mode='ready';approve.checked=false;render('本人 Google 唯讀授權未完成或登入帳號不同。未送件。')}
     return;
    }
  }
  try{
   const v=await checkView();ensure(!v.original&&!v.revision&&!v.version);
   if(manualSelected?.pending){
    const fresh=await handle.sources();valid();
    const proposed=manualSelected.pending;
    ensure(fresh.approvable.some(x=>x.fileId===proposed.fileId&&x.revision===proposed.revision&&x.prior===proposed.prior));
    const existing=await handle.lookup();valid();ensure(!existing);
    ensure(canSpend()&&!document.hidden&&approve.checked&&same(chosen,selected())&&!selectedPDF().length);
    pendingConsent={item:manualSelected,nonce:Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('')};
    render('正在核准這一段錄影並核對版本，尚未送 AI。');
    try{await acceptConsent(false)}catch{consentHold();return}
   }
   valid();ensure(canSpend()&&!document.hidden&&(!manualSelected||effective(manualSelected))&&approve.checked&&
     same(chosen,selected())&&same(attached,selectedPDF()));
   mode='submitting';render('正在送件，回應未確認前請勿重送。');
   const response=await handle.start(chosen,{permission:approve.checked,deidentified:safe.checked,cost:cost.checked},attached);
   valid();jobId=response.id;mode='sent';render('已受理。沒有未存修改時可先處理其他場次，回到本場查詢進度，勿重送。');watch.begin(1200);
  }catch{hold()}
 };
 approveGenerate.onclick=()=>{if(!approveGenerate.disabled)return start.onclick()};
 async function explain(){
  const states={
   reservation:'已預留，受理結果待核對。',admission:'已受理，派送仍待核對。',
   queue:'排隊紀錄待核對。',claim:'背景任務已記錄領取意圖，尚未核實生成。',
   generation:'已記錄生成意圖，是否已執行或計費仍待核對。',
   result:'結果已留帳，草稿尚未核實。',diverged:'帳本與任務紀錄不一致。',
   recorded:'已留存結果，請再查原任務。'
  };
  try{
   valid();const phase=await ai.jobs.audit(meetingId);valid();
   ensure(mode==='reading'&&Object.hasOwn(states,phase));
   mode='hold';render(states[phase]+' 請勿重送。');
  }catch{hold()}
 }
 const watch=followAccepted(()=>current()&&root.isConnected&&!!jobId,
  ()=>mode==='sent'||(mode==='hold'&&interrupted),async fresh=>{
   autoCurrent=fresh;interrupted=false;
   try{await read.onclick()}finally{autoCurrent=null}
  });
 read.onclick=async()=>{
  if(!writable()||document.hidden)return;
  if(mode==='consentHold'){
   mode='checking';render('查詢原核准紀錄中…');
   try{
    await acceptConsent(true);
    mode='ready';approve.checked=false;render('核准已確認，尚未送 AI。請核對後再按「AI 撰寫晨會紀錄」。');
   }catch{consentHold()}
   return;
  }
  if(!['sent','hold'].includes(mode))return;
  const retry=mode==='hold';
  mode='reading';render('查詢原任務中…');
  try{
   if(retry){
    await checkView();const found=await handle.lookup();valid();ensure(found);restore(found);
   }
   const result=await handle.read();valid();ensure(result.id===jobId);
   if(result.phase==='accepted'){mode='sent';render(['running','sending'].includes(result.status)?'AI 生成中，請稍後查詢。':'任務已受理，請稍後查詢。');return}
   if(result.phase==='reconcile'){await recover();return}
   ensure(result.phase==='proposal'&&same(result.sources,chosen));job=result.proposal;seen=await preview();
   valid();ensure(!document.hidden&&writable());
   const editor=form(),fields=editor.readFields();
   const blank=!initial.original&&!initial.revision&&!initial.version&&!initial.review&&
    !touched&&!editor.dirty()&&Object.keys(seen.edits).every(k=>!fields[k].trim());
   if(blank){
    editor.adopt(seen);applied=true;mode='adopted';watch.stop();
    $('editStatus').textContent='已載入 AI 草稿，尚未儲存';
    render('已載入 AI 草稿，尚未儲存。請核對內容、出席與討論來源。');
    return;
   }
   mode='preview';watch.stop();render('原稿與修改均已保留，請先比較後決定是否採用。');display(seen);
  }catch{
   if(!current()||!root.isConnected)return;
   if(document.hidden||(autoCurrent&&!autoCurrent())){
    interrupted=true;mode='hold';render('本場查詢已暫停。請只查原任務。');return;
   }
   await explain();
  }
 };
 discard.onclick=async()=>{
  if(!writable()||mode!=='preview'||!confirm('保留目前內容，不套用 AI 建議。原任務仍會留存，確定？'))return;
  mode='applying';render('正在核對原任務…');
  try{
   await preview();valid();
   applied=true;mode='retained';render('建議稿已捨棄，原稿未變。此稿仍會連結原任務，不會再次派送。');
  }catch{hold()}
 };
 apply.onclick=async()=>{
  if(!writable()||mode!=='preview')return;
  mode='applying';render('重新核對任務與原稿…');
  try{
   const next=await preview();valid();
   if(!same(next.edits,seen.edits)){seen=next;mode='preview';render('欄位已更新，請重新核對預覽。');display(seen);return}
   const before=form().readFields();
   if(Object.keys(next.edits).some(k=>before[k]?.trim()&&before[k].trim()!==next.edits[k])&&!confirm('套用會取代已有內容的 AI 對應欄位，其他欄位及正式版本不變。確定？')){
    mode='preview';render('尚未套用。');display(next);return;
   }
   valid();form().adopt(next);applied=true;mode='adopted';render('已套用至編輯區，尚未儲存。請逐項核對並自行儲存或核定。');
  }catch{hold()}
 };
 root.addEventListener('change',e=>{
  if(mode!=='ready')return;
  if(e.target!==approve)approve.checked=false;
  render(permitted()?'請確認來源、授權及本次費用。':'請選 1 至 4 段 Meet 或有效 PDF，或兩者整合。人工補登限單段，不可混選。');
 });
 inspect.onclick=async()=>{
  if(mode!=='ready')return;
  mode='checking';render('重新核對來源版本…');
  try{
   const fresh=await handle.sources();valid();
   ensure(options.every(o=>o.pending?
     fresh.approvable.some(x=>x.fileId===o.file.fileId&&x.prior===o.pending.prior&&x.revision===o.file.revision):
     fresh.some(x=>x.fileId===o.file.fileId&&x.revision===o.file.revision))&&
    pdf.every(o=>fresh.attachments.some(x=>same(projection(x),o.file))));
   const sizes=[...fresh,...fresh.approvable,...fresh.attachments].map(x=>x.sizeBytes??x.size);
   mode='ready';render('已核對 '+(fresh.length+fresh.approvable.length)+' 段錄影、'+fresh.attachments.length+' 份 PDF。'+
     (sizes.every(v=>Number.isSafeInteger(v)&&v>0)?'合計 '+(sizes.reduce((s,v)=>s+v,0)/1048576).toFixed(1)+' MB。':'部分來源尚無大小資料。'));
  }catch{if(mode==='checking'){mode='none';render('來源異動或無法核對，請重新整理。未送件。')}}
 };
 render();
 function restore(found){
   ensure((!expectedJob||found.id===expectedJob)&&(!jobId||found.id===jobId));
   ensure(!chosen.length||same(chosen,found.files));
   const selectedOptions=found.files.map(f=>options.find(o=>same(o.file,f)));
   ensure(selectedOptions.every(Boolean));
   jobId=found.id;chosen=found.files;attached=found.attachments;
   ensure(attached.every(a=>pdf.some(o=>same(a,o.file))));
   for(const o of pdf)o.box.checked=attached.some(a=>same(o.file,a));
   for(const o of options)o.box.checked=selectedOptions.includes(o);
 }
 handle.sources().then(async rows=>{
  if(!current()||mode!=='loading')return;
  function addManual(x,pending){
   const o={file:{fileId:x.fileId,revision:x.revision},manual:true,pending,until:x.validUntil,bytes:x.sizeBytes,
     seq:options.length+1,box:box('','aiFile'+options.length,pick)};
   manualState(o);options.push(o);
  }
  for(const x of rows){
   const {fileId,revision,startTime,source}=x;
   const dt=new Date(startTime);if(!Number.isFinite(+dt))continue;
   if(source==='manual-link'){addManual(x,null);continue}
   const label=dt.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
   options.push({file:{fileId,revision},manual:false,box:box('第 '+(options.length+1)+' 段 · '+label,'aiFile'+options.length,pick)});
  }
  for(const x of rows.approvable)addManual(x,x);
  if(options.some(o=>o.manual))prepareGoogle();
  for(const x of rows.attachments){
   pdf.push({file:projection(x),box:box((x.name||'PDF')+' · V'+x.revision,'aiPDF'+pdf.length,attachmentBox)});
  }
  for(const o of options){
   o.box.dataset.source=o.manual?'manual':'meet';o.box.dataset.revision=String(o.file.revision);o.box.value=o.file.fileId;
  }
  for(const o of pdf){o.box.dataset.source='presentation';o.box.dataset.revision=String(o.file.revision);o.box.value=o.file.id}
  attachmentBox.hidden=!pdf.length;
  if(rows.manualApprovalMissing)add('p','另有人工補登錄影待本人核准該版本（24 小時）。','',$('aiFiles'));
  if(rows.manualUnavailable)add('p','有補登連結無法確認為可授權讀取的影片或版本不符，未送 AI。能開啟 PDF 或連結不代表服務可讀取影片。','',$('aiFiles'));
  if(rows.pdfUnavailable)add('p','目前無法核對 PDF 來源版本，附件未納入送件。','', $('aiFiles'));
  mode='checking';render('正在查核本場是否已有任務…');
  try{
   // The no-job hint is for this single initial paint only. Pending/recovery,
   // existing jobs, all starts, and old gateways retain their independent checks.
   const found=rows.checkedEmpty===true&&!expectedJob&&!jobId&&!initial.lineage&&
    !initial.original&&!initial.revision&&!initial.version&&!initial.review
       ?null:await handle.lookup();
   valid();ensure(!document.hidden);
   if(expectedJob)ensure(found?.id===expectedJob);
   if(found){
    restore(found);mode='sent';render('已找到本場任務，正在查詢原結果。');watch.begin();return;
   }
  }catch{
   mode='hold';render('尚未核對本場是否已有任務。未送件，請先查帳。');read.textContent='重新查詢本場任務';return
  }
  if(hint){
    const found=options.filter(o=>o.file.fileId===hint);
    if(found.length!==1){mode='none';render('指定來源已失效或尚未確認分享，請返回本場錄影管理。未改選其他來源。');return}
    if(options.length===1)found[0].box.checked=true;
  }
  if(!hint){
    if(options.length<=4)for(const o of options)o.box.checked=!o.manual;
    for(const o of pdf)o.box.checked=true;
  }
  mode=options.length||pdf.length?'ready':'none';
  render(mode==='ready'?'請選取本場來源，核對權限及本次費用。':'目前沒有符合條件的錄影或 PDF。');

 }).catch(e=>{
  if(mode!=='loading'||!current()||!root.isConnected)return;
  mode='sourceError';
  render(e?.sourceProblem==='WINDOW'?'人工 AI 受理期限已到，暫停新送件。原稿已保留，無需重新登入。':
   e?.sourceProblem==='REAUTH'?'本次登入早於受理時段。請保留修改，登出後以原帳號重新登入，再查詢來源。未送件。':
   e?.sourceProblem==='NO_SOURCE'?'本場目前沒有可核對的錄影或有效 PDF。請先查明分享及來源版本，未送件。':
   e?.status===403?'登入、權限或來源核對未通過（403），原因待確認。請保留修改並重新整理，勿重配或重送。':'來源暫時無法核對。請保留修改後重新讀取。未送件。');
 });
 // This is a navigation hint only. The job remains locked for writes.
 const accepted=()=>mode==='sent'&&current()&&root.isConnected&&
   handle.state().phase==='accepted'&&handle.state().id===jobId&&/^[a-f0-9]{32}$/.test(jobId)?jobId:null;
 return {locked,accepted,stop:watch.stop,changed(){if(mode==='ready'){approve.checked=false;mode='none';render('附件已變更，請重新讀取後再選來源。未派送。')}},canSave:()=>applied,origin:()=>applied?origin:null,async verify(view){
   if(mode==='done'){ensure(current()&&!applied);return null}
   valid();ensure(!locked());
   if(applied){
    const v=await checkView();ensure(v.revision===view.revision&&v.version===view.version);
    if(!view.lineage)await evidence();
    return jobId;
   }
  },saved(){if(!applied){mode='done';render()}}};
}
