import {LiveCouncilService} from '../council-live/service.mjs';
export {LiveCouncilService};
const id='d4b52bc0e2e490511fe832dd254823a1',room='jonaxi-owner-council-live-v1';
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
export default {async fetch(r,e,ctx){
 const u=new URL(r.url),k=r.headers.get('Authorization')??'';
 if(Date.now()>Date.parse('2026-12-16T21:00:00Z')||u.host!=='jonaxi-council-live-stage.damiendethoor.workers.dev'||!/^Bearer [a-f0-9]{64}$/.test(k))return hidden();
 const b=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(k.slice(7))));
 const h=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
 if(h!==e.STAGE_PROBE_DIGEST)return hidden();
 const s=e.COUNCIL_LIVE_ROOMS.get(e.COUNCIL_LIVE_ROOMS.idFromName(room)), dest='https://council-live.internal';
 if(r.method==='GET'&&u.pathname==='/history'&&/^\?after=[0-4]$/.test(u.search))return s.fetch(dest+'/history'+u.search);
 if(r.method!=='POST'||u.pathname!=='/probe'||u.search)return hidden();
 const init={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,text:'Essai fictif uniquement : que vérifier avant de déclarer terminée une recette JONAXI sur iPhone ? Réponds en une phrase.'})};
 const pending=await s.fetch(dest+'/turn',init);
 if(pending.status===202)ctx.waitUntil(s.fetch(dest+'/run',init).catch(()=>{}));
 return pending;
}};