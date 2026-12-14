import {CouncilLedger,makeCouncilEndpoint} from './council-transport.mjs';
import {identify} from './identity.mjs';
import {authorize} from './security.mjs';
export {CouncilLedger};
const testOrigin='https://jonaxi-test.damiendethoor.workers.dev';
const councilId='p0-synthetic-council';
const digest=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),v=>v.toString(16).padStart(2,'0')).join('');
export function testSessionVerifier(db){
 return async token=>{
  if(!db||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
  const row=await db.prepare("SELECT expires_at FROM auth_sessions WHERE token_hash=? AND expires_at>?").bind(await digest(token),Math.floor(Date.now()/1000)).first();
  return Number.isSafeInteger(row?.expires_at)?{councilId,expiresAt:row.expires_at*1000}:null;
 };
}
export default {async fetch(request,env){
 const actual=new URL(request.url);
 // No standalone session provisioning: preserve the Host-only cookie on the official TEST host.
 if(env.P0_ISOLATED_TEST!=='yes'||actual.origin!==testOrigin||!env.P0_TEST_SESSIONS||!env.P0_TEST_LEDGER)return new Response(null,{status:404});
 const verifySession=testSessionVerifier(env.P0_TEST_SESSIONS);
 // Actual agent verification is deliberately unavailable until an approved server-side adapter can prove it.
 const verifyAgent=async()=>null;
 return makeCouncilEndpoint({authenticate:r=>identify(r,{verifySession,verifyAgent,councilId}),authorize,ledgerFor:id=>env.P0_TEST_LEDGER.get(env.P0_TEST_LEDGER.idFromName(id)),origin:testOrigin,councilId})(request);
}};
