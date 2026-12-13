/*
 * Curated, fixed proof set. No Notion status, URL pasted in a request, or user
 * input can add a milestone. This describes one lot, not the Dialogue module.
 * Exact commits/runs and served marker checked 2026-12-13; no recipe credit.
 */
const repo = 'https://github.com/MaitreJediOniAxi/Jonaxi/';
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
