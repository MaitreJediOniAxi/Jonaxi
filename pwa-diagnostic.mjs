import {signature,secureEqual,hashBody} from './bridge-shared.mjs';
const main='https://jonaxi-api.damiendethoor.workers.dev',services={dialogue:{remote:'https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site',key:'JONAXI_PWA_DIALOGUE_KEY',token:'JONAXI_PWA_DIALOGUE_SERVICE',title:'Dialogue privé'},conseil:{remote:'https://jonaxi-conseil-test.scentedivy65.chatgpt.site',key:'JONAXI_PWA_CONSEIL_KEY',token:'JONAXI_PWA_CONSEIL_SERVICE',title:'Conseil Jedi'},pilotage:{remote:'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site',key:'JONAXI_PWA_PILOTAGE_KEY',token:'JONAXI_PWA_PILOTAGE_SERVICE',title:'Cockpit de pilotage'}};
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export async function diagnostic(req,env,fetcher=fetch){
 const url=new URL(req.url),m=/^\/api\/pwa-diagnostic\/(dialogue|conseil|pilotage)$/.exec(url.pathname),service=m&&services[m[1]];
 if(!service||url.origin!==main||req.method!=='GET'||url.search)return response({error:'Not found'},404);
 const key=env[service.key],token=env[service.token],stamp=Number(req.headers.get('X-Jonaxi-Diagnostic-Time')),nonce=req.headers.get('X-Jonaxi-Diagnostic-Nonce')??'',mac=req.headers.get('X-Jonaxi-Diagnostic-Mac')??'';
 if(!/^[a-f0-9]{64}$/.test(key??'')||!Number.isSafeInteger(stamp)||Math.abs(Date.now()-stamp)>30000||!/^[a-f0-9]{32}$/.test(nonce)||!/^[a-f0-9]{64}$/.test(mac))return response({error:'Forbidden'},403);
 const empty=await hashBody(new ArrayBuffer(0));if(!secureEqual(mac,await signature(key,'GET',url.pathname,stamp,nonce,'',empty)))return response({error:'Forbidden'},403);
 if(typeof token!=='string'||token.length<20)return response({module:m[1],serviceConfigured:false},503);
 const time=Date.now(),id=crypto.randomUUID().replaceAll('-',''),proof=await signature(key,'GET','/',time,id,'',empty),start=Date.now();
 try{const r=await fetcher(service.remote+'/pwa-bridge/'+m[1]+'/',{method:'GET',headers:{'OAI-Sites-Authorization':'Bearer '+token,'X-Jonaxi-Bridge-Time':String(time),'X-Jonaxi-Bridge-Nonce':id,'X-Jonaxi-Bridge-Mac':proof},redirect:'manual',signal:AbortSignal.timeout(8000)});
  const type=r.headers.get('Content-Type')??'',html=r.ok&&type.includes('text/html')?(await r.text()).includes(service.title):false;
  return response({module:m[1],serviceConfigured:true,remoteStatus:r.status,expectedHtml:html,routingActive:env.JONAXI_PWA_ROUTING_ACTIVE==="true",ms:Date.now()-start,redirect:r.status>=300&&r.status<400});
 }catch(e){return response({module:m[1],serviceConfigured:true,remoteStatus:null,expectedHtml:false,ms:Date.now()-start,error:e?.name==='TimeoutError'?'timeout':'fetch'},502);}
}
