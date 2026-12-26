// Dialogue technical assistant. The real session guard remains in the dispatcher.
export async function dialogueChatRoute(request,env,reply){
const url=new URL(request.url);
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

export async function dialogueStatusRoute(request,env,reply){
      if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
      return reply({openai:!!env.OPENAI_API_KEY,claude:!!env.ANTHROPIC_API_KEY,notion:!!env.NOTION_TOKEN,workersAI:!!env.AI,freeEnabled:env.JARVIS_FREE_ENABLED==="true",mode:"configuration"});
}
