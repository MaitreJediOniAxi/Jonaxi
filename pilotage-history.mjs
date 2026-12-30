import {DISPLAY_STATES} from './work-status.mjs';
// Server-only owner-scoped fallback. Only a complete, sanitized WorkPlan is
// stored, not raw records, counters, activity receipts, or authentication data.
const maxBytes=512*1024,ttl=24*3600000,scopeOk=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const names=new Set(['Axicron','Onicron','Hermicron','Chronocron','Orchicron','Technicron','Vigicron','Omnicron','Damien',null]);
const states=new Set(['À évaluer','En cours','À faire','À vérifier','À contrôler','En attente','Bloqué','En pause','Vérifié','Vérifiée','Clôturé','Clôturée','Terminé','En test','Planifiée','À valider']);
const title=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=240&&!/[\x00-\x1f\x7f]/.test(x);
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const waitReasons=new Set(['Décision du Maître','Retour d’un tiers','Usage réel','Routine','Historique','Dépendance','Preuve manquante','Vérification à qualifier','En pause','Motif à qualifier','Évaluation préalable','Test à qualifier']);
function statusShape(x,keys,live=false){
 if(exact(x,keys))return true; // previous snapshots remain readable, not promoted to live eligibility
 const extra=['displayStatus','workEligible',...(x.displayStatus==='En attente'?['waitReason']:[])];
 return exact(x,[...keys,...extra])&&DISPLAY_STATES.includes(x.displayStatus)&&(x.workEligible===false||live&&x.workEligible===true&&['À faire','À contrôler'].includes(x.displayStatus))&&(x.displayStatus!=='En attente'||waitReasons.has(x.waitReason));
}
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString()===x;
function validate(plan,now,live=false){
 if(!(exact(plan,['at','complete','projects'])||exact(plan,['at','complete','projects','readyFile'])&&exact(plan.readyFile,['confirmed','at'])&&(plan.readyFile.confirmed===false&&plan.readyFile.at===null||live&&plan.readyFile.confirmed===true&&iso(plan.readyFile.at)&&Date.parse(plan.readyFile.at)<=now&&now-Date.parse(plan.readyFile.at)<30*60000))||plan.complete!==true||!iso(plan.at)||Date.parse(plan.at)>now||now-Date.parse(plan.at)>ttl||!Array.isArray(plan.projects)||plan.projects.length>100)return null;
 let requests=0,steps=0;
 for(const p of plan.projects){
  if(!(exact(p,['title','requests'])||exact(p,['title','requests','scope'])&&['JONAXI','routines','other'].includes(p.scope))||!title(p.title)||!Array.isArray(p.requests)||(requests+=p.requests.length)>500)return null;
  for(const r of p.requests){
   if(!(statusShape(r,['title','status','priority','agent','steps'])||r.kind==='project-steps'&&statusShape(r,['title','status','priority','agent','steps','kind']))||!title(r.title)||!states.has(r.status)||!names.has(r.agent)||(r.priority!==null&&!/^P[1-4]$/.test(r.priority))||!Array.isArray(r.steps)||(steps+=r.steps.length)>3000)return null;
   for(const s of r.steps)if(!statusShape(s,['title','status','agent'],live&&plan.readyFile?.confirmed===true)||!title(s.title)||!states.has(s.status)||!names.has(s.agent))return null;
  }
 }
 return plan;
}
const CREATE="CREATE TABLE IF NOT EXISTS jonaxi_pilotage_snapshot (id INTEGER PRIMARY KEY CHECK(id=1),owner_scope TEXT NOT NULL CHECK(length(owner_scope)=64),at INTEGER NOT NULL,read_started_at INTEGER NOT NULL,revoked_at INTEGER NOT NULL,plan TEXT NOT NULL)";
const missing=error=>/no such table: (?:main\.)?jonaxi_pilotage_snapshot\b/i.test(error?.message??'');
// Initialize only on a verified owner write/tombstone and only when this
// exact dedicated table is absent. Reads never run DDL.
async function writeWithInit(env,write,initialize){
 try{return await write();}catch(error){
  if(!initialize||!missing(error))return false;
  try{await env.AUTH_DB.prepare(CREATE).run();return await write();}catch{return false;}
 }
}
const available=env=>scopeOk(env?.PILOTAGE_READ_KEY_SHA256)&&typeof env?.NOTION_TOKEN==='string'&&!!env.NOTION_TOKEN.trim()&&env.AUTH_DB&&env.JONAXI_TEST_MODE!=='true';
export async function savePilotageHistory(env,plan,now,readStartedAt){
 if(!available(env)||!validate(plan,now,true)||!Number.isSafeInteger(readStartedAt)||readStartedAt<0||readStartedAt>Date.parse(plan.at))return false;
 const copy=structuredClone(plan);if(copy.readyFile){copy.readyFile={confirmed:false,at:null};for(const p of copy.projects)for(const r of p.requests)for(const s of r.steps)if(Object.hasOwn(s,'workEligible'))s.workEligible=false;}
 const raw=JSON.stringify(copy);if(new TextEncoder().encode(raw).length>maxBytes)return false;
 return writeWithInit(env,async()=>{const result=await env.AUTH_DB.prepare('INSERT INTO jonaxi_pilotage_snapshot(id,owner_scope,at,read_started_at,revoked_at,plan) VALUES(1,?,?,?,0,?) ON CONFLICT(id) DO UPDATE SET owner_scope=excluded.owner_scope,at=excluded.at,read_started_at=excluded.read_started_at,revoked_at=CASE WHEN jonaxi_pilotage_snapshot.owner_scope=excluded.owner_scope THEN jonaxi_pilotage_snapshot.revoked_at ELSE 0 END,plan=excluded.plan WHERE jonaxi_pilotage_snapshot.owner_scope<>excluded.owner_scope OR (jonaxi_pilotage_snapshot.revoked_at<excluded.read_started_at AND jonaxi_pilotage_snapshot.at<=excluded.at)').bind(env.PILOTAGE_READ_KEY_SHA256,Date.parse(plan.at),readStartedAt,raw).run();return Number(result?.meta?.changes??result?.changes)===0?'fenced':true;},true);
}
export async function readPilotageHistory(env,now){
 if(!available(env))return null;
 try{const row=await env.AUTH_DB.prepare('SELECT at,plan FROM jonaxi_pilotage_snapshot WHERE id=1 AND owner_scope=? AND at>=? AND at<=?').bind(env.PILOTAGE_READ_KEY_SHA256,now-ttl,now).first();
 if(!row||!Number.isSafeInteger(row.at)||typeof row.plan!=='string'||new TextEncoder().encode(row.plan).length>maxBytes)return null;
 const plan=validate(JSON.parse(row.plan),now);return plan&&Date.parse(plan.at)===row.at?plan:null;
 }catch{return null;}
}
export async function clearPilotageHistory(env,now=Date.now(),initialize=false){
 if(!scopeOk(env?.PILOTAGE_READ_KEY_SHA256)||!env.AUTH_DB)return;
 // Keep a dated empty tombstone so any older concurrent completion cannot re-seed this scope.
 return writeWithInit(env,async()=>{await env.AUTH_DB.prepare("INSERT INTO jonaxi_pilotage_snapshot(id,owner_scope,at,read_started_at,revoked_at,plan) VALUES(1,?,?,0,?,'') ON CONFLICT(id) DO UPDATE SET at=excluded.at,read_started_at=0,revoked_at=excluded.revoked_at,plan='' WHERE jonaxi_pilotage_snapshot.owner_scope=excluded.owner_scope AND jonaxi_pilotage_snapshot.revoked_at<=excluded.revoked_at AND jonaxi_pilotage_snapshot.read_started_at<=excluded.revoked_at").bind(env.PILOTAGE_READ_KEY_SHA256,now,now).run();return true;},initialize);
}
