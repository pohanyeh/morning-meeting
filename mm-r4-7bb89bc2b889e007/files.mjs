import {exportFile} from '../mm-r4-e3287a55404e9c69/export-client.mjs';
import {mountPresentations,clearPresentationPreviews} from '../mm-r4-e3287a55404e9c69/presentation-client.mjs';
const $=k=>document.getElementById(k);
let running=false,previewURL=null,owner=null,revision=0;
function clear(){
 if(previewURL)URL.revokeObjectURL(previewURL);
 previewURL=null;$('pdfPreview').dataset.key='';$('previewFrame')?.removeAttribute('src');$('previewDownload')?.removeAttribute('href');
 if($('pdfPreview'))$('pdfPreview').hidden=true;
}
export function initFiles(s,focus,notify,selectFile,allowChange=()=>false){
 owner=s.actor;
 const alive=()=>s.valid&&s.actor===owner&&s.auth.currentUser?.uid===owner.loginUid;
 window.addEventListener('session-stopped',()=>{revision++;clear();clearPresentationPreviews();owner=null},{once:true});
 $('previewClose').onclick=()=>{clear();focus('panel')};
 $('togglePdf').onclick=()=>{if(previewURL)focus('pdfPreview');else $('exportStatus').textContent='請先從已核定場次選擇 PDF 預覽。'};
 $('monthExports').hidden=!s.currentRows().some(m=>s.can(m).month);
 $('monthScope').textContent=owner.role==='chief'?'依總醫師已開放會議類型匯出。':'依已核定版本匯出。';
 async function send(q,preview=false){
  if(!alive()||running)return;
  selectFile(q,preview);running=true;const n=revision;notify(q,'start');
  $('exportStatus').textContent='正在準備文件…';
  try{
   const r=await exportFile(s.auth,q,preview);
   if(!alive()||n!==revision){if(r)URL.revokeObjectURL(r.url);return}
   notify(q,'ready');
   if(r){
    if(!selectFile(q,preview,true)){URL.revokeObjectURL(r.url);return}
    clear();previewURL=r.url;$('previewFrame').src=r.url;
    $('previewDownload').href=r.url;$('previewDownload').download=r.filename;$('pdfPreview').dataset.key=q.id+'@'+q.version;$('pdfPreview').hidden=false;focus('pdfWorkspace');
   }
   $('exportStatus').textContent=preview?'PDF 已備妥。':'文件已備妥。';
  }catch{if(alive())$('exportStatus').textContent='文件尚未取得，請核對登入、權限和最新核定版本。'}
  finally{running=false;if(alive())notify(q,'end')}
 }
 for(const [key,format] of Object.entries({monthWord:'docx-zip',monthPdf:'pdf-zip',monthMerged:'merged-pdf',scheduleWord:'docx',schedulePdf:'pdf'})){
  $(key).onclick=()=>send({mode:key.startsWith('month')?'month':'schedule',month:$('month').value,format});
 }
 $('month').addEventListener('change',()=>{revision++;clear()});
 $('fileClose').onclick=()=>{revision++;clearPresentationPreviews();$('materials').replaceChildren();$('filePanel').hidden=true};
 function button(root,label,on){
  const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=on;root.append(b);
 }
 return function attach(root,m,a,onlyExports=false,history=false){
  if(a)for(const [label,f,p] of [['PDF 預覽','pdf',true],['PDF 下載','pdf',false],['Word 下載','docx',false]]){
   button(root,label,()=>send({mode:history?'history':'record',format:f,id:m.id,version:a.version},p));
  }
  if(onlyExports)return;
  const access=s.can(m);
  if(owner.role==='shared'||owner.secondary||owner.unassigned||!m.active||(!a&&!access.upload))return;
  button(root,'簡報與附件',async()=>{
   if(!alive())return;
   const n=++revision;
   clearPresentationPreviews();$('filePanel').hidden=false;$('fileTitle').textContent=[m.date,m.type,m.doctorName].join(' · ');
   const node=document.createElement('div');$('materials').replaceChildren(node);
   $('filePanel').scrollIntoView({block:'start'});
   await mountPresentations(node,{auth:s.auth,meetingId:m.id,admin:owner.admin,editable:access.upload&&allowChange(m.id),
     guard:()=>alive()&&n===revision,onChange:()=>{if(alive())$('exportStatus').textContent='附件已更新，核定前請核對內容。'}});
  });
 };
}
