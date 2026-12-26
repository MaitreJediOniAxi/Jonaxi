import {validSession} from "../passkey-storage.js";

// Independent read-only module; retains the existing sorted briefing contract.
export async function resumeRoute(request,env,token,reply){
      if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
      if(!env.NOTION_TOKEN)return reply({error:"Connexion Notion absente"},503);
      try{let cursor="",items=[],pages=0;do{const res=await fetch("https://api.notion.com/v1/blocks/433c3da5-045b-81ba-9c17-fe68bffde748/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"}});if(!res.ok)return reply({error:"Lecture Résumé indisponible"},502);const x=await res.json();for(const b of x.results||[]){const text=(b[b.type]?.rich_text||[]).map(t=>t.plain_text||"").join("");if(/^RESUME-\d{4}-\d{2}-\d{2}-\d{2}\b/.test(text))items.push({type:b.type,text});}cursor=x.has_more?x.next_cursor:"";pages++;}while(cursor&&pages<10);items.sort((a,b)=>b.text.slice(0,20).localeCompare(a.text.slice(0,20)));return reply({items:items.slice(0,10),partial:!!cursor,source:"Synthèses Onicron / Axicron"});}catch{return reply({error:"Lecture Résumé indisponible"},502);}
}
