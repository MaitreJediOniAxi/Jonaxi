import {makeRexActionRoute,routePath} from './rex-action-gateway.mjs';
export const rexAction='ACT-RECETTE-REX-CONSEIL-TEST-20261218-V9';
export {routePath};
const testOrigin='https://jonaxi-test.damiendethoor.workers.dev';
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
const sha=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');

export async function rexAppRoute(request,env,ctx,validSession){
 const url=new URL(request.url);
 if(url.origin!==testOrigin||url.pathname!==routePath||env.JONAXI_TEST_MODE!=='true'||env.P0_COUNCIL_REX_APP!=='true'||
   !env.AUTH_DB||!env.P0_COUNCIL_GRANTS||!env.P0_COUNCIL_IPHONE_LEDGER||typeof ctx?.waitUntil!=='function')return hidden();

 const authorization=request.headers.get('Authorization');
 if(authorization!==null){
  // Machine-only receipt, same fixed synthetic room and no account session or user data.
  if(request.headers.has('Cookie'))return hidden();
  const pass=authorization.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
  const window=(env.P0_REX_OPERATOR_TEST??'').match(/^([a-f0-9]{64}):([0-9]{10}):([0-9]{10})$/);
  if(!pass||!window)return hidden();
  const allow=async()=>{
   const now=Math.floor(Date.now()/1000), start=Number(window[2]), end=Number(window[3]);
   if(start>now||end<=now||end-start>600||end<=start)return false;
   const candidate=await sha(pass);let difference=0;
   for(let i=0;i<64;i++)difference|=candidate.charCodeAt(i)^window[1].charCodeAt(i);
   return difference===0;
  };
  if(request.headers.get('X-Jonaxi-REX-Control')==='preflight'){
   if(request.method!=='GET'||url.search!=='?after=0'||
      request.headers.get('Sec-Fetch-Site')==='cross-site'||!await allow())return hidden();
   let binding='unavailable';
   try{
    const id=env.P0_COUNCIL_IPHONE_LEDGER.idFromName('synthetic-rex-event-20261218-v9');
    const r=await env.P0_COUNCIL_IPHONE_LEDGER.get(id).fetch(new Request('https://council.internal/history?after=0'));
    if(!r.ok)binding='history-refused';
    else {
     const data=await r.json();
     binding=!Array.isArray(data.events)||data.events.length>3?'history-invalid':
      data.events.length===0?'empty':'already-used';
    }
   }catch{}
   if(!await allow())return hidden();
   return Response.json({fixture:true,operator:'verified',binding},{
     headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
   });
  }
  return makeRexActionRoute({enabled:true,authorize:allow,waitUntil:p=>ctx.waitUntil(p),
    ledgerFor:id=>env.P0_COUNCIL_IPHONE_LEDGER.get(env.P0_COUNCIL_IPHONE_LEDGER.idFromName(id))})(request);
 }
 const token=(request.headers.get('Cookie')||'').match(/(?:^|;\s*)__Host-jonaxi=([a-f0-9]{64})(?:;|$)/)?.[1];
 if(!token)return hidden();
 const verify=async()=>{
  if(!await validSession(env.AUTH_DB,token))return false;
  const now=Math.floor(Date.now()/1000);
  const grant=await env.P0_COUNCIL_GRANTS.prepare(`SELECT 1 AS allowed
    FROM council_test_grants g JOIN council_test_enrollments e
      ON e.credential_digest=g.credential_digest AND e.action_id=g.action_id AND e.member_id=g.member_id
    WHERE g.session_digest=? AND g.action_id=? AND g.member_id='maitre-jedi'
      AND g.revoked=0 AND e.revoked=0 AND g.expires_at>? AND e.expires_at>?`)
    .bind(await sha(token),rexAction,now,now).first();
  return grant?.allowed===1;
 };
 return makeRexActionRoute({enabled:true,authorize:verify,waitUntil:p=>ctx.waitUntil(p),
  ledgerFor:id=>env.P0_COUNCIL_IPHONE_LEDGER.get(env.P0_COUNCIL_IPHONE_LEDGER.idFromName(id))})(request);
}
