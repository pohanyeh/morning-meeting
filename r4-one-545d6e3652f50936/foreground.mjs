// No stored data. Share only the exact same outstanding read within one caller's scope.
export function pendingReads(){
 const inFlight=new Map();
 function read(key,fn){
  if(inFlight.has(key))return inFlight.get(key);
  const p=Promise.resolve().then(()=>fn(()=>inFlight.get(key)===p)).finally(()=>{
   if(inFlight.get(key)===p)inFlight.delete(key);
  });
  inFlight.set(key,p);
  return p;
 }
 return {read,forget:key=>inFlight.delete(key),clear:()=>inFlight.clear()};
}

// Stop nonessential work on hide. Session and schedule integrity listeners stay active.
export function whenVisible(){
 if(!document.hidden)return Promise.resolve();
 return new Promise((resolve,reject)=>{
  function off(){
   document.removeEventListener('visibilitychange',show);
   window.removeEventListener('pagehide',stop);
   window.removeEventListener('session-stopped',stop);
  }
  function show(){if(!document.hidden){off();resolve()}}
  function stop(){off();reject(Error('登入或畫面已變更'))}
  document.addEventListener('visibilitychange',show);
  window.addEventListener('pagehide',stop);
  window.addEventListener('session-stopped',stop);
 });
}
export function foregroundTimer(callback,ms){
 let closed=false,timer=null;
 function tick(){if(!closed&&!document.hidden)callback()}
 function change(){
  clearInterval(timer);timer=null;
  if(!closed&&!document.hidden){timer=setInterval(tick,ms);tick()}
 }
 function stop(){
  closed=true;clearInterval(timer);timer=null;
  document.removeEventListener('visibilitychange',change);
  window.removeEventListener('pagehide',stop);
  window.removeEventListener('session-stopped',stop);
 }
 document.addEventListener('visibilitychange',change);
 window.addEventListener('pagehide',stop);
 window.addEventListener('session-stopped',stop);
 if(!document.hidden)timer=setInterval(tick,ms);
 return stop;
}

// Count only foreground time while waiting for presentation data. Identity and
// schedule verification keep their separate, original deadlines.
export function viewDeadline(ms,expire){
 let left=ms,start=null,timer=null,closed=false;
 function stop(){
  closed=true;clearTimeout(timer);
  document.removeEventListener('visibilitychange',sync);
  window.removeEventListener('pagehide',stop);
  window.removeEventListener('session-stopped',stop);
 }
 function sync(){
  if(closed)return;
  clearTimeout(timer);
  const now=performance.now();
  if(start!==null)left-=now-start;
  start=null;
  if(left<=0){stop();expire();return}
  if(!document.hidden){
   start=now;
   timer=setTimeout(()=>{if(!closed){stop();expire()}},left);
  }
 }
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',stop);
 window.addEventListener('session-stopped',stop);
 sync();
 return stop;
}
