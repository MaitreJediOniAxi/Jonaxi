const stickerRoute=(path,method)=>((method==='GET'&&/^\/api\/stickers-v2\/asset\/v2-(?:00[1-9]|01[0-5])$/.test(path))||(path==='/api/stickers-v1/sheet'&&method==='GET')||((method==='GET'||method==='POST')&&path==='/api/stickers-v1/messages'));
const STICKERS_RELEASE_ENABLED=false;
const stickersOn=env=>STICKERS_RELEASE_ENABLED&&env.JONAXI_PWA_STICKERS_V1_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_PWA_ROUTING_ACTIVE==='true';
async function stickerBody(req){const reader=req.body?.getReader();if(!reader)throw Error();const out=new Uint8Array(256);let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>256){await reader.cancel();throw Error()}out.set(value,n);n+=value.length}return out.slice(0,n).buffer}finally{reader.releaseLock()}}
import {oniReady,oniRemote,linkOniFromConseil} from './pwa-oni-gateway.mjs';
import {embedEnabled,embedRequest,embedDestinationAllowed,readEmbedShell,embedUnavailable,embedAwait,normalShellQualification} from './pwa-embed.mjs';
import {navigationShell} from "./pwa-navigation.mjs";
import {signature,hashBody} from './bridge-shared.mjs';
import {portraitV2BridgePath,portraitV2Enabled,rewritePortraitV2References} from './portrait-v2-paths.mjs';
import {ownerRequalifyReady} from './council-live/owner-requalify.mjs';
const main='https://jonaxi-api.damiendethoor.workers.dev',MAX=5*1024*1024+65536;
const services={conseil:{remote:'https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site',key:'JONAXI_PWA_CONSEIL_KEY',service:'JONAXI_PWA_CONSEIL_SERVICE'},pilotage:{remote:'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site',key:'JONAXI_PWA_PILOTAGE_KEY',service:'JONAXI_PWA_PILOTAGE_SERVICE'}};
const error=(status=403)=>Response.json({error:'Accès privé indisponible'},{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function ready(env,name){const s=Object.hasOwn(services,name)?services[name]:null;return !!s&&(name!=='conseil'||env.JONAXI_COUNCIL_ORIGIN_VERIFIED==='true')&&/^[a-f0-9]{64}$/.test(env[s.key]??'')&&typeof env[s.service]==='string'&&env[s.service].length>20}
function allowed(name,method,path,search){
 if(name==='pilotage')return method==='GET'&&['/','/api/pilotage','/style.css','/app.js','/data.js','/jonaxi-hologram.webp','/jonaxi-hologram-still.jpg'].includes(path)&&(!search||['/style.css','/app.js','/data.js'].includes(path)&&/^\?v=\d{1,4}$/.test(search));
 if(search)return false;return method==='GET'&&(['/','/api/fil','/api/fil/revision','/api/journal','/api/liaison','/api/agents-work','/api/agents-missions','/assets/jonaxi-hologram.webp','/assets/jonaxi-hologram-still.jpg'].includes(path)||/^\/api\/piece\/[a-f0-9]{32}$/.test(path))||method==='POST'&&['/api/fil','/api/relancer'].includes(path);
}
export function adapt(name,html,embedded=false){
 const prefix='/app/'+name,slug=name+'-pwa';
 const adapted=html.replaceAll("'/api/","'"+prefix+"/api/").replaceAll('"/api/','"'+prefix+'/api/').replaceAll("url('/assets/","url('"+prefix+"/assets/").replaceAll('https://jonaxi-api.damiendethoor.workers.dev/','/');
 // Council is the sole visible home shortcut; ensure its existing Axi anchor is same-origin even before the client script initializes.
 const local=name==='conseil'?adapted.replace(/(id="axiChat"[^>]*?href=")https:\/\/jonaxi-dialogue-prive-axi\.scentedivy65\.chatgpt\.site\/?"/g,'$1/app/dialogue/"'):adapted;
 return navigationShell(name==='conseil'?rewritePortraitV2References(local.replaceAll("url('/app/conseil/assets/axi-identity-v1/portrait.webp')","url('/assets/agent-portrait/axi')")):local,slug,embedded);
}
async function boundedTripBody(req){const r=req.body?.getReader();if(!r)throw Error();const chunks=[];let n=0;try{for(;;){const {done,value}=await r.read();if(done)break;n+=value.byteLength;if(n>4096){void r.cancel().catch(()=>{});throw Error()}chunks.push(value)}const bytes=new Uint8Array(n);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.byteLength}return bytes.buffer}finally{r.releaseLock()}}
export async function otherGateway(req,env,valid,fetcher=fetch,version,ownerValid=async()=>false){
 const url=new URL(req.url),m=/^\/app\/(conseil|pilotage)(\/.*)?$/.exec(url.pathname);if(!m)return error(404);const [,name,part]=m,path=part||'/',method=req.method,s=services[name];
 const embedded=embedRequest(req,path);if(embedded&&(!embedEnabled(env)||!embedDestinationAllowed(req)))return error(503);const search=embedded?'':url.search;const sticker=name==='conseil'&&stickerRoute(path,method)&&!url.search&&!url.hash;const trip=name==='conseil'&&method==='POST'&&path==='/api/liaison/maitre'&&!url.search&&!url.hash;const tripEnabled=env.JONAXI_PWA_TRIPARTITE_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_PWA_ROUTING_ACTIVE==='true';if(url.origin!==main||(!allowed(name,method,path,search)&&!trip&&!sticker)||(req.headers.get('Sec-Fetch-Site')==='cross-site'&&!(method==='GET'&&path==='/')))return error();
 if(!await valid())return !embedded&&method==='GET'&&path==='/'?Response.redirect(main+'/face?open='+name+'-pwa',303):error(401);
 if(sticker&&(!stickersOn(env)||req.headers.has('Range')||!await ownerValid()||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||[...req.headers.keys()].some(h=>h.startsWith('x-jonaxi-bridge-'))||method==='POST'&&(req.headers.get('Origin')!==main||req.headers.get('Content-Type')!=='application/json')))return error();if(name==='conseil'&&method==='POST'&&!tripEnabled&&!sticker)return error();
 if(trip&&(!tripEnabled||req.headers.get('Origin')!==main||req.headers.get('Content-Type')!=='application/json'||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||[...req.headers.keys()].some(h=>h.toLowerCase().startsWith('x-jonaxi-bridge-'))||!await ownerValid()))return error();if(!ready(env,name))return embedded?embedUnavailable():error(503);
 if(method==='POST'&&req.headers.get('Origin')!==main)return error();
 if(Number(req.headers.get('Content-Length')??0)>(trip?4096:MAX))return error(413);
 let body;try{body=sticker&&method==='POST'?await stickerBody(req):trip?await boundedTripBody(req):method==='POST'?await req.arrayBuffer():new ArrayBuffer(0)}catch{return error(413)}if(body.byteLength>(trip?4096:MAX))return error(413);if((trip||sticker)&&(!await valid()||!await ownerValid()))return error(401);
 const stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mime=req.headers.get('Content-Type')??'',mac=await signature(env[s.key],method,path+search,stamp,nonce,mime,await hashBody(body));
 const heads={'OAI-Sites-Authorization':'Bearer '+env[s.service],'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac};if(mime)heads['Content-Type']=mime;
 try{const signal=embedded?AbortSignal.timeout(6000):undefined;const r=await embedAwait(fetcher(s.remote+'/pwa-bridge/'+name+path+search,{method,headers:heads,redirect:'manual',...(embedded?{signal}:{}),...(method==='POST'?{body}:{})}),signal);
  // Never follow a redirect or pass its Location; embedded failure remains inert.
  if(r.status>=300&&r.status<400){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedded?embedUnavailable():error(502)}
  if(embedded&&!r.ok){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedUnavailable();}const type=r.headers.get('Content-Type')??'',headers={'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors "+(embedded?"'self'":"'none'")+"; base-uri 'none'; form-action 'self'"},cd=r.headers.get('Content-Disposition');if(cd)headers['Content-Disposition']=cd;
  if(path==='/'&&r.ok){if(!type.includes('text/html'))return embedded?embedUnavailable():error(502);let html=embedded?await readEmbedShell(r,name,signal):await r.text();if(html===null)return embedUnavailable();if(!stickersOn(env)||name!=='conseil'||!await ownerValid())html=html.replace('/*STICKERS_V1_CLIENT*/true','/*STICKERS_V1_CLIENT*/false');const marker='/*PWA_TRIPARTITE_SITE_READY_V48*/false';if(name==='conseil'&&tripEnabled&&html.split(marker).length===2&&!req.headers.has('Authorization')&&!req.headers.has('OAI-Sites-Authorization')){if(await ownerValid())html=html.replace(marker,'/*PWA_TRIPARTITE_SITE_READY_V48*/true');else if(!embedded&&ownerRequalifyReady(env)){const off="}else{const notice=el('p','Écriture intégrée indisponible. Réessaie sans quitter JONAXI.','muted');notice.setAttribute('role','status');$('#signedLiaison').before(notice)}";const recover="}else{const notice=el('p','La clé propriétaire n’est pas encore vérifiée pour écrire dans le Conseil.','muted');notice.setAttribute('role','status');const link=el('a','Vérifier ma clé propriétaire (Face ID)','primary');link.href='/face?open=conseil-owner';$('#signedLiaison').before(notice,link)}";if(html.split(off).length===2)html=html.replace(off,recover)}}if(!embedded){const proof=normalShellQualification(env,name,stamp,r.status,type,html,version);if(proof)headers['X-Jonaxi-Pwa-Qualification']=proof;}const privateOni=name==='conseil'&&!embedded&&await oniReady(env)?await oniRemote(env):null;return new Response(adapt(name,linkOniFromConseil(html,privateOni),embedded),{status:r.status,headers})}
  if(type.includes('text/html'))return error(502);if(path.startsWith('/api/stickers-v2/asset/')&&r.ok){const n=Number(r.headers.get('Content-Length'));if(type!=='image/png'||!Number.isSafeInteger(n)||n<67||n>1048576)return error(502);const reader=r.body?.getReader();if(!reader)return error(502);const bytes=new Uint8Array(n);let at=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(at+value.byteLength>n){await reader.cancel();return error(502)}bytes.set(value,at);at+=value.byteLength}}finally{reader.releaseLock()}if(at!==n)return error(502);return new Response(bytes,{status:r.status,headers:{...headers,'Content-Length':String(n),'Cross-Origin-Resource-Policy':'same-origin'}});}
  if(name==='pilotage'&&path==='/app.js'&&r.ok&&type.includes('javascript'))return new Response((await r.text()).replaceAll("'/api/pilotage'","'/app/pilotage/api/pilotage'"),{status:r.status,headers});
  return new Response(r.body,{status:r.status,headers});
 }catch{return embedded?embedUnavailable():error(502)}
}

const officialAssetPaths=new Map([['/assets/agent-portrait/axi','/assets/axi-identity-v1/portrait.webp'],['/assets/challenge/axi-figure','/assets/axi-identity-v1/figure.webp']]);
export const axiIdentityPath=p=>officialAssetPaths.has(p);
const assetHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer'};
const assetError=(code=404)=>new Response(null,{status:code,headers:assetHeaders});
export async function privateAxiAsset(req,env,owner,fetcher=fetch){
 const u=new URL(req.url),path=officialAssetPaths.get(u.pathname);
 if(owner!==true||env.JONAXI_TEST_MODE==='true'||env.JONAXI_AXI_IDENTITY_ENABLED!=='true'||env.JONAXI_PWA_ROUTING_ACTIVE!=='true'||u.origin!==main||!path||u.search||u.hash||req.method!=='GET'||req.headers.get('Sec-Fetch-Site')==='cross-site'||req.headers.has('Range')||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||!ready(env,'conseil'))return assetError();
 try{const svc=services.conseil,stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mac=await signature(env[svc.key],'GET',path,stamp,nonce,'',await hashBody(new Uint8Array(0)));
 const r=await fetcher(svc.remote+'/pwa-bridge/conseil'+path,{method:'GET',headers:{'OAI-Sites-Authorization':'Bearer '+env[svc.service],'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac},redirect:'manual',signal:AbortSignal.timeout(6000)});
 const length=r.headers.get('Content-Length')??'',digest=r.headers.get('X-Jonaxi-Asset-SHA256')??'';
 if(r.status!==200||r.headers.get('Content-Type')!=='image/webp'||!/^\d{1,6}$/.test(length)||Number(length)<12||Number(length)>524288||!/^[a-f0-9]{64}$/.test(digest)||!r.headers.get('Cache-Control')?.includes('private')||!r.headers.get('Cache-Control')?.includes('no-store')||r.headers.get('Cross-Origin-Resource-Policy')!=='same-origin'||r.headers.has('Location')){try{await r.body?.cancel()}catch{}return assetError(503)}
 const reader=r.body?.getReader();if(!reader)return assetError(503);const bytes=new Uint8Array(Number(length));let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.byteLength>bytes.length){await reader.cancel();return assetError(503)}bytes.set(value,n);n+=value.byteLength}}finally{reader.releaseLock()}
 if(n!==bytes.length||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||String.fromCharCode(...bytes.subarray(8,12))!=='WEBP'||await hashBody(bytes)!==digest)return assetError(503);
 return new Response(bytes,{headers:{...assetHeaders,'Content-Type':'image/webp','Content-Length':String(bytes.length)}})
 }catch{return assetError(503)}
}


// V2 routes are independent of V1 portrait/figure storage. Any failure is an inert
// image error; no legacy picture, redirect, remote URL, digest or provenance is returned.
export async function privatePortraitV2(req,env,ownerValid,fetcher=fetch){
 const u=new URL(req.url),path=portraitV2BridgePath(u.pathname);
 if(!portraitV2Enabled(env)||!ready(env,'conseil')||u.origin!==main||!path||u.search||u.hash||req.method!=='GET'||(req.headers.has('Sec-Fetch-Site')&&!['same-origin','none'].includes(req.headers.get('Sec-Fetch-Site')))||(req.headers.has('Origin')&&req.headers.get('Origin')!==main)||req.headers.has('Range')||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||[...req.headers.keys()].some(h=>h.startsWith('x-jonaxi-bridge-'))||typeof ownerValid!=='function')return assetError();
 try{
  if(await ownerValid()!==true)return assetError();
  const svc=services.conseil,stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mac=await signature(env[svc.key],'GET',path,stamp,nonce,'',await hashBody(new Uint8Array(0)));
  const signal=AbortSignal.timeout(6000);
  const r=await embedAwait(fetcher(svc.remote+'/pwa-bridge/conseil'+path,{method:'GET',headers:{'OAI-Sites-Authorization':'Bearer '+env[svc.service],'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac},redirect:'manual',signal}),signal);
  const length=r.headers.get('Content-Length')??'',digest=r.headers.get('X-Jonaxi-Asset-SHA256')??'',cache=new Set((r.headers.get('Cache-Control')??'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean));
  if(r.status!==200||r.headers.get('Content-Type')!=='image/webp'||!(/^[1-9]\d{0,5}$/).test(length)||Number(length)<12||Number(length)>524288||!/^[a-f0-9]{64}$/.test(digest)||cache.size!==2||!cache.has('private')||!cache.has('no-store')||r.headers.get('Cross-Origin-Resource-Policy')!=='same-origin'||r.headers.get('X-Content-Type-Options')!=='nosniff'||r.headers.get('Referrer-Policy')!=='no-referrer'||r.headers.has('Location')||r.headers.has('Content-Range')||(r.headers.has('Content-Encoding')&&r.headers.get('Content-Encoding')!=='identity')){
   try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return assetError(503);
  }
  const reader=r.body?.getReader();if(!reader)return assetError(503);
  const bytes=new Uint8Array(Number(length));let n=0;let complete=false;
  try{
   for(;;){const {done,value}=await embedAwait(reader.read(),signal);if(done){complete=true;break}if(!(value instanceof Uint8Array)||n+value.byteLength>bytes.length)break;bytes.set(value,n);n+=value.byteLength}
  }finally{if(!complete){try{Promise.resolve(reader.cancel()).catch(()=>{})}catch{}}try{reader.releaseLock()}catch{}}
  if(!complete||n!==bytes.length||String.fromCharCode(...bytes.subarray(0,4))!=='RIFF'||String.fromCharCode(...bytes.subarray(8,12))!=='WEBP'||await hashBody(bytes)!==digest||signal.aborted||await ownerValid()!==true||signal.aborted)return assetError(503);
  return new Response(bytes,{headers:{...assetHeaders,'Content-Type':'image/webp','Content-Length':String(bytes.length)}})
 }catch{return assetError(503)}
}
