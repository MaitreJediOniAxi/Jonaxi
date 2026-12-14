// Prototype: injected verifiers must validate credentials and expiry server-side.
const agents = new Set(['axi','oni','claude','hermes']);
export async function identify(request, {verifySession, verifyAgent, councilId, now=Date.now()}) {
 if(typeof councilId!=='string'||!councilId) return null;
 const auth=request.headers.get('Authorization');
 const cookie=request.headers.get('Cookie')||'';
 try {
 if(auth!==null){
   if(cookie || !/^Bearer [A-Za-z0-9._~-]{32,512}$/.test(auth))return null;
   const v=await verifyAgent(auth.slice(7));
   if(!v||!agents.has(v.actor)||v.councilId!==councilId||!Number.isFinite(v.expiresAt)||v.expiresAt<=now)return null;
   return {verified:true,actor:v.actor,role:v.actor==='hermes'?'orchestrator':'agent',councilId,expiresAt:v.expiresAt,scopes:Array.isArray(v.scopes)?v.scopes:[]};
 }
 const matches=[...cookie.matchAll(/(?:^|;\s*)__Host-jonaxi=([a-f0-9]{64})(?=;|$)/g)];
 if(matches.length!==1)return null;
 const v=await verifySession(matches[0][1]);
 if(!v||v.councilId!==councilId||!Number.isFinite(v.expiresAt)||v.expiresAt<=now)return null;
 return {verified:true,actor:'master',role:'master',councilId,expiresAt:v.expiresAt,scopes:['read','message','upload','download','approve']};
 }catch{return null;}
}
