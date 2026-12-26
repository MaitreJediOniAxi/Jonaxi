import {contract} from './contract.mjs';import {hashPartnerToken} from './bridge-client.mjs';
const json=(v,status=200,extra={})=>Response.json(v,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...extra}});const err=(id,code,message)=>json({jsonrpc:'2.0',id,error:{code,message}});const ok=(id,result)=>json({jsonrpc:'2.0',id,result});const encoder=new TextEncoder();
const authRequired=()=>json({error:'authorization_required'},401,{'WWW-Authenticate':'Bearer'});const bridgeFailure=e=>json({error:'relay_unavailable',reason:['transport','invalid_response','upstream_http'].includes(e?.reason)?e.reason:'unavailable',...(e?.reason==='upstream_http'&&Number.isInteger(e.upstreamStatus)&&e.upstreamStatus>=300&&e.upstreamStatus<=599?{upstreamStatus:e.upstreamStatus}:{})},503);
export function enrolledGateway({bridge,agent='claude',clock=()=>Date.now()}){
 if(agent!=='claude')throw Error('Partner not enabled');
 return async request=>{
  if(new URL(request.url).pathname!=='/mcp/agents')return json({error:'not_found'},404);if(request.headers.has('Origin'))return json({error:'origin_not_allowed'},403);if(request.method!=='POST')return json({error:'method_not_allowed'},405,{Allow:'POST'});
  const credentialHash=await hashPartnerToken(request.headers.get('Authorization'));if(!credentialHash)return authRequired();
  if(!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return json({error:'invalid_content_type'},415);let r;try{const raw=await request.text();if(encoder.encode(raw).length>6000)return json({error:'too_large'},413);r=JSON.parse(raw)}catch{return err(null,-32700,'JSON invalide')}
  if(!r||Array.isArray(r)||r.jsonrpc!=='2.0'||typeof r.method!=='string')return err(r?.id??null,-32600,'Requête invalide');const id=r.id??null;
  const relay=async(operation,args={})=>bridge({agent,credentialHash,operation,args});
  // Discover the scopes through the signed private Site on every MCP request. Tool calls then recheck the same hash at the Site before touching a granted message.
  let auth;try{auth=await relay('discover_scopes')}catch(e){return bridgeFailure(e)}if(!auth?.ok)return authRequired();const scopes=auth.scopes??[];
  if(r.method==='initialize'){const preferred=r.params?.protocolVersion;return ok(id,{protocolVersion:['2025-03-26','2025-06-18','2025-11-25','2026-07-28'].includes(preferred)?preferred:'2025-11-25',serverInfo:{name:'jonaxi-conseil-agents',version:'0.2.0'},capabilities:{tools:{}}});}
  if(r.method==='server/discover')return ok(id,{resultType:'complete',supportedVersions:['2026-07-28'],capabilities:{tools:{}}});if(r.method==='notifications/initialized')return new Response(null,{status:202,headers:{'Cache-Control':'no-store'}});if(r.method==='ping')return ok(id,{});
  if(r.method==='tools/list')return ok(id,{tools:contract.filter(t=>scopes.includes(t.name==='jonaxi_lire_attributions'?'assigned:read':'assigned:reply'))});if(r.method!=='tools/call')return err(id,-32601,'Méthode inconnue');const name=r.params?.name,required=name==='jonaxi_lire_attributions'?'assigned:read':name==='jonaxi_repondre'?'assigned:reply':null;if(!required||!scopes.includes(required))return err(id,-32602,'Outil non autorisé');
  let x;try{x=await relay(name,r.params?.arguments??{})}catch(e){return bridgeFailure(e)}if(x.code==='AUTH_REQUIRED')return authRequired();return ok(id,{content:[{type:'text',text:JSON.stringify(x)}],...(x.ok?{}:{isError:true})});
 };
}
