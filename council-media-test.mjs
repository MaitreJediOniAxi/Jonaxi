// Isolated TEST recipe. It is not a new sign-in route and never reads the live room.
import {validSession} from './passkey-storage.js';
import {sha256,clock} from './p0-inline-grants.js';
import {attachmentDownload,attachmentFetchSameOrigin,attachmentQuery,multipartTurnType,readAttachmentTurn,forwardAttachmentTurn} from './council-live/attachments.mjs';
import {LiveCouncilJournal} from './council-live/journal.mjs';
import {liveView} from './council-live/view.mjs';

export const mediaShell='/conseil/recette-medias';
export const mediaApi='/api/council/recette-medias';
export const mediaAction='ACT-RECETTE-IPHONE-CONSEIL-MEDIAS-20261216';
const site='https://jonaxi-test.damiendethoor.workers.dev',internal='https://council-media-test.internal';
const room='synthetic-pr49-media-v1', mime='image/png', name='recette-conseil.png';
const fixed=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ8M4BAAFOANCnzLmZAAAAAElFTkSuQmCC'),c=>c.charCodeAt(0));
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const hidden=()=>new Response(null,{status:404,headers});
const json=(value,status=200)=>Response.json(value,{status,headers});
const on=env=>env.JONAXI_TEST_MODE==='true'&&env.P0_COUNCIL_MEDIA_FIXTURE==='true';
const after=u=>/^\?after=[01]$/.test(u.search);
const recipeFile=()=>attachmentDownload({name,type:mime,size:fixed.length,data:fixed.slice().buffer});
async function fixedTurn(request){
 const x=await readAttachmentTurn(request);
 if(x.status!==200)return x;
 if(x.text)return {status:422};
 const bytes=new Uint8Array(x.attachment.data);
 if(x.attachment.type!==mime||bytes.length!==fixed.length||!bytes.every((b,i)=>b===fixed[i]))return {status:422};
 return {...x,attachment:{...x.attachment,name}};
}
async function ownerGrant(env,token){
 if(!await validSession(env.AUTH_DB,token))return false;
 const now=clock(),digest=await sha256(token);
 const row=await env.P0_COUNCIL_GRANTS.prepare("SELECT 1 AS allowed FROM council_test_grants g JOIN council_test_enrollments e ON e.credential_digest=g.credential_digest AND e.action_id=g.action_id AND e.member_id=g.member_id WHERE g.session_digest=? AND g.action_id=? AND g.member_id='maitre-jedi' AND g.revoked=0 AND e.revoked=0 AND g.expires_at>? AND g.expires_at<=? AND e.expires_at>?")
  .bind(digest,mediaAction,now,now+600,now).first();
 return row?.allowed===1;
}
async function page(){
 const base=liveView({attachmentsEnabled:true,dictationEnabled:true});
 let html=await base.text();
 const endpoint="const path='/api/council/live'";
 if(!html.includes(endpoint)||!html.includes('</main>'))return hidden();
 html=html.replace(endpoint,"const path='"+mediaApi+"'")
  .replace('<title>Conseil Jedi V0.4</title>','<title>Conseil Jedi · Recette médias TEST</title>')
  .replace('</main>','<aside class="notice">TEST : dicte « Recette micro » sans envoyer, puis efface le texte. <a style="color:inherit" href="'+mediaApi+'?fixture=1" download>Démarrer avec le PNG fictif</a> · Joins ce seul fichier, sans texte. Aucune IA ni donnée personnelle.</aside></main>')
  .replace("parent.postMessage({type:'jonaxi-council-close'},location.origin);","location.assign('/cockpit?fresh=1');")
  .replace("'Pièce refusée. Le brouillon est conservé.'","'Recette isolée : choisis le PNG fictif fourni et efface le texte avant l’envoi.'");
 const h=new Headers(base.headers);h.set('Permissions-Policy','microphone=(self), camera=()');h.set('Referrer-Policy','no-referrer');
 return new Response(html,{headers:h});
}
export async function mediaRecipe(request,env,token){
 const u=new URL(request.url);
 if(u.origin!==site||!on(env)||!env.AUTH_DB||!env.P0_COUNCIL_GRANTS||!env.P0_COUNCIL_MEDIA_STORE||
    ![mediaShell,mediaApi].includes(u.pathname)||!attachmentFetchSameOrigin(request)||request.headers.has('Authorization'))return hidden();
 try{
  if(!await ownerGrant(env,token))return hidden();
  if(u.pathname===mediaShell)return request.method==='GET'&&!u.search?page():hidden();
  if(request.method==='GET'&&u.search==='?fixture=1')return recipeFile();
  const ledger=env.P0_COUNCIL_MEDIA_STORE.get(env.P0_COUNCIL_MEDIA_STORE.idFromName(room));
  if(request.method==='GET'){
   const path=attachmentQuery(u.search)?'/attachment':after(u)?'/history':'';
   if(!path)return hidden();
   const out=await ledger.fetch(new Request(internal+path+u.search));
   return await ownerGrant(env,token)?out:hidden();
  }
  if(request.method!=='POST'||u.search||request.headers.get('Origin')!==site||!multipartTurnType(request))return hidden();
  const x=await fixedTurn(request);
  if(x.status!==200)return json({error:'fixture-only'},x.status);
  if(!await ownerGrant(env,token))return hidden();
  const out=await ledger.fetch(new Request(internal+'/turn',{method:'POST',body:forwardAttachmentTurn(x)}));
  return await ownerGrant(env,token)?out:hidden();
 }catch{return hidden();}
}
export class CouncilMediaTest{
 constructor(state,env){this.state=state;this.env=env;this.log=on(env)?new LiveCouncilJournal(state.storage,true):null;}
 async fetch(request){
  const u=new URL(request.url),ns=this.env.P0_COUNCIL_MEDIA_STORE;
  if(u.origin!==internal||!this.log||!ns||this.state.id.toString()!==ns.idFromName(room).toString())return hidden();
  try{
   if(request.method==='GET'&&u.pathname==='/history'&&after(u))return json(this.log.history(Number(u.searchParams.get('after')),true));
   if(request.method==='GET'&&u.pathname==='/attachment'){
    const id=attachmentQuery(u.search);
    return id?attachmentDownload(this.log.attachment(id))??hidden():hidden();
   }
   if(request.method!=='POST'||u.pathname!=='/turn'||u.search||!multipartTurnType(request))return hidden();
   const x=await fixedTurn(request);
   if(x.status!==200)return json({error:'fixture-only'},x.status);
   const item=this.log.history(0,true).items[0]; // No async gap before reserve in this isolated object.
   if(item&&item.turn!==x.id)return json({error:'fixture-already-reserved'},409);
   const r=this.log.reserve(x.id,'',Date.now(),x.attachment);
   return json(r,({reserved:202,replayed:200,conflict:409,'daily-limit':429,'file-daily-limit':429})[r.state]??503);
  }catch{return hidden();}
 }
}
