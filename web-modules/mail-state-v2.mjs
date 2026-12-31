import {v1Frozen} from './mail-state-v2-freeze.mjs';
import {PATH,SQL_NOW_MS,engineNow,dir,directionOf,eventOf,eventMatches,grantMatches,hash,equal,keyOk,keys,opaque,uuid,validDirection,validEvidence,validGrant,validGrantFinish,validOwnerRequest,v2AgentCredentialAllowed} from './mail-state-v2-contract.mjs';
import {stateReady,stateTransportReady,stateTransportShape,stateWake} from './mail-state-v2-transport.mjs';
const PROD='https://jonaxi-api.damiendethoor.workers.dev';
const routes=new Set(['request','status','claim','finish'].map(x=>PATH+x));
export const mailStateV2Path=path=>routes.has(path);
export const modeFor=(e,d)=>d==='read'?e.JONAXI_MAIL_STATE_V2_READ_MODE:d==='unread'?e.JONAXI_MAIL_STATE_V2_UNREAD_MODE:null;
const modeEnabled=m=>m==='qualification'||m==='active';
const configured=e=>e.JONAXI_ENABLE_MAIL_STATE_V2==='true'&&e.JONAXI_ENABLE_MAIL_READ_RELAY==='false'&&e.JONAXI_TEST_MODE!=='true'&&!!e.AUTH_DB?.prepare&&!!e.MAIL_STATE_V2_DB?.prepare&&e.AUTH_DB!==e.MAIL_STATE_V2_DB&&stateTransportShape(e)&&keyOk(e.JONAXI_MAIL_STATE_V2_GRANT_KEY)&&opaque(e.JONAXI_MAIL_STATE_V2_OWNER_SCOPE)&&![e.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,e.JONAXI_MAIL_READ_BRIDGE_KEY,e.JONAXI_PWA_BRIDGE_KEY].filter(Boolean).includes(e.JONAXI_MAIL_STATE_V2_GRANT_KEY);
const authorized=(e,d)=>configured(e)&&dir(d)&&modeEnabled(modeFor(e,d))&&(d!=='unread'||e.JONAXI_MAIL_STATE_V2_UNREAD_AUTHORIZED==='true');
const anyAuthorized=e=>authorized(e,'read')||authorized(e,'unread');
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const stateOf=s=>s==='claimed'?'requested':s;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const directionData=d=>({version:2,direction:d,expectedRead:d==='unread',desiredRead:d==='read'});
const eventRow=r=>({...directionData(r.direction),requestId:r.request_id,expires:r.expires});
const publicRow=r=>({...directionData(r.direction),requestId:r.request_id,state:stateOf(r.state)});
const getRow=(db,id)=>db.prepare('SELECT * FROM jonaxi_mail_state_v2 WHERE request_id=?').bind(id).first();
const exactRow=(r,x)=>!!r&&r.direction===x.direction&&r.expected_read===Number(x.expectedRead)&&r.desired_read===Number(x.desiredRead)&&eventMatches(eventRow(r),x);
async function readJson(r){
 if(!r.body||Number(r.headers.get('Content-Length')||0)>4096||r.headers.get('Content-Type')?.split(';')[0]!=='application/json')return null;
 const rd=r.body.getReader(),dec=new TextDecoder('utf-8',{fatal:true});let s='',n=0;
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.byteLength;if(n>4096){await rd.cancel();return null;}s+=dec.decode(value,{stream:true});}s+=dec.decode();return JSON.parse(s);}catch{return null;}
}
async function exact(readFolder,e,x,clock){
 try{const p=await readFolder(e,{folder:x.folder,epoch:x.epoch,offset:x.offset});if(!p||p.stale!==false||p.epoch!==x.epoch||p.folder?.id!==x.folder||p.offset!==x.offset||!Array.isArray(p.items))return false;
 const at=Date.parse(p.at),now=clock();if(!Number.isFinite(at)||at>now||now-at>=1800000)return false;
 const match=p.items.filter(m=>m?.id===x.id);return match.length===1&&typeof match[0].unread==='boolean'&&(!match[0].unread)===x.expectedRead;}catch{return false;}
}
const ownerGet=(u,r)=>r.method==='GET'&&r.headers.get('Sec-Fetch-Site')!=='cross-site'&&(!r.headers.has('Origin')||r.headers.get('Origin')===PROD)&&[...u.searchParams.keys()].join(',')==='requestId'&&uuid(u.searchParams.get('requestId'))&&!r.headers.has('Authorization');
const ownerPost=(u,r)=>r.method==='POST'&&!u.search&&r.headers.get('Origin')===PROD&&r.headers.get('Sec-Fetch-Site')!=='cross-site'&&!r.headers.has('Authorization');
async function agentAuth(r,e){
 const k=(r.headers.get('Authorization')||'').match(/^Bearer ([0-9a-f]{64})$/)?.[1];
 return !!k&&await v2AgentCredentialAllowed(e,k);
}
async function qualified(db,d){
 const mode=await db.prepare("SELECT direction,expected_read,desired_read,receipt FROM jonaxi_mail_state_v2 WHERE direction=? AND mode='qualification' AND state='confirmed'").bind(d).first();
 if(!mode||mode.direction!==d||mode.expected_read!==Number(d==='unread')||mode.desired_read!==Number(d==='read'))return false;
 try{return validEvidence(JSON.parse(mode.receipt),'confirmed',directionData(d));}catch{return false;}
}
async function eligible(e,d,{bridgeFetch=fetch,clock=()=>Date.now()}={}){
 if(!authorized(e,d)||!await stateTransportReady(e)||!await v1Frozen(e))return false;
 const db=e.MAIL_STATE_V2_DB,mode=modeFor(e,d);
 try{
  // Fail closed on missing preapplied V2 and V1 schemas, never create in a route.
  await db.prepare('SELECT request_id,target,epoch,payload,direction,expected_read,desired_read,mode,state,created,expires,claim_hash,claim_until,receipt FROM jonaxi_mail_state_v2 LIMIT 0').first();
  if(mode==='qualification'&&await db.prepare("SELECT request_id FROM jonaxi_mail_state_v2 WHERE direction=? AND mode='qualification' LIMIT 1").bind(d).first())return false;
  if(mode==='active'&&!await qualified(db,d))return false;
  return stateReady(e,directionData(d),{read:bridgeFetch,clock});
 }catch{return false;}
}
export async function mailStateV2Capabilities(e,opts){
 if(!anyAuthorized(e)||!await stateTransportReady(e))return null;
 const result={version:2,read:{enabled:false},unread:{enabled:false}};
 for(const d of ['read','unread'])if(await eligible(e,d,opts))result[d]={enabled:true,mode:modeFor(e,d)};
 return result;
}
const expire=async db=>{
 await db.prepare("UPDATE jonaxi_mail_state_v2 SET state='failed' WHERE state='requested' AND expires<="+SQL_NOW_MS).run();
 await db.prepare("UPDATE jonaxi_mail_state_v2 SET state='uncertain' WHERE state='claimed' AND (claim_until<="+SQL_NOW_MS+" OR expires<="+SQL_NOW_MS+")").run();
};
export async function mailStateV2Route(r,e,{owner=async()=>false,readFolder,clock=()=>Date.now(),bridgeFetch=fetch}={}){
 const u=new URL(r.url),path=u.pathname,name=path.slice(PATH.length);
 if(u.origin!==PROD||!mailStateV2Path(path)||!anyAuthorized(e)||!await stateTransportReady(e))return reply({error:'Relais état V2 indisponible'},404);
 try{
  const isAgent=name==='claim'||name==='finish';
  if(isAgent){if(r.method!=='POST'||u.search||r.headers.has('Origin')||!await agentAuth(r,e))return reply({error:'Accès agent V2 refusé'},403);}
  else {if(!await owner())return reply({error:'Session non autorisée'},401);if(name==='request'?!ownerPost(u,r):!ownerGet(u,r))return reply({error:'Requête interdite'},403);}
  if(!await v1Frozen(e))return reply({error:'Gel V1 non vérifié'},503);
  const db=e.MAIL_STATE_V2_DB;
  if(name==='status'){
   await expire(db);const row=await getRow(db,u.searchParams.get('requestId'));return row?reply(publicRow(row)):reply({error:'Demande inconnue'},404);
  }
  const x=await readJson(r);
  if(name==='request'){
   if(!validOwnerRequest(x)||!authorized(e,x.direction))return reply({error:'Demande V2 invalide ou non autorisée'},400);
   const admitted=await engineNow(db),expires=admitted+300000;await expire(db);
   const payload=JSON.stringify({...directionOf(x),folder:x.folder,epoch:x.epoch,id:x.id,offset:x.offset,requestId:x.requestId}),old=await getRow(db,x.requestId);
   if(old)return old.payload===payload?reply(publicRow(old)):reply({error:'Identifiant déjà utilisé'},409);
   if(typeof readFolder!=='function'||!await exact(readFolder,e,x,clock))return reply({error:'État source non conforme'},409);
   if(!await eligible(e,x.direction,{bridgeFetch,clock}))return reply({error:'Direction V2 non qualifiée ou relais non prêt'},503);
   if(!await exact(readFolder,e,x,clock))return reply({error:'État source non conforme'},409);
   if(!await v1Frozen(e))return reply({error:'Gel V1 non vérifié'},503);
   await expire(db);const target=await hash(JSON.stringify([x.folder,x.id])),mode=modeFor(e,x.direction);
   const inserted=await db.prepare("INSERT INTO jonaxi_mail_state_v2(request_id,target,epoch,payload,direction,expected_read,desired_read,mode,state,created,expires) SELECT ?,?,?,?,?,?,?,?,'requested',"+SQL_NOW_MS+",? WHERE "+SQL_NOW_MS+">=? AND "+SQL_NOW_MS+"<? AND NOT EXISTS(SELECT 1 FROM jonaxi_mail_state_v2 WHERE target=? AND state IN ('requested','claimed','uncertain')) ON CONFLICT DO NOTHING RETURNING request_id").bind(x.requestId,target,x.epoch,payload,x.direction,Number(x.expectedRead),Number(x.desiredRead),mode,expires,admitted,expires,target).first();
   if(!inserted){const raced=await getRow(db,x.requestId);return raced?.payload===payload?reply(publicRow(raced)):reply({error:'Demande déjà en cours ou résultat à vérifier'},409);}
   const event={...directionOf(x),requestId:x.requestId,expires};
   if(await engineNow(db)>=expires){await expire(db);return reply({error:'Délai de demande dépassé'},409);}
   const wakeAccepted=await v1Frozen(e)&&await stateWake(e,event,{read:bridgeFetch,clock});
   if(await engineNow(db)>=expires){await expire(db);const late=await getRow(db,x.requestId);return late?reply({...publicRow(late),wakeAccepted:false},202):reply({error:'Délai de demande dépassé'},409);}
   return reply({...directionOf(x),requestId:x.requestId,state:'requested',wakeAccepted},202);
  }
  if(name==='claim'){
   const admitted=await engineNow(db),checkAt=Number.isSafeInteger(x?.expires)&&x.expires<=admitted?x.expires-1:admitted;
   if(!validGrant(x,checkAt)||!authorized(e,x.direction)||!await grantMatches(e.JONAXI_MAIL_STATE_V2_GRANT_KEY,e.JONAXI_MAIL_STATE_V2_OWNER_SCOPE,x,checkAt))return reply({error:'Grant V2 invalide'},403);
   await expire(db);if(x.expires<=admitted)return reply({job:null});const old=await getRow(db,x.requestId);if(!exactRow(old,x)||old.state!=='requested')return reply({job:null});
   const token=random(),claimHash=await hash(token);
   if(!await v1Frozen(e))return reply({error:'Gel V1 non vérifié'},503);
   const row=await db.prepare("UPDATE jonaxi_mail_state_v2 SET state='claimed',claim_hash=?,claim_until=MIN(expires,"+SQL_NOW_MS+"+120000) WHERE request_id=? AND direction=? AND expected_read=? AND desired_read=? AND state='requested' AND expires=? AND expires>"+SQL_NOW_MS+" AND expires<="+SQL_NOW_MS+"+300000 RETURNING *").bind(claimHash,x.requestId,x.direction,Number(x.expectedRead),Number(x.desiredRead),x.expires).first();
   if(!row){await expire(db);return reply({job:null});}
   const plan=JSON.parse(row.payload);
   if(!validOwnerRequest(plan)||!eventMatches(eventOf({...plan,expires:row.expires}),x)||typeof readFolder!=='function'||!await exact(readFolder,e,plan,clock)){
    await db.prepare("UPDATE jonaxi_mail_state_v2 SET state='failed' WHERE request_id=? AND state='claimed' AND claim_hash=? AND claim_until>"+SQL_NOW_MS+" AND expires>"+SQL_NOW_MS).bind(row.request_id,claimHash).run();
    await expire(db);return reply({job:null});
   }
   if(!await v1Frozen(e)){await expire(db);return reply({job:null});}
   const live=await db.prepare("SELECT request_id FROM jonaxi_mail_state_v2 WHERE request_id=? AND state='claimed' AND claim_hash=? AND claim_until>"+SQL_NOW_MS+" AND expires>"+SQL_NOW_MS).bind(row.request_id,claimHash).first();
   if(!live){await expire(db);return reply({job:null});}
   return reply({job:{...plan,expires:row.expires,claimToken:token,claimUntil:row.claim_until}});
  }
  const admitted=await engineNow(db),checkAt=Number.isSafeInteger(x?.expires)&&x.expires<=admitted?x.expires-1:admitted;
  if(!validGrantFinish(x,checkAt)||!authorized(e,x.direction)||!await grantMatches(e.JONAXI_MAIL_STATE_V2_GRANT_KEY,e.JONAXI_MAIL_STATE_V2_OWNER_SCOPE,{...eventOf(x),grant:x.grant},checkAt))return reply({error:'Reçu V2 invalide'},403);
  await expire(db);const old=await getRow(db,x.requestId),claimHash=await hash(x.claimToken),receipt=JSON.stringify({beforeRead:x.evidence.beforeRead,afterRead:x.evidence.afterRead,mutationAttempted:x.evidence.mutationAttempted,affectedExact:x.evidence.affectedExact,targetVerified:x.evidence.targetVerified});
  if(!exactRow(old,x))return reply({error:'Reçu non concordant'},409);
  if(x.expires<=admitted)return old.state===x.state&&old.receipt===receipt&&equal(old.claim_hash,claimHash)?reply(publicRow(old)):reply({error:'Délai expiré'},409);
  const updated=await db.prepare("UPDATE jonaxi_mail_state_v2 SET state=?,receipt=? WHERE request_id=? AND direction=? AND expected_read=? AND desired_read=? AND state='claimed' AND claim_hash=? AND expires=? AND claim_until>"+SQL_NOW_MS+" AND expires>"+SQL_NOW_MS+" AND expires<="+SQL_NOW_MS+"+300000 RETURNING *").bind(x.state,receipt,x.requestId,x.direction,Number(x.expectedRead),Number(x.desiredRead),claimHash,x.expires).first();
  if(updated)return reply(publicRow(updated));
  // A concurrent identical valid finish may have won the CAS. Expire late
  // claims in engine time and re-read the exact persisted receipt, never old.
  await expire(db);const latest=await getRow(db,x.requestId);
  return exactRow(latest,x)&&latest.state===x.state&&latest.receipt===receipt&&equal(latest.claim_hash,claimHash)?reply(publicRow(latest)):reply({error:'Reçu non concordant ou délai expiré'},409);
 }catch{return reply({error:'Relais V2 indisponible, état à vérifier'},503);}
}
