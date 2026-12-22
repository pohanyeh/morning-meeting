import {collection,doc,onSnapshot} from './readonly.mjs';
import {gate} from './reader.mjs';

// Discard late callbacks and require fresh, matching snapshots before rendering.
export function monitor(db,bytes,render,fail){
 let closed=false;
 const off=[];
 function close(){
  if(closed)return;
  closed=true;clearTimeout(timer);
  for(const stop of off)stop();
 }
 const state=gate(bytes,v=>{if(!closed){clearTimeout(timer);render(v)}},
  ()=>{if(!closed){close();fail()}});
 const timer=setTimeout(state.halt,15000);
 try{
  for(const [key,path] of [['meetings',collection(db,'meetings')],['meta',doc(db,'settings','scheduleMeta')],['report',doc(db,'settings','hospitalReport')]]){
   let ready=false;
   off.push(onSnapshot(path,{includeMetadataChanges:true},s=>{
    if(closed||(!ready&&s.metadata.fromCache))return;
    ready=true;state.accept(key,s);
   },state.halt));
  }
 }catch{state.halt()}
 return close;
}
