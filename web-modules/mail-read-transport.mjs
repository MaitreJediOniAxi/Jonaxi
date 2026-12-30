// Distinct, opt-in transport for one owner-authorized read request. No message metadata crosses this bridge.
const HEX=/^[0-9a-f]{64}$/;
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const enc=new TextEncoder(),hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
export const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export async function hmac(key,s){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(s)));}
export const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export const keyOk=k=>typeof k==='string'&&HEX.test(k);
export const canon=(path,at,nonce,bodyHash)=>JSON.stringify(['jonaxi-mail-read-wake-v1',path,at,nonce,bodyHash]);
// Pin to the dedicated owner-private Site actually registered for this relay.
export const MAIL_READ_SITE_ORIGIN='https://jonaxi-mail-read.scentedivy65.chatgpt.site';
const siteOrigin=v=>v===MAIL_READ_SITE_ORIGIN?MAIL_READ_SITE_ORIGIN:null;
const serviceOk=s=>typeof s==='string'&&s.length>=16&&s.length<=512&&/^[A-Za-z0-9._~+\/-]+=*$/.test(s);
export const transportReady=env=>!!siteOrigin(env.JONAXI_MAIL_READ_SITE_ORIGIN)&&keyOk(env.JONAXI_MAIL_READ_BRIDGE_KEY)&&serviceOk(env.JONAXI_MAIL_READ_SITE_SERVICE)&&env.JONAXI_MAIL_READ_SITE_SERVICE!==env.JONAXI_MAIL_READ_BRIDGE_KEY&&(!env.JONAXI_PWA_BRIDGE_KEY||env.JONAXI_PWA_BRIDGE_KEY!==env.JONAXI_MAIL_READ_BRIDGE_KEY)&&![env.JONAXI_PWA_DIALOGUE_SERVICE,env.JONAXI_PWA_ONI_SERVICE,env.JONAXI_PWA_COUNCIL_SERVICE,env.JONAXI_PWA_PILOTAGE_SERVICE].filter(Boolean).includes(env.JONAXI_MAIL_READ_SITE_SERVICE);
async function signedRequest(env,path,body,read,clock){
 if(!transportReady(env))return null;
 const raw=JSON.stringify(body),stamp=clock(),nonce=crypto.randomUUID().replaceAll('-','');
 const signature=await hmac(env.JONAXI_MAIL_READ_BRIDGE_KEY,canon(path,stamp,nonce,await hash(raw)));
 try{
  const r=await read(env.JONAXI_MAIL_READ_SITE_ORIGIN+path,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+env.JONAXI_MAIL_READ_SITE_SERVICE,'X-Mail-Read-Time':String(stamp),'X-Mail-Read-Nonce':nonce,'X-Mail-Read-Mac':signature},body:raw});
  if(!r||r.redirected===true||r.type==='opaqueredirect'||(r.status>=300&&r.status<400)||(r.url&&r.url!==MAIL_READ_SITE_ORIGIN+path))return null;return r;
 }catch{return null;}
}
export async function isReadWakeReady(env,{read=fetch,clock=()=>Date.now()}={}){
 const r=await signedRequest(env,'/mail-read-bridge/ready',{},read,clock);
 try{return !!r?.ok&&(await r.json()).ready===true;}catch{return false;}
}
export async function wakeReadRequest(env,{requestId,expires},{read=fetch,clock=()=>Date.now()}={}){
 if(typeof requestId!=='string'||!UUID.test(requestId)||!Number.isSafeInteger(expires)||expires<=clock()||expires-clock()>300000)return false;
 const r=await signedRequest(env,'/mail-read-bridge/wake',{requestId,expires},read,clock);
 try{const x=await r?.json();return !!r?.ok&&x?.requestId===requestId&&x?.accepted===true;}catch{return false;}
}
