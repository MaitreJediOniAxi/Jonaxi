/** Owner-only, real delayed dialogue. Notion is the single source, no model invocation. */
export const realPath='/api/council/real';
const councilPage='433c3da5-045b-814a-a705-e7ecd2851999',containerTitle='FIL-REEL-CONSEIL-V2 — Conversation réelle privée';
const origin='https://jonaxi-api.damiendethoor.workers.dev',idPattern=/^[a-f0-9]{32}$/,uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const ownerPrefix='COUNCIL-REAL-MESSAGE-V1 | ',replyPrefix='COUNCIL-REAL-REPLY-V1 | ',enc=new TextEncoder();
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const hidden=()=>response({error:'Accès indisponible.'},404);
export const realEnabled=env=>env.JONAXI_TEST_MODE!=='true'&&env.COUNCIL_LIVE_ENABLED==='true'&&env.COUNCIL_REAL_ENABLED==='true'&&uuid.test(env.COUNCIL_REAL_BLOCK??'')&&!!env.AUTH_DB&&!!env.NOTION_TOKEN;
const plain=block=>block?.paragraph?.rich_text?.map(r=>r.plain_text??r.text?.content??'').join('')??'';
const textOk=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&enc.encode(v).length<=1200;
function parse(block,prefix,page){
 if(block?.type!=='paragraph'||block.archived||block.in_trash||block.parent?.block_id!==page||!uuid.test(block.id??'')||!Number.isFinite(Date.parse(block.created_time)))return null;
 const line=plain(block);if(!line.startsWith(prefix)||line.length>7000)return null;
 try{const x=JSON.parse(line.slice(prefix.length));if(!idPattern.test(x.turn??'')||!textOk(x.text))return null;return {...x,date:new Date(block.created_time).toISOString(),blockId:block.id}}catch{return null}
}
function records(blocks,page){
 const owners=new Map(),answers=new Map();
 for(const b of blocks){const q=parse(b,ownerPrefix,page);if(q&&q.role==='maitre'){
  if(owners.has(q.turn)){owners.set(q.turn,null);continue;}owners.set(q.turn,{turn:q.turn,text:q.text,date:q.date,blockId:q.blockId});
  continue;
 }const a=parse(b,replyPrefix,page);if(a&&['axi','oni'].includes(a.agent)){
  const key=a.turn+':'+a.agent;if(answers.has(key)){answers.set(key,null);continue;}answers.set(key,{agent:a.agent,text:a.text,date:a.date});
 }}
 const turns=[...owners.values()].filter(Boolean).map(x=>({...x,replies:['axi','oni'].map(a=>answers.get(x.turn+':'+a)).filter(y=>y&&y.date>=x.date)}));
 return {owners,turns};
}
async function sourceRequest(url,options,fetcher){
 let r;try{r=await fetcher(String(url),options);}catch(e){throw Error(options.signal?.aborted?'timeout':/illegal invocation/i.test(String(e?.message||''))?'runtime_call':'network');}
 if(r.status===429){const raw=r.headers.get('Retry-After'),delay=raw&&/^\d+$/.test(raw)?Number(raw)*1000:1000;if(delay>3000)throw Error('rate_limit');await new Promise(resolve=>setTimeout(resolve,delay));if(options.signal?.aborted)throw Error('timeout');r=await fetcher(String(url),options);}
 if(!r.ok)throw Error(r.status===429?'rate_limit':[401,403,404].includes(r.status)?'source_access':r.status===400?'request_format':r.status>=300&&r.status<400?'redirect':r.status>=500?'upstream':'source');return r;
}
async function verifyContainer(page,headers,fetcher,signal){
 const readHeaders={Authorization:headers.Authorization,'Notion-Version':headers['Notion-Version']};
 const options={headers:readHeaders,method:'GET',redirect:'manual',signal};
 const parent=await (await sourceRequest('https://api.notion.com/v1/blocks/'+page,options,fetcher)).json();
 if(parent.id!==page||parent.type!=='toggle'||parent.archived||parent.in_trash||parent.parent?.page_id!==councilPage||parent.toggle?.rich_text?.map(r=>r.plain_text??r.text?.content??'').join('')!==containerTitle)throw Error('source_identity');
 return options;
}

async function scan(page,headers,fetcher,signal){
 const options=await verifyContainer(page,headers,fetcher,signal);
 let cursor='',blocks=[],seen=new Set();for(let i=0;i<10;i++){
  const u=new URL('https://api.notion.com/v1/blocks/'+page+'/children');u.searchParams.set('page_size','100');if(cursor)u.searchParams.set('start_cursor',cursor);
  const r=await sourceRequest(u,options,fetcher);
  const data=await r.json();if(!Array.isArray(data.results)||data.results.length>100||typeof data.has_more!=='boolean')throw Error('source');
  blocks.push(...data.results);if(!data.has_more)return {blocks,complete:true};
  cursor=data.next_cursor;if(typeof cursor!=='string'||!cursor||seen.has(cursor)||cursor.length>512)throw Error('cursor');seen.add(cursor);
 }return {blocks,complete:false};
}

let readinessCache=null,readinessFlight=null;
// Public deployment readiness: no record text, identifier, error detail or count returned.
export async function realReadiness(env,fetcher=(...args)=>fetch(...args),now=Date.now){
 if(!realEnabled(env))return {ready:false,stage:'configuration'};
 const page=env.COUNCIL_REAL_BLOCK,t=now();
 if(readinessCache?.page===page&&t-readinessCache.at>=0&&t-readinessCache.at<60000)return readinessCache.result;
 if(!readinessFlight||readinessFlight.page!==page){
  const work=(async()=>{let result={ready:false,stage:'container'};let stage='container';try{
   const headers={Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28','Content-Type':'application/json'},signal=AbortSignal.timeout(6000);
   const options=await verifyContainer(page,headers,fetcher,signal);
   stage='children';const u='https://api.notion.com/v1/blocks/'+page+'/children?page_size=100';
   const r=await sourceRequest(u,options,fetcher),data=await r.json();
   const ok=Array.isArray(data.results)&&data.results.length<=100&&typeof data.has_more==='boolean';result={ready:ok,stage:ok?'ready':'children_format'};
  }catch(e){const kind=['source_access','source_identity','rate_limit','timeout','runtime_call','network','request_format','redirect','upstream'].includes(e?.message)?e.message:'source';result={ready:false,stage:stage+'_'+kind};
   try{const h={Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28'};const r=await fetcher('https://api.notion.com/v1/blocks/'+councilPage+'/children?page_size=1',{headers:h,method:'GET',redirect:'manual',signal:AbortSignal.timeout(6000)});result.baseline=r.ok?'reachable':[401,403,404].includes(r.status)?'access':r.status===429?'limit':r.status>=500?'upstream':'failed';}catch{result.baseline='network';}
  }readinessCache={page,at:now(),result};return result;})();
  readinessFlight={page,work};work.finally(()=>{if(readinessFlight?.work===work)readinessFlight=null;}).catch(()=>{});
 }
 return readinessFlight.work;
}

export async function realRoute(request,env,ownerSession,fetcher=(...args)=>fetch(...args)){
 const url=new URL(request.url);
 if(!realEnabled(env)||url.origin!==origin||url.pathname!==realPath||url.search||!['GET','POST'].includes(request.method)||['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||!await ownerSession())return hidden();
 if(request.method==='POST'&&(request.headers.get('Origin')!==origin||!request.headers.get('Content-Type')?.startsWith('application/json')))return hidden();
 const page=env.COUNCIL_REAL_BLOCK,headers={Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28','Content-Type':'application/json'};
 const signal=AbortSignal.timeout(14000);let x,locked=false;
 try{
  if(request.method==='POST'){
   const reader=request.body?.getReader();if(!reader)return response({error:'Message invalide.'},400);
   const decoder=new TextDecoder();let raw='',length=0;
   try{for(;;){const r=await reader.read();if(r.done)break;length+=r.value.byteLength;if(length>6000){await reader.cancel();return response({error:'Message trop long.'},413);}raw+=decoder.decode(r.value,{stream:true});}raw+=decoder.decode();}finally{reader.releaseLock();}
   try{x=JSON.parse(raw)}catch{return response({error:'Message invalide.'},400)}
   if(!x||Object.keys(x).sort().join()!=='id,text'||!idPattern.test(x.id??'')||!textOk(x.text))return response({error:'Message invalide.'},400);
  }
  const data=await scan(page,headers,fetcher,signal),r=records(data.blocks,page);
  if(!data.complete)return response({error:'Registre incomplet ; aucun nouveau message enregistré.'},503);
  if(request.method==='GET'){
   const turns=r.turns.sort((a,b)=>a.date.localeCompare(b.date)||a.turn.localeCompare(b.turn)).slice(-30).map(({blockId,...a})=>a);
   return await ownerSession()?response({turns,mode:'real-delayed'}):hidden();
  }
  if(r.owners.has(x.id)){const old=r.owners.get(x.id);return old?.text===x.text?response({ok:true,id:x.id,replayed:true}):response({error:'Référence déjà utilisée ou ambiguë.'},409);}
  if(!await ownerSession())return hidden();
  // Distinct namespace within the existing idempotency table; no new DB or credential.
  const key='council-real:'+x.id,db=env.AUTH_DB;
  const lock=await db.prepare("INSERT OR IGNORE INTO council_instruction_locks (id,created_at) VALUES (?,?)").bind(key,Date.now()).run();
  if(lock.meta?.changes!==1)return response({error:'Enregistrement déjà en cours ou résultat à vérifier. Ne crée pas une nouvelle référence.'},409);
  locked=true;
  const line=ownerPrefix+JSON.stringify({turn:x.id,role:'maitre',text:x.text});
  const u=await fetcher('https://api.notion.com/v1/blocks/'+page+'/children',{headers,method:'PATCH',redirect:'error',signal,body:JSON.stringify({children:[{object:'block',type:'paragraph',paragraph:{rich_text:Array.from(line.matchAll(/[\s\S]{1,950}/gu),a=>({type:'text',text:{content:a[0]}}))}}]})});
  if(!u.ok){
   if([400,401,403,404,429].includes(u.status))await db.prepare('DELETE FROM council_instruction_locks WHERE id=?').bind(key).run();
   return response({error:'Enregistrement non confirmé. Même référence conservée.'},502);
  }
  const result=await u.json();const saved=result.results?.length===1?parse(result.results[0],ownerPrefix,page):null;
  if(saved?.turn!==x.id||saved.role!=='maitre'||saved.text!==x.text)return response({error:'Résultat à vérifier. Même référence conservée.'},502);
  const check=await fetcher('https://api.notion.com/v1/blocks/'+saved.blockId,{method:'GET',headers:{Authorization:headers.Authorization,'Notion-Version':headers['Notion-Version']},signal,redirect:'manual'});
  const read=check.ok?parse(await check.json(),ownerPrefix,page):null;
  if(read?.turn!==x.id||read.role!=='maitre'||read.text!==x.text)return response({error:'Enregistrement à vérifier. Même référence conservée.'},502);
  return response({ok:true,id:x.id,replayed:false},201);
 }catch(e){const reason=signal.aborted?'timeout':['source_access','source_identity','rate_limit','timeout','runtime_call','network','request_format','redirect','upstream'].includes(e?.message)?e.message:'source';return response({error:locked?'Résultat à vérifier. Même référence conservée.':'Lecture du registre indisponible.',reason},503)}
}
