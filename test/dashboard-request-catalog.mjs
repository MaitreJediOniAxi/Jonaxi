import assert from 'node:assert/strict';
import {dashboardRequestCatalog} from '../dashboard-request-catalog.js';
const domains=['architecture','accueil','actions','dialogue','resume','projets','taches','routines','icloud','agenda','documents','administration','finances','contacts','moteur-veille','harley','automobile','immobilier','facebook','linkedin','coordination','autonomie','claude','memoire'].map(x=>[x,x,0]);
const uuid='00000000-0000-4000-8000-000000000000';
const at='2026-12-13T23:15:00.000Z';
const block=(prefix,x,time=at)=>({type:'paragraph',created_time:time,paragraph:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
const request=(id,module,ref,extra={},time=at)=>block('PROJECT-REQUEST-V1',{id,title:'Une demande fictive',status:'Planifiée',owner:'Axicron',...(module?{module}:{}),sources:[{channel:'JONAXI',ref}],...extra},time);
const records=[
 block('PROJECT-V1',{id:uuid,title:'Routines fictives',need:'Test',category:'Autre'}),
 request('architecture-a','architecture','one'),
 request('architecture-duplicate','architecture','one'),
 request('truc-ailleurs','messagerie','two'),
 request('watch-pilot','veilles','three'),
 request('test-only','dialogue','four',{stage:'test'}),
 request('calendar','agenda','five'),
 request('invalid-title','invented','six'),
 request('routine-separee',null,'seven',{projectId:uuid}),
 request('calendar','resume','five',{},'2026-12-14T01:00:00.000Z')
];
const q=dashboardRequestCatalog(records,domains);
assert.deepEqual(q.byDomain,{architecture:1,actions:0,dialogue:0,resume:1,projets:0,agenda:0});
assert.equal(q.mappedDomains,6);
assert.equal(q.matchedRequests,2);
assert.equal(q.unmappedModuleRequests,2);
assert.equal(q.separateProjectRequests,1);
assert.equal(q.domainCount,24);
assert(!('icloud' in q.byDomain));assert(!('moteur-veille' in q.byDomain));
assert(!JSON.stringify(q).includes('demande fictive'));
assert(!Object.hasOwn(q,'verifiedPercent'));
assert.throws(()=>dashboardRequestCatalog(records,domains.slice(0,23)),/incomplet/);
console.log('Catalogue : demandes canoniques, simulation exclue, pas de rapprochement flou ni score.');
