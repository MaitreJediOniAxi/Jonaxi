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
 const key='jonaxi.voicePreference.v1',prefs=['intimate','jade','local'];let saved={profile:'intimate',voiceURI:''};
 try{const x=JSON.parse(window.localStorage.getItem(key)||'null');if(x&&prefs.includes(x.profile)&&typeof x.voiceURI==='string'&&x.voiceURI.length<=256&&!/[\x00-\x1f\x7f]/.test(x.voiceURI))saved={profile:x.profile,voiceURI:x.voiceURI};}catch{}
 const save=()=>{try{window.localStorage.setItem(key,JSON.stringify(saved));}catch{}};
 const prefLabel=make('label','Préférence voix Axi · féminine','v8-voice-label'),pref=make('select',null,'v8-voice-select');
 for(const [id,title] of [['intimate','Intimate Confidant (non intégrée)'],['jade','Jade (à qualifier)'],['local','Voix locale seulement']]){const o=make('option',title);o.value=id;pref.append(o);}pref.value=saved.profile;prefLabel.append(pref);
 const prefInfo=make('small','','v8-resume-note'),actual=make('small','Voix utilisée : aucune.','v8-resume-note');actual.setAttribute('role','status');
 const button=make('button','Écouter le résumé','v8-listen-resume');button.type='button';
 const stop=make('button','Arrêter','v8-voice-stop');stop.type='button';stop.disabled=true;
 const note=make('small','','v8-resume-note');note.setAttribute('role','status');
 const label=make('label','Voix locale française (à choisir à l’oreille)','v8-voice-label'),select=make('select',null,'v8-voice-select');label.append(select);
 parent.append(prefLabel,prefInfo,label,button,stop,actual,note);
 const ss=window.speechSynthesis;let generation=0,active=false;
 const updatePreference=()=>{prefInfo.textContent=saved.profile==='intimate'?'Intimate Confidant : préférence enregistrée, moteur non intégré. Jade : secours à qualifier, timbre feutré-romantique et débit naturel.':saved.profile==='jade'?'Jade : préférence enregistrée, timbre feutré-romantique, débit naturel, moteur non autorisé.':'Voix locale uniquement.';prefInfo.textContent+=' Aucune transmission à un service vocal tiers.';};
 pref.onchange=()=>{if(!prefs.includes(pref.value)){pref.value=saved.profile;return;}saved.profile=pref.value;save();updatePreference();};
 updatePreference();
 const list=()=>{try{return frenchVoiceChoices(ss?.getVoices?.()||[]).filter(v=>v.voiceURI.length>0&&v.voiceURI.length<=256&&!/[\x00-\x1f\x7f]/.test(v.voiceURI));}catch{return [];}};
 const reset=(message)=>{generation++;if(active){try{ss.cancel();}catch{}}active=false;stop.disabled=true;actual.textContent='Voix utilisée : aucune.';if(message)note.textContent=message;};
 const update=()=>{
  if(!parent.isConnected)return;
  const previous=saved.voiceURI,choices=list(),interrupted=active&&!choices.some(v=>v.voiceURI===previous);
  if(interrupted)reset('Voix locale devenue indisponible. Lecture arrêtée, résumé écrit conservé.');
  select.replaceChildren();const blank=make('option','Choisir une voix locale');blank.value='';select.append(blank);
  for(const v of choices){const option=make('option',v.name);option.value=v.voiceURI;select.append(option);}
  select.value=choices.some(v=>v.voiceURI===previous)?previous:'';
  const available=!!ss&&typeof window.SpeechSynthesisUtterance==='function'&&choices.length>0;
  select.disabled=!available;button.disabled=!available||!select.value;
  if(!active&&!interrupted)note.textContent=!available?'Aucune voix locale France disponible. Résumé écrit conservé.':select.value?'Lecture locale prête. Appuie sur Écouter.':'Choisis une voix féminine à l’oreille. Son genre n’est pas indiqué par le système.';
 };
 select.onchange=()=>{const v=list().find(x=>x.voiceURI===select.value);reset(v?'Voix locale sélectionnée.':'Choisis une voix locale.');saved.voiceURI=v?v.voiceURI:'';save();update();};
 stop.onclick=()=>reset('Lecture arrêtée.');
 button.onclick=()=>{
  if(!parent.isConnected||button.disabled)return;
  if(briefing&&!briefingIsCurrent(briefing)){reset('Résumé à actualiser avant lecture.');return;}
  const voice=list().find(v=>v.voiceURI===select.value&&v.voiceURI===saved.voiceURI);
  if(!voice){reset('Voix locale indisponible. Résumé écrit conservé.');update();return;}
  reset();const token=++generation;active=true;stop.disabled=false;actual.textContent='Voix utilisée : aucune (démarrage local).';
  try{const u=new window.SpeechSynthesisUtterance(briefing?briefing.summary:'Le briefing intelligent n’est pas disponible ou doit être actualisé. Les relevés écrits restent accessibles.');
   u.voice=voice;u.lang='fr-FR';u.rate=0.93;u.pitch=1;
   u.onstart=()=>{if(token!==generation||!parent.isConnected)return;actual.textContent='Voix utilisée : '+voice.name+' (locale).';note.textContent='Lecture en cours.';};
   u.onend=()=>{if(token!==generation)return;active=false;stop.disabled=true;actual.textContent='Dernière lecture : '+voice.name+' (locale).';note.textContent='Lecture terminée.';};
   u.onerror=()=>{if(token!==generation)return;reset('Lecture interrompue. Résumé écrit conservé.');};
   ss.speak(u);
  }catch{reset('Lecture locale indisponible. Résumé écrit conservé.');}
 };
 update();
 ss?.addEventListener?.('voiceschanged',update);
 const observer=new MutationObserver(()=>{if(!parent.isConnected){observer.disconnect();ss?.removeEventListener?.('voiceschanged',update);reset();}});observer.observe(document.body,{childList:true,subtree:true});
 // Le seul appel speak=true vient du bouton Briefing vocal explicitement actionné.
 // Une voix locale mémorisée et encore disponible permet cette lecture ; jamais sur voiceschanged.
 if(speak===true&&!button.disabled)button.onclick();
}
export const briefingVoiceView=frenchVoiceChoices.toString()+'\n'+briefingIsCurrent.toString()+'\n'+attachBriefingVoice.toString();
