import {allowed,signature,hashBody} from './bridge-shared.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',remote='https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site',prefix='/app/dialogue',MAX=5*1024*1024+65536;
const error=(status=403)=>Response.json({error:'Accès privé indisponible'},{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export const bridgeReady=env=>/^[a-f0-9]{64}$/.test(env.JONAXI_PWA_DIALOGUE_KEY??'')&&typeof env.JONAXI_PWA_DIALOGUE_SERVICE==='string'&&env.JONAXI_PWA_DIALOGUE_SERVICE.length>20;
export function adaptPage(html){
 return html.replaceAll("'/api/","'/app/dialogue/api/").replaceAll("url('/assets/","url('/app/dialogue/assets/").replaceAll('https://jonaxi-api.damiendethoor.workers.dev/face','/face').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/modules/dialogue','/modules/dialogue').replaceAll('https://jonaxi-api.damiendethoor.workers.dev/modules/actions','/modules/actions').replaceAll('https://jonaxi-conseil-test.scentedivy65.chatgpt.site/','/modules/conseil').replace('</body>',"<script>let pwaLocked=false;function pwaLock(){if(pwaLocked)return;pwaLocked=true;document.documentElement.style.visibility='hidden';fetch('/logout',{method:'POST',keepalive:true}).catch(()=>{})}document.addEventListener('visibilitychange',()=>{if(document.hidden)pwaLock();else if(pwaLocked)location.replace('/face?open=dialogue-private')});addEventListener('pagehide',pwaLock);addEventListener('pageshow',e=>{if(e.persisted||pwaLocked)location.replace('/face?open=dialogue-private')});</script></body>");
}
export async function gateway(req,env,valid,fetcher=fetch){
 const url=new URL(req.url),path=url.pathname.slice(prefix.length)||'/',method=req.method;
 if(url.origin!==origin||url.search||!allowed(method,path)||req.headers.get('Sec-Fetch-Site')==='cross-site')return error();
 if(!await valid())return method==='GET'&&path==='/'?Response.redirect(origin+'/face?open=dialogue-private',303):error(401);
 if(!bridgeReady(env))return error(503);
 if(method==='POST'&&req.headers.get('Origin')!==origin)return error();
 if(Number(req.headers.get('Content-Length')??0)>MAX)return error(413);
 const body=method==='POST'?await req.arrayBuffer():new ArrayBuffer(0);if(body.byteLength>MAX)return error(413);
 const stamp=Date.now(),nonce=crypto.randomUUID().replaceAll('-',''),mime=req.headers.get('Content-Type')??'';
 const mac=await signature(env.JONAXI_PWA_DIALOGUE_KEY,method,path,stamp,nonce,mime,await hashBody(body));
 const heads={'OAI-Sites-Authorization':'Bearer '+env.JONAXI_PWA_DIALOGUE_SERVICE,'X-Jonaxi-Bridge-Time':String(stamp),'X-Jonaxi-Bridge-Nonce':nonce,'X-Jonaxi-Bridge-Mac':mac};
 if(mime)heads['Content-Type']=mime;
 try{
  const r=await fetcher(remote+'/pwa-bridge/dialogue'+path,{method,headers:heads,redirect:'error',...(method==='POST'?{body}:{})});
  const type=r.headers.get('Content-Type')??'',headers={'Content-Type':type,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
  const cd=r.headers.get('Content-Disposition');if(cd)headers['Content-Disposition']=cd;
  if(path==='/'&&r.ok){if(!type.includes('text/html'))return error(502);return new Response(adaptPage(await r.text()),{status:r.status,headers})}
  if(type.includes('text/html'))return error(502);
  return new Response(r.body,{status:r.status,headers});
 }catch{return error(502);}
}
