// Source fragment inserted into the authenticated shared shell; no separate login or request.
export const resumeRowsView=[
  "function resumeRows(items){",
  " const themes={JONAXI:'Travaux JONAXI',CONSEIL:'Conseil Jedi',MAIL:'Messagerie',VEILLES:'Veilles',AGENDA:'Agenda',ROUTINES:'Routines'};",
  " const rows=[];for(const item of items||[]){if(typeof item?.text!=='string'||!item.text.trim())continue;",
  "  const match=/^RESUME-(\\d{4}-\\d{2}-\\d{2})-(\\d{2})(?:-([A-Z]+))?\\s*\\|\\s*([\\s\\S]*)$/.exec(item.text);",
  "  const code=match&&Object.hasOwn(themes,match[3])?match[3]:'AUTRES';",
  "  const body=match?match[4]:item.text;",
  "  const stamp=match?match[1]+' '+match[2]+':00':'';",
  "  const meta=match?match[1].split('-').reverse().join('/')+' · '+match[2]+' h (créneau de publication)':'';",
  "  rows.push({key:code,title:themes[code]||'Autres synthèses',body,stamp,meta});",
  " }",
  " rows.sort((a,b)=>b.stamp.localeCompare(a.stamp));const grouped=new Map(),history=[];",
  " for(const row of rows){if(grouped.has(row.key))history.push(row);else grouped.set(row.key,row);}",
  " const rank=['JONAXI','CONSEIL','MAIL','AGENDA','VEILLES','ROUTINES','AUTRES'];",
  " const latest=[...grouped.values()].sort((a,b)=>rank.indexOf(a.key)-rank.indexOf(b.key));",
  " return {latest,history};",
  "}",
  ""
].join("\n");

export const resumeLoadView=[
  "async function loadResume(speak){",
  " const p=d.querySelector('p');",
  " try{const r=await fetch('/api/modules/resume',{cache:'no-store'});const x=await r.json();if(!r.ok)throw Error(x.error);if(!p.isConnected)return;",
  "  const grouped=resumeRows(x.items||[]);p.textContent=grouped.latest.length?'Dernières synthèses disponibles, par thème.':'Aucune synthèse publiée pour le moment.';if(x.partial)p.textContent+=' — Lecture partielle';",
  "  for(const row of grouped.latest)d.append(innerCard(row.title,row.body,row.meta));",
  "  if(grouped.latest.length&&'speechSynthesis' in window){const play=()=>{speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(grouped.latest.map(row=>row.title+'. '+row.body).join(' '));u.lang='fr-FR';speechSynthesis.speak(u)};const audio=document.createElement('button');audio.textContent='🔊 Écouter le briefing';audio.onclick=play;const first=d.querySelector('.inner-card');if(first)first.before(audio);else d.append(audio);if(speak)play();}",
  "  if(!speak&&grouped.history.length){const history=document.createElement('details');const label=document.createElement('summary');label.textContent='Synthèses précédentes';history.append(label);for(const row of grouped.history)history.append(innerCard(row.title,row.body,row.meta));d.append(history);}",
  " }catch(e){if(p.isConnected)p.textContent=e.message||'Résumé indisponible';}",
  "}"
].join("\n");
