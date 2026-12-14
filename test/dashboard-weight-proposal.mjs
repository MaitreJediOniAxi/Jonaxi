import assert from 'node:assert/strict';
import vm from 'node:vm';
import scope from '../dashboard-scope-proposal-data.js';
import {proposedWeights,weightingLines} from '../dashboard-weight-proposal.js';
import {pilotagePage,pilotageAsset} from '../dashboard-route.js';
const domains=scope.domains.map(x=>({id:x.domainId,title:x.domainId}));
const plan=proposedWeights(domains);
assert.deepEqual(plan.rows.map(r=>[r.count,r.weight,r.points]),[[9,3,27],[9,2,18],[6,1,6]]);
assert.deepEqual([plan.core,plan.total],[45,51]);
assert.equal(plan.status,'proposed-only');
assert.deepEqual(proposedWeights([...domains].reverse()),plan);
for(const bad of [[],domains.slice(1),[...domains.slice(0,-1),domains[0]],domains.map((x,i)=>i===0?{id:x.id,title:''}:x)]){
 assert.equal(proposedWeights(bad),null);
}
assert.deepEqual(weightingLines({...plan,total:50}),[]);
assert.deepEqual(weightingLines({...plan,status:'approved'}),[]);
assert.deepEqual(weightingLines({...plan,rows:plan.rows.map((r,i)=>i? r:{...r,weight:100})}),[]);
const html=await pilotagePage().text();assert.match(html,/Poids proposés, pas encore appliqués/);assert.match(html,/45 points.*51 si/);assert.doesNotMatch(html,/<progress/);
const js=await pilotageAsset(false).text();
const nodes={};const element=tag=>({tag,ownerDocument:doc,children:[],append(a){this.children.push(a);},replaceChildren(){this.children=[];},setAttribute(){}});
const doc={querySelector(x){return nodes[x]},createElement:element};
nodes['#pilotage']=element('div');nodes['#pilotage-status']={remove(){}};nodes['#pilotage-proposition']={hidden:false};
const view={coverage:{definedDomains:0,plannedDomains:24,validatedDomains:0},domains:[{id:'one',title:'Un module',owner:'À attribuer',defined:false}],verifiedPercent:null};
await vm.runInNewContext(js,{document:doc,fetch:async()=>({ok:true,json:async()=>({view,history:[],referenceOnly:true,weightProposal:plan})}),URL,Intl});
const walk=n=>[n,...n.children.flatMap(walk)];const visible=walk(nodes['#pilotage']);
assert.equal(visible.filter(n=>n.textContent?.includes('45 points pour')).length,1);
assert.ok(visible.some(n=>n.textContent?.includes('Avancement vérifié : non calculé.')));
assert.ok(visible.every(x=>x.tag!=='progress'));
console.log('Pondération proposée : 24 domaines, 45 points hors extensions et 51 avec, contrôles d’intégrité, rendu de secours et rendu authentifié sans score.');
