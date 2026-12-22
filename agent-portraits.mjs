import {shell} from './council-live/shell.mjs';
export const portraitPath='/assets/agent-portrait/';
const roles=new Map([['Maître Jedi','maitre'],['Axicron','axi'],['Onicron','oni'],['Claude','claude'],['Hermès','hermes']]);
// Reuse the five already approved Conseil images, not new likenesses.
const candidates=[...shell.matchAll(/<img class="avatar" src="data:image\/(jpeg);base64,([A-Za-z0-9+/=]+)" alt=""><span>([^<]+)<\/span>/g)];
const images=new Map();
for(const [,mime,base64,name] of candidates){const id=roles.get(name);if(!id||images.has(id)||base64.length>40000)continue;const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)images.set(id,bytes);}
export function portraitsReady(){return images.size===roles.size&&candidates.length===roles.size;}
export function portraitResponse(request,env,session){
 const url=new URL(request.url),asset=url.pathname.slice(portraitPath.length);
 if(url.origin!=='https://jonaxi-api.damiendethoor.workers.dev'||env.JONAXI_TEST_MODE==='true'||!url.pathname.startsWith(portraitPath)||url.search||!session||!portraitsReady()||!images.has(asset)||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
 return new Response(request.method==='HEAD'?null:images.get(asset),{headers:{'Content-Type':'image/jpeg','Content-Length':String(images.get(asset).byteLength),'Cache-Control':'private, max-age=3600','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
}
