import {readPublicIssue,readFailure} from './github33.mjs';

export const commandKey='github-public-issue-33';
export function receiptGateway({checkOwner,ledger,read=readPublicIssue,clock=Date.now}){
 if(typeof checkOwner!=='function'||!ledger)throw new TypeError('Owner check and ledger are required');
 const supportsRetry=typeof ledger.getRetry==='function'&&typeof ledger.reserveRetry==='function'&&typeof ledger.finishRetry==='function';
 async function current(){
  const first=await ledger.get(commandKey);
  if(first?.status!=='failed'||!supportsRetry)return first;
  const next=await ledger.getRetry(commandKey);
  return next?{...next,recovery:true,retryAvailable:false}:{...first,retryAvailable:true};
 }
 return async (request,operation)=>{
  if(!['status','submit','retry'].includes(operation))return {status:404};
  if((operation==='status'&&request.method!=='GET')||(operation!=='status'&&request.method!=='POST'))return {status:405};
  if(!await checkOwner(request))return {status:404};
  if(operation==='status')return {status:200,receipt:await current()};
  if(request.body){
   const reader=request.body.getReader();
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength){await reader.cancel();return {status:400};}}}
   finally{reader.releaseLock();}
  }
  if(operation==='retry'){
   if(!supportsRetry||(await ledger.get(commandKey))?.status!=='failed')return {status:409};
   if(!await ledger.reserveRetry(commandKey,clock()))return {status:200,receipt:await current()};
   let result;try{result=await read();}catch(e){await ledger.finishRetry(commandKey,'failed',null,readFailure(e));return {status:200,receipt:await current()};}
   await ledger.finishRetry(commandKey,'complete',result,null);return {status:200,receipt:await current()};
  }
  if(!await ledger.reserve(commandKey,clock()))return {status:200,receipt:await current()};
  let result;
  try{result=await read();}catch{await ledger.finish(commandKey,'failed',null);return {status:200,receipt:await current()};}
  await ledger.finish(commandKey,'complete',result);
  return {status:200,receipt:await current()};
 };
}
