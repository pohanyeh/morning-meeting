import {mount,followAccepted} from './panel.mjs';
import {form} from '../mm-r4-82dc52ac5481f220/form.mjs';
export function review(app,pick,ai){
 const host=document.getElementById('r34'),template=document.getElementById('reviewTemplate');
 let guard,view,panel,epoch=0,busy=false,hold=false,selected='';
 const prior=pick.onchange;
 const el=(tag,t,p)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
 const oldDialog=document.getElementById('draftLeaveDialog');oldDialog?.remove();
 let leavePending=false;
const leaveDialog=el('dialog','',document.body);leaveDialog.id='draftLeaveDialog';leaveDialog.setAttribute('aria-labelledby','draftLeaveTitle');
const leaveTitle=el('h2','尚有未儲存的修改',leaveDialog);leaveTitle.id='draftLeaveTitle';const leaveMeeting=el('p','',leaveDialog);const leaveNote=el('p','請選擇如何處理目前修改。',leaveDialog);const leaveActions=el('div','',leaveDialog);leaveActions.className='actions';
for(const [value,label] of [['cancel','留在本頁'],['discard','放棄修改'],['save','儲存並離開']]){const b=el('button',label,leaveActions);b.type='button';b.dataset.choice=value;b.onclick=()=>leaveDialog.close(value);}

 let leaving=false,roundBusy=false,waiting=false,roundSaved=null,roundState=null;
 let mutation='idle',watch=null,readingRound=false,loadingDraft=false,roundUnknown=false;
 pick.mutationState=()=>busy?'pending':hold?'unknown':mutation;
 pick.reverify=async()=>{
  const id=selected,n=epoch,priorView=view,priorPanel=panel;
  const safe=()=>live(n)&&!blocked()&&!readingRound&&!roundUnknown&&!loadingDraft&&id===selected&&
   pick.value===id&&view===priorView&&panel===priorPanel&&app.allow(id);
  if(!id)return !busy&&!hold&&!waiting&&!roundBusy&&!loadingDraft;
  if(!view||!panel||!safe())return false;
  const reopened=await app.open(id,null,true);
  const order=value=>Array.isArray(value)?value.map(order):value&&typeof value==='object'?
    Object.fromEntries(Object.keys(value).sort().map(k=>[k,order(value[k])])):value;
  const stamp=v=>JSON.stringify(order([v.m,v.roster,v.planned,v.revision,v.version,v.original,v.approvedContent,v.review,v.lineage]));
  return safe()&&stamp(reopened)===stamp(priorView);
 };
 const blocked=()=>busy||hold||roundBusy||waiting||!!guard?.locked();
 // Leave the mutation gate intact. An unresolved write, unacknowledged
 // submission, pending manual consent or edit cannot be detached here.
 let confirmedRound=false;
 pick.acceptedJob=()=>guard?.accepted?.()||null;
 const canBrowse=()=>!busy&&!hold&&!roundBusy&&!readingRound&&!loadingDraft&&
   !panel?.dirty()&&app.alive()&&app.allow(selected)&&pick.value===selected&&
   (waiting?confirmedRound&&!guard?.locked():!!pick.acceptedJob());
 const navBlocked=()=>blocked()&&!canBrowse();
 pick.leave=leave;
 async function leave(){
  if(navBlocked()||leavePending||!app.alive())return false;
  if(!panel?.dirty()){leaving=true;return true}
  const n=epoch,active=panel;
  leaveMeeting.textContent=[view.m.date,view.m.type,view.m.doctorName].join(' ｜ ');
  const save=leaveActions.querySelector('[data-choice="save"]'),trigger=host.querySelector('#save');
  save.disabled=!trigger||trigger.disabled||hold;leavePending=true;
  try{
   leaveDialog.returnValue='cancel';
   const result=new Promise(resolve=>leaveDialog.addEventListener('close',()=>resolve(leaveDialog.returnValue),{once:true}));
   leaveDialog.showModal();const choice=await result;
   if(!live(n)||active!==panel||blocked())return false;
   if(choice==='save'&&!save.disabled)await trigger.onclick();
   leaving=live(n)&&active===panel&&!blocked()&&(choice==='discard'||(choice==='save'&&!panel.dirty()&&!hold));
   return leaving;
  }finally{leavePending=false}
 }
 const localLinks=async e=>{
  const a=e.target.closest?.('a[href]');
  if(!a||!panel?.dirty()||a.target==='_blank'||a.download||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
  const href=new URL(a.href,location.href);if(href.origin!==location.origin)return;
  e.preventDefault();if(await leave())location.assign(href.href);
 };
 document.addEventListener('click',localLinks,true);
 function clear(){
  watch?.stop();watch=null;guard?.stop?.();mutation='idle';readingRound=loadingDraft=roundUnknown=false;
  epoch++;confirmedRound=roundBusy=waiting=false;roundSaved=roundState=null;if(leaveDialog.open)leaveDialog.close('cancel');
  const notice=document.getElementById('aiCompletionNotice');if(notice){notice.hidden=true;notice.textContent=''}
  pick.clearFiles?.();guard=null;view=null;panel=null;hold=false;host.replaceChildren();
 }
 const live=n=>n===epoch&&app.alive();
 const beforeUnload=e=>{if(!leaving&&(busy||(waiting&&!canBrowse())||roundBusy||hold||panel?.dirty())){e.preventDefault();e.returnValue=''}};
 pick.cancelLeave=()=>{leaving=false};
 pick.dispose=()=>{
  document.removeEventListener('click',localLinks,true);
  window.removeEventListener('beforeunload',beforeUnload);
  window.removeEventListener('session-stopped',pick.dispose);
  clear();leaveDialog.remove();
 };
 window.addEventListener('session-stopped',pick.dispose,{once:true});
 window.addEventListener('beforeunload',beforeUnload);
 async function refresh(){
  if(!app.alive()||blocked()){pick.value=selected;return}
  if(panel?.dirty()&&!confirm('有尚未儲存的內容，確定捨棄後重新讀取？')){pick.value=selected;return}
  if(selected)ai?.bindRewrite(selected,null);clear();const n=epoch;selected=pick.value;
  if(!live(n)||busy||!selected||!app.allow(selected))return;
  loadingDraft=true;
   try{
    const snapshot=await app.open(selected,r=>{
     if(!live(n)||pick.value!==selected)throw Error('stale');
     return prior.call(pick,r);
    });
    if(!live(n)||pick.value!==selected||document.getElementById('status').textContent!=='本場紀錄已核對')return;
    view=snapshot;host.replaceChildren(template.content.cloneNode(true));
    const $=id=>host.querySelector('#'+id);
    $('heading').textContent=[view.m.date,view.m.time,view.m.type,view.m.doctorName].join(' · ');
    $('close').onclick=pick.close|| (async()=>{if(await leave())location.reload()});
    $('editor').scrollIntoView({block:'start'});
    panel=form(host,view);
    const recordLink=$('aiRecordingLink');
    if(recordLink)recordLink.href='./recordings.html?meeting='+encodeURIComponent(view.m.id);
    if(!ai||view.version||view.revision){
      $('aiPanel').hidden=true;
    }
    const message=v=>$('editStatus').textContent=v;
    const el=(tag,t,p)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
    const attachmentsSection=document.createElement('details');attachmentsSection.id='presentationsSection';const attachmentsTitle=el('summary','教學附件',attachmentsSection);const attachmentsRoot=el('div','',attachmentsSection);attachmentsRoot.id='presentationsEditor';$('aiPanel').after(attachmentsSection);
    let mounted=false;
    attachmentsSection.addEventListener('toggle',async()=>{
     if(!attachmentsSection.open||mounted||!live(n)||!pick.attach)return;
     mounted=true;
     const valid=()=>live(n)&&attachmentsRoot.isConnected&&pick.value===selected;
     try{
      const list=await pick.attach(attachmentsRoot,valid,()=>{
       if(!valid())return;
       app.clearApproval?.();guard?.changed?.();message('附件已更新。欲使用新版本送 AI，請先核對未存內容再重新讀取。');
      });
      if(valid()&&list?.length)attachmentsTitle.textContent='教學附件（'+list.length+' 份）';
     }catch{if(valid()){mounted=false;message('無法核對附件，請稍後再開啟。')}}
    });
    let pending=null;
    const audit=document.createElement('button');
    audit.id='auditMinutes';audit.type='button';audit.textContent='只查原任務與存稿結果';
    $('reload').before(audit);
    const state=()=>{
     audit.hidden=!hold||!pending;audit.disabled=busy||audit.hidden;
     const locked=blocked();
     const navLock=navBlocked();
     pick.navState?.({locked:navLock,revision:view?.revision,bound:!!view?.lineage});
     roundState?.();
     $('close').disabled=navLock;pick.disabled=locked;$('writeArea').disabled=busy||hold||roundBusy;$('reload').disabled=locked;
     $('save').disabled=$('approve').disabled=locked||hold||readingRound||roundUnknown||!!(guard&&!guard.canSave());
    };
    message(view.lineage?'已核對原任務與草稿修訂，請確認內容及實際出席。':view.review?'首稿已載入，請逐項核對來源、討論與出席。':view.revision?'草稿已載入。':'請核對本場內容及實際出席。');
    // Re-evaluate only navigation during accepted work. Do not enable writes.
    const syncBrowse=()=>{
     if(!live(n)||!panel||(!confirmedRound&&!pick.acceptedJob()))return;
     const locked=navBlocked();
     $('close').disabled=locked;
     pick.navState?.({locked,revision:view.revision,bound:!!view.lineage});
    };
    $('writeArea').addEventListener('input',syncBrowse);
    $('writeArea').addEventListener('change',syncBrowse);
    $('reload').onclick=refresh;
    async function finish(result){
      if(!live(n)||pick.value!==selected)return;
      pending=null;hold=false;mutation='confirmed';
      guard?.saved();
      if(!live(n))return;
      panel.saved();view={...view,lineage:result.lineage,original:result.confirmed[0].content,revision:result.revision,version:result.record?.version??view.version};
      roundSaved?.();
      if(result.record){
       view.approvedContent=result.record.content;
       message('已核定第 '+view.version+' 版，版本和歷史紀錄相符。');
       const id=selected;
       try{
        await prior.call(pick,{meetingId:id,documents:{['minutesApproved/'+id]:result.confirmed[1]}});
        if(!live(n)||pick.value!==id)return;
        if(document.getElementById('status').textContent!=='本場紀錄已核對')throw Error('display');
       }catch{
        if(live(n))message('核定回執已核對，清單待更新。請勿重送。');
        return;
       }
      }
      message(result.record?'已核定第 '+view.version+' 版，版本和歷史紀錄相符。':'已儲存草稿，修訂 '+view.revision+'。');
    }
    let audited=null;
    pick.checkReceipt=async()=>{if(hold&&pending&&!busy&&audited!==pending){audited=pending;await audit.onclick()}};
    audit.onclick=async()=>{
     if(!pending||busy||!hold||!live(n)||pick.value!==selected)return;
     busy=true;state();message('正在核對原任務與版本，沒有重送…');
     try{
      const r=await app.reconcile(view,pending.base,pending.approve,pending.uncertain,pending.body);
      if(!live(n)||pick.value!==selected)return;
      if(r)await finish(r);
      else{
       hold=false;pending=null;mutation='idle';
       message('原任務及版本已核對，修改仍未儲存。請自行確認後再儲存或核定。');
      }
     }catch{
      if(live(n))message('仍無法核對原任務與存稿。修改已保留，請勿重送。');
     }finally{busy=false;if(live(n))state()}
    };
    async function write(approve){
     if(!live(n)||blocked()||readingRound||roundUnknown||(!approve&&view.revision&&!panel.dirty()))return;
     let body;
     try{body=panel.validate(approve)}catch(e){message('請核對必填欄位與出席名冊。');return}
     if(!body)return;
     if(approve&&!confirm('已核對本場內容、出席及討論來源，確定核定並保留舊版本？'))return;
     mutation='pending';busy=true;state();message(approve?'正在核定及核對版本…':'正在儲存及回讀…');
     try{
      const adopted=guard?await guard.verify(view):null;
      if(!live(n))return;
      const result=await app.save(view,body,approve,adopted,guard?.origin());
      await finish(result);
     }catch(e){
      if(!live(n))return;
      hold=true;mutation='unknown';
      const base=view.lineage||guard?.origin();
      if(base||['readback','uncertain','unresolved'].includes(e.code)){
       pending={base,approve,body,uncertain:['readback','uncertain','unresolved','recovered'].includes(e.code)};
       message('原任務或存稿結果待核對。請保留此頁，使用「只查原任務與存稿結果」，勿重送。');
       return;
      }
      message(['recovered','unresolved','readback','uncertain','denied'].includes(e.code)?e.message:'版本、身分或資料待核對。請先保留修改並重新讀取，勿重送。');
     }finally{busy=false;if(live(n))state()}
    }
    $('save').onclick=()=>write(false);$('approve').onclick=()=>write(true);
    if(ai&&!ai.retained&&!view.revision&&!view.version){
     guard=mount({app,ai,host,initial:view,enterHand:pick.enterHand,googleClientId:pick.googleClientId,hint:pick.file,expectedJob:pick.expectedJob,form:()=>panel,
      current:()=>live(n)&&pick.value===selected&&app.allow(selected),
      writable:()=>!busy&&!hold,state,
      install:v=>{if(panel.dirty())throw Error('changed');
       const priorPanel=host.querySelector('#writeArea');
       for(const el of [...priorPanel.children])if(!el.matches('#aiPanel,#presentationsSection,#jobsSection,.actions'))el.remove();
       const fields=document.createElement('form');fields.id='fields';priorPanel.querySelector('.actions').before(fields);
       view=v;panel=form(host,view);message('已核對並載入原稿，請確認內容及實際出席。');
      }});
    }
    if(!ai&&pick.aiReason)$('editStatus').after(el('p','人工編輯 · '+pick.aiReason,$('editorBody')));
    if(ai){
     const mid=selected;
     const mounted=()=>live(n)&&pick.value===mid&&section.isConnected&&host.contains(section);
     let fresh=null;
     const active=()=>mounted()&&app.allow(mid)&&!busy&&!hold&&(!fresh||fresh());
     const section=el('section','',$('editorBody'));section.id='manualRewrite';section.hidden=true;
     $('editStatus').after(section);
     const title=el('strong','',section),msg=el('p','',section);
     msg.setAttribute('role','status');msg.setAttribute('aria-live','polite');msg.id='rewriteStatus';
     const versions=el('small','',section);versions.id='rewriteVersions';
     const revision=x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000;
     const versionText=x=>x===0?'預設版':'第 '+x+' 版';
     const actions=el('div','',section);actions.className='actions';
     const reason=el('p','',section),grid=el('div','',section);grid.id='rewriteCompare';
     grid.style.cssText='overflow-wrap:anywhere;white-space:pre-wrap;max-width:100%';
     const button=(where,id,label,fn)=>{const x=el('button',label,where);x.type='button';x.id=id;x.onclick=fn;return x};
     const h=(s,k)=>typeof s==='string'&&s.length===k&&/^[a-f0-9]+$/.test(s);
     const rootId=()=>view.lineage?.jobId||view.review?.jobId;
     let inspectFirst=false,source=null,applied=false,count=0,started=null,storeFail=false;
     const reasons={...(ai.retained?{SOURCE:'請核對配對及錄影分享授權。',HISTORY:'本場已有重寫任務，不會再次送件。'}:{}),WINDOW:'已超出受理時段。',MODEL:'本場目前未開放模型。',BUDGET:'剩餘額度不足或費控資料未核對。',PROMPT:'已發布的撰寫設定或版本尚未核對。',PENDING:'任務尚未結案，只能查詢。'};
     let storedKey,kept=null;
     const taskTag=async id=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('mm-r4-rewrite:'+id))),x=>x.toString(16).padStart(2,'0')).join('');
     const marker=()=>storedKey;
     // Persist only unresolved task references. Never store content, proof, credentials or source IDs.
     function resume(){
      if(started)return;
      try{
       const raw=localStorage.getItem(marker());if(!raw)return;
       const a=JSON.parse(raw);
       if(!h(a.from,64)||!(a.to===null||h(a.to,64)))throw Error();
       started=a;waiting=true;
      }catch{storeFail=true}
     }
     function mark(a){
      started=a;waiting=true;
      localStorage.setItem(marker(),JSON.stringify(a));
     }
     function resolved(){
      if(started){
       const raw=localStorage.getItem(marker());
       if(raw&&raw!==JSON.stringify(started))throw Error();
       localStorage.removeItem(marker());
      }
      started=null;waiting=false;
     }
     function validate(r){
      if(!active()||r?.meetingId!==mid||r.revision!==view.revision||r.version!==view.version||
         !h(r.proof,64)||!h(r.base,64)||!h(r.id,32)||!h(r.root,32)||r.root!==rootId()||
         ![150000,300000].includes(r.ceiling)||![150000,300000].includes(ai.session.maxCostMicros)||
         (r.blocked===null&&r.ceiling!==ai.session.maxCostMicros)||
         ![r.files,r.pdf].every(v=>Number.isSafeInteger(v)&&v>=0)||r.files+r.pdf===0)throw Error();
      // H07 can answer the original read but does not attest parent, prompt or adoption status.
      if(!['rewriteState','parentJob','jobPromptRevision','promptRevision','startProof','blocked'].every(k=>Object.hasOwn(r,k))){
       if(r.id!==r.root||r.status!=='completed')waiting=true;
       throw Object.assign(Error('OLD_SERVICE'),{older:true});
      }
      if(!revision(r.jobPromptRevision)||
         (r.id===r.root?r.parentJob!==null:(!h(r.parentJob,32)||r.parentJob===r.id))||
         (r.blocked===null?(!revision(r.promptRevision)||r.promptRevision<r.jobPromptRevision||!h(r.startProof,64)):
          (!Object.hasOwn(reasons,r.blocked)||r.startProof!==null||r.promptRevision!==null))||
         !['none','pending','ready','saved','stale'].includes(r.rewriteState)||
         (r.id===r.root)!==(r.rewriteState==='none')||
         (r.rewriteState==='ready')!==!!r.draft||
         (r.status==='completed')===(r.rewriteState==='pending'))throw Error();
      if(ai.retained&&(r.files!==1||r.pdf!==0||(r.id!==r.root&&
         (r.parentJob!==r.root||r.blocked!==(r.rewriteState==='pending'?'PENDING':'HISTORY')))))throw Error();
      return r;
     }
     function notify(t){msg.textContent=(count?'第 '+count+' 次查詢 · ':'')+t}
     function update(){
      const changed=panel.dirty();
      lookup.disabled=readingRound||roundBusy||busy||hold||applied;
      renew.hidden=!inspectFirst&&(!source||waiting||applied||(ai.retained&&source.id!==source.root)||(source.rewriteState==='ready'&&kept!==source.proof));
      renew.disabled=ai.session.maxCostMicros!==300000||renew.hidden||readingRound||roundUnknown||blocked()||changed||!!source?.blocked||(!inspectFirst&&!h(source?.startProof,64))||storeFail||waiting;
      reason.textContent=hold?'原存稿結果待核對。':applied?'採用後尚未儲存，請核對再儲存或核定。':
       storeFail?'無法核對此裝置的待查記號，暫停新送件。':
       source?.blocked?(reasons[source.blocked]||'受理條件待確認。'):
       ai.session.maxCostMicros!==300000?'目前僅可查閱原任務，未開放新送件。':
       changed?'請先儲存或放棄修改，再重新撰寫或採用新稿。':'';
      const apply=$('applyRewrite');if(apply)apply.disabled=readingRound||roundUnknown||blocked()||changed||applied;
     }
     const lookup=button(actions,'lookupRewrite','查詢重寫進度',()=>act(async()=>{count++;await loadRound()},true));
     const renew=button(actions,'startRewrite','AI 重新撰寫',()=>act(start));
     roundState=update;
     $('writeArea').addEventListener('input',update);$('writeArea').addEventListener('change',update);
     watch=followAccepted(()=>mounted()&&app.allow(mid)&&!applied&&!hold,
      ()=>waiting||!!started||roundUnknown,async valid=>{
       if(readingRound||roundBusy||busy)return;
       fresh=valid;
       try{await act(loadRound,true)}finally{fresh=null}
      });
     async function act(fn,readOnly=false){
      if((!readOnly&&roundUnknown)||roundBusy||readingRound||!active()||applied||document.hidden)return;
      confirmedRound=false;
      if(readOnly){readingRound=true;roundUnknown=true}else roundBusy=true;
      state();msg.textContent=readOnly?'正在背景查詢重寫進度，可先編輯原稿。':'正在核對本場原任務與版本…';
      try{await fn()}
      catch(e){
       if(!mounted()||busy||hold)return;
       if(document.hidden||fresh&&!fresh()){notify('已暫停查詢原任務，原稿已保留。');return}
       grid.replaceChildren();source=null;versions.textContent='';
       if(readOnly&&ai.retained?.()&&!started&&!waiting&&!storeFail)roundUnknown=false;
       if(e?.older){
        notify((waiting||started?'本次重寫尚未核對，請只查原帳。':'已查到原任務，沒有確認新稿。')+
         '網頁與服務版本不一致。請保留未存修改，待更新後重新開啟本場。請勿重送。');
        return
       }
       const why=e?.status===403?'登入、授權、來源或費控未通過（403）。':
        e?.status===409?'任務或版本已有變動（409）。':e?.status===503?'服務暫時無法確認（503）。':'無法核對任務或版本。';
       notify(why+(started||waiting?'尚未確認本次結果，請只查進度，勿重送。':'原稿已保留。請重新查詢，未自動送件。'));
      }finally{if(mounted()){
       roundBusy=readingRound=false;state();
       if(!fresh&&(waiting||started||document.hidden&&roundUnknown))watch.begin(1500);
      }}
     }
     async function start(){
      const initial=inspectFirst&&!started&&!waiting&&!storeFail&&!panel.dirty()&&!guard?.locked();
      if(initial){
       inspectFirst=false;
       const inspected=validate(await ai.round(mid));
       await paint(inspected);
       if(inspected.rewriteState!=='none'||inspected.blocked||inspected.id!==inspected.root||!active())return;
      }
      const prev=source;
      if(!prev||prev.ceiling!==300000||ai.session.maxCostMicros!==300000||waiting||guard?.locked()||storeFail||panel.dirty()||prev.blocked||(prev.rewriteState==='ready'&&kept!==prev.proof))throw Error();
      const r=initial?prev:validate(await ai.round(mid));
      if(r.ceiling!==300000||r.id!==prev.id||r.parentJob!==prev.parentJob||r.jobPromptRevision!==prev.jobPromptRevision||r.promptRevision!==prev.promptRevision||r.proof!==prev.proof||!h(r.startProof,64)||r.startProof!==prev.startProof||r.blocked||
         r.status!=='completed'||panel.dirty()||guard?.locked()){await paint(r);notify('受理條件已改變。請重新查詢，未送件。');return}
      const current=()=>active()&&roundBusy&&!panel.dirty()&&!guard?.locked()&&!document.hidden;
      const anchor=await ai.roundBase(mid,r);if(!current()||(view.lineage&&anchor.seal!==view.lineage.seal))throw Error();
      if(!confirm(view.m.date+' '+view.m.time+' · '+(ai.retained?'保留核定 V'+view.version+'，使用本場已配對且確認分享的錄影 1 段，建立新任務。':'同版錄影 '+r.files+' 段、PDF '+r.pdf+' 件。')+'使用提示'+versionText(r.promptRevision)+'，另次重寫最高 US$'+(r.ceiling/1000000).toFixed(2)+'。已確認資料許可與去識別，確定送出一次？')){
       notify('已取消，未送件。原稿已保留。');return
      }
      resume();if(!current()||started||storeFail)throw Error();
      const intent={from:await taskTag(r.id),to:null};if(!current())throw Error();
      try{mark(intent)}catch{waiting=false;started=null;storeFail=true;throw Error()}
      msg.textContent='送件中，請勿重複操作。';versions.textContent='';source=null;grid.replaceChildren();
      const ack=await ai.round(mid,r,current);
      if(!active())return;
      const to=await taskTag(ack.id);if(!active())return;mark({from:intent.from,to});confirmedRound=true;notify('重寫已受理。沒有未存修改時可先處理其他場次，回到本場查詢進度。原稿不會自動改寫。');
     }
     async function paint(r){
      const id=await taskTag(r.id);
      const parent=h(r.parentJob,32)?await taskTag(r.parentJob):null;
      if(!active()||document.hidden)return;
      grid.replaceChildren();source=null;versions.textContent='';
      if(started&&(id===started.from||parent!==started.from||r.id===r.root||(started.to&&id!==started.to))){
       waiting=true;notify('尚未確認本次重寫受理或結果。仍只有原稿可核對，請只查進度，勿重送。');return
      }
      versions.textContent=(r.id===r.root?'首稿':'重寫稿')+'使用提示'+versionText(r.jobPromptRevision)+
        (r.blocked===null&&r.promptRevision!==r.jobPromptRevision?' · 再次重寫將使用提示'+versionText(r.promptRevision):'');
      if(r.status!=='completed'){
       waiting=true;confirmedRound=!storeFail&&r.blocked==='PENDING'&&['queued','queuing','running','sending','accepted'].includes(r.status);
       notify(confirmedRound?'重寫進行中，原稿已保留。':'任務尚未結案，請只查原帳。');return
      }
      resolved();source=r;
      if(r.rewriteState==='none'){notify('尚未建立重寫任務。重新撰寫須另次確認費用。');return}
      if(r.rewriteState==='saved'){notify('重寫稿已採用並儲存，已核對目前版本。');return}
      if(r.rewriteState==='stale'){notify('重寫後原稿已有修改，無法直接套用舊結果。');return}
      kept=null;notify('重寫已完成，請比較新舊稿。採用後仍須手動儲存。');
      const before=panel.readFields(),changes={};
      const header=el('div','',grid);header.className='compare-head';
      el('strong','目前編輯版本',header).className='compare-current';
      el('strong','新 AI 撰寫版本',header).className='compare-new';
      const labels={topic:'主題',summary:'摘要',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
      for(const [key,label] of Object.entries(labels)){
       if(typeof r.draft[key]!=='string')throw Error();
       const value=r.draft[key].trim();
       const fixedTopic=key==='topic'&&view.m.topic?.trim()&&!/^(未定|尚未設定|待定|tbd)$/i.test(view.m.topic.trim());
       if(value&&!fixedTopic)changes[key]=value;
       if(fixedTopic&&value!==view.m.topic.trim())el('p','套用時會沿用排程主題「'+view.m.topic.trim()+'」。',grid).className='compare-notice';
       el('h4',label,grid).style.margin='16px 0 6px';
       const pair=el('div','',grid);pair.className='compare-pair';
       for(const [caption,text,cls] of [['目前編輯版本',before[key],'compare-current'],['此 AI 版本',value,'compare-new']]){
        const cell=el('div','',pair);cell.className=cls;
        el('small',caption,cell);el('pre',text||'（空白）',cell);
       }
      }
      if(!Object.keys(changes).length)throw Error();
      const choices=el('div','',grid);choices.className='actions compare-actions';
      button(choices,'keepCurrent','保留目前版本',()=>{if(readingRound||roundBusy||!active())return;grid.replaceChildren();kept=r.proof;update();notify(ai.retained?'已保留原稿。可查詢同一任務再次比較。':'已保留原稿。查詢可再比較，另次重寫須重新確認。')});
      button(choices,'applyRewrite','採用此 AI 版本',()=>act(async()=>{
       const same=()=>active()&&!guard?.locked()&&!panel.dirty()&&JSON.stringify(before)===JSON.stringify(panel.readFields());
       const again=validate(await ai.round(mid));
       if(!same()||again.rewriteState!=='ready'||again.id!==r.id||again.parentJob!==r.parentJob||again.jobPromptRevision!==r.jobPromptRevision||again.proof!==r.proof||JSON.stringify(again.draft)!==JSON.stringify(r.draft))throw Error();
       const anchor=await ai.roundBase(mid,ai.retained?again:r);if(!same())throw Error();
       panel.adopt({edits:changes,pdfOnly:!r.files,suggestedDiscussion:!r.files&&!['科事務會議','RRC會議'].includes(view.m.type)});
       if(!panel.dirty()){notify('兩稿欄位相同，原稿已保留。');return}
       $('aiPanel').hidden=true;ai.bindRewrite(mid,r.proof);applied=true;
       guard={locked:()=>false,canSave:()=>true,origin:()=>anchor,verify:async()=>{await ai.roundBase(mid,r);return r.root},
        saved(){ai.bindRewrite(mid,null);guard=null}};
       grid.replaceChildren();notify('已套用重寫稿，尚未儲存。');message('請核對內容及出席，再儲存或核定。');
      }));
     }
     async function loadRound(opening=null,initial=false){
      storedKey='mm.rewrite.pending.'+await taskTag(rootId());if(!active())return;
      resume();state();
      inspectFirst=false;
      if(initial&&(ai.retainedEmpty?.()||(n===1&&ai.openingIdle?.(view)))&&!storeFail&&!started&&!waiting&&!document.hidden){
       inspectFirst=true;roundUnknown=false;
       notify('原稿已保留。按「AI 重新撰寫」後核對來源與費用，再由您確認送出。');
       return;
      }
      const v=view,revision=v.revision;
      const raw=opening?await opening():await ai.round(mid);
      if(document.hidden||fresh&&!fresh())throw Error('hidden');
      if(!mounted()||busy||hold||v!==view||view.revision!==revision)return;
      const r=validate(raw);
      // The first comparison already matched the exact prior, task, meeting and revision.
      // Manual lookups, adoption, approval and submission retain independent validation.
      if(r.rewriteState==='ready'&&!opening){
       const anchor=await ai.roundBase(mid,r);
       if(!mounted()||busy||hold||v!==view||view.revision!==revision)return;
       if(view.lineage&&anchor.seal!==view.lineage.seal)throw Error();
      }
      await paint(r);
      if(active()&&v===view&&!storeFail)roundUnknown=false;
     }
     function reveal(){
      if(!h(rootId(),32))return false;
      section.hidden=false;title.textContent='AI 草稿已載入 · 修訂 '+view.revision+(view.version?' · 已核定第 '+view.version+' 版':'');return true;
     }
     roundSaved=()=>{
      if(!reveal())return;
      inspectFirst=false;
      guard=null;$('aiPanel').hidden=true;grid.replaceChildren();source=null;versions.textContent='';
      notify(applied?'重寫稿已儲存，版本已回讀。':'原稿已儲存。可查詢原任務及重寫進度。');
      applied=false;
     };
     if(reveal()){
      roundUnknown=true;
      const opening=n===1?ai.takeOpeningAudit?.(view):null;
      if(!document.hidden)act(()=>loadRound(opening,true),true);
      else watch.begin();
     }
    }
    state();
   }catch(e){if(live(n)){view=null;panel=null;host.textContent='無法核對草稿、角色、排程或名冊。請重新讀取。';pick.unavailable?.()}}
   finally{if(n===epoch)loadingDraft=false}
 }
 pick.onchange=refresh;
 if(pick.value)refresh();
}
