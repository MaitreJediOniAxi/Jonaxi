import {transportReady,isReadWakeReady,wakeReadRequest} from "./mail-read-transport.mjs";
// Owner gesture -> immutable D1 request -> one-time agent claim -> receipt.
// Never execute iCloud here; no authority derives from Notion text or UI badge.
const PROD='https://jonaxi-api.damiendethoor.workers.dev';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HEX=/^[0-9a-f]{64}$/;
const readinessPath='/api/mail/read-readiness';
const pathways=new Set([readinessPath,'/api/mail/read-request','/api/mail/read-status','/api/mail/read-claim','/api/mail/read-finish']);
const plain=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys.slice().sort().join(',');
const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=512&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v);
const hash=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
const eq=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
export const mailReadPath=path=>pathways.has(path);
export const mailReadQualification=env=>env.JONAXI_ENABLE_MAIL_READ_RELAY==='qualification';
export const mailReadReady=env=>transportReady(env)&&(env.JONAXI_ENABLE_MAIL_READ_RELAY==='true'||mailReadQualification(env))&&env.JONAXI_TEST_MODE!=='true'&&HEX.test(env.JONAXI_MAIL_READ_AGENT_SHA256||'')&&!!env.AUTH_DB?.prepare&&(!env.JONAXI_RELAY_AGENT_SHA256||env.JONAXI_RELAY_AGENT_SHA256!==env.JONAXI_MAIL_READ_AGENT_SHA256);
// The client button is only shown after configuration, exact owner authorization,
// migrated schema and live subscription readiness. OFF: no D1/service calls.
// Coarse, non-secret diagnostic for the already authenticated owner. No new
// mutation scope. OFF continues to perform no D1 or Site request.
export async function mailReadAvailability(env,{bridgeFetch=fetch,clock=()=>Date.now()}={}){
 if(env.JONAXI_ENABLE_MAIL_READ_RELAY!=='true'&&!mailReadQualification(env))return {enabled:false,reason:'off'};
 if(!mailReadReady(env))return {enabled:false,reason:'configuration'};
 try{
  await env.AUTH_DB.prepare('SELECT request_id,target,epoch,payload,state,created,expires,claim_hash,claim_until FROM jonaxi_mail_read_v1 LIMIT 0').first();
  if(mailReadQualification(env)&&await env.AUTH_DB.prepare('SELECT request_id FROM jonaxi_mail_read_v1 LIMIT 1').first())return {enabled:false,reason:'qualification-used'};
 }catch{return {enabled:false,reason:'schema'};}
 return await isReadWakeReady(env,{read:bridgeFetch,clock})?{enabled:true,reason:'ready'}:{enabled:false,reason:'relay-unconfirmed'};
}
export async function mailReadAvailable(env,opts){return (await mailReadAvailability(env,opts)).enabled;}
export const validRequest=x=>plain(x,['folder','epoch','id','offset','requestId'])&&opaque(x.folder)&&opaque(x.id)&&typeof x.epoch==='string'&&UUID.test(x.epoch)&&typeof x.requestId==='string'&&UUID.test(x.requestId)&&Number.isSafeInteger(x.offset)&&x.offset>=0&&x.offset<=30000;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
async function json(request){if(!request.body||Number(request.headers.get('Content-Length')||0)>4096||request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return null;const rd=request.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let s='',n=0;try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>4096){await rd.cancel();return null;}s+=dec.decode(value,{stream:true});}s+=dec.decode();return JSON.parse(s);}catch{return null;}}
const publicState=s=>s==='claimed'?'requested':s;
async function exact(readFolder,env,x,clock){
 try{
  const p=await readFolder(env,{folder:x.folder,epoch:x.epoch,offset:x.offset});
  if(!p||p.stale!==false||p.epoch!==x.epoch||p.folder?.id!==x.folder||p.offset!==x.offset||!Array.isArray(p.items))return false;
  const now=clock(),stamp=Date.parse(p.at);if(!Number.isFinite(stamp)||stamp>now||now-stamp>=1800000)return false;
  const matches=p.items.filter(y=>y?.id===x.id);return matches.length===1&&matches[0].unread===true;
 }catch{return false;}
}
const ownerGet=(u,r)=>r.method==='GET'&&r.headers.get('Sec-Fetch-Site')!=='cross-site'&&(!r.headers.has('Origin')||r.headers.get('Origin')===PROD)&&[...u.searchParams.keys()].join(',')==='requestId'&&UUID.test(u.searchParams.get('requestId')||'');
const ownerPost=(u,r)=>r.method==='POST'&&!u.search&&r.headers.get('Origin')===PROD&&r.headers.get('Sec-Fetch-Site')!=='cross-site';
async function agentAuth(r,env){const k=(r.headers.get('Authorization')||'').match(/^Bearer ([0-9a-f]{64})$/)?.[1];return !!k&&![env.JONAXI_MAIL_READ_BRIDGE_KEY,env.JONAXI_MAIL_READ_SITE_SERVICE,env.JONAXI_PWA_BRIDGE_KEY,env.JONAXI_PWA_DIALOGUE_SERVICE,env.JONAXI_PWA_ONI_SERVICE,env.JONAXI_PWA_COUNCIL_SERVICE,env.JONAXI_PWA_PILOTAGE_SERVICE].includes(k)&&eq(await hash(k),env.JONAXI_MAIL_READ_AGENT_SHA256);}
const expire=async(db,now)=>{
 await db.prepare("UPDATE jonaxi_mail_read_v1 SET state='failed' WHERE state='requested' AND expires<=?").bind(now).run();
 await db.prepare("UPDATE jonaxi_mail_read_v1 SET state='uncertain' WHERE state='claimed' AND claim_until<=?").bind(now).run();
};
export async function mailReadRoute(request,env,{owner=async()=>false,readFolder,clock=()=>Date.now(),bridgeFetch=fetch}={}){
 const u=new URL(request.url),path=u.pathname;
 if(u.origin!==PROD||!mailReadPath(path)||env.JONAXI_TEST_MODE==='true')return reply({error:'Relais lecture indisponible'},404);
 // A direct owner-only diagnosis checks the existing preflight, without mail
 // index, target, request id, claim, expiration pass, wake or iCloud mutation.
 if(path===readinessPath){
  try{
   if(request.method!=='GET'||u.search||request.headers.get('Sec-Fetch-Site')==='cross-site'||request.headers.has('Origin')&&request.headers.get('Origin')!==PROD||request.headers.has('Authorization'))return reply({error:'Requête interdite'},403);
   if(!await owner())return reply({error:'Session non autorisée'},401);
   const mode=mailReadQualification(env)?'qualification':env.JONAXI_ENABLE_MAIL_READ_RELAY==='true'?'active':'off';
   const diagnostic=await mailReadAvailability(env,{bridgeFetch,clock});
   return reply({mode,...diagnostic});
  }catch{return reply({error:'Diagnostic indisponible'},503);}
 }
 if(!mailReadReady(env))return reply({error:'Relais lecture indisponible'},404);
 const isAgent=path.endsWith('-claim')||path.endsWith('-finish');
 try{
  if(isAgent){if(request.method!=='POST'||u.search||request.headers.has('Origin')||!await agentAuth(request,env))return reply({error:'Accès agent refusé'},403);}
  else {if(!await owner())return reply({error:'Session non autorisée'},401);if(path.endsWith('-request')?!ownerPost(u,request):!ownerGet(u,request))return reply({error:'Requête interdite'},403);}
  const db=env.AUTH_DB, now=clock();await expire(db,now);
  const get=id=>db.prepare('SELECT * FROM jonaxi_mail_read_v1 WHERE request_id=?').bind(id).first();
  if(path.endsWith('-status')){const id=u.searchParams.get('requestId'),row=await get(id);return row?reply({requestId:id,state:publicState(row.state)}):reply({error:'Demande inconnue'},404);}
  const x=await json(request);
  if(path.endsWith('-request')){
   if(!validRequest(x))return reply({error:'Demande mal formée'},400);
   const payload=JSON.stringify([x.folder,x.epoch,x.id,x.offset]),old=await get(x.requestId);
   if(old)return old.payload===payload?reply({requestId:x.requestId,state:publicState(old.state)}):reply({error:'Identifiant déjà utilisé'},409);
   if(mailReadQualification(env)&&await db.prepare('SELECT request_id FROM jonaxi_mail_read_v1 LIMIT 1').first())return reply({error:'Qualification déjà engagée ; aucun nouveau clic autorisé'},409);
   if(typeof readFolder!=='function'||!await exact(readFolder,env,x,clock))return reply({error:'Relevé périmé, identifiant absent ou mail déjà lu'},409);
   if(!await isReadWakeReady(env,{read:bridgeFetch,clock}))return reply({error:'Abonnement lecture non raccordé'},503);
   if(!await exact(readFolder,env,x,clock))return reply({error:'Relevé périmé, identifiant absent ou mail déjà lu'},409);
   if(clock()>=now+300000)return reply({error:'Délai de demande dépassé'},409);
   const target=await hash(JSON.stringify([x.folder,x.id]));
   // Unique per epoch; unresolved target stays locked even if snapshots advance.
   const inserted=await db.prepare("INSERT INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) SELECT ?,?,?,?,'requested',?,? WHERE NOT EXISTS(SELECT 1 FROM jonaxi_mail_read_v1 WHERE target=? AND state IN ('requested','claimed','uncertain'))"+(mailReadQualification(env)?" AND NOT EXISTS (SELECT 1 FROM jonaxi_mail_read_v1)":"")+" ON CONFLICT DO NOTHING RETURNING request_id").bind(x.requestId,target,x.epoch,payload,now,now+300000,target).first();
   if(inserted){const wakeAccepted=await wakeReadRequest(env,{requestId:x.requestId,expires:now+300000},{read:bridgeFetch,clock});return reply({requestId:x.requestId,state:'requested',wakeAccepted},202);}
   const raced=await get(x.requestId);return raced?.payload===payload?reply({requestId:x.requestId,state:publicState(raced.state)}):reply({error:'Demande déjà en cours ou résultat à vérifier'},409);
  }
  if(path.endsWith('-claim')){
   if(!plain(x,['requestId'])||typeof x.requestId!=='string'||!UUID.test(x.requestId))return reply({error:'Corps invalide'},400);
   const claimToken=random(),claimHash=await hash(claimToken);
   const row=await db.prepare("UPDATE jonaxi_mail_read_v1 SET state='claimed',claim_hash=?,claim_until=MIN(expires,?) WHERE request_id=? AND state='requested' AND expires>? RETURNING request_id,payload,claim_until").bind(claimHash,now+120000,x.requestId,now).first();
   if(!row)return reply({job:null});
   const [folder,epoch,id,offset]=JSON.parse(row.payload);
   const plan={folder,epoch,id,offset,requestId:row.request_id};
   // Revalidate after atomic reservation, never emit stale identity or a second claim.
   if(!validRequest(plan)||typeof readFolder!=='function'||!await exact(readFolder,env,plan,clock)||clock()>=row.claim_until){await db.prepare("UPDATE jonaxi_mail_read_v1 SET state='failed' WHERE request_id=? AND state='claimed' AND claim_hash=?").bind(row.request_id,claimHash).run();return reply({job:null});}
   return reply({job:{...plan,claimToken,claimUntil:row.claim_until}});
  }
  if(!plain(x,['requestId','claimToken','state'])||typeof x.requestId!=='string'||!UUID.test(x.requestId)||typeof x.claimToken!=='string'||!HEX.test(x.claimToken)||!['confirmed','failed','uncertain'].includes(x.state))return reply({error:'Reçu invalide'},400);
  const claimHash=await hash(x.claimToken);
  const done=await db.prepare("UPDATE jonaxi_mail_read_v1 SET state=? WHERE request_id=? AND state='claimed' AND claim_hash=? AND claim_until>? RETURNING request_id").bind(x.state,x.requestId,claimHash,now).first();
  if(done)return reply({requestId:x.requestId,state:x.state});
  const old=await get(x.requestId);
  return old&&old.state===x.state&&eq(old.claim_hash,claimHash)?reply({requestId:x.requestId,state:x.state}):reply({error:'Reçu non concordant ou délai expiré'},409);
 }catch{return reply({error:'Relais indisponible, état à vérifier'},503);}
}
