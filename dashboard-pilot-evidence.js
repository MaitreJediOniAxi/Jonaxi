import {observedMilestones} from './dashboard-observations.js';

/*
 * Curated, fixed proof set. No Notion status, URL pasted in a request, or user
 * input can add a milestone. This describes one lot, not the Dialogue module.
 * Exact commits/runs and served marker checked 2026-12-13; no recipe credit.
 */
const repo = 'https://github.com/MaitreJediOniAxi/Jonaxi/';
const actions='https://app.notion.com/p/433c3da5045b81419889cc9b4aa87084';
const later=[
  {id:'initial-prod-recipe',lot:'trace-initiale',kind:'Recette iPhone',environment:'PROD',title:'Trace de prise en charge : le lien n’a pas été trouvé',status:'À revoir',at:'2026-12-13T21:00:47.738Z',proof:actions},
  {id:'shortcut-test-deployed',lot:'raccourci',kind:'Technique',environment:'TEST',title:'Raccourci vers la fiche : déploiement vérifié',status:'Vérifié',at:'2026-12-13T22:17:45.000Z',proof:repo+'commit/0a24b2a5c5b523b0f03a4014d5dac36fe9ec72a5'},
  {id:'shortcut-test-recipe',lot:'raccourci',kind:'Recette iPhone',environment:'TEST',title:'Raccourci vers la fiche : essai approuvé',status:'Approuvé',at:'2026-12-13T22:27:35.965Z',proof:actions}
];
const checkedAt = '2026-12-13T21:47:00.000Z';
const receipts = Object.freeze([
  Object.freeze({id:'code',label:'Code',at:'2026-12-13T20:29:15.000Z',proof:repo+'commit/21f90509c5ee84c95ef588cab0f54c5425f41f43'}),
  Object.freeze({id:'test',label:'Déploiement TEST',at:'2026-12-13T20:30:31.000Z',proof:repo+'actions/runs/49160005103'}),
  Object.freeze({id:'prod',label:'Déploiement PROD V1.49.27',at:'2026-12-13T20:42:59.000Z',proof:repo+'actions/runs/49161200715'})
]);
export function dialoguePilotEvidence(asOf) {
  if(typeof asOf!=='string'||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString()!==asOf||asOf<checkedAt)return null;
  return {domainId:'dialogue',scope:'Lot pilote : trace de prise en charge',verifiedAt:checkedAt,
    technical:receipts.map(r=>({...r})),recipeStatus:'À revoir',recipeAccepted:false};
}

const dashboardReceipts=[
  {id:'dashboard-releve-iphone-initial',lot:'ouverture-tableau',kind:'Recette iPhone',environment:'TEST',title:'Ouverture du relevé : session à rouvrir',status:'À revoir',at:'2026-12-14T10:09:08.568Z',proof:actions},
  {id:'dashboard-releve-session-rendu',lot:'ouverture-tableau',kind:'Technique',environment:'TEST',title:'Fiche de secours lisible et accès Face ID ajouté',status:'Vérifié',at:'2026-12-14T10:15:41.051Z',proof:repo+'commit/b18f54699628559d816dfdd99932619981ff29f7'},
  {id:'dashboard-releve-iphone-valide',lot:'ouverture-tableau',kind:'Recette iPhone',environment:'TEST',title:'Ouverture du relevé de référence : recette approuvée',status:'Approuvé',at:'2026-12-14T10:39:33.170Z',proof:actions}
];
export function dashboardObservationHistory(asOf) {
  const technical=receipts.map((r,i)=>({id:'initial-'+r.id,lot:'trace-initiale',kind:'Technique',
    environment:['Code','TEST','PROD'][i],title:r.label,status:'Vérifié',at:r.at,proof:r.proof}));
  return observedMilestones([...technical,...later,...dashboardReceipts],asOf);
}
export function dialogueObservationHistory(asOf) {
  const technical=receipts.map((r,i)=>({id:'initial-'+r.id,lot:'trace-initiale',kind:'Technique',
    environment:['Code','TEST','PROD'][i],title:r.label,status:'Vérifié',at:r.at,proof:r.proof}));
  return observedMilestones([...technical,...later],asOf);
}

export {actions as dashboardActionsProof};
