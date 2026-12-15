const origin='https://jonaxi-council-p0-test.damiendethoor.workers.dev';
const page='/p0/prepare', script='/p0/prepare.js';
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin',
 'Content-Security-Policy':"default-src 'none'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"};
const response=(body,status,type)=>new Response(body,{status,headers:{...headers,...(type?{'Content-Type':type}:{})}});
const html='<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Préparer le test du Conseil</title></head><body><main><h1>Conseil Jedi · Préparer la recette iPhone</h1><p>Copie uniquement cette empreinte dans l’action de recette JONAXI. Elle ne permet pas de se connecter. Garde cet onglet ouvert pour terminer l’essai sur ce même iPhone.</p><label>Empreinte de préparation <textarea id="fingerprint" readonly rows="3" cols="24"></textarea></label><p><button id="copy" disabled>Copier l’empreinte</button> <button id="open" disabled>Ouvrir la recette</button></p><p id="status" role="status">Préparation en cours…</p></main><script src="/p0/prepare.js" defer></script></body></html>';
const js=`"use strict";
(() => {
 let secret=null,busy=false;
 const out=document.querySelector('#fingerprint'), copy=document.querySelector('#copy'), open=document.querySelector('#open'), status=document.querySelector('#status');
 const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
 (async()=>{
  secret=hex(crypto.getRandomValues(new Uint8Array(32)));
  out.value=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret))));
  copy.disabled=false;open.disabled=false;status.textContent='Empreinte prête. Tu peux conserver cette page ouverte.';
 })().catch(()=>{secret=null;status.textContent='La préparation sécurisée a échoué.';});
 copy.addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(out.value);status.textContent='Empreinte copiée.';}
  catch{out.select();status.textContent='Copie l’empreinte sélectionnée.';}
 });
 open.addEventListener('click',async()=>{
  if(!secret||busy)return;
  busy=true;open.disabled=true;
  try{
   const r=await fetch('/p0/preview/enter',{method:'POST',credentials:'same-origin',cache:'no-store',referrerPolicy:'same-origin',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:secret})});
   if(!r.ok||r.url!==new URL('/p0/preview/',location.origin).href){status.textContent='La recette n’est pas encore ouverte pour ce navigateur.';return;}
   secret=null;
   location.replace('/p0/preview/');
  }catch{status.textContent='Le test n’est pas joignable. Réessaie depuis le même onglet.';}
  finally{busy=false;open.disabled=!secret;}
 });
})();
`;
export function routeMobilePairing(request,env){
 const u=new URL(request.url);
 if(u.pathname!==page&&u.pathname!==script)return null;
 if(u.origin!==origin||env.AXI_P0_SYNTHETIC_TEST!=='yes'||env.P0_MOBILE_PAIRING!=='yes'||u.search||
    request.method!=='GET'||request.headers.has('Authorization'))return response(null,404);
 return u.pathname===page?response(html,200,'text/html; charset=utf-8'):response(js,200,'text/javascript; charset=utf-8');
}
