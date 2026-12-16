import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
const env={JONAXI_TEST_MODE:'true',AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})}}}}}};
const route=(path,auth=true,stage=true)=>worker.fetch(new Request('https://candidate.example'+path,{headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),{...env,JONAXI_TEST_MODE:String(stage)});
assert.equal((await route('/pilotage',false)).status,401);
assert.equal((await route('/pilotage',true,false)).status,404);
assert.equal((await route('/health/version')).status,200);
assert.equal((await (await route('/health/version')).json()).dashboardPilotage,'proposal-method-always-01');
assert.equal((await (await route('/health/version')).json()).dashboardReviewOrder,'three-groups-01');
assert.equal((await (await route('/health/version',true,false)).json()).dashboardReviewOrder,undefined);
const response=await route('/pilotage'); assert.equal(response.status,200);
const html=await response.text();
assert.equal((html.match(/<summary>/g)||[]).length,27);
assert.equal((html.match(/<details data-proposal-method>/g)||[]).length,1);
assert.match(html,/Comment mesurer l’avancement/);
assert.match(html,/Aucun poids n’est activé/);
assert.match(html,/Ordre de revue proposé, à confirmer/);
assert.deepEqual([...html.matchAll(/<ul>(.*?)<\/ul>/g)].map(([,list])=>(list.match(/<li>/g)||[]).length),[9,9,6]);
assert.match(html,/Coordination Axi\/Oni/);
assert.match(html,/Validation du périmètre non vérifiable hors connexion/);
assert.match(html,/Lecture du relevé Projets/);
assert.doesNotMatch(html,/<progress|Estimation de départ/);
const js=await (await route('/pilotage.js')).text();
for(const status of [401,503,502]){
 let cleared=0;const root={replaceChildren(){cleared++}},notice={},fallback={hidden:false};const doc={querySelector(x){return {'#pilotage':root,'#pilotage-status':notice,'#pilotage-proposition':fallback}[x]}};
 const p=vm.runInNewContext(js,{document:doc,fetch:async()=>({ok:false,status}),URL,Intl});await p;
 assert.equal(cleared,1);assert.equal(fallback.hidden,false);assert.match(notice.textContent,status===401?/Session à rouvrir/:/n’a pas pu être chargé/);assert.match(notice.textContent,/Aucun score/);
}
const nodes={};let replaced=0,removed=0;
function element(){return {ownerDocument:doc,children:[],append(a){this.children.push(a);},replaceChildren(){this.children=[];replaced++;},setAttribute(){}};}
const doc={querySelector(x){return nodes[x]},createElement:element};
nodes['#pilotage']=element();nodes['#pilotage-status']={remove(){removed++}};nodes['#pilotage-proposition']={hidden:false};
const view={coverage:{definedDomains:0,plannedDomains:1,validatedDomains:0},domains:[{id:'one',title:'Un module',owner:'À attribuer',defined:false}],verifiedPercent:null};
await vm.runInNewContext(js,{document:doc,fetch:async()=>({ok:true,json:async()=>({view,history:[]})}),URL,Intl});
assert.equal(nodes['#pilotage-proposition'].hidden,true);assert.equal(removed,1);assert.equal(replaced,1);
console.log('Fallback authenticated; 24 proposals in initial page; 401/502/503 keep the fallback; normal data replaces it.');
