import assert from 'node:assert/strict';
import {createContext,runInContext} from 'node:vm';
import {pilotageData,pilotagePage,pilotageAsset} from '../dashboard-route.js';
import {dashboardActionsProof} from '../dashboard-pilot-evidence.js';
// Local synthetic fixtures: no live data, token or account.
const [base,approval]=["DASHBOARD-BASELINE-V1 | {\"revision\": \"test-scope-fixture\", \"at\": \"2026-01-01T12:00:00.000Z\", \"domains\": [[\"architecture\", \"Architecture\", 0], [\"accueil\", \"Accueil\", 0], [\"actions\", \"Actions\", 0], [\"dialogue\", \"Dialogue\", 0], [\"resume\", \"Résumé\", 0], [\"projets\", \"Projets\", 0], [\"taches\", \"Tâches\", 0], [\"routines\", \"Routines\", 0], [\"icloud\", \"iCloud\", 0], [\"agenda\", \"Agenda\", 0], [\"documents\", \"Documents\", 0], [\"administration\", \"Administration\", 0], [\"finances\", \"Finances\", 0], [\"contacts\", \"Contacts\", 0], [\"moteur-veille\", \"Moteur de veille\", 0], [\"harley\", \"Harley\", 0], [\"automobile\", \"Automobile\", 0], [\"immobilier\", \"Immobilier\", 0], [\"facebook\", \"Facebook\", 0], [\"linkedin\", \"LinkedIn\", 0], [\"coordination\", \"Coordination Axi/Oni\", 0], [\"autonomie\", \"Autonomie\", 0], [\"claude\", \"Claude\", 0], [\"memoire\", \"Mémoire centralisée\", 0]]}", "PROJECT-REQUEST-STEP-V1 | {\"requestId\": \"dashboard-pilotage-jonaxi\", \"stepId\": \"ARBITRAGE-PERIMETRE\", \"status\": \"Vérifié\", \"owner\": \"Damien\", \"proof\": \""+dashboardActionsProof+"\", \"ref\": \"AXI-DASHBOARD-ARBITRAGE-APPROUVE-1828\"}"];
const block=(line,index,type='code')=>({type,id:'case-'+index,[type]:{rich_text:[{plain_text:line.slice(0,190)},{plain_text:line.slice(190)}]}});
const patchApproval=(change)=>approval.slice(0,approval.indexOf('{'))+JSON.stringify({...JSON.parse(approval.slice(approval.indexOf('{'))),...change});
async function view(groups){
  let i=0;
  globalThis.fetch=async url=>{
    assert.equal(url.host,'api.notion.com');
    const page=groups[i++];assert(page);
    return Response.json({results:page,has_more:i<groups.length,next_cursor:i<groups.length?'page-'+i:null});
  };
  return pilotageData({NOTION_TOKEN:'fake-scope-recipe'},(body,code=200)=>({body,code}));
}
const earlier=patchApproval({status:'En attente',ref:'test-pending'});
const fixtureReceipt='PROJECT-REQUEST-STEP-V1 | '+JSON.stringify({requestId:'routine-axi-mail',stepId:'MAIL',status:'Vérifié',owner:'Axicron',ref:'AXI-SUIVI-ROUTINE-MAIL',detail:'TEXTE-PRIVÉ-FICTIF',mailReceipt:{version:1,slotParis:'2026-07-16 03:45',at:'2026-07-16T01:47:00.000Z'}});
const mailGood=(await view([[block(base,0)],[block(approval,1),block(fixtureReceipt,2,'paragraph')]])).body;
assert.deepEqual(mailGood.mailRoutine,{slotParis:'2026-07-16 03:45',at:'2026-07-16T01:47:00.000Z'});
assert.equal(mailGood.view.verifiedPercent,null);
assert(!JSON.stringify(mailGood).includes('TEXTE-PRIVÉ-FICTIF'));
const mailDuplicate=(await view([[block(base,0),block(fixtureReceipt,2)],[block(approval,1),block(fixtureReceipt,3)]])).body;
assert.equal(mailDuplicate.mailRoutine,null);

const good=(await view([[block(base,0),block(earlier,3)],[block(approval,1)]])).body;
assert.equal(good.view.verifiedPercent,null);
assert.equal(good.history.length,0);
assert.equal(good.view.domains.length,24);
assert.equal(good.approvedScope.included.length,18);
assert.equal(good.approvedScope.totalWeight,45);
assert.equal(Object.hasOwn(good.approvedScope,'proof'),false);
assert.equal(good.approvedScope.included.filter(([,w])=>w===3).length,9);
assert.equal(good.approvedScope.included.filter(([,w])=>w===2).length,9);
assert.deepEqual(good.approvedScope.excluded,['administration','finances','contacts','facebook','linkedin','claude']);
for(const other of [[],[approval,approval],[patchApproval({owner:'Onicron'})],[patchApproval({status:'En attente'})],[patchApproval({proof:'https://example.org'})],[approval.slice(0,-10)],[approval,patchApproval({status:'En attente',ref:'test-revoked'})]]){
 const v=(await view([[block(base,0),...other.map((x,i)=>block(x,i+1))]])).body;
 assert.equal(v.approvedScope,null);assert.equal(v.view.verifiedPercent,null);
}
class N{
 constructor(tag,document){this.tag=tag;this.children=[];this.ownerDocument=document;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(){this.children=[];}
 setAttribute(){}
 remove(){this.removed=true;}
}
let doc={createElement(tag){return new N(tag,doc);}};
for(const [body,expected] of [[good,true],[mailGood,true],[{...good,approvedScope:null},false]]){
 let elements=Object.fromEntries(['#pilotage','#pilotage-status','#pilotage-proposition'].map(x=>[x,new N('div',doc)]));doc.querySelector=x=>elements[x];
 const code=await pilotageAsset(false).text();
 runInContext(code,createContext({document:doc,Intl,URL,fetch:async()=>Response.json(body)}));
 await new Promise(resolve=>setTimeout(resolve,10));
 function collect(n){return typeof n==='string'?[n]:[n.textContent,...n.children.flatMap(collect)].filter(Boolean);}
 let lines=collect(elements['#pilotage']);
 assert.equal(lines.includes('Périmètre approuvé : 18 domaines, 45 points de poids. 6 extensions restent visibles hors calcul.'),expected);
 assert.equal(lines.filter(x=>x==='Extension visible, hors calcul.').length,expected?6:0);
 assert.equal(lines.filter(x=>/^Poids approuvé :/.test(x)).length,expected?18:0);
 assert.equal(elements['#pilotage-proposition'].hidden,true);
 assert.equal(lines.filter(x=>x.startsWith('Dernier tri iCloud vérifié')).length,body.mailRoutine?1:0);
 assert(lines.some(x=>x.includes('vérifié : non calculé')));
}
const offline=await pilotagePage().text();assert(offline.includes('Validation du périmètre non vérifiable hors connexion'));assert(!offline.includes('non approuvé'));
console.log('11 contrôles : décision relue, périmètre 18 + 6, score absent, sept scénarios refusés, deux échanges navigateur, repli hors connexion.');
