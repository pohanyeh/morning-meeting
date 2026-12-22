import {preview} from './bridge.mjs';
// No data source is fetched by this module. Hosts must provide the pinned bytes and fresh snapshots.
function fresh(s){
 if(s?.metadata?.fromCache!==false||s.metadata.hasPendingWrites!==false)
  throw Error('STOP unconfirmed-read');
}
export async function readLegacy(bytes,meetings,meta,report){
 for(const s of [meetings,meta,report])fresh(s);
 if(meta.ref?.path!=='settings/scheduleMeta'||report.ref?.path!=='settings/hospitalReport')throw Error('STOP unexpected-path');
 if(meta.id!=='scheduleMeta'||report.id!=='hospitalReport'||meta.exists()!==false||report.exists()!==false)
  throw Error('STOP configuration-drift');
 const entries=meetings.docs.map(d=>{
  fresh(d);
  if(d.ref?.path!=='meetings/'+d.id||!d.exists())throw Error('STOP row');
  return [d.id,d.data()];
 });
 const view=await preview(bytes,entries,{meetings:'server-complete',meta:'server-confirmed-absent',report:'server-confirmed-absent'});
 const rows=new Map(view.rows);
 // Retain original fields and classes (e.g. Timestamp), never pass a derived row to a writer.
 const live=new Map(entries.map(([id,raw])=>[id,{...rows.get(id),...raw}]));
 return {live,roster:Object.freeze([...view.roster]),meta:view.meta,schedule:view.schedule,totals:view.totals,fields:view.fields};
}
// Atomic publication for the homepage. A late read/error cannot revive a stale or failed view.
export function gate(bytes,render,fail){
 const sources={};let revision=0,halted=false;
 function halt(){if(!halted){halted=true;revision++;fail()}}
 async function accept(key,s){
  if(halted)return;
  const current=++revision;
  try{
   if(!['meetings','meta','report'].includes(key))throw Error('STOP invalid-source');
   fresh(s);sources[key]=s;
   if(!sources.meetings||!sources.meta||!sources.report)return;
   const v=await readLegacy(bytes,sources.meetings,sources.meta,sources.report);
   if(!halted&&current===revision)render(v);
  }catch{halt()}
 }
 return {accept,halt};
}
