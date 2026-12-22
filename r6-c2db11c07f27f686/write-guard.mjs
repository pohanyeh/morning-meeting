// R6 RC1. Pair only with the matching release and rules.
const KINDS=new Set(['pref','seed','schedule','months','chief','meet']);
export const CONFLICT='資料已變更，請保留輸入、重新讀取後再核對。';
export class UnconfirmedWrite extends Error {
 constructor(op,cause){super('儲存結果未確認，請先核對資料，勿重送。回執編號：'+op);this.op=op;this.cause=cause;}
}
export function same(a,b){
 if(Object.is(a,b))return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 if(typeof a.isEqual==='function')return a.isEqual(b);
 if(a instanceof Date||b instanceof Date)return a instanceof Date&&b instanceof Date&&a.valueOf()===b.valueOf();
 if(Object.getPrototypeOf(a)!==Object.getPrototypeOf(b))return false;
 const k=Object.keys(a);return k.length===Object.keys(b).length&&k.every(x=>Object.hasOwn(b,x)&&same(a[x],b[x]));
}
export function snapshotData(s,ref){
 if(!s||s.ref.path!==ref.path||s.metadata?.fromCache!==false||s.metadata?.hasPendingWrites!==false)throw Error(CONFLICT);
 return s.exists()?s.data():undefined;
}
const rev=(row)=>{
 if(!row||!Object.hasOwn(row,'rGuard'))return 0;
 const g=row.rGuard;
 if(!g||typeof g.window!=='string'||!g.window||!Number.isSafeInteger(g.rev)||g.rev<1||g.rev>=1000000000)throw Error(CONFLICT);
 return g.rev;
};
export function createWriteGuard({db,api,uid,windowId,projectId,host,newId=()=>globalThis.crypto.randomUUID(),storage=(()=>{try{return globalThis.sessionStorage}catch{return null}})()}){
 if(projectId!=='tucheng-morning-meeting'||host!=='pohanyeh.github.io'||windowId!=='r6-20261220-rc1-724cb2b05433')throw Error('發布版本或網站不符，已停止儲存。');
 const busy=new Set(), uncertain=new Map();
 const lockKey=(actor,kind)=>'six-write:pending:'+projectId+':'+actor+':'+kind;
 const lookup=(actor,kind)=>{const k=lockKey(actor,kind);try{return uncertain.get(k)||storage?.getItem(k)||null;}catch{return uncertain.get(k)||null;}};
 // Reserve before starting the transaction so a reload cannot forget it.
 function reserve(actor,kind,op){
  const k=lockKey(actor,kind);
  try{
   if(!storage||storage.getItem(k))throw Error();
   storage.setItem(k,op);
   if(storage.getItem(k)!==op)throw Error();
  }catch{throw Error('無法保存待核對回執，未送出。請檢查分頁儲存權限。');}
  uncertain.set(k,op);
 }
 function clear(actor,kind,op){
  const k=lockKey(actor,kind);
  try{
   if(storage.getItem(k)===op){
    if(typeof storage.removeItem==='function')storage.removeItem(k);else storage.setItem(k,'');
   }
   if(!storage.getItem(k))uncertain.delete(k);
  }catch{} // fail closed on cleanup failure
 }
  async function capture(ref){return snapshotData(await api.getDocFromServer(ref),ref);}
 async function commit(kind,entries,valid,guards=[]){
  if(!KINDS.has(kind)||!valid()||!uid())throw Error(CONFLICT);
  const frozenUid=uid(), current=()=>valid()&&uid()===frozenUid;
  if(lookup(frozenUid,kind))throw new UnconfirmedWrite(lookup(frozenUid,kind));
  if(busy.has(kind))return {status:'busy'};
  if(!Array.isArray(entries)||entries.length>499||new Set(entries.map(x=>x.ref.path)).size!==entries.length)throw Error('操作清單錯誤');
  for(const x of entries){if(!['set','update'].includes(x.mode)||x.mode==='update'&&x.before===undefined||Object.keys(x.patch).some(k=>k==='rGuard'||k==='updatedAt'&&!(kind==='schedule'&&x.mode==='set'&&x.before===undefined&&x.patch.updatedAt===null)))throw Error('操作清單錯誤');rev(x.before);}
  // Meet pair always shares one receipt and is rewritten as a pair if either side changes.
  if(kind==='meet'){
   const p=entries.find(x=>x.ref.path==='settings/meetPrivate'),q=entries.find(x=>x.ref.path==='settings/meetPublic');
   if(entries.length!==2||!p||!q||p.patch.enabled!==q.patch.enabled||p.patch.lead!==q.patch.lead)throw Error('Meet 公私設定不一致');
  }
  const changed=entries.filter(x=>x.before===undefined||Object.entries(x.patch).some(([k,v])=>!same(v,x.before[k])));
  const control=entries.find(x=>x.ref.path==='settings/scheduleWriteControl');
  const scheduleRows=kind==='schedule'?changed.filter(x=>x!==control):[];
  const work=kind==='meet'&&changed.length?entries:kind==='schedule'?(scheduleRows.length&&control?[...scheduleRows,control]:[]):changed;
  if(!work.length)return {status:'unchanged'};
  const op=newId();
  const receipt=api.doc(db,'writeReceipts',op);
  reserve(frozenUid,kind,op);
  busy.add(kind);
  const verify=async()=>{
   if(!current())return false;
   const row=await capture(receipt);
   if(!row||row.actor!==frozenUid||row.kind!==kind||!row.committedAt||!current())return false;
   const rows=await Promise.all(work.map(x=>capture(x.ref)));
   return current()&&rows.every((d,i)=>d?.rGuard?.op===op&&d.rGuard.window===windowId&&d.rGuard.rev===rev(work[i].before)+1&&Object.entries(work[i].patch).every(([k,x])=>same(d[k],x)));
  };
  let conflict=false;
  try{
   try{
    await api.runTransaction(db,async tx=>{
     // No writes are queued until every read has matched the exact original view.
     if(!current()){conflict=true;throw Error(CONFLICT);}
     const read=await Promise.all([...entries,...guards].map(x=>tx.get(x.ref)));
     if(!current()||read.some((s,i)=>{const x=[...entries,...guards][i];return !same(snapshotData(s,x.ref),x.before);})){conflict=true;throw Error(CONFLICT);}
     for(const x of work){
      const body={...x.patch,rGuard:{window:windowId,rev:rev(x.before)+1,op},...(kind==='schedule'&&x!==control?{}:{updatedAt:api.serverTimestamp()})};
      if(x.mode==='set')tx.set(x.ref,body);else tx.update(x.ref,body);
     }
     tx.set(receipt,{actor:frozenUid,kind,committedAt:api.serverTimestamp()});
    },{maxAttempts:1});
   }catch(err){
    if(conflict){clear(frozenUid,kind,op);throw err;}
    if(['permission-denied','unauthenticated'].includes(err?.code)){clear(frozenUid,kind,op);throw Error('伺服器已拒絕此次提交，未寫入。');}
    // Transport failure cannot establish whether the server committed.
    if(await verify().catch(()=>false)){clear(frozenUid,kind,op);return {status:'saved',op,recovered:true};}
    throw new UnconfirmedWrite(op,err);
   }
   if(!await verify().catch(()=>false)){throw new UnconfirmedWrite(op);}
   clear(frozenUid,kind,op);return {status:'saved',op};
  }finally{busy.delete(kind);}
 }
 async function receiptStatus(kind){
  const actor=uid(),op=actor&&lookup(actor,kind);
  if(!op)return {status:'not-pending'};
  try{
   const row=await capture(api.doc(db,'writeReceipts',op));
   if(uid()!==actor)return {status:'unknown',op};
   return {status:row?.actor===actor&&row.kind===kind&&row.committedAt?'receipt-present':'unknown',op};
  }catch{return {status:'unknown',op};}
 }
 return {capture,commit,receiptStatus,locked:kind=>!!(uid()&&lookup(uid(),kind))};
}

// Additional browser boundary for the six guarded writes. No automatic expiry or retry.
export function createSharedWriteGuard(options,env=globalThis){
 const {uid,projectId}=options;
 const unavailable='無法跨頁保留待核回執，未送出。請保留輸入，待核對後再操作。';
 let tab;
 try{tab=env.sessionStorage;}catch{}
 const original=createWriteGuard({...options,storage:tab});
 async function access(kind,fn){
  const actor=uid();
  if(!actor||!KINDS.has(kind))throw Error(CONFLICT);
  let shared,locks,name;
  try{
   shared=env.localStorage;
   locks=env.navigator.locks;
   if(!tab||!shared||typeof locks?.request!=='function')throw Error();
   const b=new TextEncoder().encode(JSON.stringify([projectId,actor,kind]));
   const h=await env.crypto.subtle.digest('SHA-256',b);
   name='mm-r6:'+Array.from(new Uint8Array(h),x=>x.toString(16).padStart(2,'0')).join('');
  }catch{throw Error(unavailable);}
  if(uid()!==actor)throw Error(CONFLICT);
  return locks.request(name,{mode:'exclusive',ifAvailable:true},async lock=>{
   if(!lock)throw Error('另一分頁正在核對，未重送。');
   if(uid()!==actor)throw Error(CONFLICT);
   const localKey='six-write:pending:'+projectId+':'+actor+':'+kind;
   const check=k=>{if(k!==localKey)throw Error(CONFLICT);};
   // Keep the previous tab marker. Never persist the account or payload in localStorage.
   const both={
    getItem(k){
     check(k);
     const a=tab.getItem(k),b=shared.getItem(name);
     if(a&&b&&a!==b)throw Error(CONFLICT);
     return b||a||null;
    },
    setItem(k,op){
     check(k);
     if(this.getItem(k))throw Error(CONFLICT);
     tab.setItem(k,op);
     if(tab.getItem(k)!==op)throw Error(unavailable);
     try{
      shared.setItem(name,op);
      if(shared.getItem(name)!==op)throw Error(unavailable);
     }catch(e){
      if(tab.getItem(k)===op)tab.removeItem(k);
      throw e;
     }
    },
    removeItem(k){
     check(k);
     const op=tab.getItem(k);
     if(!op||shared.getItem(name)!==op)return;
     shared.removeItem(name);
     if(!shared.getItem(name)&&tab.getItem(k)===op)tab.removeItem(k);
    }
   };
   let pending;
   try{pending=both.getItem(localKey);}catch{throw Error(unavailable);}
   if(pending&&!/^[A-Za-z0-9_-]{16,100}$/.test(pending))throw Error(CONFLICT);
   return fn(createWriteGuard({...options,storage:both}),actor,pending);
  });
 }
 return {...original,
  async localPending(kind){
   try{return await access(kind,(_,actor,op)=>op?{status:'pending',op}:{status:'clear'});}
   catch{return {status:'unknown'};}
  },
  commit(kind,entries,valid,guards=[]){
   return access(kind,(g,actor,pending)=>{
    if(pending)throw new UnconfirmedWrite(pending);
    return g.commit(kind,entries,()=>uid()===actor&&valid(),guards);
   });
  },
  async receiptStatus(kind){
   try{return await access(kind,(g,actor,pending)=>pending?g.receiptStatus(kind):{status:'not-pending'});}
   catch{return {status:'unknown'};}
  }
 };
}
