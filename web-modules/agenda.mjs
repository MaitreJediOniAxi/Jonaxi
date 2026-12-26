import {validSession} from "../passkey-storage.js";

// Independent read-only module, same private origin and session contract.
export async function agendaRoute(request,env,token,reply){
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET") return reply({error:"Méthode interdite"},405);
      if(!env.NOTION_TOKEN) return reply({error:"Connexion Notion absente"},503);
      try {
        const items=[];let cursor="";let pages=0;
        do {
          const u=await fetch("https://api.notion.com/v1/blocks/433c3da5-045b-8125-bb17-ee942e7ae6f8/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"}});
          if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);
          const x=await u.json();for(const b of x.results||[]){const t=(b[b.type]?.rich_text||[]).map(v=>v.plain_text||"").join("");if(t)items.push({type:b.type,text:t});}cursor=x.has_more?x.next_cursor:"";
        pages++;}while(cursor&&pages<5);
        return reply({items,partial:!!cursor,source:"Notion — agenda"});
      }catch{return reply({error:"Lecture indisponible"},502);}
}
