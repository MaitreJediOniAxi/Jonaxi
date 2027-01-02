const stickerRoute=(path,method)=>((method==='GET'&&/^\/api\/stickers-v2\/asset\/v2-(?:00[1-9]|01[0-5])$/.test(path))||(path==='/api/stickers-v1/sheet'&&method==='GET')||((method==='GET'||method==='POST')&&/^\/api\/stickers-v1\/messages\/(?:general|module-[a-z]+|(?:project|divers)-[a-f0-9]{32})$/.test(path)));
const STICKERS_RELEASE_ENABLED=false;
const stickersOn=env=>STICKERS_RELEASE_ENABLED&&env.JONAXI_PWA_STICKERS_V1_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_PWA_ROUTING_ACTIVE==='true';
async function stickerBody(req){const reader=req.body?.getReader();if(!reader)throw Error();const out=new Uint8Array(256);let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(n+value.length>256){await reader.cancel();throw Error()}out.set(value,n);n+=value.length}return out.slice(0,n).buffer}finally{reader.releaseLock()}}
import {rewritePortraitV2References} from './portrait-v2-paths.mjs';
import {embedEnabled,embedRequest,embedDestinationAllowed,readEmbedShell,embedUnavailable,embedAwait,normalShellQualification} from './pwa-embed.mjs';
import {navigationShell} from "./pwa-navigation.mjs";
import {allowed,signature,hashBody} from './bridge-shared.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',remote='https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site',prefix='/app/dialogue',MAX=5*1024*1024+65536;
const error=(status=403)=>Response.json({error:'Accès privé indisponible'},{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export const bridgeReady=env=>/^[a-f0-9]{64}$/.test(env.JONAXI_PWA_DIALOGUE_KEY??'')&&typeof env.JONAXI_PWA_DIALOGUE_SERVICE==='string'&&env.JONAXI_PWA_DIALOGUE_SERVICE.length>20;
export function adaptPage(html,embedded=false){
 const adapted=html.replaceAll("'/api/","'/app/dialogue/api/").replaceAll("url('/assets/","url('/app/dialogue/assets/").replaceAll('href="https://jonaxi-api.damiendethoor.workers.dev/retour"','href="/retour"').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/face','/face').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/modules/dialogue','/modules/dialogue').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/modules/actions','/modules/actions').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/modules/conseil','/modules/conseil').replace(/href="https:\/\/jonaxi-conseil(?:-test|-jedi)\.scentedivy65\.chatgpt\.site\/?(?:#journal)?"/g,'href="/modules/conseil"');
 return navigationShell(rewritePortraitV2References(adapted),'dialogue-private',embedded);
}
export async function gateway(req,env,valid,fetcher=fetch,version){
 const url=new URL(req.url),path=url.pathname.slice(prefix.length)||'/',method=req.method;
 const embedded=embedRequest(req,path);if(embedded&&(!embedEnabled(env)||!embedDestinationAllowed(req)))return error(503);if(url.origin!==origin||url.search&&!embedded||(!allowed(method,path)&&!stickerRoute(path,method))||(req.headers.get('Sec-Fetch-Site')==='cross-site'&&!(method==='GET'&&path==='/')))return error();
 if(stickerRoute(path,method)&&(!stickersOn(env)||req.headers.has('Range')||url.search||url.hash||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||[...req.headers.keys()].some(h=>h.startsWith('x-jonaxi-bridge-'))||method==='POST'&&req.headers.get('Content-Type')!=='application/json'))return error();if(!await valid())return !embedded&&method==='GET'&&path==='/'?Response.redirect(origin+'/face?open=dialogue-private',303):error(401);
 if(!bridgeReady(env))return embedded?embedUnavailable():error(503);
 if(method==='POST'&&req.headers.get('Origin')!==origin)return error();
 if(Number(req.headers.get('Content-Length')??0)>MAX)return error(413);
 let body;try{body=method==='POST'?(stickerRoute(path,method)?await stickerBody(req):await req.arrayBuffer()):new ArrayBuffer(0)}catch{return error(413)}if(body.byteLength>MAX)return error(413);
 const stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mime=req.headers.get('Content-Type')??'';
 const mac=await signature(env.JONAXI_PWA_DIALOGUE_KEY,method,path,stamp,nonce,mime,await hashBody(body));
 const heads={'OAI-Sites-Authorization':'Bearer '+env.JONAXI_PWA_DIALOGUE_SERVICE,'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac};
 if(mime)heads['Content-Type']=mime;
 try{
  const signal=embedded?AbortSignal.timeout(6000):undefined;const r=await embedAwait(fetcher(remote+'/pwa-bridge/dialogue'+path,{method,headers:heads,redirect:'manual',...(embedded?{signal}:{}),...(method==='POST'?{body}:{})}),signal);
  // Never follow a redirect or pass its Location; embedded failure remains inert.
  if(r.status>=300&&r.status<400){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedded?embedUnavailable():error(502)}
  if(embedded&&!r.ok){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedUnavailable();}const type=r.headers.get('Content-Type')??'',headers={'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors "+(embedded?"'self'":"'none'")+"; base-uri 'none'; form-action 'self'"};
  const cd=r.headers.get('Content-Disposition');if(cd)headers['Content-Disposition']=cd;
  if(path==='/'&&r.ok){if(!type.includes('text/html'))return embedded?embedUnavailable():error(502);const html=embedded?await readEmbedShell(r,'dialogue',signal):await r.text();if(html===null)return embedUnavailable();if(!embedded){const proof=normalShellQualification(env,'dialogue',stamp,r.status,type,html,version);if(proof)headers['X-Jonaxi-Pwa-Qualification']=proof;}return new Response(adaptPage(stickersOn(env)?html:html.replace('/*STICKERS_V1_CLIENT*/true','/*STICKERS_V1_CLIENT*/false'),embedded),{status:r.status,headers})}
  if(type.includes('text/html'))return error(502);if(path.startsWith('/api/stickers-v2/asset/')&&r.ok){const n=Number(r.headers.get('Content-Length'));if(type!=='image/png'||!Number.isSafeInteger(n)||n<67||n>1048576)return error(502);const reader=r.body?.getReader();if(!reader)return error(502);const bytes=new Uint8Array(n);let at=0;try{for(;;){const {done,value}=await reader.read();if(done)break;if(at+value.byteLength>n){await reader.cancel();return error(502)}bytes.set(value,at);at+=value.byteLength}}finally{reader.releaseLock()}if(at!==n)return error(502);return new Response(bytes,{status:r.status,headers:{...headers,'Content-Length':String(n),'Cross-Origin-Resource-Policy':'same-origin'}});}
  return new Response(r.body,{status:r.status,headers});
 }catch{return embedded?embedUnavailable():error(502);}
}
