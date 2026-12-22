const ID=/^[a-f0-9]{32}$/;
const FIELDS=['date','time','type','doctorId','doctorName','active'];
const text=(s,n)=>typeof s==='string'&&s.length<=n&&!/[\x00-\x1f\x7f]/.test(s);
const assert=(ok,msg)=>{if(!ok)throw new Error(msg)};
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function rev(d){
 if(d.rGuard===undefined)return 0;
 const {rev}=d.rGuard??{};
 assert(Number.isSafeInteger(rev)&&rev>0,'場次版號無效，請重新載入。');return rev;
}
function prior(d){return [rev(d),...FIELDS.map(k=>[Object.hasOwn(d,k),d[k]??null])]}
function index(snapshot){
 assert(snapshot.metadata.fromCache===false&&snapshot.metadata.hasPendingWrites===false,'無法取得伺服器排程；不可用暫存或待送資料同步。');
 const m=new Map();
 for(const snap of snapshot.docs){assert(ID.test(snap.id)&&!m.has(snap.id),'伺服器排程 ID 錯誤。');m.set(snap.id,snap.data());}
 return m;
}
function fieldMap(x){
 assert(x&&typeof x==='object'&&typeof x.meeting_id==='string'&&ID.test(x.meeting_id),'場次 ID 格式錯誤。');
 const {date,type}=x;const t=x.time??'';const code=x.doctor_id??'';const name=x.doctor_name??'';
 assert(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date),'日期格式錯誤。');
 const dt=new Date(date+'T00:00:00Z');assert(Number.isFinite(+dt)&&dt.toISOString().slice(0,10)===date,'無效日期。');
 assert(text(type,80)&&type.trim()&&text(t,80)&&text(name,120)&&(type==='停會'?/^([A-H])?$/.test(code):/^[A-H]$/.test(code))&&typeof code==='string','排程欄位錯誤。');
 return {date,time:t||'未定',type,doctorId:code,doctorName:name,active:type!=='停會'};
}
// Workbook/export code must produce this baseline at the time the editing/export
// session starts, never re-derive it from the server while importing a stale file.
export function makeReviewBase(snapshot){
 return Object.fromEntries([...index(snapshot)].map(([id,d])=>[id,prior(d)]));
}
export function makeSchedulePlan(envelope,snapshot,ref){
 assert(envelope?.format==='mm-schedule-review-v1'&&Array.isArray(envelope.meetings)&&envelope.meetings.length&&envelope.reviewBase&&typeof envelope.reviewBase==='object'&&!Array.isArray(envelope.reviewBase),'需要帶有原始伺服器基線的排程審核檔，不能直接匯入舊 schedule.json。');
 const current=index(snapshot), base=Object.entries(envelope.reviewBase);
 assert(base.length===current.size&&base.every(([id,b])=>current.has(id)&&equal(b,prior(current.get(id)))),'排程自審核檔匯出後已變更，請重新匯出並核對。');
 const seen=new Set(), entries=[],summary=[];
 for(const row of envelope.meetings){
  const data=fieldMap(row),id=row.meeting_id;
  assert(['time','doctor_id','doctor_name'].every(k=>Object.hasOwn(row,k)&&typeof row[k]==='string'),'請保留審核檔完整欄位，空白請明確填空字串。');
  assert(!seen.has(id),'重複場次 ID。');seen.add(id);
  const before=current.get(id);
  if(!before){entries.push({ref:ref(id),before,patch:{...data,topic:'',notes:'',links:[],updatedAt:null},mode:'set'});summary.push({id,kind:'新增',fields:FIELDS});continue;}
  // Diff the editable representation. Do not turn missing data into defaults.
  const display={date:before.date,time:before.time??'',type:before.active===false?'停會':before.type,
      doctorId:before.doctorId??'',doctorName:before.doctorName??'',active:before.active!==false};
  const input={...data,time:row.time};
  const patch=Object.fromEntries(FIELDS.filter(k=>!Object.is(display[k],input[k])&&!Object.is(before[k],data[k])).map(k=>[k,data[k]]));
  if(Object.keys(patch).length){entries.push({ref:ref(id),before,patch,mode:'update'});summary.push({id,kind:patch.active===false?'停用':patch.active===true?'重新開放':'更新',fields:Object.keys(patch)});}
 }
 assert([...current.keys()].every(id=>seen.has(id)),'排程檔缺少既有場次；若需停會，請保留原 ID 並明確標成停會。');
 assert(entries.length<=498,'超過單筆交易容量（需保留控制文件與回執）。');
 return {entries,summary,reviewBase:makeReviewBase(snapshot)};
}
export function wireScheduleGuard({fileInput,button,status,load,ref,commit,valid,captureControl,session=()=>0,isLocked=()=>false,confirm=globalThis.confirm,reload}){
 let state=null,change=0,busy=false,locked=false;
 button.disabled=true;
 fileInput.onchange=async()=>{
  const mine=++change,login=session();state=null;button.disabled=true;if(locked||isLocked()){status.textContent='前一次同步仍待核對回執，請勿重送。';return;}
  const file=fileInput.files?.[0];if(!file)return;
  try{
   assert(valid()&&file.size<=2*1024*1024,'登入、權限或檔案大小不符。');
   const cv1=captureControl?await captureControl():undefined;
   const baseline=await load(), envelope=JSON.parse(await file.text());
   const cv2=captureControl?await captureControl():undefined;
   assert(equal(cv1?.rGuard,cv2?.rGuard),'排程匯入正在進行，請重新選檔。');
   if(mine!==change||!valid()||login!==session())return;
   state={login,...makeSchedulePlan(envelope,baseline,ref),beforeControl:cv2};
   status.textContent=state.entries.length?'待核對：'+state.summary.length+' 項。':'排程未變更，不會送出。';
   button.disabled=!state.entries.length;
  }catch(e){if(mine===change)status.textContent=e.message;}
 };
 button.onclick=async()=>{
  if(busy||locked||isLocked()||!state?.entries.length||!valid())return;
  const plan=state,mine=change;
  const active=()=>mine===change&&valid()&&plan.login===session();
  if(!active()){state=null;button.disabled=true;status.textContent='登入狀態已變更，請重新選檔。';return;}
  const brief=plan.summary.map(x=>x.id+' '+x.kind+'：'+x.fields.join('、')).join('\n');
  if(!confirm('請確認以下場次及變更欄位（不改醫師內容）：\n'+brief))return;
  busy=true;button.disabled=true;fileInput.disabled=true;status.textContent='正在核對及提交…';
  let attempted=false;
  try{
   const fresh=makeReviewBase(await load());
   assert(equal(Object.entries(fresh).sort(),Object.entries(plan.reviewBase).sort()),'排程已變更，請重新匯出及核對。');
   assert(active(),'登入或檔案已變更。');
   attempted=true;const result=await commit('schedule',plan.entries,active,plan.beforeControl);
   assert(active()&&result?.status!=='busy','操作未完成，請核對。');
   state=null;status.textContent='同步完成並已核對回執：'+plan.entries.length+' 筆。';
   if(reload)try{await reload()}catch{status.textContent+='畫面更新失敗，請重新載入。';}
  }catch(e){state=null;locked=attempted;status.textContent=e.op?e.message:attempted?'同步結果需核對，請勿重送。'+(e.message?' '+e.message:''):'未寫入：'+e.message;}
  finally{busy=false;fileInput.disabled=locked;button.disabled=true;}
 };
}

// Use only in the existing authorized admin screen. Export excludes topic,
// notes, links and all non-schedule document data.
export function exportReviewSchedule(snapshot){
 const current=index(snapshot);
 const meetings=[...current].sort(([a],[b])=>a.localeCompare(b)).map(([meeting_id,d])=>{
  const row={meeting_id,date:d.date,time:d.time??'',type:d.active===false?'停會':d.type,doctor_id:d.doctorId??'',doctor_name:d.doctorName??''};
  fieldMap(row);return row;
 });
 assert(meetings.length>0,'伺服器目前沒有可匯出的場次。');
 return {format:'mm-schedule-review-v1',reviewBase:makeReviewBase(snapshot),meetings};
}
export function wireScheduleExport({button,status,load,valid,download}){
 let busy=false;
 button.onclick=async()=>{
  if(busy||!valid())return;
  busy=true;button.disabled=true;
  try{
   const snapshot=await load();assert(valid(),'登入或權限已變更。');
   const file=JSON.stringify(exportReviewSchedule(snapshot),null,2);
   if(download){await download(file);}
   else {
    const url=URL.createObjectURL(new Blob([file],{type:'application/json'}));
    const el=document.createElement('a');el.href=url;el.download='schedule-review-v1.json';el.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
   }
   status.textContent='已匯出含伺服器基線的排程審核檔。請只編輯 meetings，不要更改 reviewBase。';
  }catch(e){status.textContent=e.message;}
  finally{busy=false;button.disabled=!valid();}
 };
}
