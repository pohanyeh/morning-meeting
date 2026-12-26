import {mount} from './panel.mjs';
import {form} from './form.mjs';
export function review(app,pick,ai){
 const host=document.getElementById('r34'),template=document.getElementById('reviewTemplate');
 let guard,view,panel,epoch=0,busy=false,hold=false,selected='';
 const prior=pick.onchange;
 const el=(tag,t,p)=>{const n=document.createElement(tag);n.textContent=t;p.append(n);return n};
 const oldDialog=document.getElementById('draftLeaveDialog');oldDialog?.remove();
 let leavePending=false;
const leaveDialog=el('dialog','',document.body);leaveDialog.id='draftLeaveDialog';leaveDialog.setAttribute('aria-labelledby','draftLeaveTitle');
const leaveTitle=el('h2','尚有未儲存的修改',leaveDialog);leaveTitle.id='draftLeaveTitle';const leaveMeeting=el('p','',leaveDialog);const leaveNote=el('p','請選擇如何處理目前修改。',leaveDialog);const leaveActions=el('div','',leaveDialog);leaveActions.className='actions';
for(const [value,label] of [['cancel','繼續編輯'],['discard','捨棄修改'],['save','儲存並離開']]){const b=el('button',label,leaveActions);b.type='button';b.dataset.choice=value;b.onclick=()=>leaveDialog.close(value);}

 let leaving=false;
 async function leave(){
  if(busy||leavePending||!app.alive())return false;
  if(!panel?.dirty()){leaving=true;return true}
  const n=epoch,active=panel;
  leaveMeeting.textContent=[view.m.date,view.m.type,view.m.doctorName].join(' ｜ ');
  const save=leaveActions.querySelector('[data-choice="save"]'),trigger=host.querySelector('#save');
  save.disabled=!trigger||trigger.disabled||hold;leavePending=true;
  try{
   leaveDialog.returnValue='cancel';
   const result=new Promise(resolve=>leaveDialog.addEventListener('close',()=>resolve(leaveDialog.returnValue),{once:true}));
   leaveDialog.showModal();const choice=await result;
   if(!live(n)||active!==panel||busy)return false;
   if(choice==='save'&&!save.disabled)await trigger.onclick();
   leaving=live(n)&&active===panel&&(choice==='discard'||(choice==='save'&&!panel.dirty()&&!hold));
   return leaving;
  }finally{leavePending=false}
 }
 document.addEventListener('click',async e=>{
  const a=e.target.closest?.('a[href]');
  if(!a||!panel?.dirty()||a.target==='_blank'||a.download||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.defaultPrevented)return;
  const href=new URL(a.href,location.href);if(href.origin!==location.origin)return;
  e.preventDefault();if(await leave())location.assign(href.href);
 },true);
 function clear(){
  epoch++;if(leaveDialog.open)leaveDialog.close('cancel');
  const notice=document.getElementById('aiCompletionNotice');if(notice){notice.hidden=true;notice.textContent=''}
  pick.clearFiles?.();guard=null;view=null;panel=null;hold=false;host.replaceChildren();
 }
 const live=n=>n===epoch&&app.alive();
 window.addEventListener('session-stopped',clear,{once:true});
 window.addEventListener('beforeunload',e=>{if(!leaving&&(busy||panel?.dirty())){e.preventDefault();e.returnValue=''}});
 async function refresh(){
  if(!app.alive()||busy||guard?.locked()){pick.value=selected;return}
  if(panel?.dirty()&&!confirm('有尚未儲存的內容，確定捨棄後重新讀取？')){pick.value=selected;return}
  if(selected)ai?.bindRewrite(selected,null);clear();const n=epoch;selected=pick.value;
  await prior.call(pick);
  if(!live(n)||!selected||document.getElementById('status').textContent!=='本場紀錄已核對'||!app.allow(selected))return;
  if(!live(n)||busy)return;
   try{
    const snapshot=await app.open(selected);
    if(!live(n))return;
    view=snapshot;host.replaceChildren(template.content.cloneNode(true));
    const $=id=>host.querySelector('#'+id);
    $('heading').textContent=[view.m.date,view.m.time,view.m.type,view.m.doctorName].join(' · ');
    $('close').onclick=async()=>{if(await leave())location.reload()};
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
       guard?.changed?.();message('附件已更新。欲使用新版本送 AI，請先核對未存內容再重新讀取。');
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
     const locked=busy||!!guard?.locked();
     $('close').disabled=busy;pick.disabled=locked;$('writeArea').disabled=busy||hold;$('reload').disabled=locked;
     $('save').disabled=$('approve').disabled=locked||hold||!!(guard&&!guard.canSave());
    };
    message(view.lineage?'已核對原任務與草稿修訂，請確認內容及實際出席。':view.review?'首稿已載入，請逐項核對來源、討論與出席。':view.revision?'草稿已載入。':'請核對本場內容及實際出席。');
    $('reload').onclick=refresh;
    async function finish(result){
      if(!live(n)||pick.value!==selected)return;
      pending=null;hold=false;
      guard?.saved();
      if(!live(n))return;
      panel.saved();view={...view,lineage:result.lineage,original:result.confirmed[0].content,revision:result.revision,version:result.record?.version??view.version};
      if(result.record){
       view.approvedContent=result.record.content;
       await prior.call(pick);
       if(!live(n))return;
       if(document.getElementById('status').textContent!=='本場紀錄已核對'){hold=true;message('核定回執已核對，唯讀畫面待重新載入。請勿重送。');return}
      }
      message(result.record?'已核定第 '+view.version+' 版，版本和歷史紀錄相符。':'已儲存草稿，修訂 '+view.revision+'。');
    }
    audit.onclick=async()=>{
     if(!pending||busy||!hold||!live(n)||pick.value!==selected)return;
     busy=true;state();message('正在核對原任務與版本，沒有重送…');
     try{
      const r=await app.reconcile(view,pending.base,pending.approve,pending.uncertain,pending.body);
      if(!live(n)||pick.value!==selected)return;
      if(r)await finish(r);
      else{
       hold=false;pending=null;
       message('原任務及版本已核對，修改仍未儲存。請自行確認後再儲存或核定。');
      }
     }catch{
      if(live(n))message('仍無法核對原任務與存稿。修改已保留，請勿重送。');
     }finally{busy=false;if(live(n))state()}
    };
    async function write(approve){
     if(!live(n)||busy||hold||guard?.locked()||(!approve&&view.revision&&!panel.dirty()))return;
     let body;
     try{body=panel.validate(approve)}catch(e){message('請核對必填欄位與出席名冊。');return}
     if(!body)return;
     if(approve&&!confirm('已核對本場內容、出席及討論來源，確定核定並保留舊版本？'))return;
     busy=true;state();message(approve?'正在核定及核對版本…':'正在儲存及回讀…');
     try{
      const adopted=guard?await guard.verify(view):null;
      if(!live(n))return;
      const result=await app.save(view,body,approve,adopted,guard?.origin());
      await finish(result);
     }catch(e){
      if(!live(n))return;
      hold=true;
      const base=view.lineage||guard?.origin();
      if(base){
       pending={base,approve,body,uncertain:['readback','uncertain','unresolved','recovered'].includes(e.code)};
       message('原任務或存稿結果待核對。請保留此頁，使用「只查原任務與存稿結果」，勿重送。');
       return;
      }
      message(['recovered','unresolved','readback','uncertain','denied'].includes(e.code)?e.message:'版本、身分或資料待核對。請先保留修改並重新讀取，勿重送。');
     }finally{busy=false;if(live(n))state()}
    }
    $('save').onclick=()=>write(false);$('approve').onclick=()=>write(true);
    if(ai&&!view.revision&&!view.version){
     guard=mount({app,ai,host,initial:view,googleClientId:pick.googleClientId,hint:pick.file,form:()=>panel,
      current:()=>live(n)&&pick.value===selected&&app.allow(selected),
      writable:()=>!busy&&!hold,state,
      install:v=>{if(panel.dirty())throw Error('changed');
       const priorPanel=host.querySelector('#writeArea');
       for(const el of [...priorPanel.children])if(!el.matches('#aiPanel,#presentationsSection,#jobsSection,.actions'))el.remove();
       const fields=document.createElement('form');fields.id='fields';priorPanel.querySelector('.actions').before(fields);
       view=v;panel=form(host,view);message('已核對並載入原稿，請確認內容及實際出席。');
      }});
    }
    if(ai&&(view.review||view.lineage||!view.revision)){
     const mid=selected, active=()=>live(n)&&pick.value===mid&&app.allow(mid)&&!busy&&!hold;
     const parent=document.createElement('section');parent.id='manualRewrite';
     $('reload').parentNode.before(parent);
     const msg=el('p','',parent);
     const button=(name,f)=>{const x=el('button',name,parent);x.type='button';x.onclick=f;return x};
     const grid=el('div','',parent);
     let checking=false,priorRound=null;
     const verifyRow=r=>{
       if(!active()||r.meetingId!==mid||r.version!==view.version||r.revision!==view.revision||
          !/^[a-f0-9]{64}$/.test(r.proof)||r.ceiling!==ai.session.maxCostMicros||r.ceiling>150000||
          (view.lineage&&view.lineage.jobId!==r.root))throw Error();
       return r;
     };
     async function act(f){
      if(checking||!active())return;
      checking=true;renew.disabled=true;
      try{await f()}catch{if(live(n)){msg.textContent='本次結果或來源待核對，請只查原帳。';renew.hidden=true;grid.replaceChildren()}}
      finally{checking=false;renew.disabled=false}
     }
     const lookup=button('查詢重寫進度',()=>act(loadRound));
     const renew=button('AI 重新撰寫',()=>act(async()=>{
      const r=verifyRow(await ai.round(mid));
      if(r.status!=='completed'||r.proof!==priorRound?.proof||panel.dirty()||guard?.locked())throw Error();
      if(!confirm(view.m.date+' '+view.m.time+' · 同版錄影 '+r.files+' 段、PDF '+r.pdf+' 件。已確認資料許可、去識別及另次費用最高 US$'+r.ceiling/1000000+'，確定重新撰寫？'))return;
      renew.hidden=true;grid.replaceChildren();
      await ai.round(mid,r,active);if(active())msg.textContent='已受理，請查詢重寫進度。';
     }));
     renew.hidden=true;
     async function loadRound(){
      renew.hidden=true;grid.replaceChildren();
      const r=verifyRow(await ai.round(mid));priorRound=r;
      if(r.status!=='completed'){msg.textContent='任務尚未結案，請只查原帳。';return}
      renew.hidden=false;
      msg.textContent='已核對原任務及同版來源。重新撰寫須另次確認費用。';
      if(!r.draft)return;
      const before=panel.readFields(),changes={};
      const labels={topic:'主題',summary:'摘要',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
      for(const k of Object.keys(labels)){
       const v=r.draft[k].trim();if(!v)continue;
       if(k==='topic'&&view.m.topic?.trim()&&!/^(未定|尚未設定|待定|tbd)$/i.test(view.m.topic.trim()))continue;
       changes[k]=v;
       el('strong',labels[k],grid);el('p','目前版本　'+before[k],grid);el('p','本次重寫　'+v,grid);
      }
      const keep=button('保留目前版本',()=>{grid.replaceChildren();msg.textContent='已保留原稿。'});grid.append(keep);
      const apply=button('採用此 AI 版本',()=>act(async()=>{
       const again=verifyRow(await ai.round(mid));
       if(again.proof!==r.proof||JSON.stringify(before)!==JSON.stringify(panel.readFields())||guard?.locked())throw Error();
       const anchor=await ai.roundBase(mid,r);
       if(!active()||JSON.stringify(before)!==JSON.stringify(panel.readFields())||guard?.locked())throw Error();
       panel.adopt({edits:changes,pdfOnly:!r.files,suggestedDiscussion:!['科事務會議','RRC會議'].includes(view.m.type)});
       $('aiPanel').hidden=true;ai.bindRewrite(mid,r.proof);
       guard={locked:()=>false,canSave:()=>true,origin:()=>anchor,verify:async()=>{await ai.roundBase(mid,r);return r.root},
          saved(){ai.bindRewrite(mid,null);guard=null}};
       grid.replaceChildren();renew.hidden=true;state();message('已套用重寫稿，請人工核對後儲存或核定。');
      }));grid.append(apply);
     }
     if(view.lineage||view.review)act(loadRound);
    }
    state();
   }catch(e){if(live(n)){view=null;panel=null;host.textContent='無法核對草稿、角色、排程或名冊。請重新讀取。'}}
 }
 pick.onchange=refresh;
 if(pick.value)refresh();
}
