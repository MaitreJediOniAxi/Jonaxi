import {validSession} from "../passkey-storage.js";

// Independent private read-only module. Existing session and response contract.
export async function messagerieRoute(request,env,token,reply){
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET") return reply({error:"Méthode interdite"},405);
      if(!env.NOTION_TOKEN) return reply({error:"Connexion Notion absente"},503);
      try {
        const items=[],files=new Map(),labels=new Map();
        const blockId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let cursor="",pages=0,marker=null;
        do {
          const u=await fetch("https://api.notion.com/v1/blocks/433c3da5-045b-8104-99a5-cec249b32ddd/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{headers:{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"}});
          if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);
          const x=await u.json();
          for(const b of x.results||[]){
            const t=(b[b.type]?.rich_text||[]).map(v=>v.plain_text||"").join("");
            if(t)items.push({type:b.type,text:t});
            if(t.startsWith("MAIL-ATTACHMENT | ")){
              const parts=t.split(" | "),id=parts[1],name=parts[2];
              marker=(parts.length===3||parts.length===4&&blockId.test(parts[3]))&&id?.trim()&&name?.trim()
                ?{id,name,expected:parts.length===4?parts[3].toLowerCase():null,legacy:false}:null;
              continue;
            }
            if(marker&&!marker.legacy&&t.startsWith("file-upload://")){marker.legacy=true;continue;}
            if(marker&&["pdf","file"].includes(b.type)&&b[b.type]?.type==="file"&&blockId.test(b.id||"")){
              const key=b.id.toLowerCase(),label="MAIL-FILE | "+marker.id+" | "+marker.name;
              if(!marker.expected||marker.expected===key){
                if(!files.has(key))files.set(key,label);
                else if(files.get(key)!==label)files.set(key,null);
                if(!labels.has(label))labels.set(label,key);
                else if(labels.get(label)!==key)labels.set(label,null);
              }
            }
            marker=null;
          }
          cursor=x.has_more?x.next_cursor:"";
          pages++;
        }while(cursor&&pages<30);
        if(cursor)return reply({error:"Index messagerie incomplet"},503);
        for(const [key,label] of files)if(label&&labels.get(label)===key)items.push({type:"attachment",text:label,blockId:key});
        return reply({items,partial:false,source:"Notion — synthèse, pas iCloud en direct"});
      }catch{return reply({error:"Lecture indisponible"},502);}
}
