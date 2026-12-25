import {jobData} from './background-model.mjs?v=51206';
import {submitManual} from './background-request.mjs';
// No configured service and no client database write fallback.
export const admittedTransport=null;
export async function requestTask(session,db,auth,args,resolveBinding,send=admittedTransport){
 const user=auth?.currentUser;
 const live=()=>session?.valid===true&&!!user&&session.auth===auth&&session.db===db&&
   session.actor?.loginUid===user.uid&&session.actor.email===user.email?.toLowerCase()&&
   !session.actor.unassigned&&auth.currentUser===user;
 if(!live()||typeof send!=='function')throw Error('未接通受理服務或登入已變更，未送件');
 if(args?.kind==='ai'&&args.confirmDeidentified!==true)throw Error('尚未明確核准去識別及費用');
 const binding=args.kind==='ai'?await resolveBinding(db,args.meetingId):{};
 if(!live())throw Error('登入已變更，未送件');
 const job=jobData({...args,user,stamp:null,binding});
 if(job.kind==='ai')job.confirmDeidentified=args.confirmDeidentified===true;
 return submitManual(session,job,send);
}
