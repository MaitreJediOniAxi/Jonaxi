import {generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {enabled,verifiedOwner} from './owner.mjs';
import {saveChallenge,validSession} from '../passkey-storage.js';

const origin='https://jonaxi-api.damiendethoor.workers.dev',rpID=new URL(origin).hostname;
const root='/passkeys/conseil-owner/',tag='jonaxi-owner-requalify-v1:',hex=/^[a-f0-9]{64}$/,challengeRx=/^[A-Za-z0-9_-]{16,256}$/;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const reply=(x,status=200)=>Response.json(x,{status,headers});
const deny=(reason,status)=>reply({ok:false,reason},status);
const sameOrigin=(req)=>new URL(req.url).origin===origin&&!['cross-site','same-site'].includes(req.headers.get('Sec-Fetch-Site'))&&!req.headers.has('Authorization')&&!req.headers.has('OAI-Sites-Authorization')&&![...req.headers.keys()].some(h=>h.toLowerCase().startsWith('x-jonaxi-bridge-'));
export const ownerRequalifyPath=p=>p===root+'options'||p===root+'verify';
export const ownerRequalifyReady=env=>enabled(env)&&env.COUNCIL_OWNER_DB_PINNED==='true'&&env.JONAXI_PWA_ROUTING_ACTIVE==='true'&&env.JONAXI_COUNCIL_ORIGIN_VERIFIED==='true'&&env.JONAXI_PWA_TRIPARTITE_ENABLED==='true';
const digest=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
const prefix=async (token,id)=>tag+(await digest(token))+':'+(await digest(id))+':';
const pin=(db,onlyId=false)=>db.prepare('SELECT '+(onlyId?'a.id':'a.id,a.public_key,a.counter')+' FROM council_live_owner_credential p JOIN passkeys a ON a.id=p.credential_id WHERE p.slot=1').first();
const pinStill=(db,id)=>db.prepare('SELECT 1 FROM council_live_owner_credential p JOIN passkeys a ON a.id=p.credential_id WHERE p.slot=1 AND p.credential_id=?').bind(id).first();
// D1 batch is one transaction. Recheck every authority predicate in the INSERT itself,
// rather than qualifying a stale pin from a prior SELECT. changes() carries the first
// INSERT result across the read-only SELECT; cleanup can remove only this invocation's
// own newly inserted token if its exact proof no longer holds, never an existing row.
async function qualifyCurrentSession(env,token,credentialId,counter){
 if(!ownerRequalifyReady(env))return false;
 const db=env.AUTH_DB,t=await digest(token),now=Math.floor(Date.now()/1000);
 const fresh="max(?,CAST(strftime('%s','now') AS INTEGER))";
 const exactPin='EXISTS(SELECT 1 FROM council_live_owner_credential p JOIN passkeys k ON k.id=p.credential_id WHERE p.slot=1 AND p.credential_id=? AND k.counter=?)';
 const proof='SELECT 1 AS qualified FROM council_live_owner_sessions o JOIN auth_sessions a ON a.token_hash=o.token_hash WHERE o.token_hash=? AND min(o.expires_at,a.expires_at)>'+fresh+' AND '+exactPin;
 const args=[t,now,credentialId,counter];
 const batch=await db.batch([
  db.prepare('INSERT OR IGNORE INTO council_live_owner_sessions(token_hash,expires_at) SELECT token_hash,min(expires_at,?) FROM auth_sessions WHERE token_hash=? AND expires_at>'+fresh+' AND '+exactPin).bind(now+3600,...args),
  db.prepare(proof).bind(...args),
  db.prepare('DELETE FROM council_live_owner_sessions WHERE token_hash=? AND changes()=1 AND NOT EXISTS('+proof+')').bind(t,...args)
 ]);
 if(!Array.isArray(batch)||batch.length!==3||batch.some(r=>r?.success!==true)||![0,1].includes(batch[0].meta?.changes)||![0,1].includes(batch[2].meta?.changes)||!Array.isArray(batch[1].results)||batch[1].results.length>1)throw Error('qualification transaction unconfirmed');
 const inserted=batch[0].meta.changes,removed=batch[2].meta.changes,confirmed=batch[1].results.length===1&&batch[1].results[0]?.qualified===1;
 // A transaction that inserted an owner row may only return a denial if the guarded
 // cleanup removed that very row. An impossible result is an unconfirmed transaction,
 // not a definitive proof refusal. No write can mutate any other token or pin.
 if(removed>inserted||inserted===1&&!confirmed&&removed!==1)throw Error('qualification transaction unconfirmed');
 return confirmed&&removed===0;
}

async function consumeBoundChallenge(db,id,expectedPrefix,now=Math.floor(Date.now()/1000)){
 if(typeof id!=='string'||!hex.test(id))return null;
 const r=await db.prepare("DELETE FROM auth_challenges WHERE id=? AND purpose='authentication' AND expires_at>? AND substr(challenge,1,?)=? RETURNING challenge").bind(id,now,expectedPrefix.length,expectedPrefix).first();
 const ch=r?.challenge?.slice(expectedPrefix.length);return challengeRx.test(ch??'')?ch:null;
}
async function boundedJSON(req){const reader=req.body?.getReader();if(!reader)throw Error();let n=0,s='';const d=new TextDecoder('utf-8',{fatal:true});try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384){await reader.cancel();throw Error()}s+=d.decode(value,{stream:true})}s+=d.decode();const j=JSON.parse(s);if(!j||typeof j!=='object'||Array.isArray(j))throw Error();return j}finally{reader.releaseLock()}}
export async function ownerRequalificationRoute(req,env,token,{generate=generateAuthenticationOptions,verify=verifyAuthenticationResponse}={}){
 const u=new URL(req.url),p=u.pathname;
 if(!ownerRequalifyPath(p)||u.search||u.hash||!sameOrigin(req)||req.method!=='POST'||req.headers.get('Origin')!==origin||req.headers.get('Content-Type')!=='application/json')return deny('request',403);
 try{
  const db=env.AUTH_DB;
  if(!hex.test(token??'')||!await validSession(db,token))return deny('session',401);
  if(!ownerRequalifyReady(env))return deny('configuration',503);
  let body;try{body=await boundedJSON(req)}catch{return deny('request',400)}
  if(!await validSession(db,token))return deny('session',401);
  if(p===root+'options'){
   if(Object.keys(body).length)return deny('request',400);
   if(await verifiedOwner(env,token))return reply({ok:true,qualified:true});
   const c=await pin(db,true);if(!c?.id)return deny('owner-key',503);
   const options=await generate({rpID,userVerification:'required',allowCredentials:[{id:c.id}]});
   if(!challengeRx.test(options?.challenge??'')||options.userVerification!=='required'||options.rpId!==rpID||options.allowCredentials?.length!==1||options.allowCredentials[0]?.id!==c.id)return deny('configuration',503);
   if(!await validSession(db,token))return deny('session',401);
   if(!await pinStill(db,c.id))return deny('owner-key',503);
   const id=await saveChallenge(db,(await prefix(token,c.id))+options.challenge,'authentication');
   if(!await validSession(db,token))return deny('session',401);
   if(!await pinStill(db,c.id))return deny('owner-key',503);
   // Only the standard WebAuthn options contain the existing credential identifier;
   // no diagnostic response exposes it. It is returned only to this valid same-origin session.
   return reply({ok:true,qualified:false,options,id});
  }
  if(Object.keys(body).sort().join()!=='id,response'||!body.response||typeof body.response!=='object'||Array.isArray(body.response))return deny('request',400);
  const c=await pin(db);if(!c?.id)return deny('owner-key',503);
  const challenge=await consumeBoundChallenge(db,body.id,await prefix(token,c.id));if(!challenge)return deny('challenge',400);
  if(body.response.id!==c.id)return deny('proof',403);
  let result;try{result=await verify({response:body.response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,credential:{id:c.id,publicKey:Uint8Array.from(atob(c.public_key),x=>x.charCodeAt(0)),counter:c.counter},requireUserVerification:true})}catch{return deny('proof',403)}
  const n=result?.authenticationInfo?.newCounter;
  if(!result?.verified||!Number.isSafeInteger(n)||n<0)return deny('proof',403);
  if(!await validSession(db,token))return deny('session',401);
  if(!await pinStill(db,c.id))return deny('owner-key',503);
  const update=await db.prepare("UPDATE passkeys SET counter=? WHERE id=? AND counter=? AND EXISTS(SELECT 1 FROM council_live_owner_credential WHERE slot=1 AND credential_id=?)").bind(n,c.id,c.counter,c.id).run();
  if(update?.meta?.changes!==1)return deny('proof',409);
  // Requalify exactly the current session; do not create or extend any session.
  if(!await validSession(db,token))return deny('session',401);
  if(!await pinStill(db,c.id))return deny('owner-key',503);
  if(!await qualifyCurrentSession(env,token,c.id,n))return deny('proof',403);
  return reply({ok:true,qualified:true});
 }catch{return deny('unavailable',503)}
}

const scriptPath='/face-conseil-owner.js',returnPath='/app/conseil/';
export const ownerRequalifyPagePath=u=>(u.pathname==='/face'&&u.search==='?open=conseil-owner'||u.pathname===scriptPath&&!u.search)&&!u.hash;
const csp="default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const pageHeaders={...headers,'Content-Security-Policy':csp};
const redirect=path=>new Response(null,{status:303,headers:{...pageHeaders,Location:origin+path}});
const html='<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="theme-color" content="#071522"><title>JONAXI — Clé propriétaire</title><style>body{background:#071522;color:#edfaff;font:17px system-ui;max-width:480px;margin:40px auto;padding:20px}button,a{display:block;box-sizing:border-box;width:100%;margin:12px 0;padding:14px;border:1px solid #65d9ee;border-radius:12px;background:#102b40;color:#edfaff;font:inherit;text-align:center}button:disabled{opacity:.6}a{background:none;color:#a7efff;text-decoration:none}</style><main><h1>Conseil Jedi</h1><h2>Vérifier la clé propriétaire</h2><p>Seule la clé déjà associée au propriétaire peut autoriser l’écriture commune. Ni ta clé ni la durée de ta session ne seront modifiées.</p><button id="verify-owner" type="button">Vérifier ma clé propriétaire (Face ID)</button><p id="status" role="status" aria-live="polite"></p><a id="return-owner" href="/app/conseil/">Retour au Conseil</a></main><script src="/face-conseil-owner.js" defer></script></html>';
const script=`const b=document.getElementById('verify-owner'),s=document.getElementById('status'),back=document.getElementById('return-owner');
let busy=false,leaveAt=0,departed=false,locked=false,interrupted=false,awaiting=false;const intentional=()=>Date.now()<leaveAt;function handoff(){leaveAt=Date.now()+2000;departed=false}
function lock(){if(locked)return;locked=true;b.disabled=true;back.href='/face?open=conseil-pwa';s.textContent='Session verrouillée. Reconnecte-toi au Conseil.';void fetch('/logout',{method:'POST',keepalive:true}).catch(()=>{})}
function go(){if(locked)return;if(document.hidden){awaiting=true;return}handoff();location.replace('/app/conseil/')}
back.onclick=e=>{if(e.isTrusted!==true||busy||document.hidden||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey){e.preventDefault();return}handoff()};
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(busy||awaiting)interrupted=true;else if(!intentional())lock();else setTimeout(()=>{if(document.hidden&&!departed&&!busy&&!awaiting&&!intentional())lock()},Math.max(1,leaveAt-Date.now()+30))}else{leaveAt=0;if(awaiting&&!locked){awaiting=false;go()}}});
addEventListener('pagehide',()=>{departed=true;if(!intentional())lock()});addEventListener('pageshow',e=>{if(e.persisted){leaveAt=0;lock()}});
const dec=x=>Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(x.length/4)*4,'=')),c=>c.charCodeAt(0));const enc=x=>btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
const messages={session:'Ta session a expiré. Retourne au Conseil pour te reconnecter normalement.',configuration:'Vérification propriétaire indisponible : configuration à contrôler.', 'owner-key':'La clé propriétaire déjà associée n’est pas disponible. Aucun accès d’écriture accordé.',challenge:'La vérification n’est plus valide. Aucun accès accordé.',proof:'La vérification de la clé propriétaire n’a pas abouti. Aucun accès accordé.',unavailable:'La vérification propriétaire est indisponible. Aucun accès accordé.',request:'La vérification a été refusée. Aucun accès accordé.'};
async function call(action,body){const r=await fetch('/passkeys/conseil-owner/'+action,{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify(body)}),x=await r.json();if(!r.ok||x.ok!==true)throw Error(messages[x.reason]||messages.unavailable);return x}
b.onclick=async ev=>{if(ev.isTrusted!==true||b.disabled||locked||document.hidden)return;b.disabled=true;busy=true;s.textContent='Vérification en cours…';try{if(!window.PublicKeyCredential)throw Error('Clés d’accès indisponibles. Aucun accès accordé.');const o=await call('options',{});if(o.qualified===true){go();return}if(o.qualified!==false||!o.options||o.options.allowCredentials?.length!==1)throw Error(messages.unavailable);const options=o.options;options.challenge=dec(options.challenge);for(const c of options.allowCredentials)c.id=dec(c.id);const c=await navigator.credentials.get({publicKey:options});const response=typeof c.toJSON==='function'?c.toJSON():{id:c.id,rawId:enc(c.rawId),type:c.type,clientExtensionResults:c.getClientExtensionResults(),response:{clientDataJSON:enc(c.response.clientDataJSON),authenticatorData:enc(c.response.authenticatorData),signature:enc(c.response.signature),userHandle:c.response.userHandle?enc(c.response.userHandle):null}};const x=await call('verify',{id:o.id,response});if(x.qualified!==true)throw Error(messages.proof);s.textContent='Clé propriétaire vérifiée.';go()}catch(e){s.textContent=Object.values(messages).includes(e?.message)||e?.message==='Clés d’accès indisponibles. Aucun accès accordé.'?e.message:'Vérification annulée ou non confirmée. Aucun accès accordé.';if(interrupted)lock();/* stop: no automatic retry */}finally{busy=false}};`;
export async function ownerRequalificationPage(req,env,token){const u=new URL(req.url);if(req.method!=='GET'||!ownerRequalifyPagePath(u)||!sameOrigin(req)||env.JONAXI_TEST_MODE==='true')return new Response(null,{status:404,headers});try{if(!await validSession(env.AUTH_DB,token))return u.pathname===scriptPath?new Response(null,{status:401,headers}):redirect('/face?open=conseil-pwa');if(u.pathname===scriptPath)return new Response(script,{headers:{...pageHeaders,'Content-Type':'application/javascript; charset=utf-8'}});if(await verifiedOwner(env,token))return redirect(returnPath);return new Response(html,{headers:{...pageHeaders,'Content-Type':'text/html; charset=utf-8'}})}catch{return new Response(null,{status:503,headers})}}
