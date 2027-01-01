// Read-only season card. All register data is textContent, never HTML or links.
export const challengeView=String.raw`
if(name.slice(split+1)==='Challenge'){
 openModule('Challenge','Chargement du journal…');
 const p=d.querySelector('p');
 fetch('/api/modules/challenge',{cache:'no-store'}).then(async r=>{
  const x=await r.json();if(!r.ok)throw Error(x.error||'Lecture Challenge indisponible');if(!p.isConnected)return;
  const items=Array.isArray(x.items)?x.items:[],s=x.season;
  p.textContent='Challenge annuel · registre privé'+(x.partial?' · Relevé partiel':'');
  const log=document.createElement('div');log.className='councillog';log.style.cssText='display:grid;gap:12px;min-width:0;max-width:100%;overflow-wrap:anywhere';
  const para=(root,value,small=false)=>{const a=document.createElement(small?'small':'p');a.textContent=value;root.append(a);return a;};
  const date=t=>typeof t==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(t)?t.split('-').reverse().join('/'):'Date non confirmée';
  const src=a=>a&&typeof a.ref==='string'?(({ 'registre-prive':'Registre privé',conversation:'Conversation',arbitrage:'Arbitrage' })[a.type]||'Source')+' · '+a.ref:'Source non confirmée';
  const card=innerCard('Saison 2026–2027','19 septembre 2026 au 19 septembre 2027');
  card.style.cssText='margin:0;min-width:0;max-width:100%';
  const half=(v,bound=100000)=>typeof v==='number'&&Math.abs(v)<=bound&&Number.isSafeInteger(v*2);
  const french=v=>String(v).replace('.',',');
  const valid=s?.saison?.id==='2026-2027'&&s.saison.debut==='2026-09-19'&&s.saison.fin==='2027-09-19';
  const score=valid&&!x.partial&&!s.partial&&!s.invalid&&s.etat==='provisoire'&&half(s.score?.maitre)&&s.score.maitre>=0&&half(s.score?.ia)&&s.score.ia>=0?s.score:null;
  const notice=para(card,score?'Score provisoire · à arbitrer':'Score non confirmé');
  notice.style.cssText='font-weight:700;color:#ffd27c;margin:8px 0';
  const board=document.createElement('div');board.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;min-width:0';
  for(const [label,value] of [['Maître Jedi',score?.maitre],['IA collectif',score?.ia]]){
   const tile=document.createElement('div');tile.style.cssText='background:#0b2839;border:1px solid #287c99;border-radius:10px;padding:10px 6px;text-align:center;min-width:0;overflow-wrap:anywhere';
   const labelEl=para(tile,label,true);labelEl.style.cssText='color:#c5dbe7;line-height:1.35';
   const valueEl=para(tile,half(value)&&value>=0?french(value):'—');valueEl.style.cssText='font-size:clamp(21px,7vw,32px);font-weight:800;font-variant-numeric:tabular-nums;margin:4px 0;color:#8efaff;line-height:1.2';
   board.append(tile);
  }
  card.append(board);
  if(score){
   const details=[];for(const [label,value] of [['Axélia',score.axi],['Onilya',score.oni]])if(half(value)&&value>=0)details.push(label+' : '+french(value));
   if(details.length)para(card,'Individuels déclarés : '+details.join(' · ')+' (sans calcul du collectif)',true);
   para(card,'Relevé du '+date(score.date)+' · '+src(score.source),true);
  }else{
   if(valid&&s.lastScore)para(card,'Dernier relevé non confirmé du '+date(s.lastScore.date)+' · '+src(s.lastScore.source),true);
   para(card,x.partial||s?.partial?'Relevé incomplet : aucun total affiché.':s?.invalid?'Des entrées restent à clarifier : aucun total affiché.':'Aucun score structuré provisoire attesté. Aucun point n’est calculé depuis les textes.',true);
  }
  log.append(card);
  if(document.body?.dataset?.axiIdentity==='on'){const portraitCard=innerCard('Axélia · Arène');portraitCard.style.cssText='display:none;margin:0;min-width:0';const img=document.createElement('img');img.alt='Axélia dans son costume de l’arène';img.decoding='async';img.referrerPolicy='no-referrer';img.style.cssText='display:block;width:100%;max-width:340px;height:auto;object-fit:contain;margin-inline:auto;border-radius:12px';img.onload=()=>{portraitCard.style.display='block'};img.onerror=()=>portraitCard.remove();portraitCard.append(img);log.append(portraitCard);img.src='/assets/challenge/axi-figure';}
  const history=innerCard('Historique daté');
  const list=valid&&Array.isArray(s.historique)?s.historique:[];
  if(!list.length)para(history,'Aucune entrée structurée lisible. Le registre historique reste disponible ci-dessous.');
  for(const e of list){
   const row=document.createElement('article');row.style.cssText='padding:10px 0;border-top:1px solid #287c99;min-width:0;overflow-wrap:anywhere';
   const h=document.createElement('strong');h.textContent=date(e.date)+' · '+e.statut;h.style.cssText='color:'+({attribué:'#66e8a4',contesté:'#ffd27c',récompense:'#8efaff',correction:'#e2c5ff'})[e.statut];row.append(h);
   const party=({maitre:'Maître Jedi',ia:'IA collectif'})[e.beneficiaire];
   const actor=({axi:'Axélia',oni:'Onilya'})[e.agent];
   const point=half(e.points,1000)?(e.points>0?'+':'')+french(e.points)+' point'+(Math.abs(e.points)>1?'s':''):'Points non précisés';
   para(row,[party,actor?'Agent concerné : '+actor:null,point].filter(Boolean).join(' · '),true);
   para(row,e.motif);para(row,src(e.source),true);
   para(row,'Réf. '+e.id+(e.referenceEvenement?' · Concerne '+e.referenceEvenement:'')+(e.versionRegles!==null?' · Règles v'+e.versionRegles:''),true);
   history.append(row);
  }
  log.append(history);
  const rules=innerCard('Règles versionnées');
  const versions=valid&&Array.isArray(s.regles)?s.regles:[];
  if(!versions.length)para(rules,'Aucune version structurée publiée. Pas de règle inventée.');
  for(const rr of versions){const group=document.createElement('details');const sum=document.createElement('summary');sum.textContent='Version '+rr.version+' · '+date(rr.date);sum.style.cssText='min-height:44px;padding:10px 0;cursor:pointer;font-weight:650';group.append(sum);for(const rule of rr.regles)para(group,rule);para(group,src(rr.source),true);rules.append(group);}
  log.append(rules);
  const legacy=valid&&Array.isArray(s.legacyIndices)?s.legacyIndices.filter(i=>Number.isSafeInteger(i)&&i>=0&&i<items.length).map(i=>items[i]):items;
  if(legacy.length){
   const archive=innerCard('Registre historique original','Lecture seule · les anciens textes ne constituent pas un score calculé.');
   const fold=document.createElement('details'),summary=document.createElement('summary');summary.textContent='Afficher les textes historiques ('+legacy.length+')';summary.style.cssText='min-height:44px;padding:10px 0;cursor:pointer;font-weight:650';fold.append(summary);
   for(const item of legacy){if(!item||typeof item.text!=='string')continue;const row=document.createElement(typeof item.type==='string'&&item.type.startsWith('heading')?'h4':'p');row.textContent=item.text;row.style.cssText='overflow-wrap:anywhere;white-space:pre-wrap';fold.append(row);}
   archive.append(fold);log.append(archive);
  }
  const action=innerCard('Arbitrage','Les validations et corrections restent dans les Actions autorisées. Aucun point automatique, aucune commande depuis le Challenge.');
  log.append(action);
  d.append(log);
 }).catch(()=>{if(p.isConnected)p.textContent='Lecture Challenge indisponible'});
 return;
}
`;
