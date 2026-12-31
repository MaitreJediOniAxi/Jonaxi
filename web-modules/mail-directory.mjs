import {mailStateV2Capabilities} from "./mail-state-v2.mjs";
import {mailReadAvailability,mailReadQualification} from './mail-read-relay.mjs';
// Read-only private index. Manifest is committed last; only complete matching epochs are served.
export const MAIL_PARENT_PAGE='433c3da5-045b-8104-99a5-cec249b32ddd';
export const MAIL_DIRECTORY_PAGE='446c3da5-045b-816a-9046-ffdcde275f39'; // Exact private child page.
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid=x=>typeof x==='string'&&UUID.test(x);
// Notion tools return compact page ids on some manifest swaps; canonicalize only page references, never the epoch or opaque folder id.
const canonicalPage=x=>uuid(x)?x.toLowerCase():typeof x==='string'&&/^[0-9a-f]{32}$/i.test(x)?x.toLowerCase().replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5'):null;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const iso=(s,now)=>typeof s==='string'&&ISO.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===s&&Date.parse(s)<=now;
const marker='MAIL-DIRECTORY-V1 | ', chunkMarker='MAIL-FOLDER-CHUNK-V1 | ';
const clean=(s,max,empty=false)=>typeof s==='string'&&(empty||s.length>0)&&s.length<=max&&s===s.trim()&&!/[\x00-\x1f\x7f]/.test(s);
const fields=(o,k)=>!!o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const integer=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const sameId=(a,b)=>typeof a==='string'&&typeof b==='string'&&a.toLowerCase()===b.toLowerCase();
const err=(status,message)=>Object.assign(new Error(message),{status});
const invalid=()=>err(503,'Index iCloud incomplet ou non confirmé.');
function parseExact(text,prefix){if(typeof text!=='string'||!text.startsWith(prefix)||text.length>250000)throw invalid();const raw=text.slice(prefix.length),o=JSON.parse(raw);if(JSON.stringify(o)!==raw)throw invalid();return o;}
function blockText(b){if(!['paragraph','code'].includes(b?.type)||!Array.isArray(b[b.type]?.rich_text))return null;const t=b[b.type].rich_text.map(x=>typeof x.plain_text==='string'?x.plain_text:typeof x.text?.content==='string'?x.text.content:null);return t.some(x=>x===null)?null:t.join('');}
function validateManifest(o,now){
 if(!fields(o,['at','epoch','folders'])||typeof o.at!=='string'||!ISO.test(o.at)||!Number.isFinite(Date.parse(o.at))||new Date(Date.parse(o.at)).toISOString()!==o.at||Date.parse(o.at)>now||!uuid(o.epoch)||!Array.isArray(o.folders)||o.folders.length<1||o.folders.length>500)throw invalid();
 const ids=new Set(),names=new Set(),pages=new Set();for(const f of o.folders){if(!fields(f,['id','name','pageId','total','unread','complete','at'])||(f.at===null?f.complete:!iso(f.at,Date.parse(o.at)))||!clean(f.id,512)||!clean(f.name,512)||typeof f.complete!=='boolean'||(f.pageId!==null&&!canonicalPage(f.pageId))||(f.complete&&f.pageId===null)||(f.total===null||f.unread===null?f.complete||f.total!==null||f.unread!==null:!integer(f.total,30000)||!integer(f.unread,f.total))||ids.has(f.id)||names.has(f.name)||(f.pageId!==null&&pages.has(canonicalPage(f.pageId))))throw invalid();ids.add(f.id);names.add(f.name);if(f.pageId!==null)pages.add(canonicalPage(f.pageId));f.pageId=canonicalPage(f.pageId);}
 return o;
}
function validItem(m){return fields(m,['id','date','subject','sender','unread'])&&clean(m.id,512)&&clean(m.subject,180,true)&&clean(m.sender,100,true)&&typeof m.unread==='boolean'&&(m.date===null||clean(m.date,160)&&/(?:Z|[+-]\d{2}:?\d{2}|GMT|UTC)(?:\s*\([^()]*\))?$/i.test(m.date)&&Number.isFinite(Date.parse(m.date)));}
function waitDefault(ms,signal){signal.throwIfAborted();return new Promise((resolve,reject)=>{const stop=()=>{clearTimeout(timer);signal.removeEventListener('abort',stop);reject(signal.reason);};const timer=setTimeout(()=>{signal.removeEventListener('abort',stop);resolve();},ms);signal.addEventListener('abort',stop,{once:true});if(signal.aborted)stop();});}
function context(env,{read=fetch,wait=waitDefault,timeoutMs=25000,now,directoryId=MAIL_DIRECTORY_PAGE,signal:requestSignal}={}){
 if(!uuid(directoryId)||!env.NOTION_TOKEN)throw invalid();const timeout=AbortSignal.timeout(timeoutMs),signal=requestSignal?AbortSignal.any([requestSignal,timeout]):timeout;
 const clock=()=>now??Date.now();
 let retries=0,requests=0;
 async function get(path){if(requests++)await wait(350,signal);signal.throwIfAborted();const url='https://api.notion.com/v1/'+path;
  let r=await read(url,{method:'GET',headers:{Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28'},redirect:'manual',signal});
  while(r.status===429&&retries<4){const d=r.headers.get('Retry-After');if(!/^[0-3]$/.test(d??''))break;retries++;if(r.body)void r.body.cancel().catch(()=>{});await wait(Math.max(350,Number(d)*1000),signal);r=await read(url,{method:'GET',headers:{Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28'},redirect:'manual',signal});}
  if(!r.ok)throw invalid();const data=await r.json();signal.throwIfAborted();return data;
 }
 async function checkParent(pageId,parentId){if(!uuid(pageId)||sameId(pageId,parentId))throw invalid();const p=await get('pages/'+pageId);if(!sameId(p.id,pageId)||p.archived===true||p.in_trash===true||p.parent?.type!=='page_id'||!sameId(p.parent.page_id,parentId))throw invalid();}
 async function children(pageId,limit){let cursor='',n=0;const rows=[],seen=new Set();do{const x=await get('blocks/'+pageId+'/children?page_size=100'+(cursor?'&start_cursor='+encodeURIComponent(cursor):''));if(!Array.isArray(x.results)||x.results.length>100||typeof x.has_more!=='boolean'||(x.has_more&&(!clean(x.next_cursor,256)||seen.has(x.next_cursor)))||(!x.has_more&&x.next_cursor!=null))throw invalid();rows.push(...x.results);if(x.has_more)seen.add(x.next_cursor);cursor=x.has_more?x.next_cursor:'';n++;}while(cursor&&n<limit);if(cursor)throw invalid();return rows;}
 async function manifest(){await checkParent(directoryId,MAIL_PARENT_PAGE);const rows=await children(directoryId,6),hits=rows.map(blockText).filter(t=>t?.startsWith(marker));if(hits.length!==1)throw invalid();const m=validateManifest(parseExact(hits[0],marker),clock());if(m.folders.some(f=>sameId(f.pageId,directoryId)||sameId(f.pageId,MAIL_PARENT_PAGE)))throw invalid();return m;}
 return {manifest,children,checkParent,directoryId,clock};
}
const summary=({id,name,total,unread,complete,at},now)=>({id,name,total,unread,complete,at,stale:at===null||now-Date.parse(at)>=1800000});
const base=(m,now)=>({at:m.at,epoch:m.epoch,stale:now-Date.parse(m.at)>=1800000});
export async function readMailDirectory(env,opts){try{const c=context(env,opts),m=await c.manifest();return {...base(m,c.clock()),folders:m.folders.map(f=>summary(f,c.clock()))};}catch(e){if(e?.status)throw e;throw invalid();}}
export async function readMailFolder(env,{folder,epoch,offset},opts){try{
 if(!clean(folder,512)||!uuid(epoch)||!integer(offset,30000))throw err(400,'Paramètre invalide.');
 const c=context(env,opts),m=await c.manifest();if(m.epoch!==epoch)throw err(409,'Index actualisé. Recharge le dossier.');const f=m.folders.find(x=>x.id===folder);if(!f)throw err(404,'Dossier absent du relevé.');if(!f.complete)throw err(503,'Dossier pas encore indexé intégralement.');
 await c.checkParent(f.pageId,c.directoryId);const blocks=await c.children(f.pageId,3),parts=[];
 for(const row of blocks){const t=blockText(row);if(!t?.startsWith(chunkMarker))throw invalid();const o=parseExact(t,chunkMarker);if(!fields(o,['epoch','folderId','offset','items'])||o.epoch!==epoch||o.folderId!==folder||!integer(o.offset,30000)||!Array.isArray(o.items)||(o.items.length<1&&(f.total!==0||o.offset!==0))||o.items.length>100||o.items.some(x=>!validItem(x)))throw invalid();parts.push(o);}
 parts.sort((a,b)=>a.offset-b.offset);let n=0,unread=0;const ids=new Set();for(const part of parts){if(part.offset!==n)throw invalid();for(const item of part.items){if(ids.has(item.id))throw invalid();ids.add(item.id);if(item.unread)unread++;}n+=part.items.length;}
 if(parts.length<1||(f.total===0&&parts.length!==1)||n!==f.total||unread!==f.unread)throw invalid();const part=parts.find(x=>x.offset===offset);if(!part&&(offset!==0||f.total!==0))throw err(400,'Page inconnue.');const items=part?.items??[],next=offset+items.length;
 return {...base({...m,at:f.at},c.clock()),folder:summary(f,c.clock()),offset,items,nextOffset:next<f.total?next:null};
 }catch(e){if(e?.status)throw e;throw invalid();}}
export async function mailDirectoryRoute(request,env,reply,opts={}){try{
 if(request.method!=='GET')return reply({error:'Méthode interdite'},405);
 const q=new URL(request.url).searchParams,view=q.get('view'),allowed=['directory','count'].includes(view)?['view']:view==='folder'?['view','folder','offset','epoch']:[];
 if(!allowed.length||[...q.keys()].some(k=>!allowed.includes(k)||q.getAll(k).length!==1)||allowed.some(k=>!q.has(k)))throw err(400,'Paramètre invalide.');
 const config={...opts,signal:request.signal};
 const result=['directory','count'].includes(view)?await readMailDirectory(env,config):await (async()=>{const offset=q.get('offset');if(!/^(0|[1-9]\d{0,4})$/.test(offset))throw err(400,'Page invalide.');return readMailFolder(env,{folder:q.get('folder'),epoch:q.get('epoch'),offset:Number(offset)},config);})();
 if(view==='count'){const f=result.folders.find(f=>f.name==='00 — Actions/À traiter');if(!f?.complete||!Number.isSafeInteger(f.total)||f.total<0)throw invalid();return reply({count:f.total,at:f.at,stale:result.stale||f.stale});}
 // A missing gate never alters the existing read-only response. The UI checks true only.
 if(result.stale===false&&(!result.folder||result.folder.complete===true)&&!request.signal.aborted){const relay=await relayForOwner(request,env,opts);if(relay?.enabled===true){result.readRelayEnabled=true;if(mailReadQualification(env))result.readRelayMode='qualification';}else if(relay?.reason)result.readRelayReason=relay.reason;
 if(env.JONAXI_ENABLE_MAIL_STATE_V2==='true'&&env.JONAXI_ENABLE_MAIL_READ_RELAY==='false'&&new URL(request.url).origin==='https://jonaxi-api.damiendethoor.workers.dev'&&opts.owner&&await opts.owner()){const caps=await mailStateV2Capabilities(env,{bridgeFetch:opts.bridgeFetch,clock:()=>opts.now??Date.now()});if(caps)result.readStateV2=caps;}}
 return reply(result);
 }catch(e){return reply({error:e?.status?e.message:'Index iCloud indisponible.'},e?.status??503);}}

async function relayForOwner(request,env,opts){
 // Same owner-only PROD origin as the mutation endpoints; never use caller-supplied flags.
 if(new URL(request.url).origin!=='https://jonaxi-api.damiendethoor.workers.dev')return false;
 if((env.JONAXI_ENABLE_MAIL_READ_RELAY!=='true'&&!mailReadQualification(env))||!opts.owner)return false;
 try{return await opts.owner()?await mailReadAvailability(env,{bridgeFetch:opts.bridgeFetch,clock:()=>opts.now??Date.now()}):null;}catch{return null;}
}
