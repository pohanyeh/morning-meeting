
import * as s from './session.mjs';
import {getDocFromServer,doc} from './readonly.mjs';
import {FIELDS,normalize} from './minutes-model.mjs';
import {attendanceText} from './attendance.mjs';
const phase='R',pick=document.getElementById('meeting'),panel=document.getElementById('record');
const message=text=>document.getElementById('status').textContent=text;
const add=(parent,tag,text='')=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node};
const labels={topic:'主題',chair:'主持人',location:'地點',attendees:'出席',summary:'紀錄內容',q1:'問題一',a1:'答覆一',q2:'問題二',a2:'答覆二',comment:'主任評語'};
const ref=(...path)=>doc(s.db,...path);
const present=()=>s.valid&&s.actor&&s.auth.currentUser?.uid===s.actor.loginUid;
async function read(r){
 const snap=await getDocFromServer(r);
 if(!present()||snap.ref.path!==r.path||snap.metadata.fromCache!==false||snap.metadata.hasPendingWrites!==false)throw Error();
 return snap.exists()?snap.data():null;
}
function official(a,m){
 if(a===null){add(panel,'p','此場尚無核定紀錄');return}
 if(!Number.isSafeInteger(a.version)||a.version<1||['date','time','type','doctorId','doctorName'].some(k=>a[k]!==m[k]))throw Error();
 const content=normalize(a.content);
 add(panel,'h2','核定紀錄 · 第 '+a.version+' 版');
 if(content.discussionSuggested)add(panel,'p','問答及評語為教學建議，非現場發言。');
 for(const [k,title] of Object.entries(labels)){
  add(panel,'strong',title);add(panel,'pre',k==='attendees'?attendanceText(content[k]):content[k]);
 }
}
let dirty=false,chosen='',epoch=0;
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
async function select(){
 if(dirty&&!confirm('有未儲存的內容，確定離開這一場？')){pick.value=chosen;return}
 const n=++epoch;dirty=false;chosen=pick.value;panel.replaceChildren();
 if(!chosen){message('請選擇場次');return}
 message('正在核對紀錄…');
 try{
  const m=s.view.live.get(chosen);
  if(!present()||!m||!m.active||m.scheduleVisible!==true||m.scheduleCancelled!==false)throw Error();
  const approved=ref('minutesApproved',chosen),a=await read(approved);
  if(n!==epoch||!present())return;
  official(a,m);message('唯讀查閱');
  
 }catch{if(n===epoch&&s.valid){panel.replaceChildren();message('無法確認權限、版本或資料，已停止顯示。請重新載入。')}}
}
await s.authorize('minutes');
if(present()){
 for(const m of s.currentRows().filter(m=>m.active&&m.scheduleVisible===true&&m.scheduleCancelled===false).sort((a,b)=>a.date.localeCompare(b.date)))
  add(pick,'option',m.date+'　'+m.time+'　'+m.type+'　'+m.doctorName).value=m.id;
 pick.onchange=select;pick.disabled=false;message('請選擇場次');
}
