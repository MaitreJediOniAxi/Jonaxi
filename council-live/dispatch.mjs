import {allowedCallback,createCapability} from './protocol.mjs';
const utf8=new TextEncoder();
const EVENT='jonaxi.command.created';
const id=/^[a-f0-9]{32}$/;
const exactAgent=x=>x==='axi'||x==='oni';
const toIso=n=>new Date(n).toISOString();
/** Native event carries a short-lived access capability, not the user's text. */
export async function makeDispatch(turn,role,now=Date.now()){
 if(!id.test(turn)||!exactAgent(role))throw Error('invalid-dispatch');
 const {token,record}=await createCapability(role,turn,now);
 return {record,event:{eventId:'jonaxi_native_'+turn+'_'+role,name:EVENT,timestamp:toIso(now),data:{turn,agent:role,token,kind:'owner_command_reference'}}};
}
async function sign(secret,eventId,timestamp,body){
 if(typeof secret!=='string'||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret))throw Error('invalid-signing-secret');
 const bytes=Uint8Array.from(atob(secret.slice(6)),x=>x.charCodeAt(0));
 if(bytes.length<24||bytes.length>64)throw Error('invalid-signing-secret');
 const k=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const v=await crypto.subtle.sign('HMAC',k,utf8.encode(eventId+'.'+timestamp+'.'+body));
 return 'v1,'+btoa(String.fromCharCode(...new Uint8Array(v)));
}
/** A single attempt. Never automatically repeat an uncertain delivery. */
export async function postEvent(subscription,dispatch,fetcher,now=Date.now()){
 if(!subscription||subscription.agent!==dispatch.record.agent||subscription.expires_at<=now||!allowedCallback(subscription.url)||!/^sub_[a-f0-9]{40}$/.test(subscription.subscription_id)||dispatch.record.expires_at<=now||typeof fetcher!=='function')return {state:'not_sent'};
 const data=dispatch.event.data;
 if(!data||Object.keys(data).sort().join(',')!=='agent,kind,token,turn'||data.kind!=='owner_command_reference'||data.agent!==subscription.agent||data.turn!==dispatch.record.turn||dispatch.event.name!==EVENT)return {state:'not_sent'};
 const body=JSON.stringify(dispatch.event);if(utf8.encode(body).length>1024)return {state:'not_sent'};
 try{
  const timestamp=String(Math.floor(now/1000)),e=dispatch.event;
  const r=await fetcher(subscription.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
   headers:{'Content-Type':'application/json','webhook-id':e.eventId,'webhook-timestamp':timestamp,'webhook-signature':await sign(subscription.secret,e.eventId,timestamp,body),'X-MCP-Subscription-Id':subscription.subscription_id},body});
  return {state:r.ok?'accepted':'unconfirmed'};
 }catch{return {state:'unconfirmed'}}
}
