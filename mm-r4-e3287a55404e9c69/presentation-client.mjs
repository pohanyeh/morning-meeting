import {profile} from '../r4-one-604a7ff11148ab13/binding.mjs';
const PRESENTATION_URL=profile.gateway;
export const presentationConfigured=()=>/^https:\/\/[a-z0-9.-]+\.run\.app\/?$/i.test(PRESENTATION_URL);
export async function presentationCall(auth,payload){
 const u=auth.currentUser;if(!u)throw Error('請先登入');if(!presentationConfigured())throw Error('附件服務尚未設定');
 const token=await u.getIdToken();if(auth.currentUser?.uid!==u.uid)throw Error('登入已變更');
 const response=await fetch(PRESENTATION_URL.replace(/\/$/,'')+'/presentation',{method:'POST',redirect:'error',credentials:'omit',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload),cache:'no-store'});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||`附件服務錯誤 ${response.status}`);if(auth.currentUser?.uid!==u.uid)throw Error('登入已變更');return data;
}
const b64=bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const unb64=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
export async function uploadPresentation(auth,mid,file,{id,revision,progress=()=>{},still=()=>true}={}){
 if(!file||!(/\.(pptx?|pdf)$/i.test(file.name)))throw Error('僅接受 PPT、PPTX、PDF');
 const call=(action,p={})=>{if(!still())throw Error('頁面已變更');return presentationCall(auth,{action,meetingId:mid,...p});};
 const start=await call('start',{name:file.name,size:file.size,deidentified:true,...(id?{id,revision}:{})});let offset=start.offset,failures=0;
 while(offset<file.size){
  const end=Math.min(file.size,offset+start.chunkSize),data=b64(new Uint8Array(await file.slice(offset,end).arrayBuffer()));
  try{const r=await call('chunk',{session:start.session,offset,data});if(!Number.isSafeInteger(r.offset)||r.offset<=offset||r.offset>file.size)throw Error('分段未前進');offset=r.offset;failures=0;}
  catch(e){if(++failures>3)throw e;const status=await call('status',{session:start.session});if(!Number.isSafeInteger(status.offset)||status.offset<0||status.offset>file.size)throw Error('續傳位置不符');offset=status.offset;}
  progress(offset/file.size);
 }
 return call('finish',{session:start.session});
}
export async function fetchPresentation(auth,mid,file,{progress=()=>{},still=()=>true,preview=false}={}){
 if(preview&&file.mime!=='application/pdf'){
  if(!still())throw Error('頁面已變更');const r=await presentationCall(auth,{action:'preview',meetingId:mid,id:file.id,revision:file.revision});if(!still())throw Error('頁面已變更');return new Blob([unb64(r.data)],{type:'application/pdf'});
 }
 const chunks=[];let offset=0;
 while(offset<file.size){if(!still())throw Error('頁面已變更');const r=await presentationCall(auth,{action:'read',meetingId:mid,id:file.id,revision:file.revision,offset});const data=unb64(r.data);if(r.offset!==offset+data.length||r.offset>file.size||!data.length)throw Error('下載分段不符');chunks.push(data);offset=r.offset;progress(offset/file.size);}
 if(!still())throw Error('頁面已變更');const blob=new Blob(chunks,{type:file.mime});
 // Verify bytes after chunked transfer; avoid returning a mismatched revision.
 if(file.sha256&&crypto.subtle){const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');if(hash!==file.sha256)throw Error('附件下載內容已變更');}
 return blob;
}
const activeUrls=new Set();
function release(url){if(url){URL.revokeObjectURL(url);activeUrls.delete(url);}}
export function clearPresentationPreviews(){for(const u of activeUrls)URL.revokeObjectURL(u);activeUrls.clear();}
function download(blob,name){const url=URL.createObjectURL(blob);activeUrls.add(url);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>release(url),60000);}
function elem(parent,tag,text=''){const x=document.createElement(tag);x.textContent=text;parent.append(x);return x;}
function button(parent,text,action){const b=elem(parent,'button',text);b.type='button';b.onclick=action;return b;}
export async function mountPresentations(root,{auth,meetingId,editable=false,admin=false,guard=()=>true,onChange=()=>{},compact=false}={}){
 const uid=auth.currentUser?.uid;const still=()=>!!uid&&auth.currentUser?.uid===uid&&guard()&&root.isConnected;
 if(!still()||!presentationConfigured()){root.replaceChildren();return [];}
 installPresentationStyles();const editor=!!root.closest('.editor-files');root.replaceChildren();const status=elem(root,'p','讀取教學附件…');status.setAttribute('aria-live','polite');const content=elem(root,'div');let busy=false,previewURL=null;
 function closePreview(){release(previewURL);previewURL=null;content.querySelectorAll('.mm-presentation-preview').forEach(x=>x.remove());}
 const call=(action,p={})=>{if(!still())throw Error('頁面已變更');return presentationCall(auth,{action,meetingId,...p});};
 const perform=async fn=>{if(busy||!still())return;busy=true;for(const b of content.querySelectorAll('button,input'))b.disabled=true;try{await fn();}catch(e){if(still())status.textContent=e.message;}finally{busy=false;for(const b of content.querySelectorAll('button,input'))b.disabled=false;}};
 async function render(){const result=await call('list');if(!still())return [];closePreview();content.replaceChildren();const files=result.files||[],canEdit=editable&&result.canEdit;status.textContent=files.some(x=>!x.hidden)?`教學附件 ${files.filter(x=>!x.hidden).length} 份`:'尚無教學附件';
  function chooser(parent,file){const input=elem(parent,'input');input.type='file';input.accept='.ppt,.pptx,.pdf';input.hidden=true;const choose=button(parent,file?'更新附件':'↑ 上傳教學附件',()=>input.click());if(!file)choose.className='editor-add';input.onchange=()=>{const f=input.files?.[0];if(!f)return;if(!confirm('確認附件已去識別化且院方允許科內教學使用？AI 分析會另行核准。')){input.value='';return;}perform(async()=>{status.textContent='建立上傳工作階段…';await uploadPresentation(auth,meetingId,f,{...(file?{id:file.id,revision:file.revision}:{}),still,progress:p=>status.textContent=`上傳 ${Math.round(p*100)}%`});await render();onChange();});};}
  function row(parent,file,history=false){
   const line=elem(parent,'div');line.className='mm-presentation-row';const info=elem(line,'div');info.className='mm-presentation-info';
   if(file.hidden){const flag=elem(info,'span','已隱藏');flag.className='mm-hidden-flag';}
   elem(info,'strong',file.name);elem(info,'small',`V${file.revision} · ${formatSize(file.size)}${file.mime!=='application/pdf'?' · 預覽／AI 請先另存 PDF':''}`);
   const actions=elem(line,'div');actions.className='mm-presentation-actions';
   if(file.mime==='application/pdf')button(actions,'預覽',()=>perform(async()=>{status.textContent='準備 PDF 預覽…';const blob=await fetchPresentation(auth,meetingId,file,{still,preview:true});if(!still())return;closePreview();previewURL=URL.createObjectURL(blob);activeUrls.add(previewURL);const view=elem(line,'div');view.className='mm-presentation-preview';const link=elem(view,'a','開啟 PDF 預覽（新分頁）');link.className='mm-preview-link';link.href=previewURL;link.target='_blank';link.rel='noopener noreferrer';button(view,'關閉預覽',closePreview);status.textContent='PDF 預覽已準備完成';}));
   const downloadButton=button(actions,'下載',()=>perform(async()=>{const blob=await fetchPresentation(auth,meetingId,file,{still,progress:p=>status.textContent=`下載 ${Math.round(p*100)}%`});if(still()){download(blob,file.name);status.textContent='附件已下載';}}));
   if(canEdit&&!history){const more=elem(line,'div');more.className='mm-presentation-more';more.hidden=true;if(editor&&file.mime==='application/pdf')more.append(downloadButton);const toggle=button(actions,editor?'⋯':'管理 ▾',()=>togglePanel(more,toggle));if(editor)toggle.setAttribute('aria-label','更多附件操作：'+file.name);toggle.setAttribute('aria-expanded','false');chooser(more,file);button(more,file.hidden?'恢復顯示':'隱藏附件',()=>perform(async()=>{if(!confirm(file.hidden?'恢復顯示？':'隱藏附件？歷史版本仍保留。'))return;await renderAction('hide',{id:file.id,revision:file.revision,hidden:!file.hidden});}));const h=elem(more,'div');h.hidden=true;button(more,'歷史版本',()=>perform(async()=>{if(!h.hidden){h.hidden=true;return;}const r=await call('history',{id:file.id,revision:file.revision});h.replaceChildren();h.hidden=false;for(const v of r.versions.filter(v=>v.revision!==file.revision))row(h,v,true);if(r.versions.length<=1)elem(h,'small','沒有舊版');}));}
  }
  async function renderAction(action,p){await call(action,p);await render();onChange();}
  for(const file of files.filter(f=>!f.hidden))row(content,file);
  if(canEdit&&files.some(f=>f.hidden)){const hidden=elem(content,'details');hidden.className='mm-presentation-hidden';elem(hidden,'summary',`已隱藏附件（${files.filter(f=>f.hidden).length} 份）`);for(const file of files.filter(f=>f.hidden))row(hidden,file);}
  if(canEdit){const n=files.filter(f=>!f.hidden).length;if(n<result.policy.maxFiles)chooser(content);elem(content,'small',` 每場最多 ${result.policy.maxFiles} 份有效附件，單檔上限 ${result.policy.maxBytes/1e6} MB`);}
  return files.filter(f=>!f.hidden);
 }
 try{return await render();}catch(e){if(still())status.textContent=e.message;return [];}
}

export function formatSize(n){return n<1000?`${n} B`:n<100000?`${(n/1000).toFixed(n<10000?1:0)} KB`:`${(n/1e6).toFixed(1)} MB`;}
function togglePanel(panel,button){const open=button.getAttribute('aria-expanded')!=='true';button.setAttribute('aria-expanded',String(open));button.textContent=button.hasAttribute('aria-label')?(open?'收合':'⋯'):(open?'管理 ▴':'管理 ▾');if(panel._animation)panel._animation.cancel();if(!panel.animate||matchMedia('(prefers-reduced-motion: reduce)').matches){panel.hidden=!open;return;}if(open)panel.hidden=false;const full=panel.scrollHeight+'px';const a=panel.animate(open?[{height:'0px',opacity:0,overflow:'hidden'},{height:full,opacity:1,overflow:'hidden'}]:[{height:full,opacity:1,overflow:'hidden'},{height:'0px',opacity:0,overflow:'hidden'}],{duration:350,easing:'ease-in-out'});panel._animation=a;a.onfinish=()=>{if(panel._animation===a)panel.hidden=!open;};}
function installPresentationStyles(){if(document.getElementById('mm-presentation-style'))return;const style=document.createElement('style');style.id='mm-presentation-style';style.textContent=`.mm-presentation-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px 14px;align-items:center;padding:12px 0;border-bottom:1px solid #52647e;min-width:0}.mm-presentation-info{min-width:0;overflow-wrap:anywhere}.mm-presentation-info strong{display:block}.mm-presentation-info small{display:block;margin-top:3px}.mm-hidden-flag{display:inline-block;color:#fde68a;border:1px solid #b45309;border-radius:5px;padding:2px 6px;margin-bottom:4px;font-size:13px}.mm-presentation-actions,.mm-presentation-preview,.mm-presentation-more{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.mm-presentation-actions{justify-content:flex-end}.mm-presentation-more,.mm-presentation-preview{grid-column:1/-1;padding:8px;background:#24344a;border-radius:8px;min-width:0}.mm-presentation-more[hidden]{display:none!important}.mm-presentation-more>div{flex-basis:100%;min-width:0}.mm-preview-link,.mm-preview-link:visited{display:inline-flex;align-items:center;background:#345c8b;color:#fff!important;border:1px solid #7190ba;border-radius:8px;padding:10px;min-height:44px;text-decoration:none!important}.mm-presentation-hidden{margin:12px 0}.mm-presentation-hidden summary{cursor:pointer;padding:8px 0;color:#fcd34d}@media(max-width:650px){.mm-presentation-row{grid-template-columns:minmax(0,1fr)}.mm-presentation-actions{justify-content:flex-start}.mm-presentation-actions button{flex:1 1 auto}}`;document.head.append(style);}
