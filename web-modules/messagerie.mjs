import {validSession} from "../passkey-storage.js";
import {mailDirectoryRoute} from "./mail-directory.mjs";

// Only this authenticated, idempotent GET may retry Notion throttling. Bound the
// whole pagination (including waits), never replay mutations, and do not cache
// private messages or serve an incomplete index as actionable mail.
const MAIL_PAGE_LIMIT=30, MAIL_READ_TIMEOUT_MS=25000, MAIL_PAGE_PACE_MS=350,
      MAIL_MAX_RETRIES=4, MAIL_MAX_RETRY_DELAY_S=3;
function waitForMailRead(ms,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal.removeEventListener("abort",stop);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve();},ms);
    signal.addEventListener("abort",stop,{once:true});
    if(signal.aborted)stop();
  });
}
async function readMailPage(endpoint,headers,signal,budget,read,wait){
  signal.throwIfAborted();
  let r=await read(endpoint,{method:"GET",headers,signal,redirect:"manual"});
  while(r.status===429&&budget.retries<MAIL_MAX_RETRIES){
    const delay=r.headers.get("Retry-After");
    // Notion uses integer seconds; never retry a malformed, missing or long
    // delay, and never shorten even a valid upstream delay.
    if(!/^[0-3]$/.test(delay??"")||Number(delay)>MAIL_MAX_RETRY_DELAY_S)break;
    budget.retries++;
    if(r.body)void r.body.cancel().catch(()=>{});
    await wait(Math.max(MAIL_PAGE_PACE_MS,Number(delay)*1000),signal);
    signal.throwIfAborted();
    r=await read(endpoint,{method:"GET",headers,signal,redirect:"manual"});
  }
  return r;
}
export async function messagerieRoute(request,env,token,reply,{read=fetch,wait=waitForMailRead,timeoutMs=MAIL_READ_TIMEOUT_MS,owner,bridgeFetch=fetch}={}){
      if(!await validSession(env.AUTH_DB,token)) return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET") return reply({error:"Méthode interdite"},405);
      if(new URL(request.url).searchParams.has("view"))return mailDirectoryRoute(request,env,reply,{read,wait,timeoutMs,owner,bridgeFetch});
      if(!env.NOTION_TOKEN) return reply({error:"Connexion Notion absente"},503);
      const timeout=AbortSignal.timeout(timeoutMs),signal=request.signal?AbortSignal.any([request.signal,timeout]):timeout;
      try {
        const items=[],files=new Map(),labels=new Map();
        const blockId=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let cursor="",pages=0,marker=null;const seen=new Set(),budget={retries:0};
        do {
          if(pages>0)await wait(MAIL_PAGE_PACE_MS,signal);
          const endpoint="https://api.notion.com/v1/blocks/433c3da5-045b-8104-99a5-cec249b32ddd/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):"");
          const u=await readMailPage(endpoint,{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"},signal,budget,read,wait);
          if(u.status===429)return reply({error:"Notion limite temporairement la lecture des mails. Actualise dans quelques instants."},503);
          if(!u.ok)return reply({error:"Notion HTTP "+u.status},502);
          const x=await u.json();
          signal.throwIfAborted();
          if(!Array.isArray(x.results)||x.results.length>100||typeof x.has_more!=="boolean"||
             (x.has_more&&(typeof x.next_cursor!=="string"||!x.next_cursor||x.next_cursor.length>256||x.next_cursor.trim()!==x.next_cursor||seen.has(x.next_cursor)))||
             (!x.has_more&&x.next_cursor!=null))
            return reply({error:"Pagination Notion invalide. Actualise dans quelques instants."},502);
          if(x.has_more)seen.add(x.next_cursor);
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
        }while(cursor&&pages<MAIL_PAGE_LIMIT);
        if(cursor)return reply({error:"Index messagerie incomplet"},503);
        for(const [key,label] of files)if(label&&labels.get(label)===key)items.push({type:"attachment",text:label,blockId:key});
        return reply({items,partial:false,source:"Notion — synthèse, pas iCloud en direct"});
      }catch{
        if(signal.aborted)return reply({error:"Délai de lecture des mails dépassé. Actualise dans quelques instants."},503);
        return reply({error:"Lecture indisponible"},502);
      }
}
