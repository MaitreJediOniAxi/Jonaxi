import {verifyRelayRequest} from './protocol.mjs';
const ROOT='/api/council/native/relay/';
const INTERNAL='/native-relay/';
const publicOrigin='https://jonaxi-api.damiendethoor.workers.dev',internalOrigin='https://council-live.internal';
const room='jonaxi-owner-council-live-v1';
const ops=new Set(['register','revoke','read','reply']);
const hidden=()=>Response.json({error:'not-found'},{status:404,headers:{'Cache-Control':'private, no-store'}});
const reply=body=>Response.json(body,{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function nativePublicPath(path){return path.startsWith(ROOT)&&ops.has(path.slice(ROOT.length))}
export function nativeInternalPath(path){return path.startsWith(INTERNAL)&&ops.has(path.slice(INTERNAL.length))}
export function nativeConfigEnabled(env){return env.COUNCIL_LIVE_ENABLED==='true'&&env.COUNCIL_NATIVE_RELAY_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true'}
export function nativeDispatchEnabled(env){return nativeConfigEnabled(env)&&env.COUNCIL_NATIVE_DISPATCH_ENABLED==='true'}
export async function nativePublicGateway(request,env){
 const url=new URL(request.url);
 if(!nativeConfigEnabled(env)||!nativePublicPath(url.pathname)||url.origin!==publicOrigin||url.search||request.method!=='POST'||!env.COUNCIL_LIVE_ROOMS||request.headers.has('Cookie')||request.headers.has('Authorization'))return hidden();
 const key=await importKey(env.COUNCIL_NATIVE_PUBLIC_JWK);if(!key||!await verifyRelayRequest(request.clone(),key,async()=>true,Date.now()))return hidden();
 const target=internalOrigin+INTERNAL+url.pathname.slice(ROOT.length);
 const h=new Headers();
 for(const k of ['Content-Type','Content-Length','X-Jonaxi-Native-Timestamp','X-Jonaxi-Native-Nonce','X-Jonaxi-Native-Signature'])if(request.headers.has(k))h.set(k,request.headers.get(k));
 return env.COUNCIL_LIVE_ROOMS.get(env.COUNCIL_LIVE_ROOMS.idFromName(room)).fetch(new Request(target,{method:'POST',headers:h,body:request.body,duplex:'half'}));
}
async function importKey(value){
 try{const j=JSON.parse(value??'');if(!j||j.kty!=='EC'||j.crv!=='P-256'||'d' in j||!(/^[A-Za-z0-9_-]{43}$/).test(j.x??'')||!(/^[A-Za-z0-9_-]{43}$/).test(j.y??''))return null;
 return await crypto.subtle.importKey('jwk',{kty:j.kty,crv:j.crv,x:j.x,y:j.y},{name:'ECDSA',namedCurve:'P-256'},false,['verify']);}catch{return null}
}
/** Invoked only inside the private existing room. No anonymous browser data is accepted. */
export async function nativeInternalRoute(request,env,broker,journal){
 const u=new URL(request.url);
 if(!nativeConfigEnabled(env)||!broker||!nativeInternalPath(u.pathname)||u.origin!==internalOrigin||u.search||request.method!=='POST')return hidden();
 const key=await importKey(env.COUNCIL_NATIVE_PUBLIC_JWK);if(!key)return hidden();
 const publicReq=new Request(publicOrigin+ROOT+u.pathname.slice(INTERNAL.length),{method:'POST',headers:request.headers,body:request.body,duplex:'half'});
 const now=Date.now();
 const s=await verifyRelayRequest(publicReq,key,(id,until,at)=>broker.reserveNonce(id,until,at),now);
 if(!s)return hidden();
 const {operation,payload}=s;
 if(operation==='register')return broker.register(payload,now)?reply({state:'registered'}):hidden();
 if(operation==='revoke'){broker.revoke(payload,now);return reply({state:'revoked'});}
 if(operation==='read'){const v=await broker.read(payload,now);return v?reply(v):hidden();}
 if(operation==='reply'){
  const result=await broker.reply(payload,now);
  if(!['answered','duplicate'].includes(result.state))return hidden();
  // Persisted result first; materialize both when possible, in Maître/Axi/Oni order.
  for(const x of broker.orderedReplies(payload.turn))journal.appendNativeReply(payload.turn,x.agent,x.response,x.responded);
  return reply(result);
 }
 return hidden();
}
