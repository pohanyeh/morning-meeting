// A cancellation request may still be running. Keep the slot locked until acknowledged.
export const jobStatuses=Object.freeze({
 requested:'等待派送',queuing:'派送中',queued:'已排入佇列',retrying:'等候重試',
 running:'處理中',sending:'AI 生成中',completed:'已完成',failed:'失敗',
 uncertain:'結果待確認',expired:'授權過期',revoked:'已撤銷',duplicate:'相同任務已在處理'
});
export function jobState(row){
 if(!row)return 'unknown';
 if(row.status==='revoked')return 'revoked';
 if(row.revoked===true)return 'cancelling';
 return Object.prototype.hasOwnProperty.call(jobStatuses,row.status)?row.status:'unknown';
}
export function statusText(row){
 const s=jobState(row);
 return s==='cancelling'?'已要求撤銷':jobStatuses[s]||'狀態待確認';
}
export function activeJob(row){
 return ['requested','queuing','queued','running','sending','retrying','cancelling'].includes(jobState(row));
}
export function blocksSubmission(row){
 return activeJob(row)||['unknown','uncertain'].includes(jobState(row));
}
export function statusTone(row){
 const s=jobState(row);
 if(s==='revoked')return 'neutral';
 if(['failed','uncertain','expired','unknown','cancelling'].includes(s))return 'warning';
 return s==='completed'?'done':'pending';
}
