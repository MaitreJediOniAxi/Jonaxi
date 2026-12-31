import {signature,secureEqual,hashBody} from './bridge-shared.mjs';
const main='https://jonaxi-api.damiendethoor.workers.dev',services={
 dialogue:{remote:'https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site',key:'JONAXI_PWA_DIALOGUE_KEY',token:'JONAXI_PWA_DIALOGUE_SERVICE',title:'Dialogue privé · JONAXI',nav:'Raccourcis JONAXI'},
 conseil:{remote:'https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site',key:'JONAXI_PWA_CONSEIL_KEY',token:'JONAXI_PWA_CONSEIL_SERVICE',title:'JONAXI — Conseil Jedi',nav:'Navigation JONAXI'},
 pilotage:{remote:'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site',key:'JONAXI_PWA_PILOTAGE_KEY',token:'JONAXI_PWA_PILOTAGE_SERVICE',title:'JONAXI — Cockpit de pilotage',nav:'Raccourcis JONAXI'}
};
const MAX=2*1024*1024,DEADLINE=6000;
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fresh=stamp=>Number.isSafeInteger(stamp)&&Math.abs(Date.now()-stamp)<=30000;
function wait(promise,signal){
 if(signal.aborted){Promise.resolve(promise).catch(()=>{});return Promise.reject(Error('deadline'))}
 return new Promise((resolve,reject)=>{
  const abort=()=>{signal.removeEventListener('abort',abort);reject(Error('deadline'))};
  signal.addEventListener('abort',abort,{once:true});
  Promise.resolve(promise).then(v=>{signal.removeEventListener('abort',abort);resolve(v)},e=>{signal.removeEventListener('abort',abort);reject(e)});
  if(signal.aborted)abort();
 });
}
function cancel(stream){try{Promise.resolve(stream?.cancel()).catch(()=>{})}catch{}}
function marker(html,service){
 const navs=[...html.matchAll(/<nav\b[^>]*>/gi)],bodyStarts=[...html.matchAll(/<body\b[^>]*>/gi)],bodyEnds=[...html.matchAll(/<\/body\s*>/gi)];
 if(navs.length!==1||bodyStarts.length!==1||bodyEnds.length!==1||bodyStarts[0].index>=navs[0].index||navs[0].index>=bodyEnds[0].index)return false;
 const prefix=html.slice(0,Math.min(8192,bodyStarts[0].index)),label=' aria-label="'+service.nav+'"';
 return prefix.includes('<title>'+service.title+'</title>')&&navs[0][0].includes(label);
}
async function shellShape(r,service,signal){
 const type=r.headers.get('Content-Type')??'',len=r.headers.get('Content-Length');
 if(r.status!==200||!/^text\/html(?:;|$)/i.test(type)||!r.body||len!==null&&(!/^\d+$/.test(len)||Number(len)>MAX)){cancel(r.body);return false}
 const reader=r.body.getReader(),chunks=[];let total=0;
 try{for(;;){const x=await wait(reader.read(),signal);if(x.done)break;if(!(x.value instanceof Uint8Array)){cancel(reader);return false}total+=x.value.byteLength;if(total>MAX){cancel(reader);return false}chunks.push(x.value)}}
 catch{cancel(reader);return false}finally{try{reader.releaseLock()}catch{}}
 const bytes=new Uint8Array(total);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength}
 try{return marker(new TextDecoder('utf-8',{fatal:true}).decode(bytes),service)}catch{return false}
}
// Existing, narrow server-only signed diagnostic. No session or data mutation,
// no private content returned, no arbitrary route or destination, no logging.
export async function diagnostic(req,env,fetcher=fetch,version){
 const url=new URL(req.url),m=/^\/api\/pwa-diagnostic\/(dialogue|conseil|pilotage)$/.exec(url.pathname),service=m&&services[m[1]];
 if(!service||env.JONAXI_TEST_MODE==='true'||url.origin!==main||req.method!=='GET'||url.search||url.hash)return response({error:'Not found'},404);
 if(req.headers.has('Origin')||req.headers.has('Cookie')||req.headers.has('Authorization')||req.headers.has('Content-Type')||req.headers.has('Content-Length')&&req.headers.get('Content-Length')!=='0')return response({error:'Forbidden'},403);
 const key=env[service.key],token=env[service.token],raw=req.headers.get('X-Jonaxi-Diagnostic-Time')??'',stamp=Number(raw),nonce=req.headers.get('X-Jonaxi-Diagnostic-Nonce')??'',mac=req.headers.get('X-Jonaxi-Diagnostic-Mac')??'';
 if(!/^[a-f0-9]{64}$/.test(key??'')||String(stamp)!==raw||!fresh(stamp)||!/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(mac))return response({error:'Forbidden'},403);
 const empty=await hashBody(new ArrayBuffer(0));
 if(!secureEqual(mac,await signature(key,'GET',url.pathname,stamp,nonce,'',empty))||!fresh(stamp))return response({error:'Forbidden'},403);
 if(!/^V1\.49\.\d{1,5}$/.test(version??''))return response({error:'Unavailable'},503);
 const start=performance.now();let status=null,shape=false;
 // Presence only, not credential validity. Authentication above remains mandatory.
 const routingActive=env.JONAXI_PWA_ROUTING_ACTIVE==='true'&&(m[1]!=='conseil'||env.JONAXI_COUNCIL_ORIGIN_VERIFIED==='true'),serviceConfigured=typeof token==='string'&&token.length>=20;
 const finish=()=>{const elapsed=performance.now()-start,ms=Math.max(0,Math.ceil(elapsed)),bridgeReady=Number.isSafeInteger(ms)&&elapsed>=0&&ms<=DEADLINE&&fresh(stamp)&&routingActive&&serviceConfigured&&status===200&&shape;
  return response({module:m[1],at:new Date().toISOString(),version,status,ms:Number.isSafeInteger(ms)?ms:DEADLINE+1,qualified:routingActive&&!!bridgeReady,routingActive,serviceConfigured,bridgeReady:!!bridgeReady});};
 // Inactive routing or absent credential is an unqualified observation, never a probe.
 if(!routingActive||!serviceConfigured)return finish();
 const time=Date.now(),id=crypto.randomUUID().replaceAll('-',''),proof=await signature(key,'GET','/',time,id,'',empty);
 if(!fresh(stamp))return response({error:'Forbidden'},403);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),DEADLINE),signal=controller.signal;
 try{
  const r=await wait(fetcher(service.remote+'/pwa-bridge/'+m[1]+'/',{method:'GET',headers:{'OAI-Sites-Authorization':'Bearer '+token,'X-Jonaxi-Bridge-Time':String(time),'X-Jonaxi-Bridge-Nonce':id,'X-Jonaxi-Bridge-Mac':proof},redirect:'manual',signal}),signal);
  if(Number.isSafeInteger(r.status)&&r.status>=200&&r.status<=599)status=r.status;
  shape=await shellShape(r,service,signal);
  if(signal.aborted)shape=false;
 }catch{}finally{clearTimeout(timer)}
 return finish();
}
