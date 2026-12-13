import {requestRegister} from '../projects.js';
import assert from 'node:assert/strict';
const linked={id:'9745912a-6558-47ff-b8a2-ff7cb5f16161'};
const p={id:'demande-1',title:'Relier deux modules',status:'En cours',owner:'Axicron',level:'P1',module:'architecture'};
const j={channel:'JONAXI',ref:'x1'},o={channel:'Onicron',ref:'z2'},a={channel:'Axicron',ref:'q3'};
const row=(x,t)=>({type:'paragraph',created_time:'2026-12-13T10:0'+t+':00Z',paragraph:{rich_text:[{plain_text:'PROJECT-REQUEST-V1 | '+JSON.stringify(x)}]}});
const rows=[
 row({...p,sources:[j]},1),
 row({...p,id:'doublon',status:'Clôturée',sources:[j,o]},2),
 row({...p,status:'À valider',dueDate:'2026-12-18',sources:[a],next:'Vérifier sur iPhone'},3),
 row({...p,id:'projet-distinct',module:null,projectId:linked.id,dueDate:'2026-02-31',sources:[{channel:'JONAXI',ref:'b2',url:'https://example.com/'}]},4),
 row({...p,id:'rattachement-invalide',projectId:linked.id,sources:[{channel:'JONAXI',ref:'b3'}]},5)
];
const ms=requestRegister(rows,[linked]);
assert.equal(ms.length,10);
const m=ms.find(x=>x.id==='architecture');
assert.equal(m.requests.length,1);
assert.equal(m.requests[0].dueDate,'2026-12-18');
assert.equal(m.requests[0].status,'À valider');
assert.deepEqual(m.requests[0].sources.map(s=>s.channel).sort(),['Axicron','JONAXI','Onicron']);
assert.equal(m.example,undefined);
assert.equal(linked.requests.length,1);
assert.equal(linked.requests[0].dueDate,null);
assert.equal(linked.requests[0].sources[0].url,null);
assert.equal(requestRegister([],[],true)[0].example.sources.length,2);
assert.equal(requestRegister([],[],false)[0].example,undefined);
const staged=row({...p,id:'a-tester',stage:'test',sources:[{channel:'Axicron',ref:'recette'}]},6);
assert.equal(requestRegister([staged],[],false)[0].requests.length,0);
assert.equal(requestRegister([staged],[],true)[0].requests.length,1);
console.log('Registre : un seul rattachement, doublons multi-sources fusionnés, statut exact, fixture isolée.');
