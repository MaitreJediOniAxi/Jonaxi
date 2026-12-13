import assert from 'node:assert/strict';
import {MILESTONES,progressDashboard as dashboard,progressHistory as history} from '../dashboard-progress.js';
const at='2026-12-13T21:10:00.000Z', start='2026-12-13T19:00:00.000Z';
const testAt='2026-12-13T20:00:00.000Z';
const task=(id,weight=1)=>({id,weight,title:'Étape '+id});
const domain=(id,weight,tasks)=>({id,weight,tasks,title:'Module '+id,owner:'Axicron'});
const scope={revision:'scope-01',domains:[domain('dialogue',2,[task('intake')]),domain('finance',1,[])]};
const proof='https://github.com/MaitreJediOniAxi/Jonaxi/commit/'+'a'.repeat(40);
const e=(milestone,eventId=milestone,more={})=>({scopeRevision:scope.revision,taskId:'intake',milestone,eventId,at:start,proof,outcome:'verified',...more});
const base={scopeRevision:scope.revision,at:start,values:[{domainId:'dialogue',percent:20},{domainId:'finance',percent:0}]};
const call=(events=[],opts={})=>dashboard(scope,events,{asOf:at,baseline:base,...opts});
assert.deepEqual(MILESTONES.map(m=>m.id),['code','test','prod','recipe']);
assert.equal(call().baseline.equalWeightAverage,10); assert.equal(call().verifiedPercent,0);
assert.deepEqual(call().coverage,{plannedDomains:2,definedDomains:1,validatedDomains:0});
assert.equal(call().domains[1].percent,0); assert.equal(call().domains[1].defined,false);
assert.equal(call([e('code')]).verifiedPercent,23.3);
assert.equal(call([e('code'),e('test','t',{at:testAt})]).verifiedPercent,40);
assert.equal(call([e('code'),e('prod'),e('recipe')]).domains[0].percent,35);
assert.equal(call([e('code','first',{at:testAt}),e('test')]).domains[0].percent,35);
assert.equal(call([e('code'),e('code')]).domains[0].percent,35);
assert.equal(call([e('code','dup'),e('test','dup')]).domains[0].percent,0);
assert.equal(call([e('code','earlier'),e('code','later',{at:testAt,outcome:'revoked'})]).domains[0].percent,0);
assert.equal(call([e('code','x'),e('code','y',{outcome:'revoked'})]).domains[0].percent,0);
for(const bad of [{scopeRevision:'old'},{taskId:'other'},{proof:'http://example.test/false'},
 {proof:'https://example.test/?proof=secret'},{at:'2027-01-01T22:00:00.000Z'},
 {at:'2026-02-31T21:00:00.000Z'},{outcome:'asserted'}])
  assert.equal(call([e('code','fault',bad)]).verifiedPercent,0);
const throughProd=[e('code'),e('test'),e('prod')], full=[...throughProd,e('recipe')];
const unbuilt={revision:scope.revision,domains:[domain('dialogue',1000,[task('intake')]),domain('finance',1,[])]};
assert.equal(dashboard(unbuilt,full,{asOf:at}).verifiedPercent,99.9);
assert.equal(dashboard(unbuilt,full,{asOf:at}).validated,false);
assert.equal(dashboard({revision:scope.revision,domains:[scope.domains[0]]},full,{asOf:at}).verifiedPercent,100);
assert.equal(dashboard({revision:scope.revision,domains:[scope.domains[0]]},throughProd,{asOf:at}).verifiedPercent,85);
assert.throws(()=>dashboard({revision:scope.revision,domains:[scope.domains[0],domain('another',1,[task('intake')])]},[],{asOf:at}),/deux domaines/);
assert.throws(()=>dashboard({revision:scope.revision,domains:[scope.domains[0],scope.domains[0]]},[],{asOf:at}),/dupliqué/);
assert.throws(()=>dashboard({revision:scope.revision,domains:[domain('finance',0,[])]},[],{asOf:at}),/invalide/);
assert.throws(()=>call([],{baseline:{...base,values:[base.values[0],base.values[0]]}}),/dupliquée/);
assert.throws(()=>call([],{baseline:{...base,scopeRevision:'different'}}),/hors périmètre/);
const s=(asOf,verifiedPercent,scopeRevision='scope-01')=>({asOf,verifiedPercent,scopeRevision});
const snapshots=[
 s('2026-12-13T22:55:00.000Z',25),s('2026-12-13T23:01:00.000Z',30),s('2026-12-13T23:59:00.000Z',31),
 s('2026-12-14T01:00:00.000Z',12,'scope-02'),s('2026-12-14T01:00:00.000Z',12,'scope-02')
];
const [first,second]=history(snapshots);
assert.deepEqual(first.daily.map(d=>[d.day,d.percent]),[['2026-12-13',25],['2026-12-14',31]]);
assert.deepEqual(first.weekly.map(d=>[d.weekOf,d.percent]),[['2026-12-07',25],['2026-12-14',31]]);
assert.equal(second.daily[0].percent,12);
assert.throws(()=>history([...snapshots,s('2026-12-14T01:00:00.000Z',12)]),/contradictoires/);
const dst=history([s('2026-10-24T21:59:00.000Z',1),s('2026-10-24T22:01:00.000Z',2)]);
assert.deepEqual(dst[0].daily.map(x=>x.day),['2026-10-24','2026-10-25']);
console.log('Pilotage : référence distincte, pondération, prudence sur les preuves, zéro inclus, recette obligatoire, historique Paris et périmètre versionné.');
