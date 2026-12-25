import * as current from '../mm46-b219b7e31f4008c2/session.mjs';
import {attendanceText} from './attendance.mjs';
import {normalize} from './minutes-model.mjs';
import {openGate} from './transport.mjs';
import {connect} from './connect.mjs';
import {review} from './review.mjs';
import {profile} from './binding.mjs';
const $=id=>document.getElementById(id),pick=$('meeting'),panel=$('record');
const message=t=>{$('status').textContent=t};
const labels={topic:'主題',chair:'主持人',location:'地點',attendees:'出席',summary:'紀錄內容',q1:'問題一',a1:'答覆一',q2:'問題二',a2:'答覆二',comment:'主任評語'};
function add(tag,text){const node=document.createElement(tag);node.textContent=text;panel.append(node)}
function official(a){
 if(!a){add('p','此場尚無核定紀錄');return}
 const content=normalize(a.content);
 add('h2','核定紀錄 · 第 '+a.version+' 版');
 if(content.discussionSuggested)add('p','問答及評語為教學建議，非現場發言。');
 for(const [k,title] of Object.entries(labels)){
  add('strong',title);add('pre',k==='attendees'?attendanceText(content[k]):content[k]);
 }
}
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
try{
 await current.authorize('minutes');
 const gate=await openGate(current,profile,options=>new Promise(resolve=>{
  for(const item of options)pick.add(new Option(item.label,item.id));
  pick.onchange=()=>{
   if(!pick.value||pick.disabled)return;
   pick.disabled=true;pick.onchange=null;
   message('正在核對紀錄…');resolve(pick.value);
  };
  pick.disabled=false;message('請選擇場次');
 }));
 if(!gate){message('目前沒有您可操作的已配對場次。')}
 else{
 const {session,host,base,mid}=gate;
 const m=session.view.live.get(mid);
 let epoch=0;
 pick.replaceChildren(new Option([m.date,m.time,m.type,m.doctorName].join('　'),mid,true,true));
 const change=document.createElement('button');
 change.type='button';change.textContent='更換場次';
 change.onclick=()=>location.reload();pick.after(change);
 pick.onchange=async()=>{
  const n=++epoch;
  panel.replaceChildren();
  if(pick.value!==mid){message('請選擇場次');return}
  message('正在核對紀錄…');
  try{
   const r=await host.read(mid);
   if(n!==epoch||!session.valid)return;
   official(r.documents['minutesApproved/'+mid]);message('唯讀查閱');
  }catch{
   if(n===epoch&&session.valid){panel.replaceChildren();message('無法核對本場紀錄，請返回晨會表並確認登入。')}
  }
 };
 message('請選擇場次');pick.disabled=false;
 connect(session,base,review,pick,host);
 }
}catch{
 if(current.valid)current.stop('暫時無法核對此場次或主帳號。請返回晨會表。');
}
