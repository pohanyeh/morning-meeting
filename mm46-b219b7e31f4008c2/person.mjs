import {resolveLogin,assigned} from './doctor-accounts.mjs';

// All access decisions remain server-enforced. The subscription also clears already-open UI.
export function accountSession(auth,db,api,onChange){
 let current;
 return async function identify(user){
  current?.close();
  if(!user||!user.uid||auth.currentUser?.uid!==user.uid)return null;
  let live=true,ready=false;
  const off=[],pending=new Set();
  const valid=()=>live&&auth.currentUser?.uid===user.uid;
  function close(){
   if(!live)return;
   live=false;clearTimeout(timer);
   for(const fn of off.splice(0))fn();
   for(const cancel of pending)cancel();
   pending.clear();
  }
  function changed(){
   if(!live)return;
   close();if(ready)onChange();
  }
  function guarded(executor){
   return new Promise((resolve,reject)=>{
    const stop=()=>reject(Error('登入已變更，請重新確認。'));
    if(!valid())return stop();
    pending.add(stop);
    executor(v=>{pending.delete(stop);if(valid())resolve(v);else stop()},stop);
   });
  }
  const timer=setTimeout(changed,15000);
  current={close};
  const read=(col,id)=>guarded(done=>{
    let initial=true,signature;
    const remove=api.onSnapshot(api.doc(db,col,id),{includeMetadataChanges:true},s=>{
     if(!live||initial&&s.metadata.fromCache)return;
     if(!valid()||s.metadata.fromCache||s.metadata.hasPendingWrites)return changed();
     const data=s.data();
     const next=JSON.stringify(data);
     if(!initial){if(signature!==next)changed();return}
     initial=false;signature=next;
     done(data);
    },changed);
    if(live)off.push(remove);else remove();
  });
  try{
   const token=await guarded((done,fail)=>user.getIdTokenResult().then(done,fail));
   if(!token.claims.email||token.claims.email.toLowerCase()!==user.email?.toLowerCase())throw Error();
   let primary;
   const actor=await resolveLogin({email:user.email,verified:token.claims.email_verified===true,provider:token.signInProvider},
      user.uid,async(c,id)=>{const record=await read(c,id);if(c==='users'&&id===user.uid)primary=record;return record});
   if(!valid()||!actor)throw Error();
   // An admin with an existing roster assignment retains the original UID preference document.
   const result=actor.admin&&assigned(primary?.doctorId)?
     {...actor,doctorId:primary.doctorId,preferenceId:user.uid}:actor;
   clearTimeout(timer);ready=true;
   return Object.freeze({...result,valid,close});
  }catch{close();return null}
 };
}
