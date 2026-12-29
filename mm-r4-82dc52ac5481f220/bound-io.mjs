// Bound minutes transaction. persist must run the trusted validator on every
// operation. A response from this client is never proof of authority.
function sorted(x){
 if(Array.isArray(x))return x.map(sorted);
 if(x&&typeof x==='object')return Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])]));
 return x;
}
const same=(a,b)=>JSON.stringify(sorted(a))===JSON.stringify(sorted(b));
const check=ok=>{if(!ok)throw Error('BINDING_HOLD')};
export function boundIO(base,{read,persist,install}){
 return {...base,
  readProof:read,
  acceptProof:install,
  // Only a fully validated invocation of this host's read can create a projection.
  // No cache, no reuse across transaction attempts or across the commit boundary.
  projection:base.project?async (mid,opening=false)=>{
   const proof=await read(mid,opening);
   return {proof,snap:key=>base.project(proof,key)};
  }:null,
  async provenance(mid,d,a,scope){
   const {anchor,documents}=scope?.proof??await read(mid);
   check(same(d,documents['minutesDrafts/'+mid])&&same(a??null,documents['minutesApproved/'+mid]??null));
   if(anchor?.version)check(same(a,documents['minutesApproved/'+mid+'/versions/'+anchor.version]));
   return anchor;
  },
  async boundTransaction(mid,jobId,prior,run,received,basis){
   const proof=basis??await read(mid),{anchor}=proof;
   check(anchor?.meetingId===mid&&anchor.jobId===jobId&&(prior?same(prior,anchor):anchor.revision===0&&anchor.version===0));
   const staged=Object.create(null);
   const result=await run({get:k=>base.project?base.project(proof,k):base.read(k),set:(k,v)=>{check(!Object.hasOwn(staged,k));staged[k]=structuredClone(v)}});
   const ack=await persist(mid,anchor,staged);
   check(ack.anchor.jobId===jobId&&ack.anchor.revision===anchor.revision+1);
   const dk='minutesDrafts/'+mid,ak='minutesApproved/'+mid;
   check(ack.lane==='bound'&&ack.previous===anchor.seal&&ack.prior!==proof.prior&&
    ack.documents[dk].updatedAt>(proof.documents[dk]?.updatedAt??0)&&
    (staged[ak]||same(ack.documents[ak],proof.documents[ak])));
   install(ack.documents);
   received?.(ack);
   return result;
  }
 };
}
