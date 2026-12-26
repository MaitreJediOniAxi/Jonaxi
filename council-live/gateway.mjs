// Candidate transport for a *dedicated* JONAXI agent endpoint; no real secret or origin configured.
// A real deployment must use a supported secret store, owner-controlled enrollment and revocation.
import {contract} from './contract.mjs';
const enc=new TextEncoder();
const noStore={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Type':'application/json'};
const json=(body,status=200,extra={})=>new Response(JSON.stringify(body),{status,headers:{...noStore,...extra}});
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export const sha256=async v=>hex(await crypto.subtle.digest('SHA-256',enc.encode(v)));
async function hmac(secret,text){return hex(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(text)));}
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const error=(id,code,message)=>json({jsonrpc:'2.0',id,error:{code,message}});
const success=(id,result)=>json({jsonrpc:'2.0',id,result});
// No broad Site credential is ever returned or accepted by the external connector.
export function gateway({getEnrollment,siteOrigin,siteCredential,bridgeKey,fetcher=fetch,clock=()=>Date.now()}){
 const endpoint=new URL('/api/external-partner-mcp',siteOrigin);
 if(endpoint.protocol!=='https:'||endpoint.hostname.endsWith('.chatgpt.site')===false||endpoint.username||endpoint.password||endpoint.port)throw Error('invalid site origin');
 return async request=>{
  const u=new URL(request.url);if(u.pathname!=='/mcp/agents')return json({error:'not_found'},404);
  if(request.headers.has('Origin'))return json({error:'origin_not_allowed'},403);
  if(request.method!=='POST')return json({error:'method_not_allowed'},405,{Allow:'POST'});
  const auth=request.headers.get('Authorization')??'';const token=auth.match(/^Bearer ([A-Za-z0-9._~-]{32,160})$/)?.[1];
  if(!token)return json({error:'authorization_required'},401,{'WWW-Authenticate':'Bearer'});
  const now=clock();const e=await getEnrollment();
  // Inactive/expired credentials fail before discovery or any relay.
  if(!e||!e.active||e.agent!=='claude'||e.audience!=='jonaxi-conseil-agent'||!Number.isSafeInteger(e.expiresAt)||e.expiresAt<=now||!same(await sha256(token),e.tokenHash)||typeof e.owner!=='string'||!e.owner||!Array.isArray(e.scopes))return json({error:'authorization_required'},401,{'WWW-Authenticate':'Bearer'});
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return json({error:'invalid_content_type'},415);
  let body;try{const s=await request.text();if(enc.encode(s).length>6000)return json({error:'too_large'},413);body=JSON.parse(s);}catch{return error(null,-32700,'JSON invalide');}
  if(!body||Array.isArray(body)||body.jsonrpc!=='2.0'||typeof body.method!=='string')return error(body?.id??null,-32600,'Requête invalide');
  const id=body.id??null;
  if(body.method==='initialize'){
   const version=body.params?.protocolVersion;const supported=['2025-03-26','2025-06-18','2025-11-25','2026-07-28'];
   return success(id,{protocolVersion:supported.includes(version)?version:'2025-11-25',serverInfo:{name:'jonaxi-conseil-agents',version:'0.1.0'},capabilities:{tools:{}}});
  }
  if(body.method==='server/discover')return success(id,{resultType:'complete',supportedVersions:['2026-07-28'],capabilities:{tools:{}}});
  if(body.method==='notifications/initialized')return new Response(null,{status:202,headers:{'Cache-Control':'no-store'}});
  if(body.method==='ping')return success(id,{});
  if(body.method==='tools/list')return success(id,{tools:contract.filter(t=>e.scopes.includes(t.name==='jonaxi_lire_attributions'?'assigned:read':'assigned:reply'))});
  if(body.method!=='tools/call')return error(id,-32601,'Méthode inconnue');
  const operation=body.params?.name,args=body.params?.arguments??{};
  const required=operation==='jonaxi_lire_attributions'?'assigned:read':operation==='jonaxi_repondre'?'assigned:reply':null;
  if(!required||!e.scopes.includes(required))return error(id,-32602,'Outil non autorisé');
  if(!siteCredential||!bridgeKey||bridgeKey.length<32)return json({error:'relay_not_configured'},503);
  const payload=JSON.stringify({principal:{kind:'verified-partner',owner:e.owner,agent:e.agent,audience:e.audience,expiresAt:e.expiresAt,scopes:e.scopes},operation,args});
  const stamp=String(now);const signature=await hmac(bridgeKey,stamp+'.'+payload);
  let result;try{const r=await fetcher(endpoint.href,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+siteCredential,'X-Jonaxi-Bridge-Time':stamp,'X-Jonaxi-Bridge-Signature':signature},body:payload});if(!r.ok)return json({error:'relay_unavailable'},503);result=await r.json();}catch{return json({error:'relay_unavailable'},503);}
  return success(id,{content:[{type:'text',text:JSON.stringify(result)}],...(result.ok?{}:{isError:true})});
 };
}
// Site-side adapter. The hosting dispatch must already have validated its service credential.
// No visitor may call this internal endpoint; the signature binds the scoped identity and body.
export function signedSiteAdapter({execute,repo,bridgeKey,clock=()=>Date.now()}){
 return async request=>{
  if(request.method!=='POST'||request.headers.has('Origin')||request.headers.has('oai-authenticated-user-id')||!bridgeKey||bridgeKey.length<32)return json({error:'service_required'},403);
  const stamp=request.headers.get('X-Jonaxi-Bridge-Time')??'',signature=request.headers.get('X-Jonaxi-Bridge-Signature')??'',now=clock();
  if(!/^\d{4,16}$/.test(stamp)||Math.abs(now-Number(stamp))>30000)return json({error:'expired_request'},403);
  const raw=await request.text();if(enc.encode(raw).length>8000||!same(await hmac(bridgeKey,stamp+'.'+raw),signature))return json({error:'signature_invalid'},403);
  let x;try{x=JSON.parse(raw);}catch{return json({error:'invalid_body'},400);}
  if(!x||Object.keys(x).sort().join(',')!=='args,operation,principal')return json({error:'invalid_body'},400);
  try{return json(await execute({...x,repo,now}));}catch{return json({error:'registry_unavailable'},503);}
 };
}
