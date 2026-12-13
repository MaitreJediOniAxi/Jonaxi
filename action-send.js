import {draftFixtureAction,fixtureDraft,draftFromCard} from "./action-drafts.js";
const ACTIONS="433c3da5-045b-8141-9889-cc9b4aa87084";
const MAIL="433c3da5-045b-8104-99a5-cec249b32ddd";
const BASE="https://api.notion.com/v1/blocks/";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX=/^[0-9a-f]{64}$/i;
const REF=/^[A-Za-z0-9_-]{18,500}$/;
const fakeFolder="Immobilier (simulation)";
const fakeChoices=[
  {id:"sim-immobilier",label:fakeFolder},
  {id:"sim-appartement",label:"Immobilier / Appartement (simulation)"},
  {id:"sim-documents",label:"Documents (simulation)"}
];
function allowedChoice(c){
  return c&&typeof c.id==="string"&&REF.test(c.id)&&typeof c.label==="string"&&c.label.trim()===c.label&&c.label.length>0&&c.label.length<=150&&!/[\r\n]/.test(c.label)&&!c.label.includes(" | ");
}
function chosenFrom(choices,input){
  const found=choices.filter(c=>c.label===input.folder&&(input.destination===undefined||input.destination===c.id));
  return found.length===1?found[0]:null;
}

const pending=new Set();
export function sendPlanFromCard(parts){
  const read=(prefix)=>{const a=parts.filter(s=>s.startsWith(prefix));return a.length===1?a[0].slice(prefix.length):null;};
  const source=read("Original iCloud : "), destination=read("Dossier iCloud : "),folder=read("Dossier affiché : ");
  if(!REF.test(source||"")||!REF.test(destination||"")||!folder||folder.length>150||/[\r\n]/.test(folder))return null;
  const options=[{id:destination,label:folder}], extras=read("Classements possibles : ");
  if(extras){
    let parsed;try{parsed=JSON.parse(extras)}catch{return null;}
    if(!Array.isArray(parsed)||parsed.length>10||parsed.some(x=>!allowedChoice(x)))return null;
    for(const c of parsed)if(!options.some(x=>x.id===c.id||x.label===c.label))options.push({id:c.id,label:c.label});
  }
  return {source,destination,folder,options,markRead:true};
}
export function sendIsReady(env){
  return env.JONAXI_MAIL_RELAY_ENABLED==="true"&&typeof env.JONAXI_MAIL_APPROVAL_PKCS8==="string"&&!!env.JONAXI_MAIL_APPROVAL_PKCS8&&typeof env.JONAXI_MAIL_APPROVAL_SPKI==="string"&&!!env.JONAXI_MAIL_APPROVAL_SPKI;
}
export function sendPresentation(parts,env){
  if(env.JONAXI_TEST_MODE==="true")return {available:true,simulation:true,folder:fakeFolder,destination:"sim-immobilier",options:fakeChoices,markRead:true};
  const plan=sendPlanFromCard(parts);
  return plan&&sendIsReady(env)?{available:true,simulation:false,folder:plan.folder,destination:plan.destination,options:plan.options,markRead:true}:{available:false};
}
const bytes=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const encode=a=>btoa(String.fromCharCode(...new Uint8Array(a))).replaceAll("+","-").replaceAll("/","_").replace(/=+$/g,"");
const encodeText=s=>new TextEncoder().encode(s);
const notionText=s=>({type:"text",text:{content:s}});
export async function makeSignedReceipt({privateKey,publicKey,receipt}){
  const alg={name:"ECDSA",namedCurve:"P-256"};
  const k=await crypto.subtle.importKey("pkcs8",bytes(privateKey),alg,false,["sign"]);
  const pub=await crypto.subtle.importKey("spki",bytes(publicKey),alg,false,["verify"]);
  const body=encodeText(JSON.stringify(receipt));
  const signature=await crypto.subtle.sign({name:"ECDSA",hash:"SHA-256"},k,body);
  if(!await crypto.subtle.verify({name:"ECDSA",hash:"SHA-256"},pub,signature,body))throw Error("Clés divergentes");
  return {payload:encode(body),signature:encode(signature)};
}
async function receiptExists(headers,id){
  let cursor=null;const seen=new Set();
  for(let p=0;p<16;p++){
    const u=new URL(BASE+MAIL+"/children");u.searchParams.set("page_size","100");if(cursor)u.searchParams.set("start_cursor",cursor);
    const r=await fetch(u,{headers});
    if(!r.ok)throw Error("Lecture des autorisations indisponible");
    const x=await r.json();if(!Array.isArray(x.results))throw Error("Réponse incomplète");
    if(x.results.some(block=>(block.paragraph?.rich_text||[]).map(t=>t.plain_text||"").join("").startsWith("MAIL-SEND-AUTH-V1 | "+id+" | ")))return true;
    if(!x.has_more)return false;
    cursor=x.next_cursor;if(!cursor||seen.has(cursor))throw Error("Liste incomplète");seen.add(cursor);
  }
  throw Error("Liste incomplète");
}
export async function actionSendRoute(request,env,reply){
  const url=new URL(request.url);
  if(url.pathname==="/api/action-send/key"){
    if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
    if(!sendIsReady(env)||env.JONAXI_TEST_MODE==="true")return reply({error:"Relais iCloud non connecté."},503);
    return reply({algorithm:"ES256",spki:env.JONAXI_MAIL_APPROVAL_SPKI});
  }
  if(request.method!=="POST")return reply({error:"Méthode interdite"},405);
  if(request.headers.get("Origin")!==url.origin||!request.headers.get("Content-Type")?.startsWith("application/json"))return reply({error:"Requête interdite"},403);
  const raw=await request.text();if(raw.length>6500)return reply({error:"Demande trop longue"},413);
  let x;try{x=JSON.parse(raw)}catch{return reply({error:"Demande invalide"},400)}
  if(!x||x.confirm!=="send-copy-and-file-read"||!HEX.test(x.revision||"")||x.markRead!==true)return reply({error:"Confirmation explicite requise"},400);
  if(env.JONAXI_TEST_MODE==="true"){
    if(x.id!=="simulation-draft"||x.expected!==draftFixtureAction||x.revision!==(await fixtureDraft()).revision||!chosenFrom(fakeChoices,x))return reply({error:"Simulation invalide ou brouillon modifié"},409);
    return reply({ok:true,simulation:true,sent:false,filed:false,markedRead:false});
  }
  if(!sendIsReady(env))return reply({error:"Le relais d’envoi iCloud n’est pas encore connecté."},503);
  if(!UUID.test(x.id||""))return reply({error:"Action invalide"},400);
  if(!env.NOTION_TOKEN)return reply({error:"Connexion Notion absente"},503);
  const headers={Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28","Content-Type":"application/json"};
  let job;
  try {
    const act=await fetch(BASE+x.id,{headers});if(!act.ok)return reply({error:"Action introuvable"},404);
    const b=await act.json();if(b.type!=="paragraph"||b.parent?.page_id!==ACTIONS||b.archived||b.in_trash)return reply({error:"Action hors périmètre"},403);
    const text=(b.paragraph?.rich_text||[]).map(v=>v.plain_text||"").join(""),parts=text.split(" | ");
    if(text!==x.expected||!["À valider","Approuvé"].includes(parts[3]))return reply({error:"Action modifiée ou déjà traitée"},409);
    const draft=await draftFromCard(parts,headers),plan=sendPlanFromCard(parts);
    const chosen=plan?chosenFrom(plan.options,x):null;
    if(!draft||draft.revision!==x.revision||!plan||!chosen)return reply({error:"Le texte, les destinataires ou le classement ont changé. Rouvre la fiche."},409);
    if(parts[3]==="Approuvé"&&!parts.includes("Révision de brouillon relue : "+draft.revision))return reply({error:"Le texte a changé depuis sa validation. Relis le brouillon."},409);
    job=await makeJobId(x.id,x.revision);
    if(pending.has(job))return reply({error:"Autorisation en cours d’enregistrement"},409);
    pending.add(job);
    try {
      if(await receiptExists(headers,job))return reply({ok:true,queued:true,replayed:true,sent:false});
      const issuedAt=new Date().toISOString();
      const cardHash=await makeJobId(x.id,text);
      const ticket={intent:"send-one-approved-mail",job,cardHash,actionId:x.id,actionKey:parts[0],revision:x.revision,from:draft.from,to:draft.to,subject:draft.subject,source:plan.source,destination:chosen.id,folder:chosen.label,markRead:true,issuedAt,expiresAt:new Date(Date.parse(issuedAt)+3600000).toISOString()};
      const signed=await makeSignedReceipt({privateKey:env.JONAXI_MAIL_APPROVAL_PKCS8,publicKey:env.JONAXI_MAIL_APPROVAL_SPKI,receipt:ticket});
      const record="MAIL-SEND-AUTH-V1 | "+job+" | "+JSON.stringify(signed);
      if(record.length>1950)return reply({error:"Autorisation trop longue"},413);
      const u=await fetch(BASE+MAIL+"/children",{method:"PATCH",headers,body:JSON.stringify({children:[{object:"block",type:"paragraph",paragraph:{rich_text:[notionText(record)]}}]})});
      if(!u.ok)return reply({error:"Autorisation non enregistrée"},502);
      const written=await u.json();
      if(!Array.isArray(written.results)||written.results.length!==1)return reply({error:"Autorisation non confirmée. Réessaie sans modifier la demande."},502);
      return reply({ok:true,queued:true,sent:false});
    }finally{pending.delete(job);}
  }catch{return reply({error:"Autorisation d’envoi indisponible."},502);}
}
async function makeJobId(id,revision){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",encodeText(id+"|"+revision))),x=>x.toString(16).padStart(2,"0")).join("");
}
