import {createIphoneResumeFixture} from './p0-inline-fixture.mjs';
import {validSession} from './passkey-storage.js';
import {clock,sha256,readP0Grant} from './p0-inline-grants.js';
import {readCouncilModelReplies} from './p0-inline-model-replies.js';
import {actionId,canResume} from './inapp-contract/resume.mjs';

export const inlinePath = '/api/actions/council/resume';
export const modelRepliesPath = '/api/actions/council/model-replies';
const hidden = () => new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
export async function inAppCouncil(request,env,token){
 const url=new URL(request.url);
 if(env.JONAXI_TEST_MODE!=='true'||env.P0_COUNCIL_INLINE_FIXTURE!=='true'||url.origin!=='https://jonaxi-test.damiendethoor.workers.dev'||
    !(url.pathname===inlinePath&&!url.search||url.pathname===modelRepliesPath)||request.method!=='GET'||!env.P0_COUNCIL_GRANTS||!env.P0_COUNCIL_IPHONE_LEDGER) return hidden();
 if(request.headers.get('Sec-Fetch-Site')==='cross-site') return hidden();
 try{
  if(!await validSession(env.AUTH_DB,token)) return hidden();
  const digest=await sha256(token);
  const grant=async()=>{
   const r=await readP0Grant(env.P0_COUNCIL_GRANTS,digest);
   if(!r) return null;
   // This table is populated by the separate trusted TEST grant issuer, not by normal sign-in.
   return {actionId:r.action_id,sessionDigest:r.session_digest,memberId:r.member_id,expiresAt:r.expires_at,revoked:r.revoked!==0};
  };
  const authorized=e=>canResume({request:{origin:url.origin,actionId,method:'GET'},session:{valid:true,memberVerified:e?.memberId==='maitre-jedi',memberId:e?.memberId,digest},entitlement:e,now:clock()});
  if(!authorized(await grant()))return hidden();
  if(url.pathname===modelRepliesPath){
   const raw=url.searchParams.get('after');
   if(raw===null||!/^[02468]$/.test(raw)||url.search!=='?after='+raw)return hidden();
   const view=await readCouncilModelReplies(env.P0_COUNCIL_IPHONE_LEDGER,Number(raw));
   if(!view||!await validSession(env.AUTH_DB,token)||!authorized(await grant()))return hidden();
   return Response.json(view,{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  }

  const res=await createIphoneResumeFixture(env.P0_COUNCIL_IPHONE_LEDGER).fetch(new Request('https://council-fixture.internal/iphone-resume',{headers:{Accept:'application/json'}}));
  if(!res.ok || !res.headers.get('content-type')?.startsWith('application/json'))return hidden();
  const view=await res.json();
  if(view?.fixture!==true||typeof view.message!=='string'||view.message.length>1000)return hidden();
  if(!await validSession(env.AUTH_DB,token)||!authorized(await grant()))return hidden();
  return Response.json({message:view.message},{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return hidden();}
}
