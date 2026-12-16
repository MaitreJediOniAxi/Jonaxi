import {weightingTitle,weightingInstruction,weightingDecision,weightingLines,proposedDomainWeight} from './dashboard-weight-proposal.js';
import {prioritySummary,priorityNote} from './dashboard-priority-proposal.js';
export const proposalMethod={
  title:'Comment mesurer l’avancement ?',
  notes:[
    'Recommandation : pondérer les livrables par leur utilité, pas par le nombre d’heures passées.',
    'Proposition de trois niveaux, à valider : essentiel pour utiliser JONAXI, utile pour un usage régulier, amélioration de confort.',
    'Par exemple, vérifier qu’une consigne devient une fiche exploitable dans Projets est plus important que modifier l’apparence de sa pastille. Les deux travaux restent visibles.',
    'Avant le premier score : approuver les livrables et leurs poids, puis compter uniquement les étapes prouvées. Code, TEST, PROD et recette restent distincts.',
    'Aucun poids n’est activé. L’effort peut être suivi séparément et la référence de départ n’est pas un score vérifié.'
  ]
};
const numberFr=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});
const ratio=n=>numberFr.format(n)+' %';
const observationTime=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});
function anchor(doc,raw){
  try{
    const u=new URL(raw);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.search)return null;
    if(!((u.hostname==='github.com'&&/^\/MaitreJediOniAxi\/Jonaxi\/(?:commit\/[a-f0-9]{40}|actions\/runs\/\d+|pull\/\d+)$/.test(u.pathname)&&!u.hash)
      ||(u.hostname==='app.notion.com'&&/^\/p\/[a-f0-9]{32}$/.test(u.pathname)&&/^#[a-f0-9]{32}$/.test(u.hash))))return null;
    const a=doc.createElement('a');a.textContent='Voir la preuve';a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';return a;
  }catch{return null;}
}
export function renderProgressDashboard(root,view,history=[],opts={}){
  const doc=root.ownerDocument;
  const make=(tag,label)=>{const a=doc.createElement(tag);if(label!==undefined)a.textContent=label;return a;};
  const attach=(parent,tag,label)=>{const e=make(tag,label);parent.append(e);return e;};
  const bar=(parent,name,percent)=>{const el=attach(parent,'progress');el.max=100;el.value=percent;el.setAttribute('aria-label',name+' : '+ratio(percent));return el;};
  root.replaceChildren();
  const shell=attach(root,'section');shell.className='pilotage-dashboard';
  attach(shell,'h2','Avancement JONAXI');
  if(opts.test===true)attach(shell,'p',opts.referenceOnly?'TEST · Référence estimative':'TEST · Données de démonstration');
  if(!view||!Array.isArray(view.domains)||!view.domains.length){attach(shell,'p','Aucun périmètre à afficher.');return;}
  const dashboardProof=opts.observations?.daily?.flatMap(day=>day.entries).find(e=>e.id==='dashboard-releve-iphone-valide');
  if(opts.referenceOnly&&dashboardProof){
    const stamp=attach(shell,'p','Ouverture du relevé : recette iPhone approuvée en TEST. Aucun score validé.');
    stamp.setAttribute('class','pilotage-baseline');
  }
  const cov=view.coverage;
  const approved=opts.referenceOnly?opts.approvedScope:null;
  const approvedWeights=new Map(approved?.included??[]);
  const excluded=new Set(approved?.excluded??[]);
  if(opts.referenceOnly){
    const method=attach(shell,'details');
    attach(method,'summary',proposalMethod.title);
    for(const text of proposalMethod.notes)attach(method,'p',text);
    const weights=weightingLines(opts.weightProposal);
    if(weights.length&&!approved){
      const example=attach(method,'details');
      attach(example,'summary',weightingTitle);
      attach(example,'p',weightingInstruction);
      for(const line of weights)attach(example,'p',line);
      attach(example,'p',weightingDecision);
    }
    const groups=opts.priorityProposal;
    if(Array.isArray(groups)&&groups.length){
      const section=attach(method,'details');
      attach(section,'summary',prioritySummary);
      attach(section,'p',priorityNote);
      for(const group of groups){
        attach(section,'h4',group.label);
        const items=attach(section,'ul');
        for(const item of group.items)attach(items,'li',item.title);
      }
    }
  }

  if(opts.referenceOnly)attach(shell,'p',opts.pilot?'Avancement global vérifié : non calculé. Un lot pilote ne mesure pas tout JONAXI.':'Avancement vérifié : non calculé. Les preuves ne sont pas encore raccordées.');
  else if(Number.isFinite(view.verifiedPercent)){attach(shell,'p','Avancement vérifié : '+ratio(view.verifiedPercent));bar(shell,'Avancement vérifié',view.verifiedPercent);}
  else attach(shell,'p','Avancement vérifié : non calculé. Le périmètre et les poids restent à valider.');
  attach(shell,'p',cov.definedDomains+' domaines avec étapes définies sur '+cov.plannedDomains+' ; '+cov.validatedDomains+' entièrement validés.');
  if(view.baseline){
    const baseline=attach(shell,'p','Estimation de départ : '+ratio(view.baseline.equalWeightAverage)+' à poids égaux. Ce n’est pas le résultat vérifié.');
    baseline.className='pilotage-baseline';
  }
  const catalog=opts.catalog;
  const linked=catalog?.byDomain??{};
  if(catalog){
    const overview=attach(shell,'details');attach(overview,'summary','Demandes repérées dans Projets');
    attach(overview,'p',catalog.matchedRequests+' demandes liées aux domaines correspondants ('+catalog.mappedDomains+'/'+catalog.domainCount+' domaines reliés au registre). Ce n’est ni le périmètre validé ni le taux d’avancement.');
    attach(overview,'p',catalog.unmappedModuleRequests+' demandes restent dans des modules sans correspondance exacte ; '+catalog.separateProjectRequests+' sont rattachées à un projet distinct. Elles ne sont pas redistribuées.');
  }
  const scopeProposal=opts.scopeProposal;
  const proposals=new Map((scopeProposal?.domains??[]).map(x=>[x.domainId,x]));
  if(scopeProposal){
    const summary=attach(shell,'p',approved?'Périmètre approuvé : 18 domaines, 45 points de poids. 6 extensions restent visibles hors calcul.':'Périmètre proposé : '+proposals.size+' domaines. Approbation non vérifiable.');
    summary.className='pilotage-baseline';
    if(scopeProposal.pendingReview)attach(shell,'p',scopeProposal.pendingReview+' propositions de secours restent à confronter à la relecture d’Oni.');
    if(scopeProposal.incorporatedReview)attach(shell,'p',scopeProposal.incorporatedReview+' critères précisés à partir des propositions d’Oni.');
  }
  const estimate=new Map((view.baseline?.domains??[]).map(x=>[x.id,x.estimate]));
  for(const d of view.domains){
    const section=attach(shell,'details');
    const initialEstimate=estimate.get(d.id);
    const hasEstimate=Number.isFinite(initialEstimate)&&initialEstimate>=0&&initialEstimate<=100;
    const status=opts.referenceOnly?(hasEstimate?'estimation '+ratio(initialEstimate):'estimation non renseignée'):Number.isFinite(d.percent)?ratio(d.percent)+' vérifié':'non cadré';
    attach(section,'summary',d.title+' · '+status);
    attach(section,'p','Responsable : '+d.owner);
    if(d.id==='routines'&&opts.test===true&&typeof opts.mailRoutine?.slotParis==='string'&&
        /^\d{4}-\d{2}-\d{2} [0-2]\d:45$/u.test(opts.mailRoutine.slotParis)) {
      const [date,clock]=opts.mailRoutine.slotParis.split(' ');
      attach(section,'p','Dernier tri iCloud vérifié : '+date.split('-').reverse().join('/')+' à '+clock+' (heure de Paris). Ce passage ne compte pas dans le score.');
    }

    if(hasEstimate)attach(section,'p','Estimation de départ : '+ratio(initialEstimate));
    if(catalog){
      const count=linked[d.id];
      attach(section,'p',count===undefined?'Correspondance avec Projets à définir.':count===0?'Aucune demande rattachée dans le registre.':count+' demande'+(count===1?'':'s')+' repérée'+(count===1?'':'s')+' dans Projets.');
    }

    if(opts.pilot?.domainId===d.id){
      attach(section,'h3',opts.pilot.scope);
      const checked=attach(section,'ul');
      for(const check of opts.pilot.technical){
        const row=attach(checked,'li',check.label+' vérifié. ');
        const a=anchor(doc,check.proof);if(a)row.append(a);
      }
      attach(section,'p','Recette iPhone : '+opts.pilot.recipeStatus+'. Ce lot n’est pas clôturé.');
    }
    const proposed=proposals.get(d.id);
    if(proposed){
      const draft=attach(section,'details');
      attach(draft,'summary','Livrable et test proposés');
      attach(draft,'p','Livrable : '+proposed.lot);
      attach(draft,'p','Test de réussite : '+proposed.criterion);
      attach(draft,'p','Limite : '+proposed.reserve);
      const weight=approved?(excluded.has(d.id)?'Extension visible, hors calcul.':approvedWeights.has(d.id)?'Poids approuvé : '+approvedWeights.get(d.id)+' sur 3.':''):opts.referenceOnly&&proposedDomainWeight(d.id,opts.weightProposal,opts.priorityProposal);
      if(weight)attach(draft,'p',weight);
      if(proposed.origin==='axi-proposition-de-secours')attach(draft,'small','Proposition de secours · relecture en attente.');
      if(proposed.origin==='oni-proposition-relue')attach(draft,'small','Critère consolidé à partir d’une proposition d’Oni.');
    }
    if(!opts.referenceOnly&&Number.isFinite(d.percent))bar(section,d.title,d.percent);
    if(!d.defined){attach(section,'p','Étapes pas encore définies.');continue;}
    const list=attach(section,'ul');
    for(const t of d.tasks){
      const item=attach(list,'li');
      attach(item,'strong',t.title+' · '+ratio(t.percent));
      attach(item,'p',t.next?'Prochain jalon : '+t.next:'Recette validée');
      if(!t.passed.length)continue;
      const stages=attach(item,'ul');
      for(const s of t.passed){
        const row=attach(stages,'li',s.label+' vérifié. ');
        const a=anchor(doc,s.proof);if(a)row.append(a);
      }
    }
  }
  const trail=attach(shell,'details');attach(trail,'summary','Historique');
  const records=opts.observations;
  if(records?.daily?.length){
    attach(trail,'p','Journal des preuves et des recettes, sans évolution chiffrée.');
    for(const [label,periods] of [['Quotidien',records.daily],['Hebdomadaire',records.weekly]]){
      const section=attach(trail,'details');
      attach(section,'summary',label);
      for(const p of periods.slice(0,8)){
        attach(section,'h4',(label==='Hebdomadaire'?'Semaine du ':'')+p.period.split('-').reverse().join('/'));
        const list=attach(section,'ul');
        for(const e of p.entries){
          const time=observationTime.format(new Date(e.at));
          const row=attach(list,'li',time+' · '+e.environment+' · '+e.kind+' · '+e.status+' : '+e.title+' ');
          const a=anchor(doc,e.proof);
          if(a)row.append(a);
          else if(e.proof==='https://app.notion.com/p/433c3da5045b81419889cc9b4aa87084'){
            const l=attach(row,'a','Voir Actions');l.href=e.proof;l.target='_blank';l.rel='noopener noreferrer';
          }
        }
      }
    }
  }
  if(!history.length){if(!records?.daily?.length)attach(trail,'p','Aucun relevé enregistré.');return;}
  for(const series of history){
    const group=attach(trail,'section');attach(group,'h3','Périmètre '+series.scopeRevision);
    for(const [label,rows,key] of [['Quotidien',series.daily,'day'],['Hebdomadaire',series.weekly,'weekOf']]){
      attach(group,'h4',label);
      const points=attach(group,'ul');
      for(const row of rows.slice(-8).reverse()){
        const point=attach(points,'li',row[key]+' · '+ratio(row.percent));bar(point,label+' '+row[key],row.percent);
      }
    }
  }
}

export function dashboardBrowserScript(){
  return "const numberFr=new Intl.NumberFormat('fr-FR',{maximumFractionDigits:1});\n"+
    "const ratio="+ratio.toString()+";\n"+
    "const proposalMethod="+JSON.stringify(proposalMethod)+";\n"+
    "const prioritySummary="+JSON.stringify(prioritySummary)+",priorityNote="+JSON.stringify(priorityNote)+";\n"+
    "const weightingTitle="+JSON.stringify(weightingTitle)+",weightingInstruction="+JSON.stringify(weightingInstruction)+",weightingDecision="+JSON.stringify(weightingDecision)+";\n"+weightingLines.toString()+"\n"+proposedDomainWeight.toString()+"\n"+
    "const observationTime=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});\n"+anchor.toString()+"\n"+renderProgressDashboard.toString()+"\n"+
    "const root=document.querySelector('#pilotage');\n"+
    "const notice=document.querySelector('#pilotage-status'),fallback=document.querySelector('#pilotage-proposition');\n"+
    "fetch('/api/modules/pilotage',{cache:'no-store'}).then(async r=>{if(!r.ok){const e=new Error();e.http=r.status;try{e.reason=(await r.json())?.reason;}catch{}throw e;}return r.json();}).then(data=>{if(!data?.view||!Array.isArray(data.view.domains)||!data.view.domains.length)throw Error();renderProgressDashboard(root,data.view,data.history,{test:true,referenceOnly:data.referenceOnly,pilot:data.pilot,observations:data.observations,catalog:data.catalog,scopeProposal:data.scopeProposal,priorityProposal:data.priorityProposal,weightProposal:data.weightProposal,approvedScope:data.approvedScope,mailRoutine:data.mailRoutine});if(fallback)fallback.hidden=true;if(notice)notice.remove();}).catch(error=>{root.replaceChildren();if(notice){const known={'projects-configuration':'Connexion Projets non configurée.','projects-access':'Accès au relevé Projets non disponible.','projects-busy':'Le service Projets est momentanément trop sollicité.','projects-timeout':'Le relevé Projets n’a pas répondu dans le délai.','projects-incomplete':'La lecture complète du relevé Projets n’a pas abouti.','reference-ambiguous':'Deux références d’avancement se contredisent.','reference-missing':'La référence d’avancement n’a pas été trouvée.','reference-unverifiable':'La référence d’avancement ne peut pas être vérifiée.'};const reopen=document.querySelector('#pilotage-reopen');if(reopen&&error.http===401)reopen.hidden=false;const msg=error.http===401?'Session à rouvrir pour relire les données Projets.':Object.hasOwn(known,error.reason)?known[error.reason]:'Le relevé Projets n’a pas pu être chargé.';notice.textContent=msg+' Aucun score n’a été calculé.';}else{root.textContent='Le relevé du tableau de bord est indisponible. Aucun chiffre n’a été calculé.';}});";
}
