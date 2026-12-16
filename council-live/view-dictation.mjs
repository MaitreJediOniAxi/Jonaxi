/** Dictation is an explicitly invoked browser feature, not a recorder or upload. */
export const dictationViewScript=String.raw`
 const mic=$('mic'),dictationEnabled=document.body?.dataset?.councilDictation==='on';
 let voice=null;
 function stopVoice(){
  const old=voice;voice=null;
  if(dictationEnabled)mic.setAttribute('aria-pressed','false');
  if(old)try{old.abort();}catch{}
 }
 function voiceFallback(){
  if(closed)return;
  draft.focus();status.textContent='Utilise le micro du clavier iPhone pour dicter.';
 }
 if(dictationEnabled){
  mic.setAttribute('aria-pressed','false');mic.title='Dicter dans le brouillon avec le navigateur';
  mic.onclick=()=>{
   if(!ready||closed||busy||pending)return;
   if(voice){try{voice.stop();}catch{stopVoice();}return;}
   const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
   if(!Recognition){voiceFallback();return;}
   try{
    const r=new Recognition();voice=r;r.lang='fr-FR';r.interimResults=false;r.continuous=false;
    r.onresult=e=>{
     if(voice!==r||closed||busy||pending)return;
     const words=Array.from(e.results).slice(e.resultIndex||0).filter(x=>x.isFinal).map(x=>x[0]?.transcript||'').join(' ').trim();
     if(!words)return;
     const next=[draft.value.trimEnd(),words].filter(Boolean).join(' ');
     if(new TextEncoder().encode(next).length<=1200){draft.value=next;status.textContent='Dictée ajoutée au brouillon. Relis avant d’envoyer.';}
     else status.textContent='Dictée trop longue pour ce message.';
    };
    r.onerror=()=>{if(voice!==r)return;stopVoice();voiceFallback();};
    r.onend=()=>{if(voice===r){voice=null;mic.setAttribute('aria-pressed','false');if(status.textContent==='Dictée en cours…')status.textContent='Dictée terminée.';}};
    mic.setAttribute('aria-pressed','true');status.textContent='Dictée en cours…';r.start();
   }catch{stopVoice();voiceFallback();}
  };
 }
`;
