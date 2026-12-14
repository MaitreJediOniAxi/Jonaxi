import {proposedReviewGroups} from './dashboard-priority-proposal.js';

const weights=[3,2,1];
export const weightingTitle='Poids proposés, pas encore appliqués';
export const weightingInstruction='Le poids reflète l’utilité du domaine. Les points ci-dessous représentent le poids total possible, pas un travail effectué.';
export const weightingDecision='Avant tout calcul : confirme les domaines à inclure, leurs poids et le résultat observable qui validera chaque domaine. Les extensions restent visibles même si leur inclusion dans le calcul est reportée.';
export function proposedWeights(domains){
 const groups=proposedReviewGroups(domains);
 if(groups.length!==weights.length)return null;
 const rows=groups.map((group,i)=>({label:group.label,count:group.items.length,weight:weights[i],points:group.items.length*weights[i]}));
 const core=rows[0].points+rows[1].points;
 return {revision:'value-tiers-draft-01',status:'proposed-only',rows,core,total:core+rows[2].points};
}
export function weightingLines(proposal){
 if(!proposal||proposal.status!=='proposed-only'||proposal.revision!=='value-tiers-draft-01'||!Array.isArray(proposal.rows)||proposal.rows.length!==3)return [];
 const counts=[9,9,6],weights=[3,2,1],labels=['Socle','Usages réguliers','Extensions à arbitrer'];
 for(let i=0;i<3;i++){
  const r=proposal.rows[i];
  if(!r||r.count!==counts[i]||r.weight!==weights[i]||r.points!==counts[i]*weights[i])return [];
 }
 if(proposal.core!==45||proposal.total!==51)return [];
 return [...proposal.rows.map((r,i)=>labels[i]+' : '+r.count+' domaines × '+r.weight+' = '+r.points+' points de poids.'),
  'Total à pondérer : 45 points pour les 18 domaines du socle et des usages réguliers ; 51 si les 6 extensions sont toutes incluses.'];
}

export function proposedDomainWeight(domainId,proposal,groups){
 if(!weightingLines(proposal).length||!Array.isArray(groups)||groups.length!==3)return '';
 const seen=new Set();
 let selected=0;
 for(let i=0;i<groups.length;i++){
  const items=groups[i]?.items;
  if(!Array.isArray(items)||items.length!==proposal.rows[i].count)return '';
  for(const item of items){
   if(typeof item?.id!=='string'||!item.id||seen.has(item.id))return '';
   seen.add(item.id);
   if(item.id===domainId)selected=proposal.rows[i].weight;
  }
 }
 if(!selected)return '';
 return 'Poids proposé : '+selected+' sur 3'+(selected===1?' · inclusion à décider.':' · à confirmer.');
}
