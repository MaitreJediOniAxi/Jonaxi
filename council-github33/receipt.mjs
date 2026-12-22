import {readPublicIssue} from './github33.mjs';

export const commandKey='github-public-issue-33';
export function receiptGateway({checkOwner,ledger,read=readPublicIssue,clock=Date.now}){
 if(typeof checkOwner!=='function'||!ledger)throw new TypeError('Owner check and ledger are required');
 return async (request,operation)=>{
  if(operation!=='status'&&operation!=='submit')return {status:404};
  if((operation==='status'&&request.method!=='GET')||(operation==='submit'&&request.method!=='POST'))return {status:405};
  if(!await checkOwner(request))return {status:404};
  if(operation==='status')return {status:200,receipt:await ledger.get(commandKey)};
  if(request.body){
   const reader=request.body.getReader();
   try{for(;;){const {done,value}=await reader.read();if(done)break;if(value.byteLength){await reader.cancel();return {status:400};}}}
   finally{reader.releaseLock();}
  }
  if(!await ledger.reserve(commandKey,clock()))return {status:200,receipt:await ledger.get(commandKey)};
  let result;
  try{result=await read();}catch{await ledger.finish(commandKey,'failed',null);return {status:200,receipt:await ledger.get(commandKey)};}
  await ledger.finish(commandKey,'complete',result);
  return {status:200,receipt:await ledger.get(commandKey)};
 };
}
