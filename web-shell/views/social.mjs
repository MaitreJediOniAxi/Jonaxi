export const socialView=[`async function loadSocial(){
 openModule('Réseaux sociaux','Notifications détectées par les mails autorisés. Aucune publication automatique.');
 const status=d.querySelector('p');
 const panel=document.createElement('div');panel.className='councillog veille-list';d.append(panel);
 const labels={linkedin:'LinkedIn',facebook:'Facebook',instagram:'Instagram',snapchat:'Snapchat'};
 const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e};
 const render=(data)=>{
  panel.replaceChildren();
  for(const [key,label] of Object.entries(labels)){
   const proof=data.platforms?.find(p=>p.platform===key),rows=(data.items||[]).filter(r=>r.platform===key),card=make('details',null,'veille-card'),summary=make('summary',null,'v8-veille-summary'),caption=make('span',null,'v8-resume-label');
   caption.append(make('strong',label),make('small',proof?.mail==='notification-attestee'?'Signal mail consigné':'Mail non qualifié'));
   summary.append(caption,make('span','Direct non raccordé','v8-status-pill'));card.append(summary);card.open=rows.length>0;
   if(!rows.length)card.append(make('p',data.source==='registre-mail'?'Aucune notification consignée.':'Aucun relevé vérifiable.'));
   for(const row of rows){const section=make('section',null,'veille-report');section.append(make('h3',row.title),make('p',new Date(row.at).toLocaleString('fr-FR')+' · Mail iCloud · '+row.kind));if(row.suggestion)section.append(make('p','Suggestion : '+row.suggestion));if(row.actionState){section.append(make('p','Décision Actions : '+row.actionState+' · Aucun envoi attesté'));const button=make('button','Voir dans Actions');button.type='button';button.onclick=()=>document.getElementById('jonaxi-actions-module')?.click();section.append(button)}else if(row.actionRef)section.append(make('p','Fiche Action non retrouvée. Aucun envoi.'));card.append(section)}
   panel.append(card);
  }
 };
 render({});
 try{const response=await fetch('/api/modules/reseaux-sociaux',{cache:'no-store'});const data=await response.json();if(!status.isConnected)return;if(response.status===401){status.textContent='Session expirée. Rouvre JONAXI et reconnecte-toi.';return}if(!response.ok)throw Error('Registre incomplet');if(!Array.isArray(data.platforms)||!Array.isArray(data.items))throw Error('Réponse inattendue');status.textContent=data.source==='registre-mail'?'Notifications détectées par les mails autorisés. Aucune connexion directe, aucun envoi automatique.':'Source de notifications mail non raccordée. Aucun accès direct attesté.';render(data)}catch{if(status.isConnected)status.textContent='Relevé indisponible. Actualise pour réessayer.'}
}`].join('\n');
