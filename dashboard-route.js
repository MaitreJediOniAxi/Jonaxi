import {proposedReviewGroups,prioritySummary,priorityNote} from './dashboard-priority-proposal.js';
import {dashboardScopeProposal} from './dashboard-scope-proposal.js';
import currentProposal from './dashboard-scope-proposal-data.js';
import {dashboardRequestCatalog} from './dashboard-request-catalog.js';
import {qualifiedProgressReport} from './dashboard-coverage.js';
import {dialoguePilotEvidence,dialogueObservationHistory} from './dashboard-pilot-evidence.js';
import {dashboardBrowserScript,proposalMethod} from './dashboard-view.js';

const page='433c3da5-045b-81d4-987b-f6f24177101a';
const marker='DASHBOARD-BASELINE-V1 | ';
const slug=/^[a-z0-9][a-z0-9-]{0,69}$/;
const endpoint='https://api.notion.com/v1/blocks/'+page+'/children';

function baselineView(x,blocks){
  if(!x||!slug.test(x.revision??'')||!Array.isArray(x.domains)||x.domains.length!==24)throw Error('Périmètre incomplet');
  if(x.domains.some(d=>!Array.isArray(d)||d.length!==3||!slug.test(d[0]??'')||typeof d[1]!=='string'||!d[1].trim()
    ||d[1].length>70||!Number.isInteger(d[2])||d[2]<0||d[2]>100))throw Error('Référence invalide');
  // The baseline is not an event source, and never creates verified milestones.
  const scope={revision:x.revision,domains:x.domains.map(([id,title])=>({id,title,owner:'À attribuer',weight:1,tasks:[]}))};
  const baseline={scopeRevision:x.revision,at:x.at,values:x.domains.map(([domainId,,percent])=>({domainId,percent}))};
  const asOf=new Date().toISOString();
  const view=qualifiedProgressReport(scope,[],{asOf,baseline});
  return {view,history:[],referenceOnly:true,pilot:dialoguePilotEvidence(asOf),observations:dialogueObservationHistory(asOf),catalog:dashboardRequestCatalog(blocks,x.domains),scopeProposal:dashboardScopeProposal(x.domains),priorityProposal:proposedReviewGroups(scope.domains)};
}
export async function pilotageData(env,reply){
  const token=env.NOTION_TOKEN?.trim();
  if(!token)return reply({error:'Connexion Projets absente.',reason:'projects-configuration'},503);
  const hits=[],blocks=[],cursors=new Set();let cursor='';
  const signal=AbortSignal.timeout(6000);
  try{
    for(let i=0;i<15;i++){
      const u=new URL(endpoint);
      u.searchParams.set('page_size','100');if(cursor)u.searchParams.set('start_cursor',cursor);
      const r=await fetch(u,{signal,headers:{Authorization:'Bearer '+token,'Notion-Version':'2022-06-28'}});
      if(!r.ok){
        const reason=[401,403,404].includes(r.status)?'projects-access':r.status===429?'projects-busy':'projects-unavailable';
        return reply({error:'Lecture Projets indisponible.',reason},502);
      }
      const data=await r.json();if(!Array.isArray(data.results))throw Error('Page invalide');
      for(const b of data.results){
        if(b?.type!=='paragraph'||!Array.isArray(b.paragraph?.rich_text))continue;
        blocks.push(b);
        const line=b.paragraph.rich_text.map(t=>t.plain_text??'').join('');
        if(line.startsWith(marker)){
          if(line.length>7000)throw Error('Bloc invalide');
          hits.push(line.slice(marker.length));
        }
      }
      if(!data.has_more){
        if(hits.length!==1)return reply({error:hits.length?'Référence ambiguë.':'Référence absente.',reason:hits.length?'reference-ambiguous':'reference-missing'},503);
        return reply(baselineView(JSON.parse(hits[0]),blocks));
      }
      cursor=data.next_cursor;
      if(typeof cursor!=='string'||!cursor||cursors.has(cursor))throw Error('Pagination invalide');
      cursors.add(cursor);
    }
    return reply({error:'Lecture Projets incomplète.',reason:'projects-incomplete'},503);
  }catch(e){const reason=signal.aborted?'projects-timeout':e instanceof TypeError?'projects-unavailable':'reference-unverifiable';return reply({error:'Référence d’avancement non vérifiable.',reason},502);}
}
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fallbackTitles = {'jonaxi':'JONAXI','icloud':'iCloud','conseil':'Conseil Jedi','etat-des-travaux':'État des travaux','memoire':'Mémoire centralisée','resume':'Résumé','taches':'Tâches','coordination':'Coordination Axi/Oni','moteur-veille':'Moteur de veille','claude':'Claude'};
const labelOf = id => fallbackTitles[id] || id.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join(' ');
function proposalFallback(){
  const domains=dashboardScopeProposal(currentProposal.domains.map(x=>[x.domainId]),currentProposal)?.domains||[];
  const items=domains.map(x=>`<details><summary>${escapeHtml(labelOf(x.domainId))}</summary><p>Livrable proposé : ${escapeHtml(x.lot)}</p><p>Test de réussite : ${escapeHtml(x.criterion)}</p><p>Limite : ${escapeHtml(x.reserve)}</p></details>`).join('');
  const groups=proposedReviewGroups(domains.map(x=>({id:x.domainId,title:labelOf(x.domainId)})));
  const priorities=groups.length?`<details><summary>${escapeHtml(prioritySummary)}</summary><p>${escapeHtml(priorityNote)}</p>${groups.map(group=>`<h4>${escapeHtml(group.label)}</h4><ul>${group.items.map(item=>`<li>${escapeHtml(item.title)}</li>`).join('')}</ul>`).join('')}</details>`:'';
  const method=`<details data-proposal-method><summary>${escapeHtml(proposalMethod.title)}</summary>${proposalMethod.notes.map(text=>`<p>${escapeHtml(text)}</p>`).join('')}${priorities}</details>`;
  return `<section id="pilotage-proposition" class="pilotage-dashboard"><h2>Avancement JONAXI</h2><p>TEST · Cadrage proposé, non approuvé</p><p>Les ${domains.length} domaines ci-dessous restent consultables sans relevé. Aucun score n’est affiché dans cette vue.</p>${method}${items}</section>`;
}
export function pilotagePage(){
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Avancement JONAXI</title><link rel="stylesheet" href="/pilotage.css"></head><body><main><a href="/cockpit?fresh=1">‹ Retour à État des travaux</a><p id="pilotage-status" role="status">Lecture du relevé Projets…</p>${proposalFallback()}<div id="pilotage"></div></main><script src="/pilotage.js" defer></script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});
}
const css='[hidden]{display:none!important}body{background:#07121e;color:#edfaff;font:16px system-ui;margin:1rem}main{max-width:48rem;margin:auto}a{color:#92e8ff}#pilotage{margin-top:1rem}.pilotage-dashboard{min-width:0;display:grid;gap:.45rem;overflow-wrap:anywhere}.pilotage-dashboard h2,.pilotage-dashboard h3,.pilotage-dashboard h4,.pilotage-dashboard p{margin:.25rem 0}.pilotage-dashboard details{min-width:0;border-bottom:1px solid #2e617d;padding:0 .25rem .25rem}.pilotage-dashboard summary{cursor:pointer;min-height:44px;align-content:center;font-weight:650}.pilotage-dashboard summary:focus-visible,a:focus-visible{outline:2px solid #99e9ff;outline-offset:3px}.pilotage-dashboard progress{width:100%;height:.65rem;accent-color:#5ac8ff}.pilotage-baseline{color:#add0de;font-size:.92em}';
export function pilotageAsset(cssOnly){
  return new Response(cssOnly?css:dashboardBrowserScript(),{headers:{'Content-Type':cssOnly?'text/css; charset=utf-8':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
