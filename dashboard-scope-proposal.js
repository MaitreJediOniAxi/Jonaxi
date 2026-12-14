import currentProposal from './dashboard-scope-proposal-data.js';
const key=/^[a-z0-9][a-z0-9-]{0,80}$/;
const filled=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;
export function dashboardScopeProposal(baseline,proposal=currentProposal){
  if(!Array.isArray(baseline)||baseline.length!==24||proposal?.state!=='proposition-non-approuvee'
    ||!key.test(proposal.revision??'')||!Array.isArray(proposal.domains)||proposal.domains.length!==24)return null;
  const acceptedIds=new Set(baseline.map(d=>Array.isArray(d)?d[0]:''));
  if(acceptedIds.size!==24||[...acceptedIds].some(id=>!key.test(id??'')))return null;
  const seen=new Set(),domains=[];
  for(const p of proposal.domains){
    if(!p||!acceptedIds.has(p.domainId)||seen.has(p.domainId)||!filled(p.lot,180)||!filled(p.criterion,500)
      ||!filled(p.reserve,300)||!['axi-proposition','axi-proposition-de-secours','oni-proposition-relue'].includes(p.origin))return null;
    seen.add(p.domainId);
    domains.push({domainId:p.domainId,lot:p.lot,criterion:p.criterion,reserve:p.reserve,origin:p.origin});
  }
  return {version:proposal.revision,state:'proposition-non-approuvee',domains,
    pendingReview:domains.filter(x=>x.origin==='axi-proposition-de-secours').length,
    incorporatedReview:domains.filter(x=>x.origin==='oni-proposition-relue').length};
}
