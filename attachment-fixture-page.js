export const ATTACHMENT_FIXTURE_PATH = '/test/piece-jointe-fictive';
const HOST = 'jonaxi-test.damiendethoor.workers.dev';
export function attachmentFixtureEnabled(url,env){return url.origin==='https://'+HOST && env.JONAXI_TEST_MODE==='true';}
const LABEL = 'fixture-jonaxi.txt';
const SAMPLE = 'JONAXI — contenu généré pour la recette, aucune donnée privée.';
const SCRIPT = `
const label=${JSON.stringify(LABEL)},text=${JSON.stringify(SAMPLE)};
const byId=id=>document.getElementById(id);
const sample=()=>new File([text],label,{type:'text/plain'});
const show=m=>{byId('result').textContent=m;};
let selected=null,reviewed=null;
function reset(file){selected=file;reviewed=null;byId('confirmation').hidden=true;byId('summary').textContent=file?file.name:'Aucune pièce.';show('');}
byId('generate').onclick=()=>reset(sample());
byId('alter').onclick=()=>reset(new File([text.replace('pour','sans')],label,{type:'text/plain'}));
byId('review').onclick=()=>{if(!selected){show('Choisis d’abord le fichier fictif.');return;}reviewed=selected;byId('confirmation').hidden=false;};
byId('cancel').onclick=()=>{reviewed=null;byId('confirmation').hidden=true;show('Simulation annulée. Rien n’a été envoyé.');};
byId('confirm').onclick=async()=>{
  const approved=reviewed;reviewed=null;byId('confirmation').hidden=true;
  if(!approved||approved!==selected){show('Confirmation expirée.');return;}
  const wanted=new Uint8Array(await sample().arrayBuffer());
  const actual=new Uint8Array(await approved.arrayBuffer());
  if(approved!==selected)return;
  show(actual.length===wanted.length&&actual.every((v,i)=>v===wanted[i])
    ? 'Pièce fictive vérifiée. Aucun envoi ni changement dans iCloud.'
    : 'Pièce refusée : le contenu attendu ne correspond pas. Aucun envoi.');
};`;
export async function attachmentFixtureResponse(request,env,isAuthenticated){
  const u=new URL(request.url);
  const plain=(body,status)=>new Response(body,{status,headers:{'cache-control':'no-store','content-type':'text/plain; charset=utf-8'}});
  if(u.pathname!==ATTACHMENT_FIXTURE_PATH||!attachmentFixtureEnabled(u,env))return plain('Introuvable',404);
  if(request.method!=='GET')return plain('Méthode interdite',405);
  if(!await isAuthenticated())return plain('Session non autorisée',401);
  const hash=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(SCRIPT)))));
  const html=`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Pièce jointe fictive · JONAXI TEST</title><body><main>
  <h1>Pièce jointe fictive · TEST</h1><p>Cette simulation reste dans le navigateur. Aucun fichier personnel, aucun mail.</p>
  <p><button id="generate" type="button">Choisir le fichier fictif</button> <button id="alter" type="button">Choisir sa copie altérée</button></p>
  <p id="summary">Aucune pièce.</p><button id="review" type="button">Relire la simulation</button>
  <section id="confirmation" hidden><p>Vérifier la pièce fictive sans envoyer de mail ?</p><button id="cancel" type="button">Annuler</button> <button id="confirm" type="button">Confirmer la simulation</button></section>
  <p id="result" role="status" aria-live="polite"></p><p><a href="/face">Retour à JONAXI TEST</a></p></main><script>${SCRIPT}</script></body></html>`;
  return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',
    'content-security-policy':"default-src 'none'; script-src 'sha256-"+hash+"'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'"}});
}
