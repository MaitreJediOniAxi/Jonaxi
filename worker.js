import {cockpitResponse} from "./web-shell/cockpit.mjs";
import {messagerieRoute} from "./web-modules/messagerie.mjs";
import {veillesRoute} from "./web-modules/veilles.mjs";
import {agendaRoute} from "./web-modules/agenda.mjs";
import {resumeRoute} from "./web-modules/resume.mjs";
import {partnerPath,partnerRoute} from "./council-live/partner-route.mjs";
import {portraitPath,portraitResponse,portraitsReady} from "./agent-portraits.mjs";
import {actionFeedbackRoute,feedbackEnabled,feedbackCard,acquireFeedbackLock,FEEDBACK_PATH} from "./action-feedback-store.js";
import {pilotagePath,pilotageRoute} from "./pilotage.mjs";
import {nativePublicPath,nativePublicGateway,nativeDispatchEnabled} from "./council-live/native-relay.mjs";
import {createOwnerGitHub33Route} from "./council-github33/owner-receipt.mjs";
import {openReceiptD1} from "./council-github33/receipt-d1.mjs";
import {productionGateway,path as liveCouncilPath} from "./council-live/service.mjs";
import {enabled as liveCouncilEnabled,verifiedOwner} from "./council-live/owner.mjs";
import {realPath,realEnabled,realRoute,realReadiness} from "./council-live/real-thread.mjs";
import {exchangesPath,exchangesRoute} from "./council-live/exchanges.mjs";
import {liveView,liveViewPath} from "./council-live/view.mjs";

import {projectsRoute} from "./projects.js";
import {actionDraftRoute,draftFromCard,draftFixtureAction,fixtureDraft,isDraftActionKey} from "./action-drafts.js";
import {prodRelayRoute,relayReady,lockDraftRevision,batchMailReady} from "./prod-mail-relay.js";
import {confirmedMailReceipts} from "./mail-followup.js";
import {validSession,revokeSession} from "./passkey-storage.js";
import {passkey} from "./passkey-service.js";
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
const origin = "https://maitrejedioniaxi.github.io";
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if(url.pathname===partnerPath)return partnerRoute(request,env);
    const headers = {"Cache-Control":"no-store","Vary":"Origin"};
    if (request.headers.get("Origin") === origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Headers"] = "Authorization";
      headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    }
    const reply = (data,status=200) => Response.json(data,{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
    if(url.pathname==="/health/version"&&request.method==="GET"&&url.search==="?check=conseil-real")return reply(await realReadiness(env));
    if(url.pathname==="/health/version"&&request.method==="GET")return reply({version:"V1.49.76",build:"web-shell-extraction-01",webModules:"seven-direct-04-readonly-shell",actionPreparedAttachment:"private-mail-block-01",claudeMcp:"owner-enrollment-01",actionTextFeedback:"verified-long-01",pilotageIndependentReview:"separate-proof-01",pilotageProofs:"recorded-only-01",innerCards:"thematic-01",agentPortraits:portraitsReady(),actionsFeedback:feedbackEnabled(env,url),batchMail:batchMailReady(env),pilotageLive:typeof env.PILOTAGE_READ_KEY_SHA256==="string",councilNativeTransport:{enrollment:env.COUNCIL_NATIVE_RELAY_ENABLED==="true",dispatch:nativeDispatchEnabled(env)},councilLiveRelease:"owner-transport-reprise-01",councilExchanges:env.COUNCIL_EXCHANGES_ENABLED==="true",councilGitHub33:env.COUNCIL_GITHUB33_ENABLED==="true"&&!!env.COUNCIL_GITHUB33_D1&&env.COUNCIL_GITHUB33_D1!==env.AUTH_DB,councilMedia:{attachments:env.COUNCIL_FREE_PLAN_VERIFIED==="true"&&env.COUNCIL_ATTACHMENTS_ENABLED==="true",dictation:env.COUNCIL_DICTATION_ENABLED==="true"},dialoguePickupProof:"council-exact-01",cockpitClock:"verified-next-refresh-01",cockpitRecent:"verified-work-01",dialogueMulti:"explicit-choice-01",dialoguePreviewInput:"ios-quoted-list-03",mailAttachmentBinding:"exact-id-01",routinesProject:"compact-subprojects-01",...(env.JONAXI_RELAY_ENROLLMENT==="true"?{mailDraftEnrollment:"exact-card-01"}:{}),dialogueIntake:"project-receipt-01",dialogueRouting:"module-queue-01",mailFollowup:"separate-receipts-01",actionsHistory:"compact-01",projectsLive:"verified-auto-01",projectsHierarchy:"root-project-01",projectsPriority:"triage-01",projectsRegister:"module-register-01",projectsDeadline:"dates-01",projectsModuleRows:"one-line-01",projectsActivityDot:"live-signal-01",projectsSubactions:"leaf-status-01",projectStateRollup:"verified-leaves-01",cockpitStatus:"active-waiting-owner-01",cockpitLayout:"below-board-01",projectsTestingColor:"orange-01",projectsRequestDetail:"request-fiche-01",projectsStepFold:"compact-01",projectUserActions:"jonaxi-scope-01",actionsDirectReview:"recipe-one-tap-01",actionsRecipe:"five-checks-01",...(relayReady(env)?{mailRelay:"queue-01",actionsAttachment:"bound-01",actionsBadge:"live-01"}:{})});
    if (url.pathname === "/auth" && request.method === "OPTIONS" && request.headers.get("Origin") === origin) return new Response(null,{status:204,headers});
    const token=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)__Host-jonaxi=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(url.pathname==="/api/council/commands/github-33"||url.pathname==="/api/council/commands/github-33/status"||url.pathname==="/api/council/commands/github-33/retry"){
      const db=env.COUNCIL_GITHUB33_D1;
      if(env.COUNCIL_GITHUB33_ENABLED!=="true"||env.JONAXI_TEST_MODE==="true"||
        env.COUNCIL_GITHUB33_ORIGIN!=="https://jonaxi-api.damiendethoor.workers.dev"||!db||db===env.AUTH_DB)
        return Response.json({},{status:404,headers:{"Cache-Control":"private, no-store"}});
      try{return await createOwnerGitHub33Route({env,ledger:openReceiptD1(db)})(request)}
      catch{return Response.json({},{status:503,headers:{"Cache-Control":"private, no-store"}});}
    }
    if(url.pathname===realPath)return realRoute(request,env,()=>verifiedOwner(env,token));
    if(url.pathname===exchangesPath) return exchangesRoute(request,env,()=>verifiedOwner(env,token));
    if(url.pathname===liveViewPath||url.pathname===liveViewPath+"/status"){
      const permitted=url.origin==="https://jonaxi-api.damiendethoor.workers.dev"&&request.method==="GET"&&!url.search&&request.headers.get("Sec-Fetch-Site")!=="cross-site"&&await verifiedOwner(env,token);
      if(!permitted||url.pathname.endsWith("/status"))return new Response(null,{status:permitted?204:404,headers:{"Cache-Control":"private, no-store"}});
      return liveView({webCouncilEnabled:env.JONAXI_TEST_MODE!=="true",realEnabled:realEnabled(env),nativeEnabled:nativeDispatchEnabled(env),github33Enabled:env.COUNCIL_GITHUB33_ENABLED==="true"&&!!env.COUNCIL_GITHUB33_D1&&env.COUNCIL_GITHUB33_D1!==env.AUTH_DB,exchangesEnabled:env.COUNCIL_EXCHANGES_ENABLED==="true",attachmentsEnabled:env.COUNCIL_FREE_PLAN_VERIFIED==="true"&&env.COUNCIL_ATTACHMENTS_ENABLED==="true",dictationEnabled:env.COUNCIL_DICTATION_ENABLED==="true"});
    }
    if(url.pathname===pilotagePath)return pilotageRoute(request,env);
    if(nativePublicPath(url.pathname))return nativePublicGateway(request,env);
    if(url.pathname===liveCouncilPath) return productionGateway({enabled:liveCouncilEnabled(env),testMode:env.JONAXI_TEST_MODE==="true",rooms:env.COUNCIL_LIVE_ROOMS,attachmentsEnabled:env.COUNCIL_FREE_PLAN_VERIFIED==="true"&&env.COUNCIL_ATTACHMENTS_ENABLED==="true",ownerSession:()=>verifiedOwner(env,token),waitUntil:ctx?.waitUntil?.bind(ctx)})(request);
    if (url.pathname === "/api/jarvis/chat") {
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="POST") return reply({error:"Méthode interdite"},405);
      if(request.headers.get("Origin")!==url.origin || !request.headers.get("Content-Type")?.startsWith("application/json")) return reply({error:"Requête interdite"},403);
      if(env.JARVIS_FREE_ENABLED!=="true" || !env.AI) return reply({error:"Moteur gratuit non activé"},503);
      try {
        const raw=await request.text();if(raw.length>6000)return reply({error:"Demande trop longue"},413);
        const x=JSON.parse(raw);const message=typeof x.message==="string"?x.message.trim():"";
        if(!message||message.length>1500)return reply({error:"Demande invalide"},400);
        const result=await env.AI.run("@cf/google/gemma-4-26b-a4b-it",{messages:[{role:"system",content:"Tu es JONAXI, assistant technique. Réponds en français, en trois lignes maximum. Ne prétends pas avoir exécuté des actions. Aucun accès aux données personnelles ni aux autres agents."},{role:"user",content:message}],max_completion_tokens:256,chat_template_kwargs:{enable_thinking:false},store:false});
        const asText=v=>typeof v==="string"?v.trim():Array.isArray(v)?v.filter(c=>c?.type==="text"||c?.type==="output_text").map(c=>typeof c.text==="string"?c.text:"").join("").trim():"";const answer=[asText(result?.response),asText(result?.choices?.[0]?.message?.content),asText(result?.output_text),asText(Array.isArray(result?.output)?result.output.flatMap(o=>Array.isArray(o?.content)?o.content:[]):[])].find(Boolean)||"";if(typeof answer!=="string"||!answer.trim())return reply({error:"Réponse IA vide ou format non reconnu"},502);
        return reply({answer,engine:"Cloudflare Workers AI"});
      }catch(e){const detail=String(e?.message||"");const code=detail.match(/\b[1-9][0-9]{3}\b/)?.[0];const kind=/quota|neurons|rate.limit/i.test(detail)?"Quota ou limite":/model|deprecated/i.test(detail)?"Modèle indisponible":/auth|permission|forbidden/i.test(detail)?"Autorisation refusée":"Erreur Cloudflare";return reply({error:kind+(code?" ("+code+")":"")+". Aucun recours payant."},503);}
    }
    if (url.pathname === "/api/mail-attachment") {
      if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
      const id=url.searchParams.get("id")||"";
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return reply({error:"Identifiant invalide"},400);
      if(!env.NOTION_TOKEN)return reply({error:"Connexion absente"},503);
      try{
        const u=await fetch("https://api.notion.com/v1/blocks/"+id,{headers:{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"}});
        if(!u.ok)return reply({error:"Fichier indisponible"},404);
        const b=await u.json();
        if(b.parent?.page_id!=="433c3da5-045b-8104-99a5-cec249b32ddd"||!["pdf","file"].includes(b.type)||b[b.type]?.type!=="file")return reply({error:"Fichier hors périmètre"},403);
        const source=new URL(b[b.type].file.url);
        if(source.protocol!=="https:")return reply({error:"Source invalide"},502);
        return new Response(null,{status:302,headers:{Location:source.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
      }catch{return reply({error:"Fichier indisponible"},502);}
    }
    if (url.pathname === "/api/modules/messagerie") return messagerieRoute(request,env,token,reply);
    if (url.pathname === "/api/modules/veilles") return veillesRoute(request,env,token,reply);
    if (url.pathname === "/api/modules/projets") {
      if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
      return projectsRoute(request,env,reply);
    }
    if (url.pathname === "/api/modules/agenda") return agendaRoute(request,env,token,reply);
    if (url.pathname === "/api/modules/resume") return resumeRoute(request,env,token,reply);
    if (url.pathname === "/api/jarvis/status") {
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
      return reply({openai:!!env.OPENAI_API_KEY,claude:!!env.ANTHROPIC_API_KEY,notion:!!env.NOTION_TOKEN,workersAI:!!env.AI,freeEnabled:env.JARVIS_FREE_ENABLED==="true",mode:"configuration"});
    }
    if(url.pathname.startsWith("/api/prod-mail-relay/")){
      const agent=["claim","finish","enroll"].includes(url.pathname.split("/").at(-1));
      return prodRelayRoute(request,env,reply,!agent&&await validSession(env.AUTH_DB,token));
    }
    if(url.pathname.startsWith(portraitPath))return portraitResponse(request,env,await validSession(env.AUTH_DB,token));
    if(url.pathname===FEEDBACK_PATH){
      const authenticated=feedbackEnabled(env,url)&&await validSession(env.AUTH_DB,token);
      return actionFeedbackRoute(request,env,reply,{authenticated});
    }
    if (url.pathname === "/api/action-drafts") {
      if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
      const preview=url.searchParams.get("view")==="preview";
      return actionDraftRoute(request,env,preview?(data,status)=>reply(data.draft?{preview:{subject:data.draft.subject,to:data.draft.to}}:data,status):reply);
    }
    if (url.pathname==="/api/modules/actions") {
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
if(!x||typeof x.id!=="string"||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x.id)||!["Approuvé","Refusé","À revoir"].includes(x.status))return reply({error:"Décision invalide"},400);
const nh={Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28","Content-Type":"application/json"};
const base="https://api.notion.com/v1/blocks/"+x.id;
const old=await fetch(base,{headers:nh});if(!old.ok)return reply({error:"Notion HTTP "+old.status},502);
const b=await old.json();if(b.parent?.page_id!=="433c3da5-045b-8141-9889-cc9b4aa87084"||b.type!=="paragraph")return reply({error:"Bloc hors périmètre"},403);
const t=(b.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("");const parts=t.split(" | ");
if(parts.length<5||!/^ACT-[A-Z0-9-]+$/.test(parts[0])||!["Axicron","Onicron"].includes(parts[1])||!(parts[3]==="À valider"||(parts[3]==="Approuvé"&&x.status==="À revoir"&&isDraftActionKey(parts[0])))||t!==x.expected)return reply({error:"Demande modifiée ou déjà traitée"},409);
const checklist=recipeChecks(parts);
if(parts[0]==="ACT-RECETTE-JONAXI-20261213"&&x.status==="Approuvé"&&(!checklist.length||!Array.isArray(x.checked)||JSON.stringify(x.checked)!==JSON.stringify(checklist.map(k=>k.id))))return reply({error:"Coche les cinq vérifications avant de valider la recette."},400);
const proposal=typeof x.proposal==="string"?x.proposal.trim():"", draftAction=isDraftActionKey(parts[0]), textLimit=draftAction?500:3000;if(x.status==="À revoir"&&(!proposal||proposal.includes(" | ")))return reply({error:"Indique un retour sans séparateur de fiche ( | )."},400);if(x.status==="À revoir"&&proposal.length>textLimit)return reply({error:"Retour trop long : "+textLimit+" caractères maximum. Aucun changement effectué."},413);let release=null;if(isDraftActionKey(parts[0])){
const draft=await draftFromCard(parts,nh);
if(!draft||draft.revision!==x.draftRevision)return reply({error:"Le brouillon a changé ou n’a pas été relu. Rouvre la fiche."},409);
if(!parts.includes("Révision de brouillon relue : "+draft.revision))parts.push("Révision de brouillon relue : "+draft.revision);
}
parts[3]=x.status;parts.push("Décision Maître Jedi "+new Date().toISOString());if(x.status==="À revoir")parts.push("Contre-proposition : "+proposal);const value=parts.join(" | ");if(value.length>(draftAction?2000:9000))return reply({error:"La fiche complète est trop longue. Aucun changement effectué."},413);
if(x.status==="À revoir"&&isDraftActionKey(parts[0])){release=await lockDraftRevision(env,parts,x.id,x.draftRevision);if(!release)return reply({error:"L’envoi est déjà pris en charge ou en attente. Aucun changement effectué."},409);}
let feedbackLock=null;
try{
 if(feedbackEnabled(env,url)&&feedbackCard(t.split(" | "))){
  feedbackLock=await acquireFeedbackLock(env,x.id,t);
  if(!feedbackLock)return reply({error:"Retour en cours ou résultat à vérifier. Recharge la fiche."},409);
  const latest=await fetch(base,{headers:nh});const exact=latest.ok?await latest.json():null;
  if(!exact||exact.id!==x.id||exact.archived||exact.in_trash||exact.parent?.page_id!==b.parent.page_id||exact.type!=="paragraph"||(exact.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("")!==t){await feedbackLock.state('stale');return reply({error:"La fiche a changé. Aucun changement effectué."},409);}
 }
 const rich_text=draftAction?[{type:"text",text:{content:value}}]:Array.from(value.matchAll(/[\s\S]{1,950}/gu),m=>({type:"text",text:{content:m[0]}}));
 const u=await fetch(base,{method:"PATCH",headers:nh,body:JSON.stringify({paragraph:{rich_text}})});
 if(!u.ok){if(feedbackLock)await feedbackLock.state('verify');return reply({error:"Écriture à vérifier (Notion HTTP "+u.status+"). Recharge la fiche avant tout nouvel essai."},502);}
 if(!draftAction){const read=await fetch(base,{headers:nh});const saved=read.ok?await read.json():null;const verified=saved?.id===x.id&&saved.parent?.page_id===b.parent.page_id&&!saved.archived&&!saved.in_trash&&saved.type==="paragraph"&&(saved.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("")===value;if(!verified){if(feedbackLock)await feedbackLock.state('verify');return reply({error:"Retour à vérifier. Recharge la fiche avant tout nouvel essai."},502);}}
 if(feedbackLock)await feedbackLock.state('done');
 return reply(draftAction?{ok:true}:{ok:true,actionText:value});
}catch(e){if(feedbackLock)await feedbackLock.state('verify').catch(()=>{});throw e;}finally{if(release)await release();}
}const id=({"/api/modules/actions":"433c3da5-045b-8141-9889-cc9b4aa87084","/api/modules/agenda":"433c3da5-045b-8125-bb17-ee942e7ae6f8"})[url.pathname];const items=[];let cursor="";let pages=0;do{const u=await fetch("https://api.notion.com/v1/blocks/"+id+"/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"}});if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);const x=await u.json();for(const b of x.results||[]){const t=(b[b.type]?.rich_text||[]).map(v=>v.plain_text||"").join("");if(t)items.push({id:b.id,type:b.type,text:t});}cursor=x.has_more?x.next_cursor:"";pages++;}while(cursor&&pages<5);return reply({items,partial:!!cursor,source:"Notion — synthèse, pas de synchronisation directe",...(feedbackEnabled(env,url)?{attachmentFeedback:true}:{}),...(batchMailReady(env)&&url.origin==="https://jonaxi-api.damiendethoor.workers.dev"?{batchMail:true}:{})});}catch{return reply({error:"Lecture indisponible"},502);}
}
    if (url.pathname === "/api/council") {
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(!["GET","POST"].includes(request.method)) return reply({error:"Méthode interdite"},405);
      const key=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
      if(!key) return reply({error:"Connexion Notion absente"},503);
      const endpoint="https://api.notion.com/v1/blocks/433c3da5-045b-814a-a705-e7ecd2851999/children";
      const nh={"Authorization":"Bearer "+key,"Notion-Version":"2022-06-28","Content-Type":"application/json"};
      try {
        if(request.method==="POST"){
          if(request.headers.get("Origin")!==url.origin || !request.headers.get("Content-Type")?.startsWith("application/json")) return reply({error:"Requête interdite"},403);
          const x=await request.json();
          if(x.action==="status"){
const states=["À traiter","En cours","Terminé","Bloqué"];
if(typeof x.id!=="string"||! /^[0-9a-f-]{36}$/i.test(x.id)||!states.includes(x.status))return reply({error:"Statut invalide"},400);
const base="https://api.notion.com/v1/blocks/"+x.id;
const old=await fetch(base,{headers:nh});if(!old.ok)return reply({error:"Notion HTTP "+old.status},502);
const b=await old.json();const t=(b.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("");
if((b.parent?.block_id||b.parent?.page_id)!=="433c3da5-045b-814a-a705-e7ecd2851999")return reply({error:"Bloc hors périmètre"},403);
const parts=t.split(" | ");if(!t.startsWith("Maître Jedi → ")||parts.length<4||!states.includes(parts[2]))return reply({error:"Mission invalide"},400);
parts[2]=x.status;const u=await fetch(base,{method:"PATCH",headers:nh,body:JSON.stringify({paragraph:{rich_text:[{type:"text",text:{content:parts.join(" | ")}}]}})});return reply(u.ok?{ok:true}:{error:"Notion HTTP "+u.status},u.ok?200:502);
}
const message=typeof x.message==="string"?x.message.trim():"";
          if(!message || message.length>1500 || !["Onicron","Axicron","Conseil Jedi"].includes(x.to)) return reply({error:"Message invalide"},400);
          const requestId=x.requestId;if(requestId!==undefined){if(typeof requestId!=="string"||! /^[0-9a-f-]{36}$/i.test(requestId))return reply({error:"Identifiant invalide"},400);let cursor="";do{const check=await fetch(endpoint+"?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:nh});if(!check.ok)return reply({error:"Vérification indisponible"},502);const page=await check.json();for(const block of page.results||[]){const text=(block.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join("");if(text.endsWith(" [ref:"+requestId+"]"))return reply({ok:true,duplicate:true});}cursor=page.has_more?page.next_cursor:"";}while(cursor);}if(requestId){await env.AUTH_DB.prepare("CREATE TABLE IF NOT EXISTS council_instruction_locks (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)").run();const lock=await env.AUTH_DB.prepare("INSERT OR IGNORE INTO council_instruction_locks (id,created_at) VALUES (?,?)").bind(requestId,Date.now()).run();if(lock.meta?.changes!==1)return reply({error:"Consigne déjà en cours ou résultat à vérifier"},409);}const t="Maître Jedi → "+x.to+" | "+new Date().toISOString()+" | À traiter | "+message+(requestId?" [ref:"+requestId+"]":"");
          const u=await fetch(endpoint,{method:"PATCH",headers:nh,body:JSON.stringify({children:[{object:"block",type:"paragraph",paragraph:{rich_text:[{type:"text",text:{content:t}}]}}]})});
          if(requestId&&[400,401,403,404,429].includes(u.status)){await env.AUTH_DB.prepare("DELETE FROM council_instruction_locks WHERE id=?").bind(requestId).run();}return reply(u.ok?{ok:true}:{error:"Notion HTTP "+u.status},u.ok?200:502);
        }
        let cursor="",items=[];
        do {
          const u=await fetch(endpoint+"?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:nh});
          if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);
          const x=await u.json();
          for(const b of x.results||[]){const t=(b[b.type]?.rich_text||[]).map(v=>v.plain_text||"").join("");if(t)items.push({id:b.id,type:b.type,text:t});}
          cursor=x.has_more?x.next_cursor:"";
        }while(cursor&&items.length<1000);
        if(url.searchParams.get("view")==="mail-receipts"){
          const receipts=await confirmedMailReceipts(items,env.AUTH_DB);
          return reply({ids:receipts.ids,partial:!!cursor||receipts.partial});
        }
        return reply({items,partial:!!cursor});
      }catch{return reply({error:"Connexion Conseil Jedi indisponible"},502);}
    }
    if (url.pathname === "/api/notion/status") {
      if(request.method !== "GET") return reply({error:"Method not allowed"},405);
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Unauthorized"},401);
      const notionToken=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
      if(!notionToken) return reply({connected:false,reason:"Secret absent"},503);
      if(!/^[A-Za-z0-9_-]+$/.test(notionToken)) return reply({connected:false,reason:"Format du jeton incorrect : recopier uniquement le jeton API"},503);
      try {
        const upstream=await fetch("https://api.notion.com/v1/pages/433c3da5-045b-81c3-9b75-f1a21799770c",{method:"GET",headers:{"Authorization":"Bearer "+notionToken,"Notion-Version":"2022-06-28","Accept":"application/json"},redirect:"manual"});
        if(upstream.status===404){
          const identity=await fetch("https://api.notion.com/v1/users/me",{headers:{"Authorization":"Bearer "+notionToken,"Notion-Version":"2022-06-28"},redirect:"manual"});
          return reply({connected:false,reason:identity.ok?"Jeton reconnu ; page inaccessible (404)": "Vérification du jeton HTTP "+identity.status},502);
        }
        return reply({connected:upstream.ok,reason:upstream.ok?"Accès au centre JONAXI confirmé":"Notion HTTP "+upstream.status},upstream.ok?200:502);
      } catch(e) {
        const msg=String(e?.message||"");
        const reason=/header/i.test(msg)?"En-tête HTTP invalide":/redirect/i.test(msg)?"Redirection Notion":/network|fetch|connect|dns|tls/i.test(msg)?"Échec réseau Cloudflare vers Notion":"Exception de requête Notion";
        return reply({connected:false,reason},502);
      }
    }
    const directModule = /^\/modules\/(resume|agenda|actions|messagerie|projets|veilles|dialogue)$/.exec(url.pathname)?.[1];
    if(request.method==="GET"&&directModule)return Response.redirect(new URL("/face?open="+directModule,url),303);
    if (url.pathname==="/session" || url.pathname==="/cockpit" || url.pathname==="/logout") {
      if(url.pathname==="/logout"){
        if(request.method!=="POST" || request.headers.get("Origin")!==(env.JONAXI_TEST_MODE==="true"?"https://jonaxi-test.damiendethoor.workers.dev":"https://jonaxi-api.damiendethoor.workers.dev")) return reply({error:"Forbidden"},403);
        await revokeSession(env.AUTH_DB,token);
        return new Response(null,{status:204,headers:{"Set-Cookie":"__Host-jonaxi=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0","Cache-Control":"no-store"}});
      }
      if(request.method!=="GET")return reply({error:"Not found"},404);
      const ok=await validSession(env.AUTH_DB,token);
      if(url.pathname==="/session")return reply({authenticated:ok},ok?200:401);
      if(!ok || url.searchParams.get("fresh")!=="1")return Response.redirect(new URL(url.searchParams.get("open")==="actions"?"/face?open=actions":url.searchParams.get("open")==="conseil-archives"&&env.JONAXI_TEST_MODE!=="true"?"/face?open=conseil-archives":url.searchParams.get("open")==="resume"?"/face?open=resume":url.searchParams.get("open")==="agenda"?"/face?open=agenda":["messagerie","projets","veilles","dialogue"].includes(url.searchParams.get("open"))?"/face?open="+url.searchParams.get("open"):"/face",url),303);
      return cockpitResponse();
    }
    if (request.method==="GET" && (url.pathname==="/face" || url.pathname==="/face.js")) {
      return new Response(url.pathname==="/face"?"<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>JONAXI Face ID</title><style>body{background:#07121e;color:#b4f1ff;font:18px system-ui;max-width:480px;margin:40px auto;padding:20px}button,input{box-sizing:border-box;width:100%;padding:15px;margin:8px 0;font:inherit;border:1px solid #52dcff;border-radius:12px;background:#102b40;color:white}h1{color:#52dcff;letter-spacing:5px}</style><h1>JONAXI</h1><h2>Accès Face ID</h2><input id=\"key\" type=\"password\" placeholder=\"Clé personnelle (première fois)\" autocomplete=\"current-password\"><button id=\"register\">Enregistrer ma clé d’accès</button><button id=\"login\">Connexion Face ID</button><p id=\"status\" role=\"status\"></p><script src=\"/face.js\" defer></script></html>":"const $=id=>document.getElementById(id);const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));const enc=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');async function post(path,body,key){const r=await fetch('/passkeys/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)});if(!r.ok)throw Error('Erreur '+r.status);return r.json()}async function run(reg){$('register').disabled=$('login').disabled=true;try{if(!window.PublicKeyCredential)throw Error('Clés d’accès indisponibles');const key=reg?$('key').value:'';if(reg&&!key)throw Error('Saisis ta clé personnelle');$('key').value='';$('status').textContent='Vérification…';const path=reg?'register':'login';const {options,id}=await post(path+'/options',{},key);options.challenge=dec(options.challenge);if(reg){options.user.id=dec(options.user.id);for(const c of options.excludeCredentials||[])c.id=dec(c.id)}else for(const c of options.allowCredentials||[])c.id=dec(c.id);const c=await navigator.credentials[reg?'create':'get']({publicKey:options});const response=typeof c.toJSON==='function'?c.toJSON():{id:c.id,rawId:enc(c.rawId),type:c.type,clientExtensionResults:c.getClientExtensionResults(),response:reg?{clientDataJSON:enc(c.response.clientDataJSON),attestationObject:enc(c.response.attestationObject),transports:c.response.getTransports?.()||[]}:{clientDataJSON:enc(c.response.clientDataJSON),authenticatorData:enc(c.response.authenticatorData),signature:enc(c.response.signature),userHandle:c.response.userHandle?enc(c.response.userHandle):null}};const result=await post(path+'/verify',{id,response},key);$('status').textContent=reg&&result.registered?'Clé enregistrée. Appuie sur Connexion Face ID.':result.authenticated?(location.replace('/cockpit?fresh=1'+(new URLSearchParams(location.search).get('open')==='actions'?'&open=actions':new URLSearchParams(location.search).get('open')==='conseil-archives'&&location.origin==='https://jonaxi-api.damiendethoor.workers.dev'?'&open=conseil-archives':new URLSearchParams(location.search).get('open')==='resume'?'&open=resume':new URLSearchParams(location.search).get('open')==='agenda'?'&open=agenda':['messagerie','projets','veilles','dialogue'].includes(new URLSearchParams(location.search).get('open'))?'&open='+new URLSearchParams(location.search).get('open'):'')),'Connexion Face ID validée.'):'Réponse inattendue'}catch(e){$('status').textContent=reg?e.message:'Appuie sur Connexion Face ID pour continuer.'}finally{$('register').disabled=$('login').disabled=false}}$('register').onclick=()=>run(true);$('login').onclick=()=>run(false);let attempted=false;function autoLogin(){if(attempted||document.visibilityState!=='visible')return;attempted=true;run(false)}document.addEventListener('visibilitychange',autoLogin);addEventListener('pageshow',autoLogin);autoLogin();",{headers:{"Content-Type":url.pathname==="/face"?"text/html; charset=utf-8":"application/javascript; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
    }
    if (url.pathname.startsWith("/passkeys/")) {
      let authorized=false;
      const supplied=request.headers.get("Authorization")||"";
      if (typeof env.JONAXI_AUTH_KEY==="string" && env.JONAXI_AUTH_KEY.length>=32 && supplied.startsWith("Bearer ") && supplied.length<=1024) {
        const enc=new TextEncoder();
        const a=await crypto.subtle.digest("SHA-256",enc.encode(supplied.slice(7)));
        const b=await crypto.subtle.digest("SHA-256",enc.encode(env.JONAXI_AUTH_KEY));
        authorized=crypto.subtle.timingSafeEqual(a,b);
      }
      return passkey(request,env,authorized);
    }
    if (request.method !== "GET") return reply({error:"Not found"},404);
    if (url.pathname === "/health/db") {
      try {
        const result = await env.AUTH_DB.prepare("SELECT 1 AS ok").first();
        return reply({database: result?.ok === 1 ? "online" : "unavailable"}, result?.ok === 1 ? 200 : 503);
      } catch { return reply({database:"unavailable"},503); }
    }
    if (url.pathname === "/") return reply({service:"JONAXI",status:"online",version:"1.2",notion:"pending"});
    if (url.pathname !== "/auth") return reply({error:"Not found"},404);
    if (typeof env.JONAXI_AUTH_KEY !== "string" || env.JONAXI_AUTH_KEY.length < 32) return reply({error:"Authentication unavailable"},503);
    const supplied = request.headers.get("Authorization") || "";
    if (!supplied.startsWith("Bearer ") || supplied.length > 1024) return reply({error:"Unauthorized"},401);
    const enc = new TextEncoder();
    const a = await crypto.subtle.digest("SHA-256",enc.encode(supplied.slice(7)));
    const b = await crypto.subtle.digest("SHA-256",enc.encode(env.JONAXI_AUTH_KEY));
    if (!crypto.subtle.timingSafeEqual(a,b)) return reply({error:"Unauthorized"},401);
    return reply({authenticated:true,service:"JONAXI"});
  }
};
