import {feedbackTestScope} from './action-feedback-store.js';
import {attachmentFixtureEnabled} from './attachment-fixture-page.js';
export const FEEDBACK_PATH='/test/retour-action';
const SCRIPT=`
const get=id=>document.getElementById(id);
const names=['fichiers','photos','camera'],inputs=names.map(get);
const announce=text=>{get('piece').textContent=text;};
let selected=null,blocked=false;
function clear(){
  selected=null;blocked=false;inputs.forEach(input=>{input.value='';});
  get('retirer').hidden=true;announce('Aucune pièce jointe.');
}
inputs.forEach(input=>{
 input.onchange=()=>{
   const f=input.files?.[0];if(!f)return;
   inputs.filter(other=>other!==input).forEach(other=>{other.value='';});
   selected=f;blocked=!f.size||f.size>5*1024*1024;
   get('retirer').hidden=false;
   announce(blocked?'Fichier vide ou supérieur à 5 Mio. Retire-le ou choisis-en un autre.':'Pièce sélectionnée : '+selected.name);
   get('resultat').textContent='';
 };
});
get('retirer').onclick=()=>{clear();get('resultat').textContent='Pièce retirée.';};
get('simuler').onclick=()=>{
 if(!get('texte').value.trim()){get('resultat').textContent='Écris un court texte de test.';get('texte').focus();return;}
 if(!selected||blocked){get('resultat').textContent='Choisis une pièce de test de 5 Mio maximum.';return;}
 clear();get('texte').value='';get('resultat').textContent='Retour simulé. Aucun fichier transmis, aucun mail envoyé.';
};`;
const PRIVATE_SCRIPT=`
const endpoint='/api/test/action-feedback', btn=document.getElementById('deposer'),
 result=document.getElementById('prive-resultat'), link=document.getElementById('preuve');
let ready=null, busy=false;
function show(url){
 const a=new URL(url,location.origin);
 if(a.origin!=='https://app.notion.com'||!new RegExp('^/p/[a-f0-9]{32}$').test(a.pathname)||!/^#[a-f0-9]{32}$/.test(a.hash))throw Error();
 link.href=a.href;link.hidden=false;result.textContent='Capture retrouvée sur la fiche de test. Aucun mail envoyé.';
}
async function status(){
 const r=await fetch(endpoint,{cache:'no-store',credentials:'same-origin'});
 if(!r.ok)throw Error();
 const v=await r.json();
 if(v.state==='recorded'){ready=null;btn.disabled=true;show(v.attachmentUrl);return;}
 if(v.state!=='ready'||typeof v.id!=='string'||typeof v.expected!=='string')throw Error();
 ready=v;btn.disabled=false;
}
btn.onclick=async()=>{
 if(busy||!ready)return;
 if(!selected||blocked){result.textContent='Choisis le PNG fictif prévu pour cet essai.';return;}
 busy=true;btn.disabled=true;
 const form=new FormData();
 form.append('id',ready.id);form.append('expected',ready.expected);
 form.append('proposal','Retour fictif sur la capture');form.append('file',selected);
 try{
  const r=await fetch(endpoint,{method:'POST',body:form,credentials:'same-origin'});
  if(!r.ok){const v=await r.json();result.textContent=v.error||'Dépôt non confirmé.';return;}
  ready=null;clear();await status();
 }catch{ready=null;result.textContent='Dépôt non confirmé. Rouvre la fiche pour vérifier avant de recommencer.';}
 finally{busy=false;btn.disabled=!ready;}
};
status().catch(()=>{result.textContent='Le dépôt privé de test n’est pas disponible.';});
`;
const CSS='[hidden]{display:none!important}body{margin:0;background:#07121e;color:#edfaff;font:16px system-ui}main{box-sizing:border-box;max-width:40rem;margin:auto;padding:1rem}a{color:#92e8ff}textarea,input,button{box-sizing:border-box;max-width:100%;font:inherit}textarea{width:100%;min-height:6rem}fieldset{min-width:0;margin:1rem 0}fieldset label{display:block;margin:.75rem 0}input,button{min-height:44px}button{margin:.5rem 0;padding:.5rem .75rem}p{overflow-wrap:anywhere}';
const hash=async s=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))));
export async function feedbackRecipe(request,env,isAuthenticated){
 const u=new URL(request.url);
 if(u.pathname!==FEEDBACK_PATH||!attachmentFixtureEnabled(u,env))return new Response('Introuvable',{status:404});
 if(request.method!=='GET')return new Response('Méthode interdite',{status:405,headers:{Allow:'GET'}});
 if(!await isAuthenticated())return new Response(null,{status:303,headers:{Location:'/face?parcours=retour-action','Cache-Control':'no-store'}});
 const privateTest=!!feedbackTestScope(new URL('/api/test/action-feedback',u),env);
 const code=SCRIPT+(privateTest?PRIVATE_SCRIPT:'');
 const [script,style]=await Promise.all([hash(code),hash(CSS)]);
 return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Retour avec capture · JONAXI TEST</title><style>${CSS}</style></head>
 <body><main><a href="/cockpit?fresh=1">‹ Retour au cockpit TEST</a><h1>Retour avec capture · TEST</h1><p>${privateTest?'Action fictive. Seul le PNG de recette prévu peut être déposé dans le stockage privé de TEST. La simulation, elle, ne transmet rien.':'Action fictive. Choisis une image non personnelle ou un fichier de test. Rien ne quitte ton appareil.'}</p>
 <label for="texte">Texte du retour (test)</label><textarea id="texte" maxlength="500"></textarea>
 <fieldset><legend>Joindre une pièce</legend><label>Fichiers <input id="fichiers" type="file"></label><label>Photos ou captures <input id="photos" type="file" accept="image/*"></label><label>Prendre une photo <input id="camera" type="file" accept="image/*" capture="environment"></label></fieldset>
 <p id="piece" role="status">Aucune pièce jointe.</p><button id="retirer" type="button" hidden>Retirer la pièce</button> <button id="simuler" type="button">Simuler le retour</button><p id="resultat" role="status"></p>${privateTest?'<button id="deposer" type="button" disabled>Déposer la capture fictive</button><p id="prive-resultat" role="status"></p><a id="preuve" hidden>Ouvrir la pièce dans la fiche de test</a>':''}</main><script>${code}</script></body></html>`,{headers:{
  'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; script-src 'sha256-"+script+"'; style-src 'sha256-"+style+"'; connect-src "+(privateTest?"'self'":"'none'")+"; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"
 }});
}
