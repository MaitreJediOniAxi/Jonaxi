import {statusFields,causeField,readReadyFile,qualifyReadyFile} from './work-status.mjs';
import {readObservedDurations} from './observed-durations.mjs';
import {architectureScope,routineRecords} from "./dashboard-scope-live.mjs";
const PROJECT_PAGE = "433c3da5-045b-81d4-987b-f6f24177101a";
const API = "https://api.notion.com/v1/blocks/" + PROJECT_PAGE + "/children";
const COUNCIL_PAGE = "433c3da5-045b-814a-a705-e7ecd2851999";
const COUNCIL_API = "https://api.notion.com/v1/blocks/" + COUNCIL_PAGE + "/children";
const PICKUP_REF = /^AXI-DIALOGUE-PRISE-[A-Z0-9-]{1,56}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CATEGORIES = new Set(["JONAXI","Maison et plans","NSG","Autre"]);
const STATES = new Set(["À prendre en charge","En cours","À vérifier","Terminé","En pause"]);
const STEP_STATES = new Set(["À faire","En cours","En test","À vérifier","À contrôler","Vérifié","Bloqué","En attente","En pause","Terminé"]);
const OWNERS = new Set(["Axicron","Onicron","Damien","À attribuer"]);
// Assignment is a planning designation, never an identity proof or activity receipt.
const ASSIGNED_AGENTS = new Set(["Axicron","Hermicron","Chronocron","Orchicron","Technicron","Vigicron","Omnicron"]);
function assignmentRefValid(ref){
  const m=typeof ref==="string"&&/^AXI-ATTRIBUTION-SPECIALITES-(20[0-9]{2})([0-9]{2})([0-9]{2})-([0-9]{2})([0-9]{2})$/.exec(ref);
  if(!m||m[0]!==ref)return false;
  const stamp=m[1]+"-"+m[2]+"-"+m[3]+"T"+m[4]+":"+m[5]+":00.000Z";
  const time=Date.parse(stamp);
  return Number.isFinite(time)&&new Date(time).toISOString()===stamp;
}
export function assignmentFields(record){
  if(record?.owner!=="Axicron"||!ASSIGNED_AGENTS.has(record.assignedAgent)||!assignmentRefValid(record.assignmentRef))return {};
  return {assignedAgent:record.assignedAgent,assignmentRef:record.assignmentRef};
}
// A same-time contradiction cannot be resolved by Notion pagination order. Only the
// attribution fields are suppressed; existing owner, status, detail and proof semantics stay intact.
function suppressAssignmentConflicts(rows,key){
  const seen=new Map(),conflicts=new Set();
  for(const row of rows){
    const k=JSON.stringify([key(row),row.at]);
    const value=JSON.stringify([row.assignedAgent??null,row.assignmentRef??null]);
    if(seen.has(k)&&seen.get(k)!==value)conflicts.add(k);
    seen.set(k,value);
  }
  for(const row of rows)if(conflicts.has(JSON.stringify([key(row),row.at]))){
    delete row.assignedAgent;delete row.assignmentRef;
  }
}

const pending = new Map();
const PRIORITIES = new Set(["P1","P2","P3","P4"]);
const MODULES=[
  ["architecture","Architecture JONAXI"],["actions","Actions"],["projets","Projets"],
  ["dialogue","Dialogue"],["messagerie","Messagerie"],["agenda","Agenda"],["veilles","Veilles"],
  ["resume","Résumé"],["challenge","Challenge"],["conseil","Conseil Jedi"]
];
const MODULE_IDS=new Set(MODULES.map(x=>x[0]));
// Legacy signed register records also name the Conseil and Dot as their original source.
const SOURCES=new Set(["JONAXI","Axicron","Onicron","Conseil Jedi","Dot"]);
const INTAKE_STATES=new Set(["À évaluer","Planifiée","En cours","En test","En attente","À valider","À vérifier","Vérifiée","Clôturée","Bloqué","En pause","Terminé"]);
const REQ_KEY=/^[a-z0-9][a-z0-9-]{0,69}$/;


function field(x,max){return typeof x==="string"?x.trim().slice(0,max):"";}
function iso(date){return typeof date==="string"&&date.length<=35&&Number.isFinite(Date.parse(date))?new Date(date).toISOString():null;}
function deadline(value){
  if(typeof value!=="string"||!/^20[0-9]{2}-[0-9]{2}-[0-9]{2}$/.test(value))return null;
  const parsed=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(parsed)&&new Date(parsed).toISOString().slice(0,10)===value?value:null;
}
function activeWork(x,at){
  const until=iso(x?.until),start=Date.parse(at),end=Date.parse(until),now=Date.now();
  if(!x||!OWNERS.has(x.owner)||x.owner==="À attribuer"||!field(x.label,130)||!["active","paused","waiting"].includes(x.state))return null;
  if(x.state==="active"&&(!until||!Number.isFinite(start)||start>now||end<=now||end-start>2*60*60*1000))return null;
  return {state:x.state,owner:x.owner,label:field(x.label,130),until};
}
function recordBlock(block){return block.type==="paragraph"||block.type==="code";}
function stableProofRef(value){return typeof value==="string"&&/^[A-Za-z0-9][A-Za-z0-9-]{2,120}$/.test(value)?value:null;}
function stepStatus(step){return step.status==="Terminé"?(projectLink(step.proof)||stableProofRef(step.ref)?"Vérifié":"À vérifier"):step.status;}
function blockText(block){
  const r=block[block.type]?.rich_text;
  return Array.isArray(r)?r.map(x=>typeof x.plain_text==="string"?x.plain_text:(typeof x.text?.content==="string"?x.text.content:"")).join(""):"";
}
function parse(line,prefix){
  if(!line.startsWith(prefix)||line.length>9000)return;
  try {const x=JSON.parse(line.slice(prefix.length));if(x&&typeof x==="object"&&!Array.isArray(x))return x;} catch {}
}
export function projectLink(raw){
  if(typeof raw!=="string"||raw.length>1000)return null;
  // Dedicated private owner-only NSG Site: exact root only, no query, fragment, credentials or other paths.
  if(raw==="https://jonaxi-nsg-elections.scentedivy65.chatgpt.site"||raw==="https://jonaxi-nsg-elections.scentedivy65.chatgpt.site/")return "https://jonaxi-nsg-elections.scentedivy65.chatgpt.site/";
  try {
    const u=new URL(raw);
    if(u.protocol!=="https:"||u.username||u.password||u.port)return null;
    const h=u.hostname,p=u.pathname;
    if((h==="app.notion.com"||h==="www.notion.so"||h==="notion.so")&&/^\/(?:p\/)?[A-Za-z0-9/_%-]*[0-9a-f]{32}\/?$/i.test(p))return u.href;
    if((h==="www.icloud.com"||h==="icloud.com")&&p.startsWith("/iclouddrive/"))return u.href;
    if(h==="chatgpt.com"&&/^\/(?:c|library|s)\/[A-Za-z0-9/_-]+$/.test(p)&&!p.startsWith("/s/"))return u.href;
    if(h==="github.com"&&/^\/MaitreJediOniAxi\/Jonaxi\/(?:blob|pull|commit)\/[A-Za-z0-9/_%.~-]+$/i.test(p))return u.href;
  }catch{}
  return null;
}
// The Pilotage read is idempotent and can tolerate a short, explicit Notion
// rate-limit delay. The existing global AbortSignal and pagination cap remain
// authoritative; no retries on authorization, bad data or other endpoints.
function waitForNotionRetry(ms,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal.removeEventListener("abort",stop);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
    signal.addEventListener("abort",stop,{once:true});
    if(signal.aborted)stop();
  });
}
async function scan(headers,endpoint=API,signal,maxPages=20,{pilotageRetry=false}={}){
  const blocks=[],seen=new Set();let cursor=null,retries=0;
  for(let page=0;page<maxPages;page++){
    const u=new URL(endpoint);u.searchParams.set("page_size","100");if(cursor)u.searchParams.set("start_cursor",cursor);
    let r=await fetch(u,{headers,signal});
    while(pilotageRetry&&r.status===429&&retries<2){
      const seconds=r.headers.get("Retry-After");
      // Notion defines this value as decimal integer seconds. Honor the full
      // delay or fail closed; never shorten a large/unknown retry instruction.
      if(!/^[0-2]$/.test(seconds??""))break;
      retries++;
      if(r.body)void r.body.cancel().catch(()=>{});
      await waitForNotionRetry(Math.max(250,Number(seconds)*1000),signal);
      signal.throwIfAborted();
      r=await fetch(u,{headers,signal});
    }
    if(!r.ok)throw Error("Notion HTTP "+r.status);
    const x=await r.json();if(!Array.isArray(x.results))throw Error("Réponse Notion invalide");
    if(pilotageRetry&&(typeof x.has_more!=="boolean"||x.has_more===false&&x.next_cursor!=null))throw Error("Pagination Notion invalide");
    blocks.push(...x.results);
    if(!x.has_more)return {blocks,partial:false,pages:page+1};
    cursor=x.next_cursor;
    if(typeof cursor!=="string"||!cursor||seen.has(cursor))throw Error("Pagination Notion invalide");
    seen.add(cursor);
  }
  return {blocks,partial:true,pages:maxPages};
}
export function projectRecords(blocks,test=false){
  const projects=new Map(),notes=[],docs=[],briefs=[],steps=[],priorities=[],activities=[],deadlines=[];
  for(const block of blocks){
    if(!recordBlock(block))continue;
    const line=blockText(block);
    const x=parse(line,"PROJECT-V1 | ");
    if(x&&UUID.test(x.id)&&CATEGORIES.has(x.category)&&field(x.title,110)&&field(x.need,3000)){
      const id=x.id.toLowerCase();
      if(!projects.has(id))projects.set(id,{id,title:field(x.title,110),category:x.category,need:field(x.need,3000),createdAt:iso(x.createdAt)||iso(block.created_time),status:"À prendre en charge",progress:"",brief:null,steps:[],documents:[],updatedAt:iso(x.createdAt)||iso(block.created_time)});
      continue;
    }
    const due=parse(line,"PROJECT-DEADLINE-V1 | ");
    if(due&&UUID.test(due.projectId)&&(!due.stage||due.stage==="test"&&test)&&(due.dueDate===null||deadline(due.dueDate)))
      deadlines.push({projectId:due.projectId,date:due.dueDate,at:iso(block.created_time)});
    const pr=parse(line,"PROJECT-PRIORITY-V1 | ");
    if(pr&&UUID.test(pr.projectId)&&PRIORITIES.has(pr.level)&&field(pr.reason,300))
      priorities.push({projectId:pr.projectId,level:pr.level,reason:field(pr.reason,300),at:iso(block.created_time)});
    const work=parse(line,"PROJECT-ACTIVITY-V1 | ");
    if(work&&UUID.test(work.projectId)&&["active","paused","waiting"].includes(work.state)&&OWNERS.has(work.owner)&&field(work.label,130))
      activities.push({projectId:work.projectId,stepId:typeof work.stepId==="string"?work.stepId:null,state:work.state,owner:work.owner,label:field(work.label,130),at:iso(block.created_time),until:iso(work.until)});
    const u=parse(line,"PROJECT-UPDATE-V1 | ");
    if(u&&UUID.test(u.projectId)&&STATES.has(u.status))notes.push({...u,at:iso(block.created_time)});
    const brief=parse(line,"PROJECT-BRIEF-V1 | ");
    if(brief&&UUID.test(brief.projectId)&&field(brief.goal,900)){
      briefs.push({projectId:brief.projectId,goal:field(brief.goal,900),constraints:field(brief.constraints,900),deliverables:field(brief.deliverables,900),acceptance:field(brief.acceptance,900),at:iso(block.created_time)});
    }
    const step=parse(line,"PROJECT-STEP-V1 | ");
    if(step&&UUID.test(step.projectId)&&typeof step.stepId==="string"&&/^[A-Z0-9-]{1,60}$/.test(step.stepId)&&field(step.title,140)&&STEP_STATES.has(step.status)&&OWNERS.has(step.owner)&&(!step.stage||step.stage==="test"&&test)){
      steps.push({projectId:step.projectId,stepId:step.stepId,title:field(step.title,140),owner:step.owner,...assignmentFields(step),status:stepStatus(step),recordedStatus:step.status,...causeField(step),detail:field(step.detail,450),proof:projectLink(step.proof),proofRef:stableProofRef(step.ref),order:Number.isInteger(step.order)&&step.order>=1&&step.order<=99?step.order:99,at:iso(block.created_time)});
    }
    const f=parse(line,"PROJECT-DOCUMENT-V1 | ");
    if(f&&UUID.test(f.projectId)&&field(f.title,140)&&projectLink(f.url))docs.push({projectId:f.projectId, title:field(f.title,140),url:projectLink(f.url),version:field(f.version,30),at:iso(block.created_time)});
  }
  notes.sort((a,b)=>(a.at||"").localeCompare(b.at||""));
  for(const u of notes){const p=projects.get(u.projectId.toLowerCase());if(p){p.status=u.status;p.progress=field(u.progress,1200);p.updatedAt=u.at||p.updatedAt;}}
  const byTime=(a,b)=>(a.at||"").localeCompare(b.at||"");
  for(const item of deadlines.sort(byTime)){
    const p=projects.get(item.projectId.toLowerCase());
    if(p)p.dueDate=item.date;
  }
  for(const item of priorities.sort(byTime)){
    const p=projects.get(item.projectId.toLowerCase());
    if(p)p.priority={level:item.level,reason:item.reason};
  }
  for(const item of briefs.sort(byTime)){
    const p=projects.get(item.projectId.toLowerCase());
    if(p){const {projectId,...brief}=item;p.brief=brief;if(item.at&&(!p.updatedAt||item.at>p.updatedAt))p.updatedAt=item.at;}
  }
  suppressAssignmentConflicts(steps,s=>[s.projectId.toLowerCase(),s.stepId]);
  for(const item of steps.sort(byTime)){
    const p=projects.get(item.projectId.toLowerCase());
    if(p){const {projectId,...step}=item;const i=p.steps.findIndex(x=>x.stepId===step.stepId);if(i<0)p.steps.push(step);else p.steps[i]=step;if(item.at&&(!p.updatedAt||item.at>p.updatedAt))p.updatedAt=item.at;}
  }
  for(const item of activities.sort(byTime)){
    const p=projects.get(item.projectId.toLowerCase());
    const target=item.stepId?p?.steps.find(s=>s.stepId===item.stepId):p;
    if(target)target.activity=activeWork(item,item.at);
  }
  for (const p of projects.values()){p.steps.sort((a,b)=>a.order-b.order||a.stepId.localeCompare(b.stepId));for(const s of p.steps)Object.assign(s,statusFields(s));}
  docs.sort((a,b)=>(b.at||"").localeCompare(a.at||""));
  for(const f of docs){const p=projects.get(f.projectId.toLowerCase());if(p&&!p.documents.some(d=>d.url===f.url&&d.version===f.version)){const {projectId,...doc}=f;p.documents.push(doc);}}
  return [...projects.values()].sort((a,b)=>(b.updatedAt||"").localeCompare(a.updatedAt||"")||a.id.localeCompare(b.id));
}
// Compute the displayed state without rewriting the owner's decisions.
function requestDisplay(d){
  const steps=d.steps||[];
  const underway=steps.filter(s=>s.status==="En cours");
  const saved=d.status, activity=d.activity;
  d.recordedStatus=saved;
  if(["Clôturée","Vérifiée","En attente","À valider","Bloqué","En pause","Terminé"].includes(saved)){
    d.activity=null;
    return;
  }
  const eligible=underway.filter(s=>s.activity?.state==="active"&&s.activity.owner===s.owner)
    .sort((a,b)=>(b.at||"").localeCompare(a.at||""));
  // Older signals without a step ID remain usable only where the owning step is unambiguous.
  const legacy=activity?.state==="active"&&(!steps.length&&activity.owner===d.owner||
    (activity.stepId?underway.some(s=>s.stepId===activity.stepId&&s.owner===activity.owner):
     underway.filter(s=>s.owner===activity.owner).length===1))?activity:null;
  d.activity=eligible[0]?.activity||legacy||null;
  if(d.activity||underway.length)d.status="En cours";
  else if(steps.some(s=>s.status==="Bloqué"))d.status="En attente";
  else if(steps.some(s=>s.status==="En test"))d.status="En test";
  else if(steps.some(s=>s.status==="À vérifier"))d.status="À vérifier";
  else if(steps.some(s=>s.status==="En attente"||s.status==="En pause"))d.status="En attente";
}
function projectDisplay(p){
  if(["Terminé","En pause","À vérifier"].includes(p.status)){
    p.activity=null;
    return;
  }
  const steps=p.steps||[], requests=p.requests||[];
  const stepActivity=steps.filter(s=>s.status==="En cours"&&s.activity?.state==="active"&&s.owner===s.activity.owner)
    .sort((a,b)=>(b.at||"").localeCompare(a.at||""))[0]?.activity;
  const requestActivity=requests.find(r=>r.status==="En cours"&&r.activity?.state==="active")?.activity;
  const legacy=p.activity?.state==="active"&&!steps.length&&!requests.length?p.activity:null;
  p.activity=stepActivity||requestActivity||legacy||null;
  if(p.activity||steps.some(s=>s.status==="En cours")||requests.some(r=>r.status==="En cours"))p.status="En cours";
}
// A Dialogue receipt is not evidence that an agent picked up the request.
function dialogueReceiptRef(record,sources){
  if(!/^dlg-[0-9a-f]{40}$/.test(record.id))return null;
  let ref=record.id;
  if(record.splitRoot){
    if(!/^dlg-[0-9a-f]{40}$/.test(record.splitRoot)||!Number.isInteger(record.splitIndex)||record.splitIndex<1||record.splitIndex>6)return null;
    ref=record.splitRoot+':'+record.splitIndex;
  }
  return sources.some(s=>s.channel==='JONAXI'&&s.ref===ref)?ref:null;
}
function dialoguePickupProof(proof){
  const valid=projectLink(proof);
  if(!valid)return null;
  const u=new URL(valid);
  const council=u.pathname.replace(/^\/p\//,'/').replace(/\/$/,'');
  return ['app.notion.com','www.notion.so','notion.so'].includes(u.hostname)&&council==='/433c3da5045b814aa705e7ecd2851999'&&/^#[0-9a-f]{32}$/i.test(u.hash)?valid:null;
}
function councilPickupIndex(blocks){
  const found=new Map();
  for(const block of blocks){
    if(block.type!=="paragraph")continue;
    const note=parse(blockText(block),"DIALOGUE-PICKUP-V1 | ");
    const at=iso(block.created_time);
    if(!note||!PICKUP_REF.test(note.ref??"")||!UUID.test(block.id??"")||!at)continue;
    if(found.has(note.ref)){found.set(note.ref,null);continue;}
    found.set(note.ref,{id:note.requestId,owner:note.owner,stage:note.stage??null,at,
      proof:"https://app.notion.com/p/"+COUNCIL_PAGE.replaceAll("-","")+"#"+block.id.replaceAll("-","")});
  }
  return found;
}
async function pinnedCouncilPickup(headers,ref,id){
  if(!PICKUP_REF.test(ref)||!UUID.test(id))return null;
  const r=await fetch("https://api.notion.com/v1/blocks/"+id,{headers,signal:AbortSignal.timeout(8000)});
  if(!r.ok)return null;
  const b=await r.json();
  if(b.id!==id||b.type!=="paragraph"||b.parent?.page_id!==COUNCIL_PAGE||b.archived||b.in_trash)return null;
  return councilPickupIndex([b]).get(ref)??null;
}
export function requestRegister(blocks,projects,test=false,{proofs=new Map(),unresolved=null,pinned=null,showCandidate=false}={}){
  const knownProjects=new Set(projects.map(p=>p.id)), demands=new Map(), seen=new Map(), revisions=[], requestSteps=[], pickupNotes=[];
  for(const block of blocks){
    if(!recordBlock(block))continue;
    const line=blockText(block);
    const step=parse(line,"PROJECT-REQUEST-STEP-V1 | ");
    if(step&&REQ_KEY.test(step.requestId)&&/^[A-Z0-9-]{1,60}$/.test(step.stepId)&&field(step.title,140)&&STEP_STATES.has(step.status)&&OWNERS.has(step.owner)&&(!step.stage||step.stage==="test"&&test)){
      if(step.stepId==='PRISE-EN-CHARGE'){pickupNotes.push({id:step.requestId,owner:step.owner,status:step.status,stage:step.stage||null,at:iso(block.created_time),proof:step.proofRef===undefined?dialoguePickupProof(step.proof):null,ref:typeof step.proofRef==="string"&&PICKUP_REF.test(step.proofRef)?step.proofRef:null,pin:step.proofBlockId===undefined?undefined:UUID.test(step.proofBlockId??"")?step.proofBlockId:null});continue;}
      requestSteps.push({requestId:step.requestId,stepId:step.stepId,title:field(step.title,140),status:stepStatus(step),recordedStatus:step.status,...causeField(step),owner:step.owner,...assignmentFields(step),activity:step.status==="En cours"&&step.activity?.owner===step.owner?activeWork(step.activity,iso(block.created_time)):null,detail:field(step.detail,450),proof:projectLink(step.proof),proofRef:stableProofRef(step.ref),order:Number.isInteger(step.order)?step.order:99,at:iso(block.created_time)});
      continue;
    }
    const x=parse(line,"PROJECT-REQUEST-V1 | ");
    if(!x||!REQ_KEY.test(x.id)||!field(x.title,160)||!INTAKE_STATES.has(x.status)||x.stage&&!(x.stage==="test"&&test))continue;
    const module=MODULE_IDS.has(x.module)?x.module:null;
    const projectId=typeof x.projectId==="string"&&knownProjects.has(x.projectId.toLowerCase())?x.projectId.toLowerCase():null;
    if(Boolean(module)===Boolean(projectId))continue;
    const sources=(Array.isArray(x.sources)?x.sources:[]).slice(0,12).flatMap(source=>{
      if(!source||!SOURCES.has(source.channel)||!field(source.ref,180))return [];
      return [{channel:source.channel,ref:field(source.ref,180),url:projectLink(source.url)}];
    });
    if(!sources.length)continue;
    const receipt=dialogueReceiptRef(x,sources);
    revisions.push({id:x.id,title:field(x.title,160),module,projectId,
      ...(receipt?{dialogueReceipt:receipt,dialogueStage:x.stage||null}:{}),
      status:x.status,...causeField(x),owner:OWNERS.has(x.owner)?x.owner:"À attribuer",...assignmentFields(x),level:PRIORITIES.has(x.level)?x.level:null,
      sourceText:receipt&&x.splitRoot&&typeof x.sourceText==="string"?x.sourceText.slice(0,1500):null,message:typeof x.message==="string"?x.message.slice(0,1500):null,goal:field(x.goal,500),deliverable:field(x.deliverable,500),reason:field(x.reason,300),dueDate:deadline(x.dueDate),activity:x.activity?{...activeWork(x.activity,iso(block.created_time)),stepId:typeof x.activity.stepId==="string"?x.activity.stepId:null}:null,next:field(x.next,500),proof:projectLink(x.proof),sources,at:iso(block.created_time)});
  }
  suppressAssignmentConflicts(revisions,r=>r.id);
  for(const x of revisions.sort((a,b)=>(a.at||"").localeCompare(b.at||""))){
    const keys=x.sources.map(source=>source.channel+":"+source.ref);
    const matches=new Set([demands.has(x.id)?x.id:null,...keys.map(key=>seen.get(key))].filter(Boolean));
    if(matches.size>1)continue; // Do not merge two existing requests automatically.
    const id=[...matches][0]||x.id, previous=demands.get(id);
    // Different IDs with the same source confirm a duplicate, not a status change.
    const current=previous&&id!==x.id?previous:{...x,id};
    const all=new Map([...previous?.sources||[],...x.sources].map(source=>[source.channel+":"+source.ref,source]));
    for(const key of all.keys())seen.set(key,id);
    demands.set(id,{...current,sources:[...all.values()]});
  }
  const stepsByRequest=new Map();
  // The operational ECART proof and the independent post-delivery review have separate owners.
  // Preserve both, without a routine review in waiting state undoing the operational proof.
  // A newer explicit blocker remains visible and blocks closure; no status is inferred from free text.
  let ecartOperational=null,ecartReview=null;
  suppressAssignmentConflicts(requestSteps,s=>[s.requestId,s.stepId]);
  for(const s of requestSteps.sort((a,b)=>(a.at||"").localeCompare(b.at||""))){
    if(!demands.has(s.requestId))continue;
    if(!stepsByRequest.has(s.requestId))stepsByRequest.set(s.requestId,new Map());
    stepsByRequest.get(s.requestId).set(s.stepId,s);
    if(s.requestId==='synchro-oni-pilotage'&&s.stepId==='ECART'){
      if(s.owner==='Axicron')ecartOperational=s;
      if(s.owner==='Onicron')ecartReview=s;
    }
  }
  if(ecartOperational&&ecartReview){
    const steps=stepsByRequest.get('synchro-oni-pilotage');
    const later=(ecartReview.at||'')>=(ecartOperational.at||'');
    const selected=later&&ecartReview.status==='Bloqué'?ecartReview:ecartOperational;
    const detail=(selected.detail||'')+' | Contrôle indépendant Oni : '+ecartReview.status+' (preuve distincte).';
    steps.set('ECART',{...selected,detail,independentReview:{owner:ecartReview.owner,status:ecartReview.status,at:ecartReview.at,detail:ecartReview.detail,proof:ecartReview.proof,proofRef:ecartReview.proofRef}});
  }
  const pickups=new Map();
  for(const n of pickupNotes.sort((a,b)=>(a.at||"").localeCompare(b.at||"")))pickups.set(n.id+":"+String(n.stage),n);
  for(const [id,d] of demands){
    d.steps=[...stepsByRequest.get(id)?.values()||[]].sort((a,b)=>a.order-b.order||a.stepId.localeCompare(b.stepId));requestDisplay(d);for(const s of d.steps)Object.assign(s,statusFields(s));Object.assign(d,statusFields(d));
    if(d.dialogueReceipt){
      const n=pickups.get(id+":"+String(d.dialogueStage));
      d.dialoguePickup={state:"received"};
      if(n?.status==="Vérifié"&&n.owner===d.owner&&["Axicron","Onicron"].includes(n.owner)&&n.at){
        if(n.ref){
          if(showCandidate)d.dialoguePickup={state:"received",candidate:true,candidateAt:n.at};
          if(n.pin===undefined)unresolved?.add(n.ref);
          else if(pinned&&n.pin){
            const existing=pinned.get(n.ref);
            pinned.set(n.ref,existing===undefined?n.pin:existing===n.pin?existing:null);
          }
          const match=n.pin===null?null:proofs.get(n.ref);
          if(match?.id===id&&match.owner===n.owner&&match.stage===n.stage&&match.at<=n.at)
            d.dialoguePickup={state:"recorded",owner:n.owner,at:match.at,proof:match.proof};
        }else if(n.proof){
          d.dialoguePickup={state:"recorded",owner:n.owner,at:n.at,proof:n.proof};
        }
      }
      delete d.dialogueReceipt;delete d.dialogueStage;
    }
  }
  const byPriority={P1:0,P2:1,P3:3,P4:4};
  const all=[...demands.values()].sort((a,b)=>(byPriority[a.level]??2)-(byPriority[b.level]??2)||(a.at||"").localeCompare(b.at||"")||a.id.localeCompare(b.id));
  const moduleProjects=MODULES.map(([id,title])=>({id,title,requests:all.filter(d=>d.module===id)}));
  for(const p of projects){p.requests=all.filter(d=>d.projectId===p.id);projectDisplay(p);Object.assign(p,statusFields(p));}
  const parents=[];
  for(const block of blocks){
    if(!recordBlock(block))continue;
    const link=parse(blockText(block),"PROJECT-MODULE-V1 | ");
    if(link&&typeof link.projectId==="string"&&knownProjects.has(link.projectId.toLowerCase())&&MODULE_IDS.has(link.module)&&(!link.stage||link.stage==="test"&&test))
      parents.push({id:link.projectId.toLowerCase(),module:link.module,at:iso(block.created_time)});
  }
  const linked=new Map(parents.sort((a,b)=>(a.at||"").localeCompare(b.at||"")).map(p=>[p.id,p.module]));
  for(const p of projects){if(linked.has(p.id))p.parentModule=linked.get(p.id);else if(p.category==="JONAXI")p.parentModule="architecture";}
  if(test)moduleProjects[0].example={id:"recette-rattachement",title:"Recette fictive : relier une action à un projet",status:"À valider",owner:"Axicron",level:"P1",reason:"Vérifie une dépendance entre deux modules.",next:"Un seul besoin de recette, signalé depuis deux canaux.",sources:[{channel:"JONAXI",ref:"recette-jonaxi"},{channel:"Onicron",ref:"recette-oni"}]};
  return moduleProjects;
}
function notionText(s){
  const out=[];let chunk="";
  for(const c of s){if(chunk.length+c.length>1800){out.push({type:"text",text:{content:chunk}});chunk="";}chunk+=c;}
  if(chunk)out.push({type:"text",text:{content:chunk}});
  return out;
}
async function newProject(input,headers){
  const existing=await scan(headers);
  if(existing.partial)return [{error:"Liste incomplète. Aucun enregistrement effectué."},503];
  const found=projectRecords(existing.blocks).find(p=>p.id===input.id);
  if(found){
    if(found.title!==input.title||found.category!==input.category||found.need!==input.need)return [{error:"Cette référence est déjà utilisée par un autre projet."},409];
    return [{project:found,replayed:true},200];
  }
  const createdAt=new Date().toISOString();
  const record={...input,createdAt};
  const item={object:"block",type:"paragraph",paragraph:{rich_text:notionText("PROJECT-V1 | "+JSON.stringify(record))}};
  const r=await fetch(API,{method:"PATCH",headers,body:JSON.stringify({children:[item]})});
  if(!r.ok)return [{error:"Enregistrement Notion indisponible (HTTP "+r.status+")."},502];
  const response=await r.json();
  const created=projectRecords(Array.isArray(response.results)?response.results:[]).find(p=>p.id===input.id);
  if(!created)return [{error:"Écriture non confirmée. Réessaie sans modifier la demande."},502];
  return [{project:created},201];
}
const normalize=s=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
export function dialogueDestination(message,projects){
  const words=" "+normalize(message)+" ";
  const named=projects.filter(p=>p.category!=="JONAXI"&&p.status!=="Terminé"&&normalize(p.title).length>=4&&words.includes(" "+normalize(p.title)+" "));
  if(named.length===1)return {projectId:named[0].id,label:named[0].title,reason:"Projet nommé dans ta demande."};
  const known={architecture:/\b(architecture|version|fusion)\b/,actions:/\b(actions|brouillon|piece jointe)\b/,projets:/\b(projets|bouton projet)\b/,dialogue:/\bdialogue\b/,veilles:/\b(veille|veilles|surveille|surveiller)\b/,messagerie:/\b(messagerie|icloud mail)\b/,agenda:/\b(agenda|rendez vous|calendrier|planifie|programme un rendez vous)\b/,resume:/\b(resume|briefing)\b/,conseil:/\bconseil jedi\b/};
  const hits=Object.entries(known).filter(([,re])=>re.test(words)).map(([m])=>m), jonaxi=/\bjonaxi\b/.test(words);
  const clearly=hits.filter(m=>["veilles","agenda","messagerie","resume"].includes(m));
  let module="dialogue";
  if(!named.length&&jonaxi)module=hits.length>1?"architecture":hits[0]||"dialogue";
  else if(!named.length&&clearly.length===1&&hits.length===1)module=clearly[0];
  const value=MODULES.find(m=>m[0]===module)[1];
  return {module,label:module==="dialogue"?"JONAXI → Dialogue (à trier)":"JONAXI → "+value,reason:module==="dialogue"?"Le dossier reste à confirmer ; le texte sera conservé.":hits.length>1?"Demande touchant plusieurs modules JONAXI.":"Repère explicite dans ton texte."};
}
// Accept a complete, explicitly numbered sequence quoted by dictation or copy/paste.
function quotedDialogueItems(message){
  const opener=/«\s*([1-6])[.)]\s+([^«»]+?)\s*»\s*/uy;
  const separator=/(?:(?:[,;]\s*(?:puis\b\s*)?)|puis\b\s*|\bet\s+)/iuy;
  const input=message.trim(), items=[];
  let at=0;
  while(at<input.length&&items.length<6){
    opener.lastIndex=at;
    const match=opener.exec(input);
    if(!match||Number(match[1])!==items.length+1||!match[2].trim())return null;
    items.push(match[2].trim());
    at=opener.lastIndex;
    if(at===input.length)return items.length>=2?items:null;
    separator.lastIndex=at;
    if(!separator.exec(input)||separator.lastIndex===input.length)return null;
    at=separator.lastIndex;
  }
  return null;
}
// Propose only explicit, top-level lists whose independent destinations are clear.
// A preview is advisory. Keep the submitted wording and never act on it here.
export function dialogueSubjectPreview(message,projects){
  const destination=dialogueDestination(message,projects);
  let lines=message.split(/\r\n|[\n\r\u0085\u2028\u2029]/u).map(line=>line.trim()).filter(Boolean);
  if(lines.length===1&&/^1[.)]\s+\S/u.test(lines[0])){
    const inline=lines[0].split(/\s+(?=[2-6][.)]\s+\S)/u);
    if(inline.length>=2&&inline.every((line,index)=>Number(/^(\d+)[.)]/u.exec(line)?.[1])===index+1))lines=inline;
  }
  const listItem=/^(?:[-*•]|\d{1,2}[.)])\s+(\S.*)$/u;
  const items=quotedDialogueItems(message)??lines.map(line=>listItem.exec(line)?.[1]);
  // One goal across modules, ordinary prose, or a list of substeps must not be split.
  if(items.filter(Boolean).length<2)return {mode:"single",destination};
  if(items.length>6||items.some(item=>!item))return {mode:"review",destination};
  const proposed=items.map(text=>({text,destination:dialogueDestination(text,projects)}));
  const keys=proposed.map(({destination:d})=>d.projectId?"project:"+d.projectId:
    d.module&&d.module!=="dialogue"&&d.module!=="architecture"?"module:"+d.module:null);
  if(keys.some(key=>!key)||new Set(keys).size!==keys.length)return {mode:"review",destination};
  return {mode:"split-proposed",destination,proposed};
}
async function dialogueKey(text){
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));
  return "dlg-"+Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("").slice(0,40);
}
const dialogueId=(message,test)=>dialogueKey((test?"test-v1:":"live-v1:")+message.trim());
function dialogueRecords(blocks,test){
  return blocks.map(b=>parse(blockText(b),"PROJECT-REQUEST-V1 | ")).filter(y=>y&&(test?y.stage==="test":!y.stage));
}
async function holdDialogueKey(db,root){
  if(!db)return async()=>{};
  const start=Date.now();
  await db.prepare("CREATE TABLE IF NOT EXISTS jonaxi_dialogue_split_locks (root TEXT PRIMARY KEY, created_at INTEGER)").run();
  await db.prepare("DELETE FROM jonaxi_dialogue_split_locks WHERE root=? AND created_at<?").bind(root,start-600000).run();
  const lease=await db.prepare("INSERT OR IGNORE INTO jonaxi_dialogue_split_locks (root,created_at) VALUES (?,?) RETURNING root").bind(root,start).first();
  return lease?async()=>db.prepare("DELETE FROM jonaxi_dialogue_split_locks WHERE root=? AND created_at=?").bind(root,start).run():null;
}
async function ingestDialogue(x,headers,test,db){
  if(!x||typeof x.message!=="string"||!x.message.trim()||x.message.length>1500)return [{error:"Écris une demande de 1 à 1 500 caractères."},400];
  const message=x.message;
  const id=await dialogueId(message,test);
  if(pending.has(id)||pending.size>=20)return [{error:"Enregistrement déjà en cours. Réessaie avec le même texte."},409];
  pending.set(id,true);
  let release=null,uncertain=false;
  try{
    release=await holdDialogueKey(db,id);
    if(!release)return [{error:"Enregistrement déjà en cours. Ne relance pas le dépôt."},409];
    const c=await scan(headers);
    if(c.partial)return [{error:"Liste incomplète. Rien n’a été enregistré."},503];
    const projects=projectRecords(c.blocks,test),dest=dialogueDestination(message,projects);
    const registered=dialogueRecords(c.blocks,test);
    const old=registered.filter(y=>y.id===id).at(-1);
    if(!old&&registered.some(y=>y.splitRoot===id))return [{error:"Cette saisie a déjà été enregistrée en plusieurs demandes."},409];
    const {label,reason,...target}=dest;
    if(old){
      const name=old.projectId?projects.find(x=>x.id===old.projectId)?.title:MODULES.find(m=>m[0]===old.module)?.[1];
      return [{id,label:name||label,module:old.module||null,projectId:old.projectId||null,replayed:true},200];
    }
    const record={id,...target,title:message.trim().split(/\s+/).slice(0,12).join(" ").slice(0,100),message,status:"À évaluer",
        owner:"À attribuer",next:"Demande reçue ; prise en charge non confirmée.",sources:[{channel:"JONAXI",ref:id}],...(test?{stage:"test"}:{})};
    uncertain=true;
    const r=await fetch(API,{method:"PATCH",headers,body:JSON.stringify({children:[{object:"block",type:"paragraph",paragraph:{rich_text:notionText("PROJECT-REQUEST-V1 | "+JSON.stringify(record))}}]})});
    if(!r.ok)return [{error:"Enregistrement non confirmé. Tu peux réessayer avec le même texte."},502];
    const out=await r.json();
    if(!out.results?.some(b=>parse(blockText(b),"PROJECT-REQUEST-V1 | ")?.id===id))return [{error:"Enregistrement non confirmé. Réessaie avec le même texte."},502];
    uncertain=false;
    return [{id,label,module:record.module||null,projectId:record.projectId||null,replayed:false},201];
  }finally{pending.delete(id);if(release&&!uncertain)await release();}
}
async function ingestDialogueSplit(x,headers,env,test){
  if(!x||typeof x.message!=="string"||!x.message.trim()||x.message.length>1500||x.confirmSplit!==true)
    return [{error:"Relis et confirme la séparation."},400];
  const root=await dialogueId(x.message,test);
  if(pending.has(root)||pending.size>=20)return [{error:"Enregistrement déjà en cours."},409];
  pending.set(root,true);
  let release=null,uncertain=false;
  try{
    release=await holdDialogueKey(env.AUTH_DB,root);
    if(!release)return [{error:"Vérification d’une séparation déjà en cours. Ne relance pas le dépôt."},409];
    const s=await scan(headers);if(s.partial)return [{error:"Liste incomplète. Aucun enregistrement effectué."},503];
    const records=dialogueRecords(s.blocks,test);
    if(records.some(y=>y.id===root))return [{error:"Cette saisie est déjà enregistrée en une seule demande."},409];
    const previous=records.filter(y=>y.splitRoot===root&&Number.isInteger(y.splitIndex));
    const replay=[...new Map(previous.map(y=>[y.splitIndex,y])).values()].sort((a,b)=>a.splitIndex-b.splitIndex);
    if(replay.length){
      if(replay.length!==replay[0].splitCount)return [{error:"Séparation précédente incomplète. Aucun doublon ne sera créé."},409];
      return [{requests:replay.map(y=>({id:y.id,module:y.module||null,label:y.splitLabel,title:y.title})),replayed:true},200];
    }
    const routes=dialogueSubjectPreview(x.message,projectRecords(s.blocks,test));
    if(routes.mode!=="split-proposed")return [{error:"Séparation non établie. Garde une seule demande ou précise les sujets."},409];
    const rows=await Promise.all(routes.proposed.map(async ({text,destination},i)=>{
      const {label,reason,...target}=destination;
      const id=await dialogueKey(root+":"+String(i+1)+":"+text);
      return {id,...target,title:text.split(/\s+/).slice(0,12).join(" ").slice(0,100),message:text,sourceText:x.message,
        status:"À évaluer",owner:"À attribuer",next:"Demande reçue ; prise en charge non confirmée.",sources:[{channel:"JONAXI",ref:root+":"+(i+1)}],
        ...(test?{stage:"test"}:{}),splitRoot:root,splitIndex:i+1,splitCount:routes.proposed.length,splitLabel:label};
    }));
    uncertain=true;
    const r=await fetch(API,{method:"PATCH",headers,body:JSON.stringify({children:rows.map(row=>({object:"block",type:"paragraph",paragraph:{rich_text:notionText("PROJECT-REQUEST-V1 | "+JSON.stringify(row))}}))})});
    if(!r.ok)return [{error:"Enregistrement non confirmé. Ne crée pas une nouvelle demande."},502];
    const ids=new Set(dialogueRecords((await r.json()).results||[],test).map(y=>y.id));
    if(rows.some(y=>!ids.has(y.id)))return [{error:"Enregistrement incomplet ou non confirmé. Rien ne sera renvoyé automatiquement."},502];
    uncertain=false;
    return [{requests:rows.map(y=>({id:y.id,module:y.module||null,label:y.splitLabel,title:y.title})),replayed:false},201];
  }finally{
    pending.delete(root);
    if(release&&!uncertain)await release();
  }
}
export async function projectsRoute(request,env,reply){
  const method=request.method;
  if(method!=="GET"&&method!=="POST")return reply({error:"Méthode interdite"},405);
  const apiKey=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
  if(!apiKey)return reply({error:"Connexion Notion absente"},503);
  const headers={Authorization:"Bearer "+apiKey,"Notion-Version":"2022-06-28","Content-Type":"application/json"};
  try{
    if(method==="GET"){
      const x=await scan(headers,API,AbortSignal.timeout(20000),28,{pilotageRetry:true});
      const projects=projectRecords(x.blocks,env.JONAXI_TEST_MODE==="true");
      // Private Axi thread directory: only the project stable id and title, no documents, messages or tasks.
      if(new URL(request.url).searchParams.get("view")==="dialogue-thread-index"){
        if(x.partial||projects.length>100)return reply({error:"Liste projets non confirmée",partial:true},503);
        return reply({projects:projects.map(({id,title})=>({id,title})),partial:false});
      }
      const test=env.JONAXI_TEST_MODE==="true", mode=new URL(request.url).searchParams.get("view"), count=mode==="count", fast=mode==="fast";
      if(count)return x.partial?reply({error:"Liste projets non confirmée",partial:true},503):reply({active:1+projects.filter(project=>!project.parentModule&&project.status!=="Terminé").length,partial:false});
      const pendingProofs=new Set(),pins=new Map();
      let modules=requestRegister(x.blocks,projects,test,{unresolved:fast?null:pendingProofs,pinned:fast?null:pins,showCandidate:fast});
      if(!x.partial&&(pendingProofs.size||pins.size)){
        const proofs=new Map();
        if(pendingProofs.size){
          try{
            // Legacy references need the full bounded register and duplicate detection.
            const council=await scan(headers,COUNCIL_API,AbortSignal.timeout(35000),Math.min(32,47-x.pages-Math.min(4,pins.size)));
            if(!council.partial)for(const [ref,row] of councilPickupIndex(council.blocks))proofs.set(ref,row);
          }catch{/* No source confirmation: keep the receipt. */}
        }
        // A pinned proof is exact, not a reference search. Re-read the current
        // parent, ref, owner, request and timestamp; do not fall back if it is gone.
        for(const [ref] of pins)proofs.delete(ref);
        for(const [ref,blockId] of [...pins].slice(0,4)){
          if(!blockId||pendingProofs.has(ref))continue;
          try{const row=await pinnedCouncilPickup(headers,ref,blockId);if(row)proofs.set(ref,row);}catch{/* Unavailable proof remains received. */}
        }
        modules=requestRegister(x.blocks,projects,test,{proofs});
      }
      const routines=projects.find(p=>p.id==="c2dd4d52-0b57-4d2a-9df5-baf3ef451d44")?.requests||[];
      const readyFile=qualifyReadyFile({projects,modules,partial:x.partial},x.partial||test?null:readReadyFile(x.blocks));
      return reply({projects,modules,partial:x.partial,readyFile,routineReceipts:x.partial||test?[]:routineRecords(x.blocks,routines,Date.now())});
    }
    if(new URL(request.url).origin!==request.headers.get("Origin")||request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply({error:"Requête interdite"},403);
    const reader=request.body?.getReader();
    if(!reader)return reply({error:"Demande vide"},400);
    let bytes=0,raw="";
    const decoder=new TextDecoder();
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>16000){await reader.cancel();return reply({error:"Demande trop longue"},413)}raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();
    let x;try{x=JSON.parse(raw)}catch{return reply({error:"Demande invalide"},400)}
    const dialogueView=new URL(request.url).searchParams.get("view");
    if(dialogueView==="dialogue-route"){
      if(!x||typeof x.message!=="string"||!x.message.trim()||x.message.length>1500)return reply({error:"Écris une demande de 1 à 1 500 caractères."},400);
      const data=await scan(headers);if(data.partial)return reply({error:"Liste incomplète. Aucun enregistrement effectué."},503);
      const test=env.JONAXI_TEST_MODE==="true";
      const projects=projectRecords(data.blocks,test);
      if(x.previewSubjects===true){
        const {destination,...subjects}=dialogueSubjectPreview(x.message,projects);
        return reply({destination,subjects,saved:false});
      }
      return reply({destination:dialogueDestination(x.message,projects),saved:false});
    }
    if(dialogueView==="dialogue-split"){
      if(!env.AUTH_DB)return reply({error:"Dépôt séparé indisponible ; aucun enregistrement."},503);
      const [data,code]=await ingestDialogueSplit(x,headers,env,env.JONAXI_TEST_MODE==="true");
      return reply(data,code);
    }
    if(dialogueView==="dialogue"){
      const test=env.JONAXI_TEST_MODE==="true";
      const [data,code]=await ingestDialogue(x,headers,test,env.AUTH_DB);
      return reply(data,code);
    }
    if(!x||!UUID.test(x.id)||!CATEGORIES.has(x.category)||!field(x.title,110)||!field(x.need,3000)||x.title.trim().length>110||x.need.trim().length>3000)return reply({error:"Renseigne un titre, un type et un besoin (3 000 caractères maximum)."},400);
    const input={id:x.id.toLowerCase(),title:x.title.trim(),category:x.category,need:x.need.trim()};
    if(pending.has(input.id))return reply({error:"Enregistrement en cours. Tu peux réessayer dans un instant."},409);
    if(pending.size>=20)return reply({error:"Service occupé. Réessaie dans un instant."},503);
    pending.set(input.id,true);
    try{const [data,code]=await newProject(input,headers);return reply(data,code);}finally{pending.delete(input.id);}
  }catch(error){if(method==="GET"&&error?.message==="Notion HTTP 429")return reply({error:"Source Projets temporairement occupée (limitation de lecture). Réessaie dans un instant."},503);return reply({error:"Lecture ou enregistrement Projets indisponible."},502);}
}

export async function pilotageSource(env){
  const apiKey=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
  if(!apiKey||env.JONAXI_TEST_MODE==="true")throw Error("source-indisponible");
  const headers={Authorization:"Bearer "+apiKey,"Notion-Version":"2022-06-28","Content-Type":"application/json"};
  const x=await scan(headers,API,AbortSignal.timeout(20000),28,{pilotageRetry:true});
  if(x.partial)throw Error("source-partielle");
  const projects=projectRecords(x.blocks,false);
  const modules=requestRegister(x.blocks,projects,false);
  const readyFile=qualifyReadyFile({projects,modules,partial:false},readReadyFile(x.blocks));
  return {projects,modules,partial:false,readyFile,architecture:architectureScope(x.blocks,modules,projects),observedDurationsRecord:readObservedDurations(x.blocks)};
}

