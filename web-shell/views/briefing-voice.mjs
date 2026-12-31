// Local voices only: Web Speech API provides no gender metadata.
// A voice can be chosen by the owner after hearing a sample.
export function frenchVoiceChoices(voices){
 return [...voices].filter(v=>v?.localService===true&&typeof v.voiceURI==='string'&&typeof v.name==='string'&&/^fr-FR$/i.test(v.lang));
}
export function briefingIsCurrent(briefing,now=Date.now()){
 if(!briefing||briefing.schema!==1||typeof briefing.summary!=='string'||briefing.summary.length>1400)return false;
 const at=Date.parse(briefing.asOf);
 if(!Number.isFinite(now)||!Number.isFinite(at)||typeof briefing.asOf!=='string'||new Date(at).toISOString()!==briefing.asOf||at>now||now-at>=90*60000)return false;
 const fmt=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
 return fmt.format(at)===fmt.format(now);
}
export function attachBriefingVoice({parent,briefing,speak,make}){
 const button=make('button','Écouter le résumé','v8-listen-resume');button.type='button';
 const note=make('small','','v8-resume-note');note.setAttribute('role','status');
 parent.append(button,note);
 const ss=window.speechSynthesis;
 if(!ss||typeof window.SpeechSynthesisUtterance!=='function'){button.disabled=true;note.textContent='Lecture vocale indisponible sur cet appareil.';return;}
 const label=make('label','Voix française (choisis celle qui te plaît)');const select=make('select');label.append(select);parent.append(label);
 const stop=make('button','Arrêter','v8-inline-action');stop.type='button';stop.onclick=()=>ss.cancel();parent.append(stop);
 const update=()=>{
  if(!parent.isConnected)return;
  const previous=select.value;
  const choices=frenchVoiceChoices(ss.getVoices());select.replaceChildren();
  for(const v of choices){const option=make('option',v.name);option.value=v.voiceURI;select.append(option);}
  if(choices.some(v=>v.voiceURI===previous))select.value=previous;
  button.disabled=choices.length===0;select.disabled=button.disabled;
  note.textContent=choices.length?'Choisis la voix à l’oreille : l’iPhone ne fournit pas son genre.':'Aucune voix locale France disponible. Résumé écrit conservé.';
 };
 const play=()=>{
  if(!parent.isConnected)return;
  if(briefing&&!briefingIsCurrent(briefing)){ss.cancel();note.textContent='Résumé à actualiser avant lecture.';return;}
  const voice=frenchVoiceChoices(ss.getVoices()).find(v=>v.voiceURI===select.value);
  if(!voice){update();return;}
  ss.cancel();const u=new window.SpeechSynthesisUtterance(briefing?briefing.summary:'Le briefing intelligent n’est pas disponible ou doit être actualisé. Les relevés écrits restent accessibles.');
  u.voice=voice;u.lang='fr-FR';u.rate=0.93;u.pitch=1;u.onstart=()=>{note.textContent='Lecture en cours.';};u.onend=()=>{note.textContent='Lecture terminée.';};u.onerror=()=>{note.textContent='Lecture interrompue. Appuie sur Écouter pour réessayer.';};ss.speak(u);
 };
 button.onclick=play;update();
 // iOS may populate voices asynchronously. No auto-replay after voice changes.
 ss.addEventListener?.('voiceschanged',update);
 const observer=new MutationObserver(()=>{if(!parent.isConnected){observer.disconnect();ss.removeEventListener?.('voiceschanged',update);ss.cancel();}});observer.observe(document.body,{childList:true,subtree:true});
 if(speak&&!button.disabled)play();
}
export const briefingVoiceView=frenchVoiceChoices.toString()+'\n'+briefingIsCurrent.toString()+'\n'+attachBriefingVoice.toString();
