import {validSession} from "../passkey-storage.js";
import {continuityEuDiagnosticArmed} from "./continuity-eu-diagnostic.mjs";
import {verifiedOwner} from "../council-live/owner.mjs";
import {updateActionRich} from "./action-rich-update.mjs";
import {createOniPaginationProof,isOniActivationCard,resolveOniActivationLinks} from "./oni-activation-links.mjs";
import {draftFromCard,draftFixtureAction,fixtureDraft,isDraftActionKey} from "../action-drafts.js";
import {lockDraftRevision,lockDraftClosure,batchMailReady} from "../prod-mail-relay.js";
import {feedbackEnabled,feedbackCard,acquireFeedbackLock} from "../action-feedback-store.js";

// Actions owns its existing guarded read/decision contract. No new operation or permission.
function recipeChecks(parts){
  if(parts[0]!=='ACT-RECETTE-JONAXI-20261213')return [];
  const wanted=['PROJETS','ACTIONS','VEILLES','DIALOGUE','FICHES'];
  const found=new Map();
  for(const s of parts.slice(5)){
    const m=/^Test ([A-Z]+) : ([^|]{1,65}) :: ([^|]{1,500})$/.exec(s);
    if(!m||!wanted.includes(m[1]))continue;
    if(found.has(m[1]))return [];
    found.set(m[1],{id:m[1],title:m[2],body:m[3]});
  }
  return wanted.every(k=>found.has(k))?wanted.map(k=>found.get(k)):[];
}
// Only the idempotent Actions list may retry a rate-limited read.
function waitForActionRead(ms,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal.removeEventListener("abort",stop);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
    signal.addEventListener("abort",stop,{once:true});
    if(signal.aborted)stop();
  });
}
async function readActionListPage(endpoint,headers,signal,budget){
  let r=await fetch(endpoint,{headers,signal});
  while(r.status===429&&budget.retries<2){
    const delay=r.headers.get("Retry-After");
    // Never shorten an upstream retry interval or retry an unknown interval.
    if(!/^[0-2]$/.test(delay??""))break;
    budget.retries++;
    if(r.body)void r.body.cancel().catch(()=>{});
    await waitForActionRead(Math.max(250,Number(delay)*1000),signal);
    signal.throwIfAborted();
    r=await fetch(endpoint,{headers,signal});
  }
  return r;
}
export async function actionsRoute(request,env,token,reply){
const url=new URL(request.url);
if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
if(request.method!=="GET"&&!(url.pathname==="/api/modules/actions"&&request.method==="POST"))return reply({error:"Méthode interdite"},405);
if(!env.NOTION_TOKEN)return reply({error:"Connexion Notion absente"},503);
try{if(request.method==="POST"){
if(env.JONAXI_TEST_MODE==="true"){
if(request.headers.get("Origin")!==url.origin||!request.headers.get("Content-Type")?.startsWith("application/json"))return reply({error:"Requête interdite"},403);
const raw=await request.text();if(raw.length>4096)return reply({error:"Requête trop longue"},413);
let x;try{x=JSON.parse(raw)}catch{return reply({error:"JSON invalide"},400)}
if(x?.id==="simulation-draft"){
if(x.expected!==draftFixtureAction||!["Approuvé","Refusé","À revoir"].includes(x.status)||x.draftRevision!==(await fixtureDraft()).revision)return reply({error:"Brouillon fictif modifié ou non relu"},409);
if(x.status==="À revoir"&&(typeof x.proposal!=="string"||!x.proposal.trim()||x.proposal.length>500||x.proposal.includes(" | ")))return reply({error:"Modification invalide"},400);
return reply({ok:true,simulation:true,sent:false});
}
if(x?.id!=="simulation-actions"||x.expected!=="ACT-TEST | Axicron | Document test A | À valider | Immobilier"||!["Approuvé","Refusé","À revoir"].includes(x.status))return reply({error:"Écriture réelle désactivée en préproduction"},403);
if(x.status==="À revoir"&&(typeof x.proposal!=="string"||!x.proposal.trim()||x.proposal.length>500))return reply({error:"Contre-proposition invalide"},400);
return reply({ok:true,simulation:true});
}
if(request.headers.get("Origin")!==url.origin||!request.headers.get("Content-Type")?.startsWith("application/json"))return reply({error:"Requête interdite"},403);
const raw=await request.text();if(raw.length>20000)return reply({error:"Requête trop longue"},413);
let x;try{x=JSON.parse(raw)}catch{return reply({error:"JSON invalide"},400)}
if(!x||typeof x.id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.id)||!["Approuvé","Refusé","À revoir","Clôturé"].includes(x.status))return reply({error:"Décision invalide"},400);
const nh={Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28","Content-Type":"application/json"};
const base="https://api.notion.com/v1/blocks/"+x.id;
const old=await fetch(base,{headers:nh});if(!old.ok)return reply({error:"Notion HTTP "+old.status},502);
const b=await old.json();if(b.parent?.page_id!=="433c3da5-045b-8141-9889-cc9b4aa87084"||b.type!=="paragraph")return reply({error:"Bloc hors périmètre"},403);
const t=(b.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("");const parts=t.split(" | ");
const closingDraft=x.status==="Clôturé"&&parts[3]==="À revoir"&&feedbackEnabled(env,url)&&isDraftActionKey(parts[0])&&parts.filter(v=>v==="Exécutant : Damien").length===1;
const closingReview=x.status==="Clôturé"&&parts[3]==="À revoir"&&feedbackEnabled(env,url)&&(feedbackCard(parts)||closingDraft);
if(x.status==="Clôturé"&&(!closingReview||x.proposal))return reply({error:"Clôture réservée à une action à revoir, sans autre décision."},409);
const reviewAgain=parts[3]==="À revoir"&&x.status==="À revoir"&&feedbackEnabled(env,url)&&parts.filter(v=>v==="Exécutant : Damien").length===1&&(feedbackCard(parts)||isDraftActionKey(parts[0]));
if(parts.length<5||!/^ACT-[A-Z0-9-]+$/.test(parts[0])||!["Axicron","Onicron"].includes(parts[1])||b.archived||b.in_trash||!(parts[3]==="À valider"||reviewAgain||closingReview||(parts[3]==="Approuvé"&&x.status==="À revoir"&&isDraftActionKey(parts[0])))||t!==x.expected)return reply({error:"Demande modifiée ou déjà traitée"},409);
const checklist=recipeChecks(parts);
if(parts[0]==="ACT-RECETTE-JONAXI-20261213"&&x.status==="Approuvé"&&(!checklist.length||!Array.isArray(x.checked)||JSON.stringify(x.checked)!==JSON.stringify(checklist.map(k=>k.id))))return reply({error:"Coche les cinq vérifications avant de valider la recette."},400);
const proposal=typeof x.proposal==="string"?x.proposal.trim():"", draftAction=isDraftActionKey(parts[0]), textLimit=draftAction?500:3000;if(x.status==="À revoir"&&(!proposal||proposal.includes(" | ")))return reply({error:"Indique un retour sans séparateur de fiche ( | )."},400);if(x.status==="À revoir"&&proposal.length>textLimit)return reply({error:"Retour trop long : "+textLimit+" caractères maximum. Aucun changement effectué."},413);let release=null;if(isDraftActionKey(parts[0])){
const draft=await draftFromCard(parts,nh);
if(!draft||draft.revision!==x.draftRevision)return reply({error:"Le brouillon a changé ou n’a pas été relu. Rouvre la fiche."},409);
if(!closingDraft&&!parts.includes("Révision de brouillon relue : "+draft.revision))parts.push("Révision de brouillon relue : "+draft.revision);
}
parts[3]=x.status;parts.push("Décision Maître Jedi "+new Date().toISOString());if(x.status==="À revoir")parts.push("Contre-proposition : "+proposal);const value=parts.join(" | ");if(value.length>(draftAction?2000:9000))return reply({error:"La fiche complète est trop longue. Aucun changement effectué."},413);
if(closingDraft){release=await lockDraftClosure(env,parts,x.id,x.draftRevision);if(!release)return reply({error:"Envoi précédent ou état incertain : clôture non autorisée. Aucun mail envoyé."},409);}
else if(x.status==="À revoir"&&isDraftActionKey(parts[0])){release=await lockDraftRevision(env,parts,x.id,x.draftRevision);if(!release)return reply({error:"L’envoi est déjà pris en charge ou en attente. Aucun changement effectué."},409);}
let feedbackLock=null;
try{
 if(feedbackEnabled(env,url)&&(feedbackCard(t.split(" | "))||reviewAgain||closingDraft)){
  feedbackLock=await acquireFeedbackLock(env,x.id,t);
  if(!feedbackLock)return reply({error:"Retour en cours ou résultat à vérifier. Recharge la fiche."},409);
  const latest=await fetch(base,{headers:nh});const exact=latest.ok?await latest.json():null;
  if(!exact||exact.id!==x.id||exact.archived||exact.in_trash||exact.parent?.page_id!==b.parent.page_id||exact.type!=="paragraph"||(exact.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("")!==t){await feedbackLock.state('stale');return reply({error:"La fiche a changé. Aucun changement effectué."},409);}
  if(closingDraft&&(await draftFromCard(t.split(" | "),nh))?.revision!==x.draftRevision){await feedbackLock.state('stale');return reply({error:"Le brouillon a changé. Aucun changement effectué."},409);}
 }
 let rich_text;
 const chunks=v=>Array.from(v.matchAll(/[\s\S]{1,950}/gu),m=>({type:"text",text:{content:m[0]}}));
 if(reviewAgain||closingReview||isOniActivationCard(t)){
  rich_text=updateActionRich(b,t,value,t.split(" | ")[3],x.status);if(!rich_text){if(feedbackLock)await feedbackLock.state('stale');return reply({error:"Le format de cette fiche requiert une reprise par Axi."},409);}
 }else rich_text=draftAction?[{type:"text",text:{content:value}}]:chunks(value);
 const u=await fetch(base,{method:"PATCH",headers:nh,body:JSON.stringify({paragraph:{rich_text}})});
 if(!u.ok){if(feedbackLock)await feedbackLock.state('verify');return reply({error:"Écriture à vérifier (Notion HTTP "+u.status+"). Recharge la fiche avant tout nouvel essai."},502);}
 if(!draftAction||reviewAgain||closingDraft){const read=await fetch(base,{headers:nh});const saved=read.ok?await read.json():null;const verified=saved?.id===x.id&&saved.parent?.page_id===b.parent.page_id&&!saved.archived&&!saved.in_trash&&saved.type==="paragraph"&&(saved.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("")===value;if(!verified){if(feedbackLock)await feedbackLock.state('verify');return reply({error:"Retour à vérifier. Recharge la fiche avant tout nouvel essai."},502);}}
 if(feedbackLock)await feedbackLock.state('done');
 return reply(draftAction&&!reviewAgain&&!closingDraft?{ok:true}:{ok:true,actionText:value});
}catch(e){if(feedbackLock)await feedbackLock.state('verify').catch(()=>{});throw e;}finally{if(release)await release();}
}const id=({"/api/modules/actions":"433c3da5-045b-8141-9889-cc9b4aa87084","/api/modules/agenda":"433c3da5-045b-8125-bb17-ee942e7ae6f8"})[url.pathname];const items=[];const oniCandidates=[],oniPagination=createOniPaginationProof();let cursor="",pages=0;const actionsList=url.pathname==="/api/modules/actions",limit=actionsList?AbortSignal.timeout(12000):null,budget={retries:0},seen=new Set();do{const endpoint="https://api.notion.com/v1/blocks/"+id+"/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),headers={Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"};const signal=actionsList&&request.signal?AbortSignal.any([request.signal,limit]):limit;const u=actionsList?await readActionListPage(endpoint,headers,signal,budget):await fetch(endpoint,{headers});if(actionsList&&u.status===429)return reply({error:"Notion limite temporairement la lecture. Actualise dans quelques instants."},503);if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);const x=await u.json();if(actionsList&&(!Array.isArray(x.results)||typeof x.has_more!=="boolean"||x.has_more&&(typeof x.next_cursor!=="string"||!x.next_cursor||x.next_cursor.length>256||x.next_cursor.trim()!==x.next_cursor||seen.has(x.next_cursor))||!x.has_more&&x.next_cursor!=null))return reply({error:"Pagination Notion invalide. Actualise dans quelques instants."},502);if(actionsList&&x.has_more)seen.add(x.next_cursor);oniPagination.record(x);for(const b of x.results||[]){const t=(b[b.type]?.rich_text||[]).map(v=>v.plain_text||"").join("");if(t){const item={id:b.id,type:b.type,text:t};items.push(item);if(env.JONAXI_TEST_MODE!=="true"&&url.origin==="https://jonaxi-api.damiendethoor.workers.dev"&&url.pathname==="/api/modules/actions"&&isOniActivationCard(t))oniCandidates.push({item,block:b});}}cursor=x.has_more?x.next_cursor:"";pages++;}while(cursor&&pages<5);if(oniPagination.isComplete()&&!cursor&&oniCandidates.length===1){const {item,block}=oniCandidates[0];const links=await resolveOniActivationLinks(block,item.text);if(links)item.oniActivationUrls=links;}return reply({items,partial:!!cursor,source:"Notion — synthèse, pas de synchronisation directe",...(actionsList&&url.origin==="https://jonaxi-api.damiendethoor.workers.dev"&&continuityEuDiagnosticArmed(env)&&await verifiedOwner(env,token)?{continuityEuDiagnostic:true}:{}),...(feedbackEnabled(env,url)?{attachmentFeedback:true}:{}),...(batchMailReady(env)&&url.origin==="https://jonaxi-api.damiendethoor.workers.dev"?{batchMail:true}:{})});}catch{return reply({error:"Lecture indisponible"},502);}
}
