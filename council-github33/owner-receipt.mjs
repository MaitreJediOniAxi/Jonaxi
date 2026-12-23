import {verifiedOwner} from '../council-live/owner.mjs';
import {receiptGateway} from './receipt.mjs';
const path='/api/council/commands/github-33';
const token=r=>(r.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-jonaxi=([a-f0-9]{64})(?:;|$)/)?.[1];
export function createOwnerGitHub33Route({env,ledger,read}){
 const gateway=receiptGateway({checkOwner:r=>verifiedOwner(env,token(r)),ledger,read});
 return async request=>{
  const u=new URL(request.url);
  const hidden=()=>Response.json({}, {status:404,headers:{'Cache-Control':'private, no-store'}});
  if(env.COUNCIL_GITHUB33_ENABLED!=='true'||u.origin!==env.COUNCIL_GITHUB33_ORIGIN||u.search||
     (![path,path+'/status',path+'/retry'].includes(u.pathname))||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||request.headers.has('Origin')&&request.headers.get('Origin')!==u.origin)return hidden();
  if(request.method==='POST'&&request.headers.get('Origin')!==u.origin)return hidden();
  const result=await gateway(request,u.pathname===path?'submit':u.pathname===path+'/retry'?'retry':'status');
  return Response.json(result.status===200?{receipt:result.receipt}:{},{status:result.status,headers:{'Cache-Control':'private, no-store'}});
 };
}
