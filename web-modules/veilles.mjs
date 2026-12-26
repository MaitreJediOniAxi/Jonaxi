import {validSession} from "../passkey-storage.js";

// Independent private read-only module. Existing session and response contract.
export async function veillesRoute(request,env,token,reply){
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET") return reply({error:"Méthode interdite"},405);
      const notionToken=typeof env.NOTION_TOKEN==="string"?env.NOTION_TOKEN.trim():"";
      if(!notionToken) return reply({error:"Connexion Notion absente"},503);
      const source="https://app.notion.com/p/433c3da5045b81daab0cf9ceebc55c30";
      const items=new Map(), watches=new Map();
      try {
        let cursor="",pages=0;
        do {
          const endpoint=new URL("https://api.notion.com/v1/blocks/433c3da5-045b-81da-ab0c-f9ceebc55c30/children");
          endpoint.searchParams.set("page_size","100");
          if(cursor) endpoint.searchParams.set("start_cursor",cursor);
          const upstream=await fetch(endpoint,{headers:{Authorization:"Bearer "+notionToken,"Notion-Version":"2022-06-28"}});
          if(!upstream.ok) return reply({error:"Impossible de lire la page Veilles dans Notion (HTTP "+upstream.status+").",source},502);
          const page=await upstream.json();
          if(!Array.isArray(page.results)|| (page.has_more&&typeof page.next_cursor!=="string")) throw Error("Réponse Notion invalide");
          for(const block of page.results){
            if(block.type!=="paragraph") continue;
            const rich=block.paragraph?.rich_text;
            if(!Array.isArray(rich)) continue;
            const parts=rich.map(part=>{
              let href;
              try {const link=new URL(part.href);if(link.protocol==="https:"&&!link.username&&!link.password) href=link.href;} catch {}
              return {text:typeof part.plain_text==="string"?part.plain_text:"",href};
            });
            const line=parts.map(part=>part.text).join("");
            const definition=/^VEILLE-SUIVI\s*\|\s*([A-Z0-9-]+)\s*\|\s*(Active|Pause|Terminée)\s*\|\s*([^|]{1,120})\s*\|\s*([^|]{1,150})$/i.exec(line.trim());
            if(definition){const key=definition[1].toUpperCase();watches.set(key,{key,state:definition[2].toLowerCase(),title:definition[3].trim(),cadence:definition[4].trim()});continue;}
            const match=/^\s*(VEILLE-[A-Z0-9-]+-(\d{4}-\d{2}-\d{2}))\s*\|\s*[^|]+\s*\|\s*Veille\s*\|\s*/i.exec(line);
            if(!match) continue;
            let skip=match[0].length;
            const body=parts.flatMap(part=>{
              const text=part.text.slice(skip);
              skip=Math.max(0,skip-part.text.length);
              return text?[{...part,text}]:[];
            });
            if(body.map(part=>part.text).join("").trim()) items.set(match[1].toUpperCase(),{id:match[1].toUpperCase(),date:match[2],parts:body});
          }
          cursor=page.has_more?page.next_cursor:"";
          pages++;
        }while(cursor&&pages<10);
        return reply({items:[...items.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id)),watches:[...watches.values()],partial:!!cursor,source});
      }catch{return reply({error:"Lecture de Veilles indisponible.",source},502);}
}
