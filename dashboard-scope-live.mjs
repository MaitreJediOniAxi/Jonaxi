/** The owner's 14 December scope approval is distinct from an approval of progress.
 * Use the exact source records and confirmed weights, never the baseline estimates.
 */
const tiers=[
 {label:'Socle',weight:3,ids:['architecture','accueil','actions','dialogue','projets','taches','routines','icloud','coordination']},
 {label:'Usages réguliers',weight:2,ids:['resume','agenda','documents','moteur-veille','harley','automobile','immobilier','autonomie','memoire']},
 {label:'Extensions hors calcul',weight:null,ids:['administration','finances','contacts','facebook','linkedin','claude']}
];
const expected=tiers.flatMap(t=>t.ids);
const fixedDirect=new Set(['architecture','actions','dialogue','resume','projets','agenda']);
const approvalRef='AXI-DASHBOARD-ARBITRAGE-APPROUVE-1828';
const proof='https://app.notion.com/p/433c3da5045b81419889cc9b4aa87084';
const plain=b=>Array.isArray(b?.[b.type]?.rich_text)?b[b.type].rich_text.map(x=>typeof x.plain_text==='string'?x.plain_text:(x.text?.content??'')).join(''):'';
const parse=(s,p)=>{if(!s.startsWith(p)||s.length>9000)return null;try{const x=JSON.parse(s.slice(p.length));return typeof x==='object'&&x!==null&&!Array.isArray(x)?x:null}catch{return null}};
export function architectureScope(blocks,modules){
 if(!Array.isArray(blocks)||!Array.isArray(modules))return null;
 const baseline=[],approvals=[];
 for(const b of blocks){if(!['paragraph','code'].includes(b.type))continue;const line=plain(b);
  const x=parse(line,'DASHBOARD-BASELINE-V1 | ');if(x)baseline.push(x);
  const s=parse(line,'PROJECT-REQUEST-STEP-V1 | ');if(s?.requestId==='dashboard-pilotage-jonaxi'&&s.stepId==='ARBITRAGE-PERIMETRE'&&!s.stage)approvals.push(s);
 }
 if(baseline.length!==1||approvals.filter(s=>s.ref===approvalRef).length!==1)return null;
 const decision=approvals.at(-1),d=baseline[0];
 if(!decision||decision.ref!==approvalRef||decision.owner!=='Damien'||decision.status!=='Vérifié'||decision.proof!==proof||d.revision!=='jonaxi-reference-20261213'||!Array.isArray(d.domains)||d.domains.length!==24)return null;
 const labels=new Map();
 for(const x of d.domains){if(!Array.isArray(x)||x.length!==3||!expected.includes(x[0])||labels.has(x[0])||typeof x[1]!=='string'||x[1].length>70||!x[1].trim())return null;labels.set(x[0],x[1]);}
 if(labels.size!==24)return null;
 const rows=new Map(modules.map(m=>[m.id,m]));
 const groups=tiers.map(g=>({label:g.label,weight:g.weight,domains:g.ids.map(id=>{
  const mapped=g.weight!==null&&fixedDirect.has(id)&&rows.has(id),requests=mapped?rows.get(id).requests:null;
  return {id,title:labels.get(id),mapped:Boolean(mapped),requestCount:mapped&&Array.isArray(requests)?requests.length:null};
 })}));
 return {verified:true,scopeRevision:d.revision,totalWeight:45,domainCount:18,extensions:6,score:null,proof,groups};
}
