// Single-meeting gateway. The host must provide a trusted receipt reader AND an atomic save validator.
import {manual} from './manual.mjs';
import {previewManual} from './merge.mjs';
import {openDraft} from './job-service.mjs';
const ensure=x=>{if(!x)throw Error('MANUAL_HOLD')};
const labels={topic:'主題',summary:'會議內容',q1:'問題一',a1:'回答一',q2:'問題二',a2:'回答二',comment:'主任評語'};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const snapshot=v=>JSON.stringify([v.m.id,v.m.type,v.m.date,v.m.time,v.m.topic,v.m.doctorName,v.m.doctorId,v.roster,v.planned]);
export function mount({app,ai,host,initial,form,current,writable,state,install}){
 const meetingId=initial.m.id, original=snapshot(initial), uid=ai.session.actor.loginUid;
 const root=document.createElement('section');root.id='manualPanel';host.querySelector('#writeArea').prepend(root);
 let mode='loading';
 const handle=manual({app,session:ai.session,jobs:ai.jobs,openDraft,meetingId,stillCurrent:()=>mode!=='done'&&current()&&root.isConnected});

 function add(tag,text,id='',parent=root){
  const el=document.createElement(tag);el.textContent=text;if(id)el.id=id;parent.append(el);
  if(tag==='button')el.type='button';return el;
 }
 add('h3','用本場錄影產生 AI 草稿');
 add('p','依錄影時間選取 1 至 4 段。草稿由您核對、修改及核定。');
 const pick=add('fieldset','','aiSources');add('legend','已配對且已確認分享的錄影','',pick);
 function box(text,id,parent){
  const line=add('label',text,'',parent),b=document.createElement('input');b.type='checkbox';b.id=id;line.prepend(b);return b;
 }
 const approve=box('我有權使用所選錄影製作本場紀錄','aiPermit',root);
 const safe=box('已確認內容去識別化','aiSafe',root);
 const cost=box('已確認本次生成額度上限 US$'+(ai.session.maxCostMicros/1e6).toFixed(6),'aiCost',root);
 const start=add('button','派送 AI 產生草稿','aiSend'),read=add('button','查詢本次進度','aiRead');
 const manualOnly=add('button','保留手寫內容，改用純人工','aiManualOnly');
 const status=add('p','核對本場錄影中…','aiStatus');status.setAttribute('role','status');
 const proposal=add('div','','aiPreview'),apply=add('button','將預覽內容填入空白欄位','aiApply');
 let options=[],chosen=[],job,seen,jobId,origin,applied=false;
 const selected=()=>options.filter(o=>o.box.checked).map(o=>o.file);
 const locked=()=>['loading','checking','submitting','sent','reading','preview','applying','hold'].includes(mode);
 function render(text){
  if(text)status.textContent=text;
  const n=selected().length;
  for(const x of [approve,safe,cost,pick])x.disabled=mode!=='ready';
  start.disabled=mode!=='ready'||n<1||n>4||![approve,safe,cost].every(x=>x.checked);
  start.hidden=!['ready','loading','none'].includes(mode);
  read.hidden=!['sent','hold'].includes(mode);read.disabled=read.hidden;
  read.textContent=mode==='hold'?'只查原任務，勿重送':'查詢本次進度';
  apply.hidden=mode!=='preview';apply.disabled=apply.hidden;
  if(mode!=='preview')proposal.replaceChildren();
  manualOnly.hidden=applied||!locked();
  manualOnly.disabled=manualOnly.hidden;
  if(mode==='done')root.hidden=true;
  state();
 }
 manualOnly.onclick=()=>{
  if(manualOnly.hidden||!writable()||applied||!current())return;
  if(!confirm('改用純人工不會撤銷已送出的任務，也不會套用 AI 草稿。確定繼續？'))return;
  if(!current()||!writable()||applied||!locked())return;
  // A late response cannot reactivate this panel or change the author's text.
  mode='done';job=seen=null;render();
 };
 function hold(){if(mode==='done')return;mode='hold';if(root.isConnected)render('請保留畫面及原稿，核對任務、回執與來源。請勿重送。')}
 function valid(){ensure(mode!=='done'&&current()&&root.isConnected&&ai.session.actor.loginUid===uid)}
 async function checkView(){
  valid();const v=await app.open(meetingId);valid();ensure(snapshot(v)===original);return v;
 }
 async function evidence(){
  const receipt=await ai.receipt({meetingId,jobId,uid,files:structuredClone(chosen)});
  valid();ensure(receipt.jobId===jobId&&receipt.meetingId===meetingId&&receipt.uid===uid&&receipt.accessCurrent===true&&
    receipt.sourcesCurrent===true&&receipt.manualConfirmed===true&&receipt.baseRevision===0&&same(receipt.files,chosen));
  ensure(receipt.anchor?.jobId===jobId&&receipt.anchor.meetingId===meetingId&&
    receipt.anchor.revision===0&&receipt.anchor.version===0&&/^[a-f0-9]{64}$/.test(receipt.anchor.seal));
  if(origin)ensure(origin.seal===receipt.anchor.seal);
  else origin=Object.freeze({...receipt.anchor});
  return receipt;
 }
 function display(p){
  proposal.replaceChildren();add('h4','預覽 · 保留已填寫的內容','',proposal);
  for(const [k,v] of Object.entries(p.edits)){
   add('strong',labels[k],'',proposal);add('p',v,'',proposal);
  }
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
 start.onclick=async()=>{
  if(!writable()||mode!=='ready'||start.disabled)return;
  chosen=selected();mode='checking';render('正在核對錄影與任務…');
  try{
   const v=await checkView();ensure(!v.original&&!v.revision&&!v.version);
   valid();mode='submitting';render('正在送件，回應未確認前請勿重送。');
   const response=await handle.start(chosen,{permission:approve.checked,deidentified:safe.checked,cost:cost.checked});
   valid();jobId=response.id;mode='sent';render('已受理。請查詢本次進度，無須重新派送。');
  }catch{hold()}
 };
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
   mode='hold';render(states[phase]+' 請勿重送。可保留手寫內容轉純人工。');
  }catch{hold()}
 }
 read.onclick=async()=>{
  if(!writable()||!['sent','hold'].includes(mode))return;
  const retry=mode==='hold';
  mode='reading';render('查詢原任務中…');
  try{
   if(retry){
    await checkView();const found=await handle.lookup();valid();ensure(found);restore(found);
   }
   const result=await handle.read();valid();ensure(result.id===jobId);
   if(result.phase==='accepted'){await explain();return}
   if(result.phase==='reconcile'){await recover();return}
   ensure(result.phase==='proposal'&&same(result.sources,chosen));job=result.proposal;seen=await preview();
   valid();mode='preview';render('請先核對草稿。尚未寫入紀錄。');display(seen);
  }catch{await explain()}
 };
 apply.onclick=async()=>{
  if(!writable()||mode!=='preview')return;
  mode='applying';render('重新核對任務與原稿…');
  try{
   const next=await preview();valid();
   if(!same(next.edits,seen.edits)){seen=next;mode='preview';render('欄位已更新，請重新核對預覽。');display(seen);return}
   form().adopt(next);applied=true;mode='adopted';render('已填入空白欄位。請逐項核對並自行儲存或核定。');
  }catch{hold()}
 };
 root.addEventListener('change',()=>{if(mode==='ready')render()});
 render();
 function restore(found){
   ensure(!jobId||found.id===jobId);
   ensure(!chosen.length||same(chosen,found.files));
   const selectedOptions=found.files.map(f=>options.find(o=>same(o.file,f)));
   ensure(selectedOptions.every(Boolean));
   jobId=found.id;chosen=found.files;
   for(const o of options)o.box.checked=selectedOptions.includes(o);
 }
 handle.sources().then(async rows=>{
  if(!current()||mode!=='loading')return;
  for(const {fileId,revision,startTime} of rows){
   const dt=new Date(startTime);if(!Number.isFinite(+dt))continue;
   const label=dt.toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
   options.push({file:{fileId,revision},box:box('第 '+(options.length+1)+' 段 · '+label,'aiFile'+options.length,pick)});
  }
  mode='checking';render('正在查核本場是否已有任務…');
  try{
   const found=await handle.lookup();valid();
   if(found){
    restore(found);mode='sent';render('已有本場任務，請查詢原進度，無須重新派送。');return;
   }
  }catch{hold();return}
  mode=options.length?'ready':'none';render(options.length?'請確認所選錄影及下列事項。':'目前沒有符合條件的錄影。');
 }).catch(()=>{if(mode==='loading')hold()});
 return {locked,origin:()=>applied?origin:null,async verify(view){
   if(mode==='done'){ensure(current()&&!applied);return null}
   valid();ensure(!locked());
   if(applied){
    const v=await checkView();ensure(v.revision===view.revision&&v.version===view.version);
    if(!view.lineage)await evidence();
    return jobId;
   }
  },saved(){if(!applied){mode='done';render()}}};
}
