import {projectRecords,requestRegister} from './projects.js';

// These are exact correspondences, not weighted delivery scope. In particular
// iCloud is broader than Messagerie, and the watch engine is not all of Veilles.
const direct=new Set(['architecture','actions','dialogue','resume','projets','agenda']);
export const catalogRevision='projets-demandes-modules-01';
export function dashboardRequestCatalog(blocks,domains){
  if(!Array.isArray(blocks)||blocks.length>1500||!Array.isArray(domains)||domains.length!==24)throw Error('Registre incomplet');
  const ids=new Set(domains.map(x=>x[0]));
  if(ids.size!==24)throw Error('Référence dupliquée');
  // False excludes TEST-only fixtures and uses the existing ID/source deduplication.
  const projects=projectRecords(blocks,false);
  const modules=requestRegister(blocks,projects,false);
  const rows=new Map(modules.map(m=>[m.id,m]));
  const byDomain=Object.fromEntries([...direct].filter(id=>ids.has(id)&&rows.has(id)).map(id=>[id,rows.get(id).requests.length]));
  const matchedIds=new Set([...direct].filter(id=>ids.has(id)&&rows.has(id)));
  const unmapped=modules.filter(m=>!matchedIds.has(m.id)).reduce((sum,m)=>sum+m.requests.length,0);
  const outOfScope=projects.reduce((sum,p)=>sum+(p.requests?.length??0),0);
  return {revision:catalogRevision,byDomain,domainCount:ids.size,mappedDomains:matchedIds.size,
    matchedRequests:Object.values(byDomain).reduce((a,b)=>a+b,0),unmappedModuleRequests:unmapped,
    separateProjectRequests:outOfScope};
}
