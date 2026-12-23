/** Dictation is an explicitly invoked browser feature, not a recorder or upload. */
export const dictationViewScript=String.raw`
 const mic=$('mic'),dictationEnabled=document.body?.dataset?.councilDictation==='on';
 let voice=null;
 function stopVoice(){
  const old=voice;voice=null;
  if(dictationEnabled)mic.setAttribute('aria-pressed','false');
  if(old)try{old.abort();}catch{}
 }
 // Safari on iPhone/iPad can expose SpeechRecognition without delivering a result in the embedded Council.
 // Keep focus synchronous with the tap so the system keyboard can open; never attempt audio recording.
 const ua=window.navigator?.userAgent||'',platform=window.navigator?.platform||'';
 const appleTouch=/iPhone|iPad|iPod/i.test(ua)||(/Mac/i.test(platform)&&(window.navigator?.maxTouchPoints||0)>1);
 let useKeyboard=appleTouch;
 function voiceFallback(message,fromClick=false){
  if(closed)return;
  useKeyboard=true;
  const label='Ouvrir le clavier pour dicter';
  mic.title=label;mic.setAttribute('aria-label',label);
  if(fromClick){draft.focus();draft.setSelectionRange(draft.value.length,draft.value.length);}
  status.textContent=message+(fromClick?'Utilise le micro du clavier iPhone.':'Touche à nouveau ce bouton, puis le micro du clavier iPhone.');
 }
 if(dictationEnabled){
  mic.setAttribute('aria-pressed','false');mic.title=appleTouch?'Ouvrir le clavier pour dicter':'Dicter dans le brouillon avec le navigateur';
  if(appleTouch)mic.setAttribute('aria-label','Ouvrir le clavier pour dicter');
  mic.onclick=()=>{
   if(!ready||closed||busy||pending)return;
   if(useKeyboard){voiceFallback('',true);return;}
   if(voice){try{voice.stop();}catch{stopVoice();}return;}
   const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
   if(!Recognition){voiceFallback('',true);return;}
   try{
    const r=new Recognition();voice=r;r.lang='fr-FR';r.interimResults=false;r.continuous=false;
    r.onresult=e=>{
     if(voice!==r||closed||busy||pending)return;
     const words=Array.from(e.results).slice(e.resultIndex||0).filter(x=>x.isFinal).map(x=>x[0]?.transcript||'').join(' ').trim();
     if(!words)return;
     const before=draft.value;
     const next=[before.trimEnd(),words].filter(Boolean).join(' ');
     if(new TextEncoder().encode(next).length>1200){status.textContent='Dictée trop longue. Le brouillon est inchangé.';return;}
     draft.value=next;
     if(draft.value!==next||draft.value===before){voiceFallback('La dictée ne s’est pas affichée. ');return;}
     draft.setSelectionRange(draft.value.length,draft.value.length);
     draft.scrollTop=draft.scrollHeight;
     status.textContent='Texte de la dictée ajouté au brouillon. Relis avant d’envoyer.';
    };
    r.onerror=()=>{if(voice!==r)return;stopVoice();voiceFallback('La dictée du navigateur est indisponible. ');};
    r.onend=()=>{if(voice===r){voice=null;mic.setAttribute('aria-pressed','false');if(status.textContent==='Dictée en cours…')voiceFallback('Aucun texte reconnu. ');}};
    mic.setAttribute('aria-pressed','true');status.textContent='Dictée en cours…';r.start();
   }catch{stopVoice();voiceFallback('La dictée du navigateur est indisponible. ',true);}
  };
 }
`;
