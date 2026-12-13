const ACTIONS="433c3da5-045b-8141-9889-cc9b4aa87084";
const MAIL="433c3da5-045b-8104-99a5-cec249b32ddd";
const BASE="https://api.notion.com/v1/blocks/";
export const draftFixtureAction="ACT-DRAFT-TEST | Axicron | Relire le brouillon fictif | À valider | Aucun envoi en TEST | Exécutant : Axicron";
const fixture={actionKey:"ACT-DRAFT-TEST",from:"expediteur@example.test",to:["destinataire@example.test"],subject:"Recette JONAXI — courrier fictif",body:"Bonjour,\n\nCe texte sert uniquement à tester la validation dans JONAXI. Tu trouveras le plan de test en pièce jointe. Aucun message ne sera envoyé.\n\nCordialement,\nAxicron"};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const email=/^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/;
const author=x=>["Axicron","Onicron"].includes(x);
const textOf=b=>(b.paragraph?.rich_text||[]).map(x=>x.plain_text||"").join("");
export function isDraftActionKey(key){return typeof key==="string"&&/^ACT-DRAFT-[A-Z0-9-]{1,90}$/.test(key);}
function setupDraft(input,actionKey){
  if(!input||input.actionKey!==actionKey||typeof input.from!=="string"||input.from.length>254||!email.test(input.from))return null;
  if(!Array.isArray(input.to)||input.to.length<1||input.to.length>5||input.to.some(x=>typeof x!=="string"||x.length>254||!email.test(x)))return null;
  if(typeof input.subject!=="string"||!input.subject.trim()||input.subject.length>220||/[\r\n]/.test(input.subject))return null;
  if(typeof input.body!=="string"||!input.body.trim()||input.body.length>7500)return null;
  return {actionKey,from:input.from,to:input.to,subject:input.subject,body:input.body};
}
async function stamped(draft){
  const revision=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(draft)))),x=>x.toString(16).padStart(2,"0")).join("");
  return {...draft,revision};
}
export async function draftFromCard(parts,headers) {
  const key=parts[0],links=parts.filter(p=>p.startsWith("Brouillon privé : "));
  if(!isDraftActionKey(key)||!author(parts[1])||links.length!==1)return null;
  const id=links[0].slice("Brouillon privé : ".length);
  if(!uuid.test(id))return null;
  const response=await fetch(BASE+id,{headers});
  if(!response.ok)return null;
  const b=await response.json();
  if(b.type!=="paragraph"||b.parent?.page_id!==MAIL||b.archived||b.in_trash)return null;
  const p=textOf(b),prefix="MAIL-DRAFT-V1 | ";
  if(!p.startsWith(prefix)||p.length>16000)return null;
  let j;try{j=JSON.parse(p.slice(prefix.length))}catch{return null;}
  const draft=setupDraft(j,key);
  return draft?stamped(draft):null;
}
export async function fixtureDraft(){return stamped(fixture);}
export async function actionDraftRoute(request,env,reply,showSend=()=>({available:false})){
  if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
  const id=new URL(request.url).searchParams.get("id")||"";
  if(env.JONAXI_TEST_MODE==="true"){
    if(id!=="simulation-draft")return reply({error:"Seul le brouillon fictif est accessible en TEST"},403);
    return reply({draft:await fixtureDraft(),simulation:true,sendPlan:showSend([],env)});
  }
  if(!uuid.test(id))return reply({error:"Action invalide"},400);
  const key=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
  if(!key)return reply({error:"Connexion Notion absente"},503);
  const headers={Authorization:"Bearer "+key,"Notion-Version":"2022-06-28"};
  try{
    const response=await fetch(BASE+id,{headers});
    if(!response.ok)return reply({error:"Action introuvable"},404);
    const act=await response.json();
    if(act.type!=="paragraph"||act.parent?.page_id!==ACTIONS||act.archived||act.in_trash)return reply({error:"Action hors périmètre"},403);
    const parts=textOf(act).split(" | ");
    const draft=await draftFromCard(parts,headers);
    if(!draft)return reply({error:"Brouillon non disponible ou non rattaché à cette action"},404);
    return reply({draft,status:parts[3],sendPlan:showSend(parts,env)});
  }catch{return reply({error:"Lecture du brouillon indisponible"},502);}
}
