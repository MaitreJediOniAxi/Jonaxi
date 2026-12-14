// Proposed ordering for reviewing the scope. It is not a score or an execution queue.
const tiers = [
  ['Socle pour utiliser JONAXI', ['architecture','accueil','actions','dialogue','projets','taches','routines','icloud','coordination']],
  ['Usages réguliers', ['resume','agenda','documents','moteur-veille','harley','automobile','immobilier','autonomie','memoire']],
  ['Extensions à arbitrer', ['administration','finances','contacts','facebook','linkedin','claude']]
];
export const prioritySummary = 'Ordre de revue proposé, à confirmer';
export const priorityNote = 'Ce classement aide à relire le périmètre. Il ne fixe aucun poids, ne calcule aucun score et ne change pas l’ordre des travaux en cours.';
export function proposedReviewGroups(domains){
  if(!Array.isArray(domains))return [];
  const names=new Map(domains.map(row=>[row?.id,row?.title]));
  const expected=tiers.flatMap(([,ids])=>ids);
  if(names.size!==expected.length || domains.length!==expected.length ||
    expected.some(id=>typeof names.get(id)!=='string'||!names.get(id).trim()))return [];
  return tiers.map(([label,ids])=>({label,items:ids.map(id=>({id,title:names.get(id)}))}));
}
