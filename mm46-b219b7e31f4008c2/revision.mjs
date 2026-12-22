// Missing only on unedited legacy documents. An unknown value must never be coerced or reset.
export function nextRevision(doc){
 if(doc===undefined||!Object.hasOwn(doc,'mmEditSeq'))return 1;
 const n=doc.mmEditSeq;
 if(!Number.isSafeInteger(n)||n<1||n>=Number.MAX_SAFE_INTEGER)throw Error('版本欄位異常，已停止儲存。');
 return n+1;
}

const fields={meetingMonths:['openMonths'],chiefPermissions:['allowedTypes'],
 meetPrivate:['enabled','url','lead'],meetPublic:['enabled','lead']};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function settingsStore(db,api,valid){
 const history=new Map();
 const check=()=>{if(!valid())throw Error('登入或權限已變更。')};
 function remember(id,snap){
  check();
  if(!Object.hasOwn(fields,id)||snap.metadata.fromCache||snap.metadata.hasPendingWrites)
    throw Error('設定讀取未完成。');
  const v=snap.data();nextRevision(v);history.set(id,v);
 }
 async function save(patches){
  const ids=Object.keys(patches);
  if(!['chiefPermissions','meetingMonths','meetPrivate,meetPublic'].includes(ids.sort().join(','))||
    ids.some(id=>!history.has(id)||!same(Object.keys(patches[id]).sort(),[...fields[id]].sort())))
    throw Error('設定不完整，請重新載入。');
  if(ids.length===2&&['lead','enabled'].some(k=>patches.meetPrivate[k]!==patches.meetPublic[k]))
    throw Error('會議設定不一致。');
  check();
  const result=await api.runTransaction(db,async tx=>{
   check();
   const pending=[];
   for(const id of ids){
    const ref=api.doc(db,'settings',id),current=(await tx.get(ref)).data(),expected=history.get(id);
    check();
    if((current===undefined)!==(expected===undefined)||nextRevision(current)!==nextRevision(expected)||
       fields[id].some(k=>!same(current?.[k],expected?.[k])))throw Error('其他人已變更設定，請先重新載入。');
    pending.push({ref,id,create:!current,body:{...patches[id],mmEditSeq:nextRevision(current)}});
   }
   for(const {ref,body,create} of pending){
    const data={...body,updatedAt:api.serverTimestamp()};
    if(create)tx.set(ref,data);else tx.update(ref,data);
   }
   return pending;
  });
  check();
  for(const {id,body} of result)history.set(id,body);
 }
 return {remember,save};
}
