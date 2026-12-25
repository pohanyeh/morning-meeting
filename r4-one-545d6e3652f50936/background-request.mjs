// Transport-independent projection. Server derives all identity fields from verified claims.
export function manualRequest(job){
 if(job?.status!=='requested'||job?.revoked!==false||job.automaticFirst!==undefined||job.requestedBy==='automation')
   throw Error('僅接受一般使用者新任務');
 const {kind,meetingId}=job;
 if(kind==='docs')return {kind,meetingId,version:job.version,download:job.download===true};
 if(kind==='ai'&&job.confirmDeidentified===true)
   return {kind,meetingId,fileIds:job.fileIds,revisions:job.revisions,attachments:job.attachments??[],
           binding:job.binding,confirmDeidentified:true};
 throw Error('尚未核對任務或明確確認去識別化');
}

// An explicit transport is required. No fallback to a direct database write.
export async function submitManual(session,job,send){
 const user=session?.auth?.currentUser;
 const same=()=>session?.valid===true && user && session.auth.currentUser===user &&
   user.uid===job.requestedBy && user.email?.toLowerCase()===job.email;
 if(!same()||typeof send!=='function')throw Error('登入狀態或受理服務未確認');
 const request=manualRequest(job);
 const json=JSON.stringify(request);
 const token=await user.getIdToken();
 if(!same()||!token)throw Error('登入狀態已變更');
 const response=await send(json,token);
 if(!same()||response.status!==201)throw Error('任務未確認，請先核對狀態');
 const result=await response.json();
 if(!same()||!result||typeof result.id!=='string'||!/^[0-9a-f]{32}$/.test(result.id))
   throw Error('無法核對任務編號');
 return result.id;
}
