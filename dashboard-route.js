import {readProjectedMailReceipt} from './dashboard-mail-receipts.js';
import {approvedDashboardScope} from './dashboard-approved-scope.js';
import {proposedWeights,weightingTitle,weightingInstruction,weightingDecision,weightingLines,proposedDomainWeight} from './dashboard-weight-proposal.js';
import {proposedReviewGroups,prioritySummary,priorityNote} from './dashboard-priority-proposal.js';
import {dashboardScopeProposal} from './dashboard-scope-proposal.js';
import currentProposal from './dashboard-scope-proposal-data.js';
import {dashboardRequestCatalog} from './dashboard-request-catalog.js';
import {qualifiedProgressReport} from './dashboard-coverage.js';
import {dialoguePilotEvidence,dashboardObservationHistory} from './dashboard-pilot-evidence.js';
import {dashboardBrowserScript,proposalMethod} from './dashboard-view.js';

const page='433c3da5-045b-81d4-987b-f6f24177101a';
const marker='DASHBOARD-BASELINE-V1 | ';
const slug=/^[a-z0-9][a-z0-9-]{0,69}$/;
const endpoint='https://api.notion.com/v1/blocks/'+page+'/children';

function baselineView(x,blocks,approvals,routineLines){
  if(!x||!slug.test(x.revision??'')||!Array.isArray(x.domains)||x.domains.length!==24)throw Error('Périmètre incomplet');
  if(x.domains.some(d=>!Array.isArray(d)||d.length!==3||!slug.test(d[0]??'')||typeof d[1]!=='string'||!d[1].trim()
    ||d[1].length>70||!Number.isInteger(d[2])||d[2]<0||d[2]>100))throw Error('Référence invalide');
  // The baseline is not an event source, and never creates verified milestones.
  const scope={revision:x.revision,domains:x.domains.map(([id,title])=>({id,title,owner:'À attribuer',weight:1,tasks:[]}))};
  const baseline={scopeRevision:x.revision,at:x.at,values:x.domains.map(([domainId,,percent])=>({domainId,percent}))};
  const asOf=new Date().toISOString();
  const view=qualifiedProgressReport(scope,[],{asOf,baseline});
  return {view,history:[],mailRoutine:readProjectedMailReceipt(routineLines,Date.parse(asOf)),referenceOnly:true,approvedScope:approvedDashboardScope(approvals,scope.domains),pilot:dialoguePilotEvidence(asOf),observations:dashboardObservationHistory(asOf),catalog:dashboardRequestCatalog(blocks,x.domains),scopeProposal:dashboardScopeProposal(x.domains),priorityProposal:proposedReviewGroups(scope.domains),weightProposal:proposedWeights(scope.domains)};
}
const transient = new Set([502,503,504]);
const accessDenied = new Set([401,403,404]);
const blockLine = block => {
  const segments = (block.type==='paragraph'||block.type==='code') ? block[block.type]?.rich_text : null;
  if(!Array.isArray(segments))return null;
  return segments.map(part=>typeof part?.plain_text==='string'?part.plain_text:'').join('');
};
// One extra read per request, only for transient failures. Never retry access or rate-limit denials.
async function readRegisterPage(url,headers,deadline,retry){
  for(;;){
    let response;
    const perRequest=AbortSignal.timeout(3500);
    const signal=AbortSignal.any([deadline,perRequest]);
    try {
      response=await fetch(url,{headers,signal});
    } catch (error) {
      if(!deadline.aborted&&retry.left&&(perRequest.aborted||error instanceof TypeError)){retry.left--;continue;}
      if(deadline.aborted||perRequest.aborted)return {reason:'projects-timeout'};
      if(error instanceof TypeError)return {reason:'projects-unavailable'};
      throw error;
    }
    if(!response.ok){
      if(!deadline.aborted&&transient.has(response.status)&&retry.left){
        retry.left--;
        await response.body?.cancel().catch(()=>{});
        continue;
      }
      return {reason:accessDenied.has(response.status)?'projects-access':response.status===429?'projects-busy':'projects-unavailable'};
    }
    return {data:await response.json()};
  }
}
export async function pilotageData(env,reply){
  const token=typeof env.NOTION_TOKEN==='string'?env.NOTION_TOKEN.trim():'';
  if(!token)return reply({error:'Connexion Projets absente.',reason:'projects-configuration'},503);
  const hits=[],blocks=[],approvals=[],routineLines=[],cursors=new Set(),seenBlocks=new Set();let cursor='';
  const deadline=AbortSignal.timeout(8000),retry={left:1};
  const headers={Authorization:'Bearer '+token,'Notion-Version':'2022-06-28'};
  try{
    for(let i=0;i<15;i++){
      const u=new URL(endpoint);
      u.searchParams.set('page_size','100');if(cursor)u.searchParams.set('start_cursor',cursor);
      const {data,reason}=await readRegisterPage(u,headers,deadline,retry);
      if(reason)return reply({error:'Lecture Projets indisponible.',reason},502);
      if(deadline.aborted)return reply({error:'Lecture Projets incomplète.',reason:'projects-timeout'},502);
      if(!Array.isArray(data?.results)||typeof data.has_more!=='boolean')throw Error('Page invalide');
      for(const block of data.results){
        if(!block||typeof block!=='object')continue;
        if(typeof block.id==='string'&&block.id){
          if(seenBlocks.has(block.id))return reply({error:'Lecture Projets incomplète.',reason:'projects-incomplete'},503);
          seenBlocks.add(block.id);
        }
        const line=blockLine(block);
        if(line===null)continue;
        if(block.type==='paragraph')blocks.push(block);
        if(line.startsWith('PROJECT-REQUEST-STEP-V1 | '))approvals.push(line);
        if(line.startsWith('PROJECT-REQUEST-STEP-V1 | ') && line.includes('routine-axi-mail'))routineLines.push(line);
        if(line.startsWith(marker)){
          if(line.length>7000)throw Error('Bloc invalide');
          hits.push(line.slice(marker.length));
        }
      }
      if(!data.has_more){
        if(hits.length!==1)return reply({error:hits.length?'Référence ambiguë.':'Référence absente.',reason:hits.length?'reference-ambiguous':'reference-missing'},503);
        return reply(baselineView(JSON.parse(hits[0]),blocks,approvals,routineLines));
      }
      cursor=data.next_cursor;
      if(typeof cursor!=='string'||!cursor||cursors.has(cursor))return reply({error:'Lecture Projets incomplète.',reason:'projects-incomplete'},502);
      cursors.add(cursor);
    }
    return reply({error:'Lecture Projets incomplète.',reason:'projects-incomplete'},503);
  }catch(e){const reason=deadline.aborted||e?.name==='TimeoutError'?'projects-timeout':e instanceof TypeError?'projects-unavailable':'reference-unverifiable';return reply({error:'Référence d’avancement non vérifiable.',reason},502);}
}
const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const fallbackTitles = {'jonaxi':'JONAXI','icloud':'iCloud','conseil':'Conseil Jedi','etat-des-travaux':'État des travaux','memoire':'Mémoire centralisée','resume':'Résumé','taches':'Tâches','coordination':'Coordination Axi/Oni','moteur-veille':'Moteur de veille','claude':'Claude'};
const labelOf = id => fallbackTitles[id] || id.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join(' ');
function proposalFallback(){
  const domains=dashboardScopeProposal(currentProposal.domains.map(x=>[x.domainId]),currentProposal)?.domains||[];
  const references=domains.map(x=>({id:x.domainId,title:labelOf(x.domainId)}));
  const groups=proposedReviewGroups(references);
  const proposal=proposedWeights(references);
  const items=domains.map(x=>{
    const weight=proposedDomainWeight(x.domainId,proposal,groups);
    return `<details><summary>${escapeHtml(labelOf(x.domainId))}</summary><p>Livrable proposé : ${escapeHtml(x.lot)}</p><p>Test de réussite : ${escapeHtml(x.criterion)}</p><p>Limite : ${escapeHtml(x.reserve)}</p>${weight?`<p>${escapeHtml(weight)}</p>`:''}</details>`;
  }).join('');
  const priorities=groups.length?`<details><summary>${escapeHtml(prioritySummary)}</summary><p>${escapeHtml(priorityNote)}</p>${groups.map(group=>`<h4>${escapeHtml(group.label)}</h4><ul>${group.items.map(item=>`<li>${escapeHtml(item.title)}</li>`).join('')}</ul>`).join('')}</details>`:'';
  const weights=weightingLines(proposal);
  const example=weights.length?`<details><summary>${escapeHtml(weightingTitle)}</summary><p>${escapeHtml(weightingInstruction)}</p>${weights.map(l=>`<p>${escapeHtml(l)}</p>`).join('')}<p>${escapeHtml(weightingDecision)}</p></details>`:'';
  const method=`<details data-proposal-method><summary>${escapeHtml(proposalMethod.title)}</summary>${proposalMethod.notes.map(text=>`<p>${escapeHtml(text)}</p>`).join('')}${priorities}${example}</details>`;
  return `<section id="pilotage-proposition" class="pilotage-dashboard"><h2>Avancement JONAXI</h2><p>TEST · Validation du périmètre non vérifiable hors connexion</p><p>Les ${domains.length} domaines ci-dessous restent consultables sans relevé. Aucun score n’est affiché dans cette vue.</p>${method}${items}</section>`;
}
export function pilotagePage(){
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Avancement JONAXI</title><style>${css}</style></head><body><main><a href="/cockpit?fresh=1">‹ Retour à État des travaux</a><p id="pilotage-status" role="status">Lecture du relevé Projets…</p>${proposalFallback()}<p id="pilotage-reopen" hidden><a href="/face">Rouvrir JONAXI avec Face ID</a>, puis reviens au tableau de bord.</p><div id="pilotage"></div></main><script src="/pilotage.js" defer></script></body></html>`,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'sha256-ItWlyx2ElT4x+GjQfpUWvTdR61tXjVx/ZIgD8TtENdo='; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'"}});
}
const css='[hidden]{display:none!important}body{background:#07121e;color:#edfaff;font:16px system-ui;margin:1rem}main{max-width:48rem;margin:auto}a{color:#92e8ff}#pilotage{margin-top:1rem}.pilotage-dashboard{min-width:0;display:grid;gap:.45rem;overflow-wrap:anywhere}.pilotage-dashboard h2,.pilotage-dashboard h3,.pilotage-dashboard h4,.pilotage-dashboard p{margin:.25rem 0}.pilotage-dashboard details{min-width:0;border-bottom:1px solid #2e617d;padding:0 .25rem .25rem}.pilotage-dashboard summary{cursor:pointer;min-height:44px;align-content:center;font-weight:650}.pilotage-dashboard summary:focus-visible,a:focus-visible{outline:2px solid #99e9ff;outline-offset:3px}.pilotage-dashboard progress{width:100%;height:.65rem;accent-color:#5ac8ff}.pilotage-baseline{color:#add0de;font-size:.92em}';
export function pilotageAsset(cssOnly){
  return new Response(cssOnly?css:dashboardBrowserScript(),{headers:{'Content-Type':cssOnly?'text/css; charset=utf-8':'application/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}
