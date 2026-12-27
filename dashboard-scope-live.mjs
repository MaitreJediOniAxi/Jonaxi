/** The owner's 14 December scope approval is distinct from an approval of progress.
 * Use the exact source records and confirmed weights, never the baseline estimates.
 */
const tiers=[
 {label:'Socle',weight:3,ids:['architecture','accueil','actions','dialogue','projets','taches','routines','icloud','coordination']},
 {label:'Usages réguliers',weight:2,ids:['resume','agenda','documents','moteur-veille','harley','automobile','immobilier','autonomie','memoire']},
 {label:'Extensions hors calcul',weight:null,ids:['administration','finances','contacts','facebook','linkedin','claude']}
];
const expected=tiers.flatMap(t=>t.ids);
const fixedDirect=new Map(['architecture','actions','dialogue','resume','projets','agenda'].map(id=>[id,id]));
fixedDirect.set('moteur-veille','veilles');
const milestoneDomains=new Set(['accueil','taches','icloud','documents','autonomie','coordination']);
const milestoneRef='AXI-P4-02-JALONS-20261222';
const validRef=x=>Array.isArray(x)&&x.length===2&&/^[a-z0-9][a-z0-9-]{0,69}$/.test(x[0])&&/^[A-Z0-9-]{1,60}$/.test(x[1]);
const isVerified=s=>['Vérifié','Vérifiée','Clôturée'].includes(s?.status)&&Boolean(s.proof||s.proofRef);
const projectDomains=new Set(['harley','immobilier','automobile','memoire','routines']);
const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const linkRef='AXI-P4-10-DOMAIN-LINK-20261222';
const approvalRef='AXI-DASHBOARD-ARBITRAGE-APPROUVE-1828';
const proof='https://app.notion.com/p/433c3da5045b81419889cc9b4aa87084';
const plain=b=>Array.isArray(b?.[b.type]?.rich_text)?b[b.type].rich_text.map(x=>typeof x.plain_text==='string'?x.plain_text:(x.text?.content??'')).join(''):'';
const parse=(s,p)=>{if(!s.startsWith(p)||s.length>9000)return null;try{const x=JSON.parse(s.slice(p.length));return typeof x==='object'&&x!==null&&!Array.isArray(x)?x:null}catch{return null}};
const routineKeys={
 'routine-axi-mail':['mail','MAIL'],'routine-axi-projets':['projets','PROJETS'],'routine-axi-drive':['drive','DRIVE'],
 'routine-axi-conseil':['conseil','CONSEIL'],'routine-axi-harley':['harley','HARLEY'],'routine-axi-ioniq':['ioniq','IONIQ'],
 'routine-axi-parite':['parite','PARITE'],'routine-oni-controle':['oni','CONTROLE']
};
const exactInstant=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(x)&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
// Structured receipts are separate from routine registration. Never infer execution from status, a scheduled time, or free text.
export function routineRecords(blocks,routines,now){
 const ids=new Map(routines.filter(r=>Object.hasOwn(routineKeys,r.id)).map(r=>[r.id,r]));const latest=new Map();
 for(const b of blocks){if(!['paragraph','code'].includes(b.type))continue;const s=parse(plain(b),'PROJECT-REQUEST-STEP-V1 | '),x=s?.routineReceipt,k=routineKeys[s?.requestId];
  if(!k||!ids.has(s.requestId)||s.stepId!==k[1]||s.stage||!x||x.version!==1||s.owner!==ids.get(s.requestId).owner||!['Axicron','Onicron'].includes(s.owner)||!['Vérifié','Bloqué','À vérifier'].includes(s.status)||typeof s.proof!=='string'||!/^https:\/\//.test(s.proof)||!['verified','partial','blocked'].includes(x.result)||!['scheduled','event'].includes(x.trigger))continue;
  if((x.result==='verified'&&s.status!=='Vérifié')||(x.result==='blocked'&&s.status!=='Bloqué'))continue;
  const at=exactInstant(x.at),next=exactInstant(x.nextAt);if(!at||Date.parse(at)>now||(x.nextAt!==null&&(!next||Date.parse(next)<=Date.parse(at)))||(x.trigger==='event'&&x.nextAt!==null))continue;
  const row={key:k[0],at,result:x.result,nextAt:next,trigger:x.trigger};const prev=latest.get(k[0]);if(!prev||prev.at<at)latest.set(k[0],row);else if(prev.at===at&&JSON.stringify(prev)!==JSON.stringify(row))latest.set(k[0],{key:k[0],at,result:'partial',nextAt:null,trigger:x.trigger});
 }
 return [...latest.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
export function architectureScope(blocks,modules,projects=[],now=Date.now()){
 if(!Array.isArray(blocks)||!Array.isArray(modules)||!Array.isArray(projects))return null;
 const baseline=[],approvals=[],links=[],milestoneLinks=[];
 for(const b of blocks){if(!['paragraph','code'].includes(b.type))continue;const line=plain(b);
  const x=parse(line,'DASHBOARD-BASELINE-V1 | ');if(x)baseline.push(x);
  const link=parse(line,'DASHBOARD-DOMAIN-LINK-V1 | ');if(link&&projectDomains.has(link.domain))links.push(link);
  const ml=parse(line,'DASHBOARD-DOMAIN-MILESTONES-V1 | ');if(ml&&milestoneDomains.has(ml.domain))milestoneLinks.push(ml);
  const s=parse(line,'PROJECT-REQUEST-STEP-V1 | ');if(s?.requestId==='dashboard-pilotage-jonaxi'&&s.stepId==='ARBITRAGE-PERIMETRE'&&!s.stage)approvals.push(s);
 }
 if(baseline.length!==1||approvals.filter(s=>s.ref===approvalRef).length!==1)return null;
 const decision=approvals.at(-1),d=baseline[0];
 if(!decision||decision.ref!==approvalRef||decision.owner!=='Damien'||decision.status!=='Vérifié'||decision.proof!==proof||d.revision!=='jonaxi-reference-20261213'||!Array.isArray(d.domains)||d.domains.length!==24)return null;
 const labels=new Map();
 for(const x of d.domains){if(!Array.isArray(x)||x.length!==3||!expected.includes(x[0])||labels.has(x[0])||typeof x[1]!=='string'||x[1].length>70||!x[1].trim())return null;labels.set(x[0],x[1]);}
 if(labels.size!==24)return null;
 const rows=new Map(modules.map(m=>[m.id,m])),projectRows=new Map(projects.map(p=>[p.id,p]));
 const linksByDomain=new Map(),claimed=new Map(),milestonesByDomain=new Map(),claims=new Map(),requestRows=new Map();
 for(const row of [...modules,...projects])for(const req of row.requests||[])if(typeof req?.id==='string')requestRows.set(req.id,req);
 for(const m of milestoneLinks){const list=milestonesByDomain.get(m.domain)||[];list.push(m);milestonesByDomain.set(m.domain,list);if(Array.isArray(m.refs))for(const r of m.refs.filter(validRef)){const k=r.join('/');claims.set(k,(claims.get(k)||0)+1);}}
 for(const row of links){const list=linksByDomain.get(row.domain)||[];list.push(row);linksByDomain.set(row.domain,list);if(uuid.test(row.projectId??''))claimed.set(row.projectId,(claimed.get(row.projectId)||0)+1);}
 const groups=tiers.map(g=>({label:g.label,weight:g.weight,domains:g.ids.map(id=>{
  const title=labels.get(id),moduleId=fixedDirect.get(id),requests=g.weight!==null&&moduleId?rows.get(moduleId)?.requests:null;
  const ml=milestonesByDomain.get(id),milestone=ml?.length===1?ml[0]:null;
  if(g.weight!==null&&milestone?.ref===milestoneRef&&milestone.scopeRevision===d.revision&&Array.isArray(milestone.refs)&&milestone.refs.length>0&&milestone.refs.length<=16&&milestone.refs.every(r=>validRef(r)&&claims.get(r.join('/'))===1)){
   const records=milestone.refs.map(([r,s])=>requestRows.get(r)?.steps?.find(x=>x.stepId===s));const known=records.filter(Boolean).length;
   if(known)return {id,title,mapped:true,kind:'milestones',requestCount:null,milestoneCount:milestone.refs.length,knownMilestones:known,verifiedMilestones:records.filter(isVerified).length};
  }
  if(Array.isArray(requests))return {id,title,mapped:true,kind:'module',requestCount:requests.length};
  const l=linksByDomain.get(id),link=l?.length===1?l[0]:null;
  if(g.weight!==null&&link?.ref===linkRef&&link.scopeRevision===d.revision&&uuid.test(link.projectId??'')&&claimed.get(link.projectId)===1){
   const project=projectRows.get(link.projectId);
   if(project&&!project.parentModule&&Array.isArray(project.steps)){
    if(id==='routines'&&Array.isArray(project.requests)){const routines=project.requests.filter(r=>typeof r?.id==='string'&&r.id.startsWith('routine-'));const ids=new Set(routines.map(r=>r.id));if(ids.size===routines.length)return {id,title,mapped:true,kind:'routines',requestCount:null,routineCount:ids.size,routineReceipts:routineRecords(blocks,routines,now)};}
    const steps=project.steps;const verified=steps.filter(isVerified).length;return {id,title,mapped:true,kind:'project',requestCount:null,stepCount:steps.length,verifiedSteps:verified};
   }
  }
  return {id,title,mapped:false,requestCount:null};
 })}));
 return {verified:true,scopeRevision:d.revision,totalWeight:45,domainCount:18,extensions:6,score:null,proof,groups};
}
