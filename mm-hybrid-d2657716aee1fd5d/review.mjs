import {mount} from '../r4-one-604a7ff11148ab13/panel.mjs';
import {form} from '../r4-one-604a7ff11148ab13/form.mjs';
export function review(app,pick,ai){
 const host=document.getElementById('r34'),template=document.getElementById('reviewTemplate');
 let guard,view,panel,epoch=0,busy=false,hold=false,selected='';
 const prior=pick.onchange;
 function clear(){
  epoch++;guard=null;view=null;panel=null;hold=false;host.replaceChildren();
 }
 const live=n=>n===epoch&&app.alive();
 window.addEventListener('session-stopped',clear,{once:true});
 window.addEventListener('beforeunload',e=>{if(busy||panel?.dirty()){e.preventDefault();e.returnValue=''}});
 async function refresh(){
  if(!app.alive()||busy||guard?.locked()){pick.value=selected;return}
  if(panel?.dirty()&&!confirm('有尚未儲存的內容，確定捨棄後重新讀取？')){pick.value=selected;return}
  clear();const n=epoch;selected=pick.value;
  await prior.call(pick);
  if(!live(n)||!selected||document.getElementById('status').textContent!=='本場紀錄已核對'||!app.allow(selected))return;
  if(!live(n)||busy)return;
   try{
    const snapshot=await app.open(selected);
    if(!live(n))return;
    view=snapshot;host.replaceChildren(template.content.cloneNode(true));
    const $=id=>host.querySelector('#'+id);
    $('heading').textContent=[view.m.date,view.m.time,view.m.type,view.m.doctorName].join(' · ');
    $('close').onclick=()=>location.reload();
    $('editor').scrollIntoView({block:'start'});
    panel=form(host,view);
    const message=v=>$('editStatus').textContent=v;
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
     guard=mount({app,ai,host,initial:view,form:()=>panel,
      current:()=>live(n)&&pick.value===selected&&app.allow(selected),
      writable:()=>!busy&&!hold,state,
      install:v=>{if(panel.dirty())throw Error('changed');
       const priorPanel=host.querySelector('#writeArea');
       for(const el of [...priorPanel.children])if(!el.matches('#manualPanel,.actions'))el.remove();
       const fields=document.createElement('form');fields.id='fields';priorPanel.querySelector('.actions').before(fields);
       view=v;panel=form(host,view);message('已核對並載入原稿，請確認內容及實際出席。');
      }});
    }
    state();
   }catch(e){if(live(n)){view=null;panel=null;host.textContent='無法核對草稿、角色、排程或名冊。請重新讀取。'}}
 }
 pick.onchange=refresh;
 if(pick.value)refresh();
}
