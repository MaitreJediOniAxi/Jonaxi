import {oniReady,oniRemote,linkOniFromConseil} from './pwa-oni-gateway.mjs';
import {embedEnabled,embedRequest,embedDestinationAllowed,readEmbedShell,embedUnavailable,embedAwait,normalShellQualification} from './pwa-embed.mjs';
import {navigationShell} from "./pwa-navigation.mjs";
import {signature,hashBody} from './bridge-shared.mjs';
const main='https://jonaxi-api.damiendethoor.workers.dev',MAX=5*1024*1024+65536;
const services={conseil:{remote:'https://jonaxi-conseil-test.scentedivy65.chatgpt.site',key:'JONAXI_PWA_CONSEIL_KEY',service:'JONAXI_PWA_CONSEIL_SERVICE'},pilotage:{remote:'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site',key:'JONAXI_PWA_PILOTAGE_KEY',service:'JONAXI_PWA_PILOTAGE_SERVICE'}};
const error=(status=403)=>Response.json({error:'Accès privé indisponible'},{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export function ready(env,name){const s=Object.hasOwn(services,name)?services[name]:null;return !!s&&/^[a-f0-9]{64}$/.test(env[s.key]??'')&&typeof env[s.service]==='string'&&env[s.service].length>20}
function allowed(name,method,path,search){
 if(name==='pilotage')return method==='GET'&&['/','/api/pilotage','/style.css','/app.js','/data.js','/jonaxi-hologram.webp','/jonaxi-hologram-still.jpg'].includes(path)&&(!search||['/style.css','/app.js','/data.js'].includes(path)&&/^\?v=\d{1,4}$/.test(search));
 if(search)return false;return method==='GET'&&(['/','/api/fil','/api/fil/revision','/api/journal','/api/liaison','/api/agents-work','/api/agents-missions','/assets/jonaxi-hologram.webp','/assets/jonaxi-hologram-still.jpg'].includes(path)||/^\/api\/piece\/[a-f0-9]{32}$/.test(path))||method==='POST'&&['/api/fil','/api/relancer'].includes(path);
}
export function adapt(name,html,embedded=false){
 const prefix='/app/'+name,slug=name+'-pwa';
 const adapted=html.replaceAll("'/api/","'"+prefix+"/api/").replaceAll('"/api/','"'+prefix+'/api/').replaceAll("url('/assets/","url('"+prefix+"/assets/").replaceAll('https://jonaxi-api.damiendethoor.workers.dev/','/');
 // Council is the sole visible home shortcut; ensure its existing Axi anchor is same-origin even before the client script initializes.
 const local=name==='conseil'?adapted.replace(/(id="axiChat"[^>]*?href=")https:\/\/jonaxi-dialogue-prive-axi\.scentedivy65\.chatgpt\.site\/?"/g,'$1/app/dialogue/"'):adapted;
 return navigationShell(local,slug,embedded);
}
export async function otherGateway(req,env,valid,fetcher=fetch,version){
 const url=new URL(req.url),m=/^\/app\/(conseil|pilotage)(\/.*)?$/.exec(url.pathname);if(!m)return error(404);const [,name,part]=m,path=part||'/',method=req.method,s=services[name];
 const embedded=embedRequest(req,path);if(embedded&&(!embedEnabled(env)||!embedDestinationAllowed(req)))return error(503);const search=embedded?'':url.search;if(url.origin!==main||!allowed(name,method,path,search)||(req.headers.get('Sec-Fetch-Site')==='cross-site'&&!(method==='GET'&&path==='/')))return error();
 if(!await valid())return !embedded&&method==='GET'&&path==='/'?Response.redirect(main+'/face?open='+name+'-pwa',303):error(401);
 if(!ready(env,name))return embedded?embedUnavailable():error(503);
 if(method==='POST'&&req.headers.get('Origin')!==main)return error();
 if(Number(req.headers.get('Content-Length')??0)>MAX)return error(413);
 const body=method==='POST'?await req.arrayBuffer():new ArrayBuffer(0);if(body.byteLength>MAX)return error(413);
 const stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mime=req.headers.get('Content-Type')??'',mac=await signature(env[s.key],method,path+search,stamp,nonce,mime,await hashBody(body));
 const heads={'OAI-Sites-Authorization':'Bearer '+env[s.service],'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac};if(mime)heads['Content-Type']=mime;
 try{const signal=embedded?AbortSignal.timeout(6000):undefined;const r=await embedAwait(fetcher(s.remote+'/pwa-bridge/'+name+path+search,{method,headers:heads,redirect:'manual',...(embedded?{signal}:{}),...(method==='POST'?{body}:{})}),signal);
  // Never follow a redirect or pass its Location; embedded failure remains inert.
  if(r.status>=300&&r.status<400){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedded?embedUnavailable():error(502)}
  if(embedded&&!r.ok){try{Promise.resolve(r.body?.cancel()).catch(()=>{})}catch{}return embedUnavailable();}const type=r.headers.get('Content-Type')??'',headers={'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors "+(embedded?"'self'":"'none'")+"; base-uri 'none'; form-action 'self'"},cd=r.headers.get('Content-Disposition');if(cd)headers['Content-Disposition']=cd;
  if(path==='/'&&r.ok){if(!type.includes('text/html'))return embedded?embedUnavailable():error(502);const html=embedded?await readEmbedShell(r,name,signal):await r.text();if(html===null)return embedUnavailable();if(!embedded){const proof=normalShellQualification(env,name,stamp,r.status,type,html,version);if(proof)headers['X-Jonaxi-Pwa-Qualification']=proof;}const privateOni=name==='conseil'&&!embedded&&await oniReady(env)?await oniRemote(env):null;return new Response(adapt(name,linkOniFromConseil(html,privateOni),embedded),{status:r.status,headers})}
  if(type.includes('text/html'))return error(502);
  if(name==='pilotage'&&path==='/app.js'&&r.ok&&type.includes('javascript'))return new Response((await r.text()).replaceAll("'/api/pilotage'","'/app/pilotage/api/pilotage'"),{status:r.status,headers});
  return new Response(r.body,{status:r.status,headers});
 }catch{return embedded?embedUnavailable():error(502)}
}
