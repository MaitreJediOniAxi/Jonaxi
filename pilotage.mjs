import {statusCounts,statusFields,READY_TTL} from './work-status.mjs';
import {savePilotageHistory,readPilotageHistory,clearPilotageHistory} from './pilotage-history.mjs';
import {projectObservedDurations} from './observed-durations.mjs';
import {pilotageSource,assignmentFields} from './projects.js';
import {workPlanProjection} from './work-plan.mjs';
import {signature,hashBody,secureEqual} from './bridge-shared.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
export const pilotagePath='/api/pilotage/live';
export const councilMissionsPath='/api/pilotage/conseil-missions';
const A='conseil-realtime-p0-jalon6',D='dialogue-demandes-durables',V='dashboard-pilotage-jonaxi',I='9745912a-6558-47ff-b8a2-ff7cb5f16161',M='807c0d80-f9ab-43d2-beaa-b29ad3736602';
const R=(request,step=null)=>['r',request,step],P=(project,step)=>['p',project,step],all=(id,steps)=>steps.map(s=>R(id,s));
/** Exact correspondence from the operating queue P1–P4. No private project titles or free text exposed. */
const GROUPS=[
 ['P1-01','P1','Conseil','Axi','Commande GitHub unique',[R(A,'COMMANDE-GITHUB-33-REELLE')]],
 ['P1-02','P1','Conseil','Axi','Identité réelle des agents',[R(A,'AGENTS')]],
 ['P1-03','P1','Conseil','Axi','Réconciliation des résidus',[R(A,'RECONCILIATION-RESIDUS')]],
 ['P1-04','P1','Conseil','Axi','Médias du Conseil et Échanges',all(A,['TROMBONE-PRIVE','PIECES-SQLITE','MICRO-DICTEE','ECHANGES-LECTURE-SEULE'])],
 ['P1-05','P1','Dialogue','Axi','Dialogue, preuve et continuité',[R(A,'REX-CONTINUITE-TON'),P(I,'PASSATION'),...all(D,['PRISE','RECETTE-PREUVE-PROD','SAISIES-ORIGINALES'])]],
 ['P2-01','P2','Historique & REX','Oni','Contrôle de la copie privée',[R(A,'IMPORT-REX-SELECTIF')]],
 ['P2-02','P2','Historique & REX','Axi','Index de recherche et REX',[R(A,'INDEX-RECHERCHE-ARCHIVE')]],
 ['P4-07','P2','Pilotage','Oni','Rapprochement des écarts',all('synchro-oni-pilotage',['ETAT','ECART'])],
 ['P3-01','P3','Multi-agents','Oni','Architecture documentée',[R(A,'P3-ARCHITECTURE-AGENTS')]],
 ['P3-02','P3','Multi-agents','Axi','Qualification architecture',[R(A,'P3-QUALIFICATION-ARCHITECTURE')]],
 ['P4-01','P4','Pilotage','Axi','Suivi par priorité et identité',[R('tableau-taches-agents','BESOIN'),...all('suivi-demandes-multicanal',['RECENSER','ONI','DIALOGUE']),...all('priorite-activite-echeance',['REGLES','COULEURS','COCKPIT-ACTIVITE','STATUTS-TRANSVERSES','HORLOGE-ACTUALISATION-TRAVAUX','ROUTINES-LIGNE-COMPACTE','RECETTE-IPHONE-TRAVAUX','RECETTE-IPHONE-ROUTINES'])]],
 ['P4-02','P4','Pilotage','Axi','Tableau des 18 domaines et 6 extensions',all(V,['INTERFACE-TEST','CONTRE-VERIFICATION','RACCORDEMENT','COUVERTURE','HISTORIQUE-PILOTE','ESTIMATION-AFFICHAGE','IOS-DIAGNOSTIC-RELEVE','ORDRE-REVUE','SESSION-LECTURE-UNIQUE','POIDS-PROPOSITION','POIDS-PAR-FICHE','ESTIMATION-ABSENTE','PREUVES-ROUTINES'])],
 ['P4-03','P4','Actions','Axi','Pièces et brouillons',[R('fichier-libre-brouillon','TOUS-BROUILLONS'),R('mail-consignes-et-suivi','PIECES-RECUES-ASSOCIATION')]],
 ['P4-04','P4','Actions','Axi','Envoi groupé avec confirmation',[...all('envoi-groupe-courriels',['UNITE','LOT']),P(M,'LOT')]],
 ['P4-05','P4','Actions','Axi','Captures sur une fiche Actions',all('captures-retours-actions',['SELECTEUR','ACCES-DIRECT','RATTACHEMENT','RETOUR-TEXTE'])],
 ['P4-06','P4','Dialogue','Axi','Recettes et reprise Dialogue',[R(D,'RECETTE-PREUVE-PROD'),P(I,'DIALOGUE-RECETTE'),R('version-utilisable-18-decembre','RECETTE-ASSEMBLAGE')]],
 ['P4-08','P4','Ergonomie','Axi','Cartes et portraits',[...all('cartes-ergonomie-commune',['AUDIT','EXEMPLE']),...all('portraits-attribution-conseil',['VISUELS','INTERFACE'])]],
 ['P4-09','P4','Veille','Oni','Études de veille et infrastructure',[...all('veille-reseaux-sociaux',['ACCES','CADRE']),R('hermes-vps-recette-jonaxi')]],
 ['P4-10','P4','Inventaire','Oni','Inventaire des projets',[R('suivi-demandes-multicanal','INVENTAIRE-PROJETS-PERSONNELS')]]
];
const actualAgent=a=>a==='Axicron'?'Axi':a==='Onicron'?'Oni':a==='Damien'?'Maître':null;
const completed=x=>['Vérifié','Vérifiée','Clôturée'].includes(x?.status)&&Boolean(x.proof||x.proofRef);
const active=(x,now)=>x?.status==='En cours'&&x.activity?.state==='active'&&x.owner===x.activity.owner&&typeof x.activity.until==='string'&&Number.isFinite(Date.parse(x.activity.until))&&new Date(Date.parse(x.activity.until)).toISOString()===x.activity.until&&Date.parse(x.activity.until)>now&&actualAgent(x.owner);
// Aggregate the same normalized registry used by Projets, not the fixed GROUPS below.
// Count leaf steps once per request; never add parent tasks, personal projects, or routine executions.
const ROUTINES_PROJECT='c2dd4d52-0b57-4d2a-9df5-baf3ef451d44';
const REGISTRY_AGENTS=['Axicron','Hermicron','Chronocron','Orchicron','Technicron','Vigicron','Omnicron','Onicron',null];
const REGISTRY_STATES=new Set(['À faire','En cours','En test','À vérifier','À contrôler','Vérifié','Bloqué','En attente','En pause','Terminé']);
function collectProjectRegistry(data){
 if(!data||data.partial||!Array.isArray(data.projects)||!Array.isArray(data.modules))return null;
 const requests=new Map(),routines=new Map();
 function add(target,list){
  if(!Array.isArray(list))return false;
  for(const d of list){
   if(!d||typeof d.id!=='string'||!d.id||!Array.isArray(d.steps)||target.has(d.id)||((target===requests?routines:requests).has(d.id)))return false;
   const steps=new Map();
   for(const s of d.steps){
    if(!s||typeof s.stepId!=='string'||!s.stepId||steps.has(s.stepId)||!REGISTRY_STATES.has(s.status))return false;
    steps.set(s.stepId,s);
   }
   target.set(d.id,{status:d.status,owner:d.owner,workCause:d.workCause,steps});
  }
  return true;
 }
 for(const m of data.modules)if(!add(requests,m.requests))return null;
 const routineProjects=data.projects.filter(p=>p?.id===ROUTINES_PROJECT);
 if(routineProjects.length!==1)return null;
 for(const p of data.projects){
  if(p.id===ROUTINES_PROJECT){if(!add(routines,p.requests))return null;}
  else if(p.category==='JONAXI'&&!add(requests,p.requests))return null;
 }
 return {requests,routines};
}
export function projectRegistryProjection(data){
 const registry=collectProjectRegistry(data);if(!registry)return null;
 const {requests,routines}=registry;
 const assigned=new Map(REGISTRY_AGENTS.map(agent=>[agent,{agent,remaining:0,paused:0}]));
 const remainingStepStatuses={review:0,blocked:0,paused:0,inProgress:0,other:0};
 let stepCount=0,verifiedSteps=0,routineStepCount=0;
 for(const {steps} of requests.values())for(const s of steps.values()){
  stepCount++;
  if(s.status==='Vérifié')verifiedSteps++;
  if(statusFields(s).displayStatus==='Terminé')continue;
  // Existing assignmentFields checks canonical agent, authorized reference, and owner.
  const agent=assignmentFields(s).assignedAgent??null;
  const row=assigned.get(agent)||assigned.get(null);row.remaining++;
  if(s.status==='En pause'){row.paused++;remainingStepStatuses.paused++;}
  else if(s.status==='À vérifier')remainingStepStatuses.review++;
  else if(s.status==='Bloqué')remainingStepStatuses.blocked++;
  else if(s.status==='En cours')remainingStepStatuses.inProgress++;
  else remainingStepStatuses.other++;
 }
 for(const {steps} of routines.values())routineStepCount+=steps.size;
 return {complete:true,requestCount:requests.size,stepCount,verifiedSteps,routineRequestCount:routines.size,routineStepCount,remainingByAgent:[...assigned.values()],remainingStepStatuses,requestStatusCounts:statusCounts([...requests.values()]),stepStatusCounts:statusCounts([...requests.values()].flatMap(r=>[...r.steps.values()])),routineRequestStatusCounts:statusCounts([...routines.values()]),routineStepStatusCounts:statusCounts([...routines.values()].flatMap(r=>[...r.steps.values()]))};
}
// Briefing needs the same registry, with request status explicitly distinct from leaf status.
// Completed-by-closure requests are not represented as a successful verification.
const BRIEFING_REQUEST_STATES=new Set(['À évaluer','Planifiée','En cours','En test','En attente','À valider','À vérifier','Vérifiée','Clôturée','Bloqué','En pause','Terminé']);
export function pilotageBriefingProjection(data,now=Date.now()){
 const registry=collectProjectRegistry(data),counts=projectRegistryProjection(data);
 if(!registry||!counts||!Number.isSafeInteger(now))return null;
 const parents=[...registry.requests.values()];
 if(parents.some(p=>!BRIEFING_REQUEST_STATES.has(p.status)))return null;
 const count=status=>parents.filter(p=>p.status===status).length;
 return {at:new Date(now).toISOString(),scope:'JONAXI',canonical:true,stale:false,
  total:counts.requestCount,verified:count('Vérifiée'),inTest:count('En test'),inProgress:count('En cours'),
  closed:count('Clôturée'),reviewParents:count('À vérifier'),blockedSteps:counts.remainingStepStatuses.blocked,
  stepCount:counts.stepCount,verifiedSteps:counts.verifiedSteps,remainingSteps:counts.stepCount-counts.stepStatusCounts.Terminé,requestStatusCounts:counts.requestStatusCounts,stepStatusCounts:counts.stepStatusCounts,routineRequestStatusCounts:counts.routineRequestStatusCounts,routineStepStatusCounts:counts.routineStepStatusCounts,
  routineRequestCount:counts.routineRequestCount,routineStepCount:counts.routineStepCount,blockers:[]};
}
export function pilotageProjection(data,now=Date.now()){
 if(!data||data.partial||!Array.isArray(data.projects)||!Array.isArray(data.modules)||!Number.isSafeInteger(now))throw Error('source-incomplète');
 const req=new Map(),proj=new Map();
 for(const p of data.projects){proj.set(p.id,p);for(const d of p.requests||[])req.set(d.id,d);}
 for(const m of data.modules)for(const d of m.requests||[])req.set(d.id,d);
 const tasks=[],blocks=[],activities=[],recentProofs=[],pendingDetails=[],seenActivity=new Set();
 for(const [id,priority,theme,agent,title,refs] of GROUPS){
  const records=refs.map(([kind,key,step])=>{const x=(kind==='p'?proj:req).get(key);return step?x?.steps?.find(y=>y.stepId===step):x;});
  const found=records.filter(Boolean),missing=refs.length-found.length,verified=found.filter(completed).length;
  const live=found.find(x=>active(x,now));
  const recent=found.filter(completed).map(x=>Date.parse(x.at)).filter(t=>Number.isFinite(t)&&t<=now).sort((a,b)=>b-a)[0];
  if(Number.isFinite(recent))recentProofs.push({id,recordedAt:new Date(recent).toISOString()});
  let status='planned';
  if(missing||found.some(x=>x.status==='Bloqué'))status='block';
  else if(verified===refs.length)status='done';
  else if(live)status='open';
  else if(found.some(x=>['En cours','En test','À vérifier','En attente','En pause','À valider','Vérifié','Vérifiée','Clôturée'].includes(x.status)))status='wait';
  const displayAgent=live?actualAgent(live.owner):agent;
  // The group can contain several agents: expose only whitelisted current assignments, separate from activity.
  const assignedAgents=[...new Set(found.filter(x=>!completed(x)).map(x=>assignmentFields(x).assignedAgent).filter(Boolean))].sort();

  tasks.push({id,priority,theme,agent:displayAgent,status,verified,required:refs.length,known:found.length,...(status==='open'?{until:live.activity.until}:{}),...(assignedAgents.length?{assignedAgents}:{})});
  if(status!=='done'){
   const pending=[];for(let i=0;i<records.length;i++){const record=records[i];if(completed(record))continue;
    const state=!record?'missing':record.status==='Bloqué'?'blocked':active(record,now)?'active':record.status==='À vérifier'?'review':record.status==='À valider'?'approval':record.status==='En test'?'test':record.status==='En pause'?'paused':['En attente','En cours'].includes(record.status)?'waiting':['Vérifié','Vérifiée','Clôturée'].includes(record.status)?'unproven':'planned';
    const assignment=assignmentFields(record);pending.push({index:i,state,agent:actualAgent(record?.owner)||agent,...(state==='active'?{until:record.activity.until}:{}),...(assignment.assignedAgent?{assignedAgent:assignment.assignedAgent}:{})});
   }pendingDetails.push({id,pending});
  }
  if(status==='block')blocks.push({title:id+' · '+title+(missing?' (références manquantes)':''),agent:displayAgent});
  if(status==='open'&&!seenActivity.has(id)){activities.push({agent:displayAgent,text:id+' · '+title});seenActivity.add(id);}
 }
 // Independent technical milestones are deliberately outside the unchanged 19-group score.
 const technicalMilestones=[];
 const extra=[['SOCLE-WEB-MODULES','Agenda et Résumé : services isolés'],['SOCLE-WEB-PAGES','Sept accès directs sécurisés'],['SOCLE-WEB-SERVEURS-SUITE','Messagerie et Veilles : services isolés'],['SOCLE-WEB-ENVELOPPE','Enveloppe web commune'],['SOCLE-WEB-VUES','Sept vues isolées'],['SOCLE-WEB-SERVICES-7','Sept services isolés'],['LATENCE-REELLE','Conseil : lecture accélérée']];
 const extraRequest=req.get(A);
 for(const [id,title] of extra){const step=extraRequest?.steps?.find(y=>y.stepId===id);if(!step)continue;
  const status=completed(step)?'done':active(step,now)?'open':step.status==='Bloqué'?'block':['À vérifier','En attente','En pause','À valider','En cours','En test'].includes(step.status)?'wait':'planned';
  const assignment=assignmentFields(step);technicalMilestones.push({id,status,agent:actualAgent(step.owner)||'Axi',...(status==='open'?{until:step.activity.until}:{}),...(assignment.assignedAgent?{assignedAgent:assignment.assignedAgent}:{})});
  if(status==='open')activities.push({agent:actualAgent(step.owner),text:title});
 }
 const priorityNotes={};for(const p of ['P1','P2','P3','P4']){const t=tasks.filter(x=>x.priority===p);priorityNotes[p]=t.filter(x=>x.status==='done').length+'/'+t.length+' groupes vérifiés dans Projets.';}
 return {schema:1,snapshot:new Date(now).toISOString(),source:'Projets JONAXI · file opérationnelle 19 groupes',synchronized:true,tasks,blocks,activities,priorityNotes,architecture:data.architecture??null,recentProofs:recentProofs.sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt)||a.id.localeCompare(b.id)).slice(0,5),technicalMilestones,pendingDetails,observedDurations:projectObservedDurations(data.observedDurationsRecord,now),remainingEstimate:null,projectRegistry:projectRegistryProjection(data)};
}
const encoder=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
const same=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
const res=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Vary':'Authorization'}});
let cached=null,generation=0,revokedKey=null,revokedThrough=0;
// Cache completed plain projections only. A request-bound fetch promise must
// never be awaited by another Worker request (including canceled requests).
async function readPilotageBundle(env,{load=pilotageSource,now=()=>Date.now(),ownerOptIn=false}={}){
 const key=env.PILOTAGE_READ_KEY_SHA256,time=now();
 if(env.JONAXI_TEST_MODE==='true'||!(/^[a-f0-9]{64}$/.test(key??'')))throw Error('source-indisponible');
 if(cached?.key===key&&time-cached.at>=0&&time-cached.at<20000&&(!cached.value.workPlan?.readyFile?.confirmed||time-Date.parse(cached.value.workPlan.readyFile.at)<READY_TTL))return cached.value;
 const revision=++generation;
 let data;try{data=await load(env);}catch(error){if(/^Notion HTTP (401|403|404)$/.test(error?.message??'')){revokedKey=key;revokedThrough=generation;if(cached?.key===key)cached=null;await clearPilotageHistory(env,now(),ownerOptIn);}throw error;}
 if(revokedKey===key&&revision<=revokedThrough)throw Error('source-auth-fenced');
 const at=now();
 let value;
 try{value={readStartedAt:time,site:pilotageProjection(data,at),briefing:pilotageBriefingProjection(data,at),workPlan:workPlanProjection(data,at)};}
 catch{throw Error('projection-invalid');}
 // A complete, successful projection from an older request must not replace
 // a newer completed read. An incomplete hierarchy is never cached as good.
 if(value.workPlan&&(!cached||cached.revision<revision))cached={key,at,value,revision};
 return value;
}
// Stable reason codes only, returned after the existing access gate.
// Never include upstream messages, URLs, credentials or response bodies.
function pilotageFailure(error){
 const status=/^Notion HTTP (\d{3})$/.exec(error?.message??'')?.[1];
 if(['401','403','404'].includes(status))return {access:true,phase:'source-access'};
 if(error?.message==='source-auth-fenced')return {access:true,fenced:true,phase:'source-access'};
 if(status==='429')return {phase:'source-rate-limit'};
 if(error?.name==='TimeoutError'||error?.name==='AbortError')return {phase:'source-deadline'};
 if(error?.message==='source-partielle'||error?.message==='Pagination Notion invalide')return {phase:'source-pagination'};
 if(error?.message==='projection-invalid'||error?.message==='Réponse Notion invalide')return {phase:'projection-invalid'};
 return {phase:'source-unavailable'};
}
export async function readPilotageBriefing(env,options){
 try{return (await readPilotageBundle(env,options)).briefing;}catch{return null;}
}
export async function pilotageRoute(request,env,{load=pilotageSource,now=()=>Date.now()}={}){
 const u=new URL(request.url),expected=env.PILOTAGE_READ_KEY_SHA256;
 if(env.JONAXI_TEST_MODE==='true'||u.origin!==origin||u.pathname!==pilotagePath||u.search||request.method!=='GET'||request.headers.has('Cookie')||!(/^[a-f0-9]{64}$/).test(expected??''))return res({error:'not-found'},404);
 const bearer=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization')??'')?.[1];
 if(!bearer||!same(hex(await crypto.subtle.digest('SHA-256',encoder.encode(bearer))),expected))return res({error:'not-found'},404);
 try{
  const bundle=await readPilotageBundle(env,{load,now,ownerOptIn:request.headers.get('X-Jonaxi-Workplan')==='1'});
  if(request.headers.get('X-Jonaxi-Workplan')==='1'&&bundle.workPlan){const saved=await savePilotageHistory(env,bundle.workPlan,now(),bundle.readStartedAt);if(saved==='fenced'){if(cached?.key===expected)cached=null;const history=await readPilotageHistory(env,now());if(history)return res({error:'lecture-incomplete',synchronized:false,phase:'source-unavailable',historicalWorkPlan:history},503);return res({error:'not-found'},404);}}
  if(request.headers.get('X-Jonaxi-Workplan')==='1'&&!bundle.workPlan){const history=await readPilotageHistory(env,now());if(history)return res({error:'lecture-incomplete',synchronized:false,phase:'projection-invalid',historicalWorkPlan:history},503);}
  return res(request.headers.get('X-Jonaxi-Workplan')==='1'?{...bundle.site,workPlan:bundle.workPlan,...(!bundle.workPlan?{workPlanStatus:'incomplete'}:{})}:bundle.site);
 }catch(error){const failure=pilotageFailure(error);if(failure.access){return res({error:'not-found'},404);}const opt=request.headers.get('X-Jonaxi-Workplan')==='1';const history=opt?await readPilotageHistory(env,now()):null;return res({error:'lecture-incomplete',synchronized:false,...(opt?{phase:failure.phase,...(history?{historicalWorkPlan:history}:{})}:{})},503);}
}

// Separate narrow read-only bridge for the owner-only Conseil Site. The existing per-Site HMAC key is
// required and the signed path cannot be replayed as any other bridge action. No tokens or CORS.
export async function councilMissionsRoute(request,env,{load=pilotageSource,now=()=>Date.now()}={}){
 const u=new URL(request.url),key=env.JONAXI_PWA_CONSEIL_KEY,stamp=request.headers.get('X-Jonaxi-Queue-Stamp'),nonce=request.headers.get('X-Jonaxi-Queue-Nonce'),mac=request.headers.get('X-Jonaxi-Queue-Mac');
 if(env.JONAXI_TEST_MODE==='true'||u.origin!==origin||u.pathname!==councilMissionsPath||u.search||request.method!=='GET'||request.headers.has('Cookie')||request.headers.has('Authorization')||!/^[a-f0-9]{64}$/.test(key??'')||!/^\d{13}$/.test(stamp??'')||Math.abs(now()-Number(stamp))>30000||!/^[a-f0-9]{32}$/.test(nonce??'')||!/^[a-f0-9]{64}$/.test(mac??''))return res({error:'not-found'},404);
 const expected=await signature(key,'GET',councilMissionsPath,stamp,nonce,'',await hashBody(new Uint8Array()));
 if(!secureEqual(mac,expected))return res({error:'not-found'},404);
 try{const plan=(await readPilotageBundle(env,{load,now})).workPlan;return plan?res(plan):res({error:'lecture-incomplete',complete:false},503);}catch{return res({error:'lecture-incomplete',complete:false},503);}
}

