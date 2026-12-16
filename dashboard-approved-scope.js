import {dashboardActionsProof} from './dashboard-pilot-evidence.js';
import {proposedReviewGroups} from './dashboard-priority-proposal.js';

const marker='PROJECT-REQUEST-STEP-V1 | ';
const ref='AXI-DASHBOARD-ARBITRAGE-APPROUVE-1828';

export function approvedDashboardScope(lines,domains){
  // The exact approval already reread in Actions grants scope only. Never read weights
  // from free text or convert a scope decision into qualification or a score.
  const steps=lines.map(line=>{
    if(!line.startsWith(marker))return null;
    try{return JSON.parse(line.slice(marker.length));}catch{return line.includes(ref)?{ref}:null;}
  }).filter(Boolean);
  const related=steps.filter(r=>r.requestId==='dashboard-pilotage-jonaxi'&&r.stepId==='ARBITRAGE-PERIMETRE');
  const hits=steps.filter(r=>r.ref===ref);
  if(hits.length!==1)return null;
  const row=related.at(-1);
  // A later arbitration step replaces the earlier receipt. Never show a stale approval.
  if(!row||row!==hits[0]||row.status!=='Vérifié'||row.owner!=='Damien'||row.proof!==dashboardActionsProof)return null;
  const groups=proposedReviewGroups(domains);
  if(groups.length!==3)return null;
  const included=groups.slice(0,2).flatMap((g,i)=>g.items.map(({id})=>[id,3-i]));
  const excluded=groups[2].items.map(({id})=>id);
  if(included.length!==18||excluded.length!==6||included.reduce((n,[,w])=>n+w,0)!==45)return null;
  return {included,excluded,totalWeight:45};
}
