// V5.120.6: UI only; actual authorization remains in Firestore Rules.
const items=[['calendar','晨會表','index.html'],['minutes','晨會紀錄','minutes.html'],['recordings','錄影管理','recordings.html'],['staff','醫師後台','staff.html'],['admin','管理員後台','admin.html'],['automation','晨會自動化管理','automation.html']];
const page=location.pathname.split('/').pop()||'index.html';
const style=document.createElement('style');style.textContent=`.hybrid-nav{display:block;margin:12px 0 16px}.hybrid-nav[hidden],.hybrid-nav [hidden]{display:none!important}.hybrid-nav a,.disclosure-toggle{box-sizing:border-box;display:flex;align-items:center;gap:10px;min-height:44px;padding:10px 16px;border:1px solid #4b607a;border-radius:9px;color:#e5e7eb;background:#273449;text-decoration:none;font:650 16px system-ui,sans-serif;cursor:pointer}.disclosure-toggle{width:100%;justify-content:space-between;background:#29496a;text-align:left}.disclosure-toggle .chevron{transition:transform .35s ease}.disclosure-toggle[aria-expanded=true] .chevron{transform:rotate(180deg)}.hybrid-links{display:grid;gap:6px;padding:8px 0}.hybrid-nav [aria-current=page]{background:#31577c;border-color:#60a5fa;color:white}.hybrid-nav a:focus-visible,.disclosure-toggle:focus-visible{outline:3px solid #93c5fd}.hybrid-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0!important;min-height:75px}.hybrid-header h1{font-size:clamp(20px,3vw,28px);margin:0}.hybrid-header p{margin:4px 0;font-size:13px;color:#fbbf24}.hybrid-auth{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.hybrid-auth #identity{font-size:15px;margin:0}.hybrid-auth [hidden]{display:none!important}main{max-width:1500px!important;padding:16px 22px 50px!important;margin:auto!important}@media(max-width:600px){main{padding:12px!important}.hybrid-header{align-items:flex-start}.hybrid-auth{justify-content:flex-start}.hybrid-nav a,.disclosure-toggle{font-size:15px}}@media(prefers-reduced-motion:reduce){.disclosure-toggle .chevron{transition:none}}@media print{.hybrid-header,.hybrid-nav{display:none!important}}`;document.head.append(style);
// Height/opacity animation with explicit focus and hidden state, compatible with Safari.
export function disclosure(button,panel){let animation=null;let open=false;function set(show,animate=true){const old=panel.hidden?0:panel.getBoundingClientRect().height;if(animation){animation.cancel();animation=null;}open=show;button.setAttribute('aria-expanded',String(show));if(!show&&panel.contains(document.activeElement))button.focus();if(show)panel.hidden=false;panel.style.height='';panel.style.overflow='';const full=show?panel.scrollHeight:0;panel.inert=!show;if(!animate||!panel.animate||matchMedia('(prefers-reduced-motion: reduce)').matches||old===full){panel.hidden=!show;return;}panel.style.overflow='hidden';panel.style.height=full+'px';const a=panel.animate([{height:old+'px',opacity:show?0.3:1},{height:full+'px',opacity:show?1:0}],{duration:350,easing:'ease-in-out'});animation=a;a.onfinish=()=>{if(animation!==a)return;animation=null;panel.hidden=!open;panel.style.height='';panel.style.overflow='';};}button.addEventListener('click',()=>set(!open));set(false,false);return set;}
const main=document.querySelector('main');const oldTitle=main.querySelector('h1');const shell=document.createElement('header');shell.className='hybrid-header';const title=document.createElement('div');title.innerHTML='<h1>土城長庚眼科｜晨會系統</h1><p>V5.120.6 · R4</p>';shell.append(title);const authBox=document.createElement('div');authBox.className='hybrid-auth';shell.append(authBox);const oldHeader=main.querySelector('header');if(page==='index.html'){authBox.append(document.getElementById('homeAuth'));oldHeader.remove();}else{const oldSub=oldTitle.nextElementSibling;oldTitle.remove();if(oldSub?.tagName==='P')oldSub.remove();for(const id of ['identity','loginEmail','gisLogin','browserNotice','login','loginHome','logout','gisStatus']){const n=document.getElementById(id);if(n)authBox.append(n);}}main.prepend(shell);
const nav=document.createElement('nav');nav.className='hybrid-nav';nav.setAttribute('aria-label','晨會功能');shell.after(nav);const toggle=document.createElement('button');toggle.type='button';toggle.className='disclosure-toggle';toggle.innerHTML='<span>▦　晨會功能選單</span><span class="chevron" aria-hidden="true">⌄</span>';toggle.setAttribute('aria-controls','hybridLinks');nav.append(toggle);const panel=document.createElement('div');panel.id='hybridLinks';const links=document.createElement('div');links.className='hybrid-links';panel.append(links);nav.append(panel);const setOpen=disclosure(toggle,panel);
for(const [key,label,url] of items){const a=document.createElement('a');a.href='./'+url;a.dataset.hybrid=key;a.textContent=label;links.append(a);a.addEventListener('click',()=>setOpen(false));}
const pageTitle=document.createElement('h2');pageTitle.id='currentPageTitle';pageTitle.style.cssText='font-size:23px;border-left:5px solid #60a5fa;padding-left:12px;margin:8px 0 18px';nav.after(pageTitle);
const stats=document.getElementById('statsArea');const setStats=stats?disclosure(document.getElementById('statsToggle'),document.getElementById('statsPanel')):null;
export function setNavUser(x=null,admin=false){if(page==='minutes.html'){let n=document.getElementById('navIdentity');if(!n){n=document.createElement('span');n.id='navIdentity';authBox.prepend(n);}n.textContent=x?.enabled?(x.name||'已登入'):'';}const shared=!!x?.enabled&&x.role==='shared'&&!x.doctorId;const doctor=!!x?.enabled&&x.role!=='shared'&&/^[A-H]$/.test(x.doctorId||'');admin=!!x?.enabled&&admin;const allowed=doctor||admin||shared||!!(x?.enabled&&x.unassigned);nav.hidden=!allowed;setOpen(false,false);if(stats){stats.hidden=!allowed;setStats(false,false);}for(const a of nav.querySelectorAll('[data-hybrid]')){const k=a.dataset.hybrid;if(k==='staff')a.textContent=shared?'公用帳號後台':'醫師後台';a.hidden=!(k==='calendar'||(['minutes','recordings'].includes(k)&&allowed)||(k==='staff'&&(doctor||shared)&&!x?.secondary)||(['admin','automation'].includes(k)&&admin));
 if(k==='automation'&&(x?.secondary||x?.unassigned))a.hidden=true;
 if((x?.unassigned||x?.secondary)&&k==='recordings')a.hidden=true;
 }mark();}
function mark(){const active=page==='index.html'?'calendar':page==='minutes.html'?'minutes':page==='recordings.html'?'recordings':page==='staff.html'?'staff':page==='admin.html'?'admin':page==='automation.html'?'automation':'';pageTitle.textContent=([...nav.querySelectorAll('[data-hybrid]')].find(a=>a.dataset.hybrid===active)?.textContent)||'';pageTitle.hidden=nav.hidden;for(const a of nav.querySelectorAll('[data-hybrid]')){if(a.dataset.hybrid===active&&!a.hidden)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}
window.addEventListener('hashchange',mark);setNavUser();
export function getSharedMonth(){try{return sessionStorage.getItem('morning-meeting-month')||''}catch{return ''}}
export function setSharedMonth(m){try{if(/^20\d\d-\d\d$/.test(m))sessionStorage.setItem('morning-meeting-month',m)}catch{}}
const usabilityStyle=document.createElement('style');usabilityStyle.textContent=`
main details>summary{box-sizing:border-box;display:block;position:relative;list-style:none;cursor:pointer;min-height:48px;padding:13px 110px 13px 14px!important;background:#29425f!important;border:1px solid #4b607a;border-radius:9px;font-weight:650;font-size:16px;line-height:1.4;overflow-wrap:anywhere;color:#e2e8f0}
main details>summary::-webkit-details-marker{display:none}main details>summary::marker{content:''}main details>summary::after{content:'展開  ⌄'!important;position:absolute;right:12px;top:50%;transform:translateY(-50%);font-size:16px!important;color:#bfdbfe;float:none!important}main details[open]>summary::after{content:'收合  ⌃'!important}main details>summary:focus-visible{outline:3px solid #93c5fd}main details{margin-block:10px}main details[open]>summary{margin-bottom:8px}main input[type=checkbox],main input[type=radio]{width:20px!important;min-width:20px;min-height:20px!important;height:20px!important;padding:0!important;flex:none;vertical-align:middle;accent-color:#60a5fa}main label:has(>input[type=checkbox]),main label:has(>input[type=radio]){display:flex;align-items:center;gap:10px;text-align:left;justify-content:flex-start;flex-wrap:wrap;min-height:40px}main .section-toggle{min-height:48px}main .section-toggle::after{content:'  ⌄';font-size:18px}main .section-toggle[aria-expanded=true]::after{content:'  ⌃'}
@media(max-width:600px){main details>summary{padding-right:94px!important;min-height:52px}main details>summary::after{font-size:14px!important}}

#meetingEditor .meeting-top{display:flex;align-items:center;flex-wrap:wrap;gap:8px 14px}
#meetingEditor .meeting-top h3{margin:0}
#meetingEditor .meeting-access[data-open=true]{color:#aff1d6;background:#15453e;border-radius:20px;padding:4px 11px;font-size:14px}
#meetingEditor .content-label,#meetingEditor details.report-controls>summary{display:block;font-weight:650;font-size:17px;line-height:1.5;color:#f0f6ff;margin:17px 0 7px}
#meetingEditor .content-label small,#meetingEditor .course-description{font-size:14px;color:#b5cde6;font-weight:400}
#meetingEditor .content-label :is(input,textarea){display:block;width:100%;margin:6px 0 0;font:400 16px/1.5 system-ui,sans-serif}
#meetingEditor .editor-add{display:inline-flex;justify-content:center;align-items:center;width:165px;min-height:44px;max-width:100%;margin:9px 0;background:#345b88;border:1px solid #5279a3;color:#fff;font-size:16px;font-weight:600}
#meetingEditor .editor-add:disabled{opacity:.55}
#meetingEditor .editor-files{border-top:1px solid #465e79;padding-bottom:8px;margin-top:9px}
#meetingEditor .editor-files [aria-live]{font-size:14px;color:#c0d5ef;margin:0}
#meetingEditor .editor-files .editor-add+small{display:block}
#meetingEditor details.report-controls{padding:0;margin:7px 0;border:solid #465e79;border-width:1px 0;background:transparent;border-radius:0}
#meetingEditor details.report-controls>summary{padding:10px 0!important;background:transparent!important;border:none;margin:0;min-height:44px}
#meetingEditor details.report-controls>summary::after{content:'⌄'!important;position:static;margin-left:8px}
#meetingEditor details.report-controls[open]>summary::after{content:'⌃'!important}
#meetingEditor details.report-controls[open]{padding-bottom:10px}
#meetingEditor .save-meeting{background:#235bd1;padding-inline:17px}
#meetingEditor [role=status]{color:#c2d6ef;font-size:14px}
`;document.head.append(usabilityStyle);
const nativeAnimations=new WeakMap();document.addEventListener('click',e=>{const summary=e.target.closest?.('summary');const d=summary?.parentElement;if(!d||d.tagName!=='DETAILS'||summary!==d.querySelector(':scope > summary')||d.id.startsWith('group-')||e.defaultPrevented||e.target.closest('button,a,input,select,textarea')||!d.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;e.preventDefault();if(nativeAnimations.has(d))return;const open=!d.open,start=d.getBoundingClientRect().height;if(open)d.open=true;const end=open?d.getBoundingClientRect().height:summary.getBoundingClientRect().height;d.style.overflow='hidden';const a=d.animate([{height:start+'px'},{height:end+'px'}],{duration:350,easing:'ease-in-out'});nativeAnimations.set(d,a);const done=()=>{if(nativeAnimations.get(d)!==a)return;nativeAnimations.delete(d);d.open=open;d.style.overflow='';};a.onfinish=a.oncancel=done;});

// Only warm a visible, fixed static destination on actual navigation intent.
// A hint never executes the destination, loads its data or intercepts a click.
{
 const known=new Map(items.map(([key,,file])=>[key,file]));
 const prepared=new Set();
 let delay,choice;
 const eligible=a=>{
  if(!a||nav.hidden||panel.hidden||panel.inert||a.hidden||!a.isConnected||
     !nav.contains(a)||a.hasAttribute('aria-current')||document.hidden||
     document.body?.inert||document.body?.hidden||navigator.onLine===false)return false;
  const network=navigator.connection;
  if(network?.saveData||['slow-2g','2g'].includes(network?.effectiveType))return false;
  const name=known.get(a.dataset.hybrid);
  return !!name&&name!==page&&location.protocol==='https:'&&
   a.href===new URL('./'+name,location.href).href;
 };
 function cancel(){clearTimeout(delay);choice=null}
 function warm(a){
  if(!eligible(a)||prepared.has(a.href)||prepared.size>=2)return;
  const link=document.createElement('link');
  if(!link.relList?.supports?.('prefetch'))return;
  link.rel='prefetch';link.as='document';link.referrerPolicy='no-referrer';
  link.href=a.href;prepared.add(a.href);document.head.append(link);
 }
 function intent(e){
  const a=e.target.closest?.('a[data-hybrid]');
  if(!eligible(a))return;
  cancel();choice=a;
  if(e.type==='pointerdown')warm(a);
  else delay=setTimeout(()=>{if(choice===a)warm(a)},100);
 }
 for(const type of ['pointerover','pointerdown','focusin'])links.addEventListener(type,intent);
 for(const type of ['pointerout','pointercancel','focusout'])links.addEventListener(type,cancel);
 window.addEventListener('pagehide',cancel);
 window.addEventListener('session-stopped',cancel);
}
