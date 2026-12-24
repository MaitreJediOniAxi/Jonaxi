export const realMarkup='<section class="notice" id="realModePanel" aria-label="Mode de conversation"><p id="realModeLabel">Agents réels — réponses différées, aucun modèle de remplacement.</p><button id="realModeSwitch" type="button">Historique Gemma et pièces</button> <button id="realRefresh" type="button">Actualiser les réponses</button></section>';
export const realViewScript=String.raw`
 const realEnabled=document.body?.dataset?.councilReal==='on';
 let realMode=realEnabled,realRead=null,realTimer=null,realTicks=0;
 const realSwitch=realEnabled?$('realModeSwitch'):null,realRefresh=realEnabled?$('realRefresh'):null;
 const realPath='/api/council/real';
 function stopReal(){if(realRead){realRead.abort();realRead=null;}if(realTimer){clearTimeout(realTimer);realTimer=null;}}
 function renderReal(turns){
  const nodes=turns.map(turn=>{
   const group=document.createElement('section');group.className='turn';group.dataset.turn=turn.turn;
   const rows=[{role:'maitre',text:turn.text,date:turn.date},...turn.replies.map(r=>({role:r.agent,text:r.text,date:r.date}))];
   for(const r of rows){
    if(!Object.hasOwn(roles,r.role)||typeof r.text!=='string')throw Error('message');
    const i=roles[r.role],a=document.createElement('article');a.className='msg';a.style.setProperty('--c',colors[i]);
    const img=agents[i].querySelector('img').cloneNode();img.className='face';
    const section=document.createElement('section'),n=document.createElement('span'),body=document.createElement('div'),date=document.createElement('small');
    n.className='name';n.textContent='● '+['Maître Jedi','Axicron · réponse consignée','Onicron · réponse consignée'][i];body.className='bubble';body.textContent=r.text;date.textContent=new Date(r.date).toLocaleString('fr-FR',{timeZone:'Europe/Paris'});
    section.append(n,body,date);a.append(img,section);group.append(a);
   }
   if(turn.replies.length<2){const wait=document.createElement('small');wait.textContent='En attente : '+['axi','oni'].filter(role=>!turn.replies.some(r=>r.agent===role)).map(x=>x==='axi'?'Axicron':'Onicron').join(', ')+'. Réponses différées.';group.append(wait);}
   return group;
  });
  log.replaceChildren(...nodes.reverse());
 }
 function scheduleReal(){if(realTimer)clearTimeout(realTimer);if(!realMode||closed||realTicks>=12)return;realTimer=setTimeout(()=>{realTimer=null;if(realMode&&!closed&&!busy&&!document.hidden)void refreshReal(false);},15000);}
 async function refreshReal(manual=true){
  if(!realMode||closed||realRead||busy)return;
  if(manual)realTicks=0;else realTicks++;
  const control=new AbortController();realRead=control;realRefresh.disabled=true;
  try{
   const r=await fetch(realPath,{cache:'no-store',credentials:'same-origin',signal:control.signal});
   if(!r.ok){const detail=await r.json().catch(()=>({}));throw Error(r.status===404?'session':detail.reason||'source');}const data=await r.json();if(realRead!==control||!realMode||closed)return;
   if(data.mode!=='real-delayed'||!Array.isArray(data.turns)||data.turns.length>30||data.turns.some(t=>!(/^[a-f0-9]{32}$/).test(t.turn)||!Array.isArray(t.replies)||t.replies.length>2))throw Error('format');
   renderReal(data.turns);ready=true;
   // Exact persisted turn resolves an uncertain write; never resend it automatically.
   if(pending&&data.turns.some(t=>t.turn===pending.id&&t.text===pending.text)){pending=null;draft.value='';}
   const last=data.turns.at(-1),waiting=last&&last.replies.length<2;
   state(waiting?'Message consigné. Réponses réelles en attente.':'Fil réel prêt. Réponses différées.');
  }catch(e){if(realRead===control&&realMode&&!closed){ready=false;const why={session:'Session Conseil expirée ou indisponible.',source_access:'Accès au registre refusé.',source_identity:'Registre introuvable ou déplacé.',rate_limit:'Limite temporaire du registre.',timeout:'Lecture du registre trop lente.'}[e?.message]||'Lecture du fil réel indisponible.';state(why+' Texte conservé. Réessayer la lecture.');}}
  finally{if(realRead===control){realRead=null;realRefresh.disabled=false;scheduleReal();}}
 }
 async function submitReal(){
  if(!realMode||busy||closed)return;
  if(!ready){const unresolved=!!pending;if(realRead){state('Lecture du fil en cours. Texte conservé.');return;}await refreshReal();if(!ready||busy||closed||!realMode||(unresolved&&!pending))return;}
  stopVoice();
  if(!pending){
   const text=draft.value.trim();if(!text||new TextEncoder().encode(text).length>1200){state('Écris un texte de 1 à 1 200 octets.');return;}
   const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');pending={id,text};
  }
  busy=true;stopReal();state('Enregistrement au Conseil réel…');
  try{
   const r=await fetch(realPath,{method:'POST',credentials:'same-origin',headers,body:JSON.stringify({id:pending.id,text:pending.text})});
   if(closed)return;const data=await r.json().catch(()=>({}));
   if(!r.ok||data.ok!==true||data.id!==pending.id){state(data.error||'Enregistrement non confirmé. Même référence conservée.');return;}
   pending=null;draft.value='';state('Message consigné. Réponses réelles en attente.');
  }catch{if(!closed)state('Enregistrement non confirmé. Même référence conservée.');}
  finally{busy=false;if(!closed&&realMode){state(pending?'Enregistrement à vérifier. Actualise le fil avant de réessayer.':'Message consigné. Réponses réelles en attente.');void refreshReal();}}
 }
 if(realEnabled){
  realSwitch.onclick=async()=>{
   if(busy||pending||closed){state('Termine ou vérifie le message en cours avant de changer de mode.');return;}
   if(attachmentEnabled&&selected){state('Retire ou envoie la pièce avant de changer de mode.');return;}
   stopVoice();stopReal();ready=false;log.replaceChildren();groups.clear();cursor=0;latestOwner=null;latestAxi=false;latestOni=false;
   realMode=!realMode;realSwitch.textContent=realMode?'Historique Gemma et pièces':'Revenir aux agents réels';
   $('realModeLabel').textContent=realMode?'Agents réels — réponses différées, aucun modèle de remplacement. Pièces jointes : historique séparé.':'Historique Gemma et pièces jointes — ce mode ne contacte pas les vrais agents.';
   realRefresh.hidden=!realMode;const agentsNotice=document.querySelector('.notice');if(agentsNotice)agentsNotice.textContent=realMode?'Axicron et Onicron · réponses réelles consignées, différées':'Axicron et Onicron · réponses générées par Gemma';
   if(realMode)await refreshReal();else await startup();
  };
  realRefresh.onclick=()=>refreshReal();
  window.addEventListener('pagehide',stopReal);
  $('back').addEventListener('click',stopReal);
  const agentsNotice=document.querySelector('.notice');if(agentsNotice)agentsNotice.textContent='Axicron et Onicron · réponses réelles consignées, différées';
 }
`;
