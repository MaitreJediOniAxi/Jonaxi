import {validSession} from "../passkey-storage.js";
import {readPilotageBriefing} from "../pilotage.mjs";
import {readBriefingMarker} from "./briefing-marker.mjs";

const agentRoles=['axi','oni','messagerie','routines','pilotage','developpement','qualite','polyvalent'];
const exactUtc=value=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value))return null;
  const time=Date.parse(value),canonical=value.length===20?value.replace('Z','.000Z'):value;
  return Number.isFinite(time)&&new Date(time).toISOString()===canonical?time:null;
};
const exactText=(value,limit)=>typeof value==='string'&&value.trim().length>0&&value.length<=limit;
const allowedFields=new Set(['agent','run','state','at','until','mission','result','next']);
const prefixes=['AGENT-LATEST-V1 | ','AGENT-WORK-V1 | '];

// Only root's structured, terminal receipts are reports. No inference from prose, scheduling or activity.
export function latestAgentReports(blocks,now=Date.now()){
  const runs=new Map(),ownersByRun=new Map(),conflicts=new Set();
  for(const block of blocks){
    if(!['paragraph','code'].includes(block?.type))continue;
    const line=block[block.type]?.rich_text?.map(t=>t.plain_text||"").join("")||"";
    const prefix=prefixes.find(p=>line.startsWith(p));if(!prefix||line.length>9000)continue;
    let r;try{r=JSON.parse(line.slice(prefix.length))}catch{continue}
    if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).some(k=>!allowedFields.has(k)))continue;
    if(!agentRoles.includes(r.agent)||typeof r.run!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(r.run)||!['active','done','blocked'].includes(r.state))continue;
    const at=exactUtc(r.at);if(at===null||at>now)continue;
    if(r.until!==undefined&&(r.state!=='active'||exactUtc(r.until)===null||exactUtc(r.until)<=at))continue;
    if(!exactText(r.mission,300)||!exactText(r.result,2500)||!exactText(r.next,1500))continue;
    const row={agent:r.agent,run:r.run,state:r.state,at:r.at,mission:r.mission,result:r.result,next:r.next};
    const owner=ownersByRun.get(row.run);if(owner&&owner!==row.agent){conflicts.add(row.run);continue}ownersByRun.set(row.run,row.agent);
    const previous=runs.get(row.run);
    if(row.state==='active')continue;
    if(previous&&exactUtc(previous.at)===at&&JSON.stringify(previous)!==JSON.stringify(row)){conflicts.add(row.run);continue}
    if(!previous||exactUtc(previous.at)<at)runs.set(row.run,row);
  }
  const latest=new Map();
  for(const row of runs.values()){
    if(conflicts.has(row.run))continue;
    const previous=latest.get(row.agent);
    const at=exactUtc(row.at);
    if(!previous||exactUtc(previous.at)<at||exactUtc(previous.at)===at&&previous.run.localeCompare(row.run)<0)latest.set(row.agent,row);
  }
  return agentRoles.flatMap(agent=>latest.has(agent)?[latest.get(agent)]:[]);
}

const briefingPrefix='PILOTAGE-BRIEFING-V1 | ';
const briefingFields=['at','scope','total','verified','inTest','inProgress','blockedParents','blockedSteps','blockers'];
const countFields=['total','verified','inTest','inProgress','blockedParents','blockedSteps'];
// A dated, independently maintained snapshot. No counts are inferred from free text.
export function latestPilotageBriefing(blocks,now=Date.now()){
  const byTime=new Map(),conflicts=new Set();
  for(const block of blocks){
    if(!['paragraph','code'].includes(block?.type))continue;
    const line=block[block.type]?.rich_text?.map(t=>t.plain_text||"").join("")||"";
    if(!line.startsWith(briefingPrefix)||line.length>9000)continue;
    let r;try{r=JSON.parse(line.slice(briefingPrefix.length))}catch{continue}
    if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==briefingFields.length||!briefingFields.every(k=>Object.hasOwn(r,k)))continue;
    const at=exactUtc(r.at);
    if(at===null||at>now||r.scope!=='JONAXI'||!countFields.every(k=>Number.isSafeInteger(r[k])&&r[k]>=0))continue;
    if(r.verified+r.inTest+r.inProgress+r.blockedParents>r.total)continue;
    if(!Array.isArray(r.blockers)||r.blockers.length>12||!r.blockers.every(b=>exactText(b,300)))continue;
    const record=Object.fromEntries(briefingFields.map(k=>[k,r[k]]));
    const previous=byTime.get(at);
    if(previous&&JSON.stringify(previous)!==JSON.stringify(record))conflicts.add(at);
    else byTime.set(at,record);
  }
  if(!byTime.size)return null;
  const at=Math.max(...byTime.keys());
  if(conflicts.has(at))return null;
  // Three missed 30-minute update intervals: keep the dated snapshot, not a live claim.
  return {...byTime.get(at),stale:now-at>=90*60*1000};
}

// Retry only a known, short Retry-After on an idempotent GET. One budget for the full listing.
function waitForResumeRead(ms,signal){
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);
    signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted)stop();
  });
}
async function readResumePage(endpoint,headers,signal,budget){
  let r=await fetch(endpoint,{headers,signal});
  while(r.status===429&&budget.retries<2){
    const delay=r.headers.get('Retry-After');
    if(!/^[0-2]$/.test(delay??''))break;
    budget.retries++;
    if(r.body)void r.body.cancel().catch(()=>{});
    await waitForResumeRead(Math.max(250,Number(delay)*1000),signal);
    signal.throwIfAborted();
    r=await fetch(endpoint,{headers,signal});
  }
  return r;
}
const resumeFailurePhase=status=>[401,403,404].includes(status)?'source-access':status===429?'source-rate-limit':'source-unavailable';

// Independent read-only module; retains the existing sorted briefing contract.
export async function resumeRoute(request,env,token,reply,{loadRegistry=readPilotageBriefing,registryBudget=9000,listBudget=8000}={}){
      if(!await validSession(env.AUTH_DB,token))return reply({error:"Session non autorisée"},401);
      if(request.method!=="GET")return reply({error:"Méthode interdite"},405);
      if(!env.NOTION_TOKEN)return reply({error:"Connexion Notion absente"},503);
      const deadline=AbortSignal.timeout(listBudget), signal=AbortSignal.any([request.signal,deadline]), budget={retries:0};
      let phase='source-unavailable';
      try{
        let cursor="",items=[],blocks=[],pages=0,markerBlocks=[],paginationValid=true;const seenCursors=new Set();
        const intelligentEnabled=env.JONAXI_INTELLIGENT_BRIEFING_ENABLED==="true";
        do{
          phase='source-unavailable';
          const res=await readResumePage("https://api.notion.com/v1/blocks/433c3da5-045b-81ba-9c17-fe68bffde748/children?page_size=100"+(cursor?"&start_cursor="+encodeURIComponent(cursor):""),{Authorization:"Bearer "+env.NOTION_TOKEN.trim(),"Notion-Version":"2022-06-28"},signal,budget);
          if(!res.ok)return reply({error:"Lecture Résumé indisponible",phase:resumeFailurePhase(res.status)},502);
          phase='source-pagination';
          const x=await res.json();
          if(!x||!Array.isArray(x.results)||typeof x.has_more!=="boolean"){paginationValid=false;break;}
          for(const b of x.results){
            if(intelligentEnabled)markerBlocks.push(b);
            const text=(b[b.type]?.rich_text||[]).map(t=>t.plain_text||"").join("");
            if(/^RESUME-\d{4}-\d{2}-\d{2}-\d{2}\b/.test(text))items.push({type:b.type,text});
            if(prefixes.some(p=>text.startsWith(p))||text.startsWith(briefingPrefix))blocks.push(b);
          }
          if(x.has_more&&(typeof x.next_cursor!=="string"||!x.next_cursor||seenCursors.has(x.next_cursor))||!x.has_more&&x.next_cursor!=null&&x.next_cursor!==""){paginationValid=false;break;}
          cursor=x.has_more?x.next_cursor:"";if(cursor)seenCursors.add(cursor);pages++;
        }while(cursor&&pages<10);
        items.sort((a,b)=>b.text.slice(0,20).localeCompare(a.text.slice(0,20)));
        let pilotage=null;
        if(!cursor&&paginationValid){
          let timer;
          try{pilotage=await Promise.race([Promise.resolve().then(()=>loadRegistry(env)).catch(()=>null),new Promise(resolve=>{timer=setTimeout(()=>resolve(null),registryBudget);})]);}
          finally{clearTimeout(timer);}
        }
        // Never promote historical free-standing counters to a canonical or current total.
        // Re-use only the authenticated full page already read; no extra fetch,
        // new permissions, write, or feature activation. Marker is never returned.
        const intelligent=intelligentEnabled?readBriefingMarker(markerBlocks,{complete:paginationValid&&!cursor}):null;
        return reply({items:items.slice(0,10),agents:latestAgentReports(blocks),pilotage,intelligent,partial:!!cursor||!paginationValid,source:"Synthèses Onilya / Axilya",...((cursor||!paginationValid)?{phase:"source-pagination"}:{})});
      }catch(error){return reply({error:"Lecture Résumé indisponible",phase:signal.aborted||["AbortError","TimeoutError"].includes(error?.name)?"source-deadline":phase},502);}
}
