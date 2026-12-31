import {BRIDGE,bridgeCanon,directionOf,equal,eventMatches,hash,hmac,keyOk,validDirection,validEvent,v2CredentialsSeparated} from './mail-state-v2-contract.mjs';
export const MAIL_STATE_V2_SITE_ORIGIN='https://jonaxi-mail-state-v2.scentedivy65.chatgpt.site';
const serviceOk=s=>typeof s==='string'&&s.length>=16&&s.length<=512&&/^[A-Za-z0-9._~+\/-]+=*$/.test(s);
export function stateTransportShape(e){
 return e.JONAXI_MAIL_STATE_V2_SITE_ORIGIN===MAIL_STATE_V2_SITE_ORIGIN&&serviceOk(e.JONAXI_MAIL_STATE_V2_SITE_SERVICE)&&keyOk(e.JONAXI_MAIL_STATE_V2_BRIDGE_KEY)&&keyOk(e.JONAXI_MAIL_STATE_V2_AGENT_SHA256);
}
export async function stateTransportReady(e){return stateTransportShape(e)&&await v2CredentialsSeparated(e,'worker');}
async function send(e,path,body,read,clock){
 if(!await stateTransportReady(e))return null;
 const stamp=clock(),nonce=crypto.randomUUID().replaceAll('-',''),raw=JSON.stringify(body);
 try{
  const mac=await hmac(e.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,bridgeCanon(path,stamp,nonce,await hash(raw)));
  const url=MAIL_STATE_V2_SITE_ORIGIN+path,r=await read(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+e.JONAXI_MAIL_STATE_V2_SITE_SERVICE,'X-Mail-State-V2-Time':String(stamp),'X-Mail-State-V2-Nonce':nonce,'X-Mail-State-V2-Mac':mac},body:raw});
  if(!r||r.redirected||r.type==='opaqueredirect'||r.status>=300&&r.status<400||r.url&&r.url!==url||!r.ok)return null;
  return await r.json();
 }catch{return null;}
}
export async function stateReady(e,d,{read=fetch,clock=()=>Date.now()}={}){
 if(!validDirection(d))return false;
 const x=await send(e,BRIDGE+'ready',d,read,clock);
 return x?.ready===true&&x.version===2&&x.direction===d.direction&&x.expectedRead===d.expectedRead&&x.desiredRead===d.desiredRead;
}
export async function stateWake(e,event,{read=fetch,clock=()=>Date.now()}={}){
 if(!validEvent(event,clock()))return false;
 const x=await send(e,BRIDGE+'wake',event,read,clock);
 return x?.accepted===true&&eventMatches(event,x);
}
