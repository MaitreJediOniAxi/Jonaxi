import {draftFromCard} from "./action-drafts.js";
const PROD="https://jonaxi-api.damiendethoor.workers.dev";
const ACTIONS="433c3da5-045b-8141-9889-cc9b4aa87084";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, HEX=/^[0-9a-f]{64}$/;
const OPAQUE=/^[a-zA-Z0-9_-]{18,500}$/;
const TB="CREATE TABLE IF NOT EXISTS jonaxi_mail_relay_v1 (id TEXT PRIMARY KEY, source_hash TEXT UNIQUE NOT NULL, private_plan TEXT, state TEXT NOT NULL, queued_at INTEGER NOT NULL)";
const ENROLL_TABLE="CREATE TABLE IF NOT EXISTS jonaxi_mail_enrollment_v1 (action_id TEXT PRIMARY KEY, revision TEXT NOT NULL, card_hash TEXT NOT NULL, active_until INTEGER NOT NULL)";
const enc=new TextEncoder();
const hashBytes=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
const hash=s=>hashBytes(enc.encode(s));
const LIMIT=1024*1024;
const MAX_REQUEST=4*Math.ceil(LIMIT/3)+12000;
const fileRules={
  "application/pdf":{ext:/\.pdf$/i,valid:b=>b[0]===37&&b[1]===80&&b[2]===68&&b[3]===70&&b[4]===45},
  "image/jpeg":{ext:/\.jpe?g$/i,valid:b=>b[0]===255&&b[1]===216&&b[2]===255},
  "image/png":{ext:/\.png$/i,valid:b=>[137,80,78,71,13,10,26,10].every((v,i)=>b[i]===v)}
};
export async function checkAttachment(f){
  if(!f||Object.keys(f).sort().join(",")!=="base64,mime,name,sha"||typeof f.name!=="string"||f.name.length<2||f.name.length>120||f.name!==f.name.trim()||/[\\/\u0000-\u001f\u007f]/.test(f.name)||f.name.startsWith("."))return null;
  const rule=Object.hasOwn(fileRules,f.mime)?fileRules[f.mime]:null;
  if(!rule||!rule.ext.test(f.name)||!HEX.test(f.sha||"")||typeof f.base64!=="string"||f.base64.length>4*Math.ceil(LIMIT/3)||!/^[a-zA-Z0-9+/]+={0,2}$/.test(f.base64))return null;
  try{const b=Uint8Array.from(atob(f.base64),c=>c.charCodeAt(0));if(!b.length||b.length>LIMIT||!rule.valid(b)||!timedEqual(await hashBytes(b),f.sha))return null;return {name:f.name,mime:f.mime,base64:f.base64,sha:f.sha,bytes:b.length};}catch{return null;}
}
function timedEqual(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
export function relayReady(env){return env.JONAXI_ENABLE_PROD_RELAY==="true"&&env.JONAXI_TEST_MODE!=="true"&&HEX.test(env.JONAXI_RELAY_AGENT_SHA256||"")&&!!env.NOTION_TOKEN&&!!env.AUTH_DB;}
export async function relayScopeAllows(actionKey,env){
  const primary=env.JONAXI_RELAY_CANARY_KEY_SHA256;
  const more=env.JONAXI_RELAY_EXTRA_DRAFTS_SHA256;
  if(primary!==undefined&&!HEX.test(primary))return false;
  if(more!==undefined&&(typeof more!=="string"||more.length>649||!more.split(",").every(x=>HEX.test(x))))return false;
  const allowed=[primary,...(more?more.split(","):[])].filter(Boolean);
  if(!allowed.length||typeof actionKey!=="string")return false;
  const key=await hash(actionKey);
  return allowed.some(x=>timedEqual(key,x));
}
const labelOk=s=>typeof s==="string"&&s===s.trim()&&s.length>0&&s.length<=150&&!/[\r\n]/.test(s)&&!s.includes(" | ");
export function relayPlan(parts){
  const one=k=>{const x=parts.filter(s=>s.startsWith(k));return x.length===1?x[0].slice(k.length):null;};
  const source=one("Original iCloud : "),mailId=one("Message-ID original : "),dest=one("Dossier iCloud : "),folder=one("Dossier affiché : ");
  if(!OPAQUE.test(source||"")||!OPAQUE.test(dest||"")||!labelOk(folder)||!/^<[^<>\s]{1,250}>$/.test(mailId||""))return null;
  let c=[];const raw=one("Classements possibles : ");if(raw){try{c=JSON.parse(raw);}catch{return null;}}
  if(!Array.isArray(c)||c.length>8||c.some(x=>!OPAQUE.test(x?.id||"")||!labelOk(x?.label)))return null;
  const options=[{id:dest,label:folder}];for(const x of c)if(!options.some(y=>y.id===x.id||y.label===x.label))options.push({id:x.id,label:x.label});
  const requirements=parts.filter(s=>s.startsWith("Pièce obligatoire : "));
  if(requirements.length>1||requirements.length===1&&requirements[0]!=="Pièce obligatoire : photo")return null;
  return {source,mailId,options,requiresPhoto:requirements.length===1};
}
export function attachmentSatisfiesPlan(plan,attachment){
  return !plan.requiresPhoto||!!attachment&&["image/jpeg","image/png"].includes(attachment.mime);
}
async function readRelayCard(id,env){
  const headers={Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"};
  const r=await fetch("https://api.notion.com/v1/blocks/"+id,{headers});
  if(!r.ok)return null;
  const b=await r.json();if(b.type!=="paragraph"||b.parent?.page_id!==ACTIONS||b.archived||b.in_trash)return null;
  const card=(b.paragraph?.rich_text||[]).map(t=>t.plain_text||"").join(""),parts=card.split(" | ");
  if(!["À valider","Approuvé"].includes(parts[3]))return null;
  const plan=relayPlan(parts),draft=plan?await draftFromCard(parts,headers):null;
  if(!draft||draft.to.length!==1)return null;

  if(parts[3]==="Approuvé"&&!parts.includes("Révision de brouillon relue : "+draft.revision))return null;
  return {card,plan,draft};
}
async function load(id,env){
  const item=await readRelayCard(id,env);
  if(!item)return null;
  if(await relayScopeAllows(item.draft.actionKey,env))return item;
  if(env.JONAXI_RELAY_ENROLLMENT!=="true")return null;
  const db=env.AUTH_DB;
  await db.prepare(ENROLL_TABLE).run();
  const ticket=await db.prepare("SELECT revision,card_hash,active_until FROM jonaxi_mail_enrollment_v1 WHERE action_id=?").bind(id).first();
  return ticket&&ticket.active_until>Date.now()&&ticket.revision===item.draft.revision&&ticket.card_hash===await hash(item.card)?item:null;
}
async function requestJson(r,max=8000){
  if(Number(r.headers.get("Content-Length")||0)>max||!r.body)return null;
  const reader=r.body.getReader(),dec=new TextDecoder();let text="",n=0;
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();return null;}text+=dec.decode(value,{stream:true});}text+=dec.decode();const x=JSON.parse(text);return x&&typeof x==="object"&&!Array.isArray(x)?x:null;}catch{return null;}
}
export async function lockDraftRevision(env,parts,id,revision){
  const plan=relayPlan(parts);if(!relayReady(env)||!plan)return async()=>{};
  const db=env.AUTH_DB;await db.prepare(TB).run();
  const token=await hash(id+"|edit|"+revision+"|"+crypto.randomUUID());const sourceHash=await hash(plan.mailId.toLowerCase()),now=Date.now();
  await db.prepare("DELETE FROM jonaxi_mail_relay_v1 WHERE state='editing' AND queued_at < ?").bind(now-1200000).run();
  const lock=await db.prepare("INSERT INTO jonaxi_mail_relay_v1 (id,source_hash,state,queued_at) VALUES (?,?,'editing',?) ON CONFLICT DO NOTHING RETURNING id").bind(token,sourceHash,now).first();
  return lock?async()=>{await db.prepare("DELETE FROM jonaxi_mail_relay_v1 WHERE id=? AND state='editing'").bind(token).run();}:null;
}
// A review closure is metadata only. Never cancel, claim or finalize a mail job.
export async function lockDraftClosure(env,parts,id,revision){
 const db=env.AUTH_DB;
 if(!db?.prepare||!UUID.test(id)||!HEX.test(revision))return null;
 const plan=relayPlan(parts);
 const hasPlanFields=parts.some(v=>/^(Original iCloud|Message-ID original|Dossier iCloud|Dossier affiché|Classements possibles|Pièce obligatoire) : /.test(v));
 if((hasPlanFields&&!plan)||(plan&&!relayReady(env)))return null;
 await db.prepare(TB).run();
 // Lock the source exactly as for revision edits; the unique source_hash also excludes terminal jobs.
 const release=plan?await lockDraftRevision(env,parts,id,revision):async()=>{};
 if(!release)return null;
 try{
  // Uncertain jobs deliberately erase private_plan; without an attributable source we fail closed.
  const possible=await db.prepare("SELECT id FROM jonaxi_mail_relay_v1 WHERE state='uncertain' OR (state IN ('queued','claimed') AND json_extract(private_plan,'$.action')=?) OR (id=? AND state IN ('queued','claimed','uncertain','sent-unfiled','verified')) LIMIT 1").bind(id,await hash(id+"|"+revision)).first();
  if(possible){await release();return null;}
  return release;
 }catch(e){await release();throw e;}
}
async function agentAuth(r,env){const s=(r.headers.get("Authorization")||"").replace(/^Bearer /,"");return HEX.test(s)&&timedEqual(await hash(s),env.JONAXI_RELAY_AGENT_SHA256);}
const safePhases=["verified","sent-unfiled","uncertain","rejected","stale"];
const BATCH_TABLE="CREATE TABLE IF NOT EXISTS jonaxi_mail_batches_v1 (id TEXT PRIMARY KEY, jobs TEXT NOT NULL, queued_at INTEGER NOT NULL)";
const BATCH_MIN=2,BATCH_MAX=5;
export const batchMailReady=env=>relayReady(env)&&env.JONAXI_ENABLE_PROD_BATCH==='true'&&typeof env.AUTH_DB?.batch==='function';
const exactConfirmation=input=>input&&["destination,expected,id,intent,revision","attachment,destination,expected,id,intent,revision"].includes(Object.keys(input).sort().join(","))&&input.intent==='send-and-file-read'&&UUID.test(input.id||'')&&HEX.test(input.revision||'')&&OPAQUE.test(input.destination||'')&&typeof input.expected==='string'&&input.expected.length<=2000;
async function qualifyBatch(input,env){
 if(!Array.isArray(input)||input.length<BATCH_MIN||input.length>BATCH_MAX||!input.every(exactConfirmation)||new Set(input.map(x=>x.id.toLowerCase())).size!==input.length)return {error:'Choisis de deux à cinq brouillons distincts, exactement relus.',status:400};
 const rows=[];const sources=new Set();
 for(const row of input){
  const verified=await load(row.id,env),chosen=verified?.plan.options.find(x=>x.id===row.destination);
  if(!verified||!chosen||verified.card!==row.expected||verified.draft.revision!==row.revision)return {error:'Une fiche a changé ou n’est plus disponible. Aucun envoi groupé enregistré.',status:409};
  const attachment=row.attachment===undefined?null:await checkAttachment(row.attachment);
  if(row.attachment!==undefined&&!attachment||!attachmentSatisfiesPlan(verified.plan,attachment))return {error:'Pièce invalide, manquante ou modifiée. Aucun envoi groupé enregistré.',status:400};
  const id=await hash(row.id+'|'+row.revision),sourceHash=await hash(verified.plan.mailId.toLowerCase());
  if(sources.has(sourceHash))return {error:'Plusieurs brouillons concernent le même mail original. Aucun envoi groupé enregistré.',status:409};sources.add(sourceHash);
  const plan={action:row.id,revision:row.revision,cardHash:await hash(verified.card),destination:chosen.id,label:chosen.label,attachment};
  rows.push({id,sourceHash,plan,presentation:{id:row.id,to:verified.draft.to,subject:verified.draft.subject,body:verified.draft.body,destination:chosen.label,attachment:attachment?{name:attachment.name,mime:attachment.mime,bytes:attachment.bytes,sha:attachment.sha}:null,markRead:true}});
 }
 const key=await hash(JSON.stringify(rows.map(r=>[r.id,r.sourceHash,r.plan.cardHash,r.plan.destination,r.plan.label,r.plan.attachment?.sha??null,r.plan.attachment?.name??null,r.plan.attachment?.mime??null])));
 return {id:key,rows};
}
async function batchStatus(db,row){
 if(!row)return null;let jobs;try{jobs=JSON.parse(row.jobs);}catch{return null;}
 if(!Array.isArray(jobs)||jobs.length<BATCH_MIN||jobs.length>BATCH_MAX||!jobs.every(x=>typeof x==='string'&&HEX.test(x)))return null;
 const states=[];for(const id of jobs){const r=await db.prepare('SELECT state FROM jonaxi_mail_relay_v1 WHERE id=?').bind(id).first();if(!r?.state)return null;states.push({job:id,state:r.state});}
 return states;
}
async function batchRoute(r,env,reply,session){
 const u=new URL(r.url),op=u.pathname.split('/').at(-1);
 if(u.origin!==PROD||!batchMailReady(env))return reply({error:'Envoi groupé non activé.'},404);
 if(!session)return reply({error:'Session non autorisée.'},401);
 const status=op==='batch-status';
 if(status?r.method!=='GET':r.method!=='POST'||r.headers.get('Origin')!==PROD||!r.headers.get('Content-Type')?.startsWith('application/json'))return reply({error:'Requête interdite.'},403);
 if(!['batch-preview','batch-confirm','batch-status'].includes(op))return reply({error:'Route introuvable.'},404);
 try{
  const db=env.AUTH_DB;await db.prepare(TB).run();await db.prepare(BATCH_TABLE).run();
  const get=id=>db.prepare('SELECT jobs FROM jonaxi_mail_batches_v1 WHERE id=?').bind(id).first();
  if(status){const id=u.searchParams.get('id');if(!HEX.test(id||''))return reply({error:'Identifiant invalide.'},400);const states=await batchStatus(db,await get(id));return states?reply({batch:id,jobs:states}):reply({error:'Lot introuvable ou incomplet.'},404);}
  if(u.search)return reply({error:'Requête invalide.'},400);
  const input=await requestJson(r,BATCH_MAX*MAX_REQUEST+4096),preview=op==='batch-preview';
  if(!input||Object.keys(input).sort().join(',')!==(preview?'items':'batch,intent,items')||!preview&&(input.intent!=='confirm-exact-batch'||!HEX.test(input.batch||'')))return reply({error:'Confirmation précise du lot requise.'},400);
  const q=await qualifyBatch(input.items,env);if(q.error)return reply({error:q.error},q.status);
  if(!preview&&q.id!==input.batch)return reply({error:'Le lot présenté a changé. Aucun envoi enregistré.'},409);
  const saved=await get(q.id);if(saved){const jobs=await batchStatus(db,saved);return jobs?reply({batch:q.id,jobs,alreadyRecorded:true}):reply({error:'Lot déjà enregistré, état à vérifier avant toute relance.'},409);}
  // Refuse the whole group if even one source is reserved independently.
  for(const row of q.rows){const prior=await db.prepare('SELECT id FROM jonaxi_mail_relay_v1 WHERE source_hash=?').bind(row.sourceHash).first();if(prior)return reply({error:'Au moins un mail est déjà en cours ou traité. Aucun nouveau lot.'},409);}
  if(preview)return reply({batch:q.id,items:q.rows.map(x=>x.presentation),sent:false});
  const now=Date.now();
  const statements=q.rows.map(x=>db.prepare('INSERT INTO jonaxi_mail_relay_v1 (id,source_hash,private_plan,state,queued_at) VALUES (?,?,?,?,?)').bind(x.id,x.sourceHash,JSON.stringify(x.plan),'queued',now));
  statements.push(db.prepare('INSERT INTO jonaxi_mail_batches_v1 (id,jobs,queued_at) VALUES (?,?,?)').bind(q.id,JSON.stringify(q.rows.map(x=>x.id)),now));
  try{const result=await db.batch(statements);if(!Array.isArray(result)||result.length!==statements.length||result.some(x=>x.success!==true))throw Error('batch');}
  catch{const again=await batchStatus(db,await get(q.id));return again?reply({batch:q.id,jobs:again,alreadyRecorded:true}):reply({error:'Lot non confirmé. Ne relance pas avant vérification ; aucune exécution partielle n’est autorisée.'},409);}
  const jobs=await batchStatus(db,await get(q.id));return jobs?reply({batch:q.id,jobs,confirmed:true,sent:false}):reply({error:'Lot enregistré mais résultat non confirmé. Ne pas renvoyer.'},502);
 }catch{return reply({error:'Relais indisponible. Aucun renvoi automatique.'},503);}
}
export async function prodRelayRoute(r,env,reply,session){
  const u=new URL(r.url),op=u.pathname.split("/").at(-1);
  if(op.startsWith("batch-"))return batchRoute(r,env,reply,session);
  if(u.origin!==PROD||!relayReady(env))return reply({error:"Relais iCloud non activé."},404);
  const agent=["claim","finish","enroll"].includes(op);
  if(agent?!(await agentAuth(r,env)):!session)return reply({error:"Accès non autorisé"},401);
  if((["plan","status"].includes(op)&&r.method!=="GET")||(["confirm","claim","finish","enroll"].includes(op)&&r.method!=="POST"))return reply({error:"Méthode interdite"},405);
  if(op==="confirm"&&(r.headers.get("Origin")!==PROD||!r.headers.get("Content-Type")?.startsWith("application/json")))return reply({error:"Confirmation interdite"},403);
  const get=u.searchParams.get("id"),input=["confirm","finish","enroll"].includes(op)?await requestJson(r,op==="confirm"?MAX_REQUEST:8000):null;
  try{
    const db=env.AUTH_DB;const now=Date.now();
    if(op==="enroll"){
      if(env.JONAXI_RELAY_ENROLLMENT!=="true")return reply({error:"Préparation non activée."},404);
      if(!input||Object.keys(input).sort().join(",")!=="actionKey,expectedHash,id,revision"||!UUID.test(input.id||"")||
          !/^ACT-DRAFT-[A-Z0-9-]{1,90}$/.test(input.actionKey||"")||!HEX.test(input.expectedHash||"")||!HEX.test(input.revision||""))
        return reply({error:"Brouillon exact requis."},400);
      const item=await readRelayCard(input.id,env);
      if(!item||item.draft.actionKey!==input.actionKey||item.draft.revision!==input.revision||!timedEqual(await hash(item.card),input.expectedHash))
        return reply({error:"Brouillon modifié ou indisponible."},409);
      const expiry=now+7*24*60*60*1000;
      await db.prepare(ENROLL_TABLE).run();
      await db.prepare("INSERT INTO jonaxi_mail_enrollment_v1 (action_id,revision,card_hash,active_until) VALUES (?,?,?,?) ON CONFLICT(action_id) DO UPDATE SET revision=excluded.revision,card_hash=excluded.card_hash,active_until=excluded.active_until")
        .bind(input.id,input.revision,input.expectedHash,expiry).run();
      const confirmation=await db.prepare("SELECT revision,card_hash,active_until FROM jonaxi_mail_enrollment_v1 WHERE action_id=?").bind(input.id).first();
      if(!confirmation||confirmation.revision!==input.revision||confirmation.card_hash!==input.expectedHash||confirmation.active_until!==expiry)
        return reply({error:"Inscription non confirmée."},502);
      return reply({enrolled:true});
    }
    await db.prepare(TB).run();
    const stale=now-20*60*1000;
    await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state='uncertain',private_plan=NULL WHERE state='claimed' AND queued_at < ?").bind(now-3600000).run();
    await db.prepare("DELETE FROM jonaxi_mail_relay_v1 WHERE state='editing' AND queued_at < ?").bind(stale).run();
    await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state='stale', private_plan=NULL WHERE state='queued' AND queued_at < ?").bind(env.JONAXI_RELAY_ENROLLMENT==='true'?now-45*60*1000:stale).run();
    const state=async id=>await db.prepare("SELECT state FROM jonaxi_mail_relay_v1 WHERE id=?").bind(id).first();
    if(op==="status"){if(!HEX.test(get||""))return reply({error:"Identifiant invalide"},400);return reply({state:(await state(get))?.state||"ready"});}
    if(op==="plan"){
      if(!UUID.test(get||""))return reply({error:"Identifiant invalide"},400);
      const data=await load(get,env);if(!data)return reply({available:false});
      const job=await hash(get+"|"+data.draft.revision), saved=await state(job);
      return reply({available:true,options:data.plan.options,requiresPhoto:data.plan.requiresPhoto,markRead:true,...(saved?{job,state:saved.state}:{})});
    }
    if(op==="confirm"){
      if(!input||!["destination,expected,id,intent,revision","attachment,destination,expected,id,intent,revision"].includes(Object.keys(input).sort().join(","))||input.intent!=="send-and-file-read"||!UUID.test(input.id||"")||!HEX.test(input.revision||"")||!OPAQUE.test(input.destination||""))return reply({error:"Confirmation précise requise"},400);
      const verified=await load(input.id,env);
      const chosen=verified?.plan.options.find(x=>x.id===input.destination);
      if(!verified||!chosen||verified.card!==input.expected||verified.draft.revision!==input.revision)return reply({error:"La fiche a changé. Rouvre-la avant de confirmer."},409);
      const attachment=input.attachment===undefined?null:await checkAttachment(input.attachment);
      if(input.attachment!==undefined&&!attachment)return reply({error:"Pièce invalide, modifiée ou trop volumineuse (1 Mo maximum)."},400);
      if(!attachmentSatisfiesPlan(verified.plan,attachment))return reply({error:"Ajoute la photo JPEG ou PNG avant de confirmer l’envoi."},400);
      const id=await hash(input.id+"|"+input.revision), sourceHash=await hash(verified.plan.mailId.toLowerCase());
      const plan={action:input.id,revision:input.revision,cardHash:await hash(verified.card),destination:chosen.id,label:chosen.label,attachment};
      await db.prepare("INSERT INTO jonaxi_mail_relay_v1 (id,source_hash,private_plan,state,queued_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING").bind(id,sourceHash,JSON.stringify(plan),"queued",now).run();
      const saved=await state(id);if(!saved)return reply({error:"Un envoi a déjà été approuvé pour ce mail source."},409);
      return reply({job:id,state:saved.state});
    }
    if(op==="claim"){
      const filter=u.searchParams.get("action");
      if(filter!==null&&!UUID.test(filter)||env.JONAXI_RELAY_ENROLLMENT==="true"&&!filter)
        return reply({error:"Identifiant d’action requis pour la prise en charge."},400);
      const row=filter?await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state='claimed' WHERE id=(SELECT id FROM jonaxi_mail_relay_v1 WHERE state='queued' AND json_extract(private_plan,'$.action')=? ORDER BY queued_at LIMIT 1) AND state='queued' RETURNING id, private_plan, queued_at").bind(filter).first():
        await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state='claimed' WHERE id=(SELECT id FROM jonaxi_mail_relay_v1 WHERE state='queued' ORDER BY queued_at LIMIT 1) AND state='queued' RETURNING id, private_plan, queued_at").first();
      if(!row)return reply({state:"empty"},409);
      const plan=JSON.parse(row.private_plan),data=await load(plan.action,env);
      if(!data||await hash(data.card)!==plan.cardHash||data.draft.revision!==plan.revision||!attachmentSatisfiesPlan(data.plan,plan.attachment)||!data.plan.options.some(x=>x.id===plan.destination&&x.label===plan.label)){
        await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state='stale', private_plan=NULL WHERE id=? AND state='claimed'").bind(row.id).run();
        return reply({state:"stale"},409);
      }
      return reply({job:row.id,state:"claimed",queuedAt:row.queued_at,draft:data.draft,source:data.plan.source,sourceMessageId:data.plan.mailId,destination:plan.destination,label:plan.label,markRead:true,...(plan.attachment?{attachment:plan.attachment}:{})});
    }
    if(op==="finish"){
      if(!input||Object.keys(input).length!==2||!HEX.test(input.job||"")||!safePhases.includes(input.state))return reply({error:"Résultat invalide"},400);
      const row=await db.prepare("UPDATE jonaxi_mail_relay_v1 SET state=?, private_plan=NULL WHERE id=? AND state='claimed' RETURNING state").bind(input.state,input.job).first();
      return row?reply(row):reply({error:"Essai déjà finalisé ou introuvable"},409);
    }
    return reply({error:"Route introuvable"},404);
  }catch{return reply({error:"Relais indisponible ; ne pas relancer un envoi incertain."},503);}
}
