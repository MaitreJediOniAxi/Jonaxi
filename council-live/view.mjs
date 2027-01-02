import {github33Markup,github33ViewScript} from './view-github33.mjs';
import {exchangesMarkup,exchangesViewScript} from './view-exchanges.mjs';
import {shell} from './shell.mjs';
import {attachmentViewScript} from './view-attachments.mjs';
import {dictationViewScript} from './view-dictation.mjs';
import {realMarkup,realViewScript} from './view-real.mjs';
export const liveViewPath='/conseil/direct';
// Keep browser code opaque to Wrangler: bundling a function and serializing its
// source can inject references to helpers that only exist in the Worker.
export const councilViewScript=String.raw`(function(){
 const $=id=>document.getElementById(id);
 const log=$('messages'),status=$('status'),draft=$('draft'),send=$('send');
 const roles={maitre:0,axi:1,oni:2};
 const agents=[...document.querySelectorAll('.agent')];
 const name=['Maître Jedi','Axilya · Gemma','Onilya · Gemma'];
 const nativeLabels=['Maître Jedi','Axilya · agent natif','Onilya · agent natif'];
 const nativeEnabled=document.body?.dataset?.councilNative==='on';
 const colors=['#e6b34c','#53caff','#b77bff'];
 const path='/api/council/live',headers={'Content-Type':'application/json'};
 let cursor=0,busy=false,closed=false,ready=false,pending=null;
 let latestOwner=null,latestAxi=false,latestOni=false;
 const groups=new Map();
 const sleep=()=>new Promise(r=>setTimeout(r,260));
/*__COUNCIL_ATTACHMENTS__*/
/*__COUNCIL_DICTATION__*/
/*__COUNCIL_EXCHANGES__*/
/*__COUNCIL_GITHUB33__*/
/*__COUNCIL_REAL__*/
 function state(msg){
  status.textContent=msg;send.disabled=(!ready&&!realMode)||closed||busy;draft.readOnly=!!pending;
  if(attachmentEnabled){clip.disabled=realMode||!ready||closed||busy||!!pending;showAttachment();}
  if(dictationEnabled)mic.disabled=!ready||closed||busy||!!pending;
 }
 async function read(){
  const req=await fetch(path+'?after='+cursor,{cache:'no-store',credentials:'same-origin'});
  if(!req.ok)throw Error('session');
  const data=await req.json();
  if(!Array.isArray(data.items)||data.items.length>50||typeof data.more!=='boolean')throw Error('shape');
  let last=cursor;
  for(const x of data.items){
   if(!Number.isSafeInteger(x.seq)||x.seq<=last||!Object.hasOwn(roles,x.role)||typeof x.body!=='string'||typeof x.turn!=='string'||!x.turn)throw Error('shape');
   last=x.seq;
  }
  if(last!==data.cursor||(data.more&&!data.items.length))throw Error('shape');
  for(const x of data.items){
   if(closed)return null;
   if(x.role==='maitre'){latestOwner=x;latestAxi=false;latestOni=false;}
   else if(x.turn===latestOwner?.turn){
    if(x.role==='axi')latestAxi=true;
    if(x.role==='oni'&&latestAxi)latestOni=true;
   }
   const i=roles[x.role], a=document.createElement('article');
   a.className='msg';a.style.setProperty('--c',colors[i]);a.dataset.turn=x.turn;
   const img=agents[i].querySelector('img').cloneNode();img.className='face';
   const section=document.createElement('section'),n=document.createElement('span'),b=document.createElement('div');
   n.className='name';n.textContent='● '+(x.provider==='native'?nativeLabels[i]:name[i]);b.className='bubble';b.textContent=x.body;
   section.append(n,b);attachToMessage(section,x);a.append(img,section);
   let group=groups.get(x.turn);
   if(!group){
    group=document.createElement('section');group.className='turn';group.dataset.turn=x.turn;
    groups.set(x.turn,group);log.prepend(group);
   }
   group.append(a);
  }
  if(nativeEnabled){
   const notice=document.querySelector('.notice');
   if(notice)notice.textContent=data.nativeStatus?.canSend===true?'Agents natifs inscrits · réponses différées possibles':data.nativeStatus?.reason==='rate_limit'?'Limite temporaire de demandes natives atteinte.':data.nativeStatus?.reason==='previous_pending'?'Une demande native est encore en cours.':'Agents natifs indisponibles · aucun remplacement automatique';
  }
  cursor=last;
  return data;
 }
 function reopenedStatus(){
  if(latestOwner?.attachment&&!latestOwner.body)return 'Pièce jointe retrouvée.';
  if(!latestOwner||latestOni)return log.children.length?'Fil retrouvé.':'Le fil est prêt.';
  const age=Date.now()-latestOwner.created;
  if(Number.isSafeInteger(latestOwner.created)&&age>=0&&age<15000)return 'Message enregistré. Réponses en attente.';
  return 'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.';
 }
 async function startup(){
  try{
   state('Connexion…');let page;for(let i=0;i<60&&!closed;i++){page=await read();if(!page?.more)break;}
   if(closed)return;ready=true;state(page?.more?'Lecture du fil incomplète. Ne renvoie pas le message.':reopenedStatus());
  }catch{ready=false;log.replaceChildren();state('Accès au Conseil indisponible. Reviens à JONAXI.');}
 }
 $('back').onclick=()=>{closed=true;stopVoice();parent.postMessage({type:'jonaxi-council-close'},location.origin);};
 window.addEventListener('pagehide',()=>{closed=true;stopVoice();log.replaceChildren();pending=null;draft.value='';if(attachmentEnabled)clearAttachment();});
 send.onclick=async()=>{
  if(realMode)return submitReal();
  if(!ready||busy||closed)return;
  stopVoice();
  if(!pending){
   const text=draft.value.trim(),file=attachmentEnabled?selected:null;
   if((!text&&!file)||new TextEncoder().encode(text).length>1200){state('Ajoute un texte ou une pièce jointe. Texte : 1 200 octets maximum.');return;}
   const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
   pending={id,text,file};
  }
  busy=true;state('Envoi…');const turn=pending.id,attachmentOnly=!!pending.file&&!pending.text,t0=performance.now();
  try{
   const r=await fetch(path,{method:'POST',credentials:'same-origin',...councilSubmission(pending)});
   if(closed)return;
   if(attachmentEnabled&&pending.file&&[400,413,415,422].includes(r.status)){pending=null;state('Pièce refusée. Le brouillon est conservé.');return;}
   if(r.status===503){const failure=await r.clone().json().catch(()=>null);if(failure?.error==='agents-native-unavailable'){pending=null;state(failure.reason==='rate_limit'?'Limite temporaire atteinte. Texte conservé.':failure.reason==='previous_pending'?'Une demande est en cours. Texte conservé.':'Agents natifs indisponibles. Le texte est conservé.');return;}}
   if(r.status===429){pending=null;state('Limite d’usage atteinte aujourd’hui. Aucun renvoi automatique.');return;}
   if(r.status===404){ready=false;state('Session expirée. Aucun renvoi automatique.');return;}
   if(r.status===409){ready=false;state('Résultat incohérent. Ferme et rouvre le Conseil, sans renvoyer.');return;}
   if(![200,202].includes(r.status))throw Error('indeterminate');
   pending=null;draft.value='';if(attachmentEnabled)clearAttachment();
   const rolesSeen=new Set();
   while(!closed&&performance.now()-t0<=15500){
    const data=await read();
    if(!data)return;
    data.items.filter(x=>x.turn===turn).forEach(x=>rolesSeen.add(x.role));
    if(attachmentOnly&&rolesSeen.has('maitre')){state('Pièce jointe publiée.');return;}
    if(rolesSeen.has('oni')){state('Deux réponses affichées en '+((performance.now()-t0)/1000).toFixed(1)+' s.');return;}
    if(!data.more)await sleep();
   }
   if(!closed)state('Réponses incomplètes ou non confirmées. Rouvre le fil avant de renvoyer.');
  }catch{if(!closed)state(pending?'Envoi non confirmé. Un nouvel appui réutilise la même référence.':'Lecture non confirmée. Rouvre le fil, ne renvoie pas le message.');}
  finally{busy=false;send.disabled=!ready||closed;draft.readOnly=!!pending;if(attachmentEnabled){clip.disabled=!ready||closed||!!pending;showAttachment();}if(dictationEnabled)mic.disabled=!ready||closed||!!pending;}
 };
 if(realEnabled)void refreshReal();else void startup();
})();`.replace('/*__COUNCIL_ATTACHMENTS__*/',()=>attachmentViewScript).replace('/*__COUNCIL_DICTATION__*/',()=>dictationViewScript).replace('/*__COUNCIL_EXCHANGES__*/',()=>exchangesViewScript).replace('/*__COUNCIL_GITHUB33__*/',()=>github33ViewScript).replace('/*__COUNCIL_REAL__*/',()=>realViewScript);
const webCouncilMarkup='<section id="webCouncilAccess" aria-label="Conseil web" style="border:1px solid #32648a;border-radius:12px;padding:12px;margin:12px 0;background:#102234;display:grid;gap:10px"><a id="openCouncilWeb" href="/modules/conseil" style="display:block;background:#183c53;color:#f0f8ff;text-decoration:none;text-align:center;border-radius:10px;padding:14px;font-weight:700">Ouvrir le Conseil web</a><a id="openCouncilJournal" href="/modules/conseil" style="display:block;color:#9bdcff;text-decoration:none;text-align:center;border:1px solid #32648a;border-radius:10px;padding:12px">Consulter les échanges depuis Liaison</a><small>Conversation active via le Conseil web ; anciens fils et pièces conservés ci-dessous. Claude et Hermès restent à raccorder.</small></section>';
export function liveView({webCouncilEnabled=false,realEnabled=false,attachmentsEnabled=false,dictationEnabled=false,exchangesEnabled=false,github33Enabled=false,nativeEnabled=false,axiIdentityEnabled=false,portraitsV2Enabled=false}={}){
 const nonce=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
 const attrs=(realEnabled?' data-council-real="on"':'')+(nativeEnabled?' data-council-native="on"':'')+(github33Enabled?' data-council-github33="on"':'')+(exchangesEnabled?' data-council-exchanges="on"':'')+(attachmentsEnabled?' data-council-attachments="on"':'')+(dictationEnabled?' data-council-dictation="on"':'');
 const identityV2=portraitsV2Enabled?shell.replace(/<img class="avatar" src="data:image\/jpeg;base64,[A-Za-z0-9+/=]+" alt=""><span>(Axicron|Onicron)<\/span>/g,(_,name)=>{const role=name==='Axicron'?'axi':'oni',initial=role==='axi'?'A':'O';return '<span class="avatar portrait-v2-frame" aria-hidden="true" style="position:relative;display:grid;place-items:center;background:#082333;overflow:hidden;font-weight:750">'+initial+'<img class="avatar" style="position:absolute;inset:0;width:100%;height:100%;border:0" src="/assets/agent-portrait/'+role+'" alt=""></span><span>'+name+'</span>';}):null;
 const identityShell=identityV2??(axiIdentityEnabled?shell.replace(/(<img class="avatar" src=")data:image\/jpeg;base64,[A-Za-z0-9+/=]+(" alt=""><span>Axicron<\/span>)/g,'$1/assets/agent-portrait/axi$2'):shell);const roleShell=nativeEnabled?identityShell.replace('Axicron et Onicron · réponses générées par Gemma','Connexion des agents natifs en cours de vérification'):identityShell;
 const renamedShell=roleShell.replace('<span>Axicron</span>','<span>Axilya</span>').replace('<span>Onicron</span>','<span>Onilya</span>').replace('Axicron et Onicron · réponses générées par Gemma','Axilya et Onilya · réponses générées par Gemma');
 const webShell=webCouncilEnabled?renamedShell.replace('<div id="messages"',webCouncilMarkup+'<div id="messages"'):renamedShell;
 const shellWithExchanges=exchangesEnabled?webShell.replace('<div id="messages"',exchangesMarkup+'<div id="messages"'):webShell;
 const withCommands=github33Enabled?shellWithExchanges.replace('<div id="messages"',github33Markup+'<div id="messages"'):shellWithExchanges;
 const withReal=realEnabled?withCommands.replace('<div id="messages"',realMarkup+'<div id="messages"'):withCommands;
 const markup=attrs?withReal.replace('<body>','<body'+attrs+'>'):withReal;
 const fallbackScript=portraitsV2Enabled?String.raw`;(function(){for(const img of document.querySelectorAll('.portrait-v2-frame img')){const hide=()=>{img.hidden=true;img.style.display='none'};img.addEventListener('error',hide,{once:true});if(img.complete&&!img.naturalWidth)hide();}})();`:'';
 const body=markup.replace('<!--COUNCIL_SCRIPT-->',()=>'<script nonce="'+nonce+'">'+councilViewScript+fallbackScript+'</script>');
 return new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"}});
}
