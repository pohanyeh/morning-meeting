// Read-only. Budget entries are reservations for automatic FIRST drafts only.
// Don't imply that manual jobs, token counts or provider charges are included.
export function taipeiMonth(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Taipei', month: '2-digit', year: 'numeric'
  }).formatToParts(now);
  const part = key => parts.find(p => p.type === key).value;
  return part('year') + '-' + part('month');
}
const usd = cents => 'US$' + (cents / 100).toFixed(2);
const nonnegative = value => Number.isSafeInteger(value) && value >= 0;
const positive = value => nonnegative(value) && value > 0;
const unknown = '—';
export function summarizeBudget(ledger, policy) {
  // null = a successful server lookup explicitly found no document.
  // undefined = the read failed. An existing malformed ledger is not zero.
  const entries = ledger === null ? {count:0,reservedCents:0} : ledger;
  const count = entries?.count, amount = entries?.reservedCents;
  const limit = policy?.monthlyLimit, budget = policy?.monthlyBudgetCents, per = policy?.reserveCents;
  const validUsage = nonnegative(count) && nonnegative(amount);
  const validPolicy = positive(limit) && positive(budget) && positive(per) && per<=budget;
  const available = validUsage && validPolicy ? Math.max(0,Math.min(limit-count,Math.floor((budget-amount)/per))) : null;
  return {
    count: validUsage ? String(count) : unknown,
    reserved: validUsage ? usd(amount) : unknown,
    limit: validPolicy ? String(limit) : unknown,
    budget: validPolicy ? usd(budget) : unknown,
    per: validPolicy ? usd(per) : unknown,
    available: available===null ? unknown : String(available),
    validPolicy, validUsage
  };
}

const styles = `
.ai-overview{overflow-wrap:anywhere}
.ai-overview .ai-head{display:flex;gap:8px;justify-content:space-between;align-items:center;flex-wrap:wrap}
.ai-overview h2,.ai-overview h3{font-size:18px;margin:.5em 0}
.ai-overview .ai-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,195px),1fr));gap:10px;margin:12px 0}
.ai-overview .ai-metric{background:#142233;border:1px solid #3c526c;border-radius:10px;padding:12px}
.ai-overview .ai-metric span{font-size:14px;color:#bfd0e5}
.ai-overview .ai-metric strong{display:block;font-size:22px;font-variant-numeric:tabular-nums;margin:6px 0;color:#93c5fd}
.ai-overview p{line-height:1.6;margin:.45em 0}
.ai-overview ol{list-style:none;padding:0;margin:0}
.ai-overview li{display:flex;gap:6px 14px;align-items:baseline;flex-wrap:wrap;padding:10px 0;border-top:1px solid #3c526c;font-size:15px}
.ai-overview li time{color:#afc5df;font-variant-numeric:tabular-nums}
.ai-overview li span{flex:1;min-width:min(100%,145px)}
.ai-overview [data-tone=error]{color:#ffb4aa}
.ai-overview [data-tone=ok]{color:#86efac}
.ai-overview [role=status]{font-size:14px}
@media(max-width:540px){.ai-overview{padding:12px}.ai-overview .ai-metric{padding:10px}.ai-overview .ai-metric strong{font-size:20px}}
`;
const clock = new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const stamp = value => {
  const date = value?.toDate?.() ?? new Date(value ?? NaN);
  return Number.isFinite(date.valueOf()) ? clock.format(date) : unknown;
};
const state = item => item===undefined ? '讀取失敗' : item===null ? '尚未設定' :
  item.enabled===true ? '已開啟' : item.enabled===false ? '已關閉' : '尚未確認';
function detection(master){
  if(master?.enabled===false)return '錄影偵測設定已關閉 · 自動配對已關閉';
  if(master?.enabled!==true||master.detect!==true)return '錄影偵測設定尚未確認 · 自動配對尚未確認';
  return '錄影偵測設定已開啟 · 自動配對'+state({enabled:master.pair});
}

export function mountOverview(root,{read, recent, displayName, labels, allowed}) {
  const css=document.createElement('style');
  css.textContent=styles;
  document.head.append(css);
  root.classList.add('ai-overview');
  root.innerHTML=`
    <div class="ai-head"><h2>AI 使用量總覽</h2><button type="button">更新總覽</button></div>
    <p role="status"></p>
    <div class="ai-body"></div>`;
  const button=root.querySelector('button'), status=root.querySelector('[role=status]'), body=root.querySelector('.ai-body');
  let sequence=0, last=null;
  function reset(){
    ++sequence;
    body.replaceChildren();
    status.textContent='';
    last=null;
    button.disabled=true;
  }
  function render(){
    if(!last || !allowed())return;
    const {month,ledger,policy,master,ai,jobs,errors,at}=last;
    const summary=summarizeBudget(ledger,policy);
    const warnings=errors.slice();
    if(ledger!==undefined&&!summary.validUsage)warnings.push('預留紀錄格式異常');
    if(policy?.enabled&&!summary.validPolicy)warnings.push('預留政策額度不完整');
    status.textContent=month+' · 台灣時間 '+stamp(at)+(warnings.length?' · '+warnings.join('、'):' 更新');
    status.dataset.tone=warnings.length?'error':'';
    body.replaceChildren();
    function add(parent,tag,text,cls){
      const el=document.createElement(tag);
      if(cls)el.className=cls;
      el.textContent=text;
      parent.append(el);
      return el;
    }
    add(body,'p','本月自動首次建稿預留 · 不含人工生成及重寫費用');
    const metrics=add(body,'div','','ai-metrics');
    for(const [key,value,hint] of [
      ['已預留場次',summary.count+' / '+summary.limit+' 場','依本月場次上限'],
      ['已預留美元額度',summary.reserved+' / '+summary.budget,'每場預留 '+summary.per],
      ['額度尚可預留',summary.available+' 場','依場次與預留額度估算']
    ]){
      const card=add(metrics,'div','','ai-metric');
      add(card,'span',key);
      add(card,'strong',value);
      add(card,'span',hint);
    }
    add(body,'p','依預留時間統計。人工 AI 費用另計，實際費用請查看供應商帳單。');
    add(body,'h3','已儲存的政策');
    add(body,'p','人工 AI 撰寫設定 '+state(ai)+' · '+detection(master)+' · 自動首次建稿 '+state(policy));
    root.dispatchEvent(new CustomEvent('detection-read',{detail:detection(master)}));
    if(policy?.enabled){
      const info=[
        Array.isArray(policy.types) ? '選定 '+new Set(policy.types).size+' 種晨會' : '類型不明',
        nonnegative(policy.waitMinutes) ? '等待 '+policy.waitMinutes+' 分鐘' : '等待時間不明',
        policy.includePdf===true ? '含有效 PDF' : '不含 PDF'
      ];
      if (policy.enabled && !policy.authorized) info.push('尚未確認自動建稿授權');
      if (master?.enabled && ![master.ai,master.detect,master.pair].every(v=>v===true)) info.push('自動化必要功能未全數開啟');
      add(body,'p',info.join(' · '));
    }
    add(body,'small','實際執行另受伺服器開關與場次條件限制。');
    add(body,'h3','最近背景任務');
    if(!jobs || !jobs.length){
      add(body,'p',jobs?'尚無背景任務':'任務讀取失敗，請重新整理。');
      return;
    }
    const list=add(body,'ol','');
    for(const job of jobs.slice(0,5)){
      const row=add(list,'li','');
      add(row,'time',stamp(job.createdAt));
      const kind=job.kind==='docs'?'Word／PDF':job.automaticFirst?'AI 首次建稿':'AI 紀錄';
      const meeting=job.meetingBinding;
      const title=meeting?.type?[meeting.date,displayName(meeting.type)].filter(Boolean).join(' '):job.meetingId;
      add(row,'span',[kind,title].filter(Boolean).join(' · '));
      const badge=add(row,'b',(job.hold?'保留 · ':job.marker?'待查 · ':'')+(labels[job.status]||job.status||unknown));
      badge.dataset.tone=job.status==='completed'?'ok':['failed','uncertain'].includes(job.status)?'error':'';
    }
  }
  async function refresh(){
    if(!allowed())return;
    reset();
    const request=sequence, month=taipeiMonth();
    status.textContent='正在讀取本月預留額度與最近任務…';
    const results=await Promise.allSettled([
      ()=>read('autoFirstBudget',month),
      ()=>read('settings','autoFirstDraft'),
      ()=>read('settings','automation'),
      ()=>read('settings','aiPolicy'),
      recent
    ].map(f=>Promise.resolve().then(f)));
    if(request!==sequence || !allowed())return;
    const errors=[];
    const [ledger,policy,master,ai,jobs]=results.map((r,i)=>{
      if(r.status==='fulfilled')return r.value;
      errors.push(['預留紀錄','首次建稿政策','自動化政策','AI 政策','任務'][i]+'讀取失敗');
      return undefined;
    });
    last={month,ledger,policy,master,ai,jobs,errors,at:new Date()};
    button.disabled=false;
    render();
  }
  button.onclick=refresh;
  return {reset,refresh,render};
}

