import test from 'node:test';
import assert from 'node:assert/strict';
import {PREFIX,projectChallenge} from '../web-modules/challenge-season.mjs';
const source={type:'registre-prive',ref:'FIXTURE-PRIVATE'};
const common=(type,id,date='2026-12-01')=>({saison:'2026-2027',type,id,date});
const rules={...common('regles','FIX-RULES','2026-09-19'),version:1,regles:['Règle fictive pour tester.'],source};
const score={...common('score','FIX-SCORE'),revision:1,etat:'provisoire',maitre:42,ia:7,axi:null,oni:3,versionRegles:1,source};
const event={...common('evenement','FIX-EVENT'),statut:'attribué',beneficiaire:'maitre',agent:'axi',points:1,motif:'Motif de test sans donnée réelle.',source,referenceEvenement:null,versionRegles:1};
const row=x=>({type:'paragraph',text:PREFIX+JSON.stringify(x)});
const legacy={type:'paragraph',text:'Fiction : ancien score 99–98, contradictoire.'};
test('legacy prose stays intact, no derived score or inferred history',()=>{const p=projectChallenge([legacy]);assert.equal(p.etat,'non-confirme');assert.equal(p.score,null);assert.deepEqual(p.legacyIndices,[0]);assert.deepEqual(p.historique,[]);assert.equal(p.invalid,0)});
test('explicit provisional snapshot only, collective and optional individuals independent, no sum of events',()=>{const p=projectChallenge([row(rules),row(event),row(score),legacy]);assert.equal(p.etat,'provisoire');assert.equal(p.score.maitre,42);assert.equal(p.score.ia,7);assert.equal(p.score.axi,null);assert.equal(p.score.oni,3);assert.equal(p.historique[0].points,1);assert.deepEqual(p.legacyIndices,[3])});
test('new non-confirmed snapshot suppresses older score; partial or invalid data never displays number',()=>{const last={...score,id:'FIX-LATEST',revision:2,date:'2026-12-02',etat:'non-confirme',maitre:null,ia:null,axi:null,oni:null};const p=projectChallenge([row(rules),row(score),row(last)]);assert.equal(p.score,null);assert.equal(p.lastScore.revision,2);assert.equal(projectChallenge([row(rules),row(score)],{partial:true}).score,null);assert.equal(projectChallenge([row(rules),row(score),{type:'paragraph',text:PREFIX+'{broken'}]).score,null)});
test('strict canonical JSON, no duplicate keys or unknown fields; unsupported season/status source and malformed date fail closed',()=>{for(const x of [{...score,saison:'2027-2028'},{...score,maitre:-1},{...score,maitre:1.5},{...score,etat:'confirmé'},{...score,date:'2026-02-31'},{...score,source:{type:'conversation',ref:'https://public.test'}},{...score,secret:'x'},{...event,motif:'<script>alert(1)</script>'},{...event,motif:'x\u202e'},{...event,statut:'inventé'}]){const p=projectChallenge([row(rules),row(score),row(x)]);assert.equal(p.score,null);assert.ok(p.invalid>0)}const dup=PREFIX+JSON.stringify(score).replace('"maitre":42','"maitre":5,"maitre":42');assert.equal(projectChallenge([row(rules),{type:'paragraph',text:dup}]).score,null)});
test('duplicates, bad rule versions, reversed revisions and ambiguous chronology suppress score',()=>{for(const records of [[rules,score,score],[rules,score,{...score,id:'FIX-SECOND'}],[rules,score,{...rules,id:'FIX-OTHER-RULE'}],[rules,{...score,versionRegles:2}],[rules,score,{...score,id:'FIX-SECOND',revision:2,date:'2026-11-30'}]])assert.equal(projectChallenge(records.map(row)).score,null)});
test('dated corrections, contested and rewards retained with explicit refs; no amendment of original',()=>{const fix={...event,id:'FIX-CORRECTION',date:'2026-12-03',statut:'correction',points:-1,referenceEvenement:event.id};const reward={...event,id:'FIX-REWARD',date:'2026-12-04',statut:'récompense',beneficiaire:'ia',points:1,agent:'oni'};const contested={...event,id:'FIX-CONTEST',date:'2026-12-02',statut:'contesté',points:null,referenceEvenement:event.id};const p=projectChallenge([row(rules),row(score),row(event),row(contested),row(fix),row(reward)]);assert.deepEqual(p.historique.map(x=>x.statut),['récompense','correction','contesté','attribué']);assert.equal(p.score.maitre,42);assert.equal(p.historique.at(-1).points,1);assert.equal(p.historique[1].points,-1)});
test('missing reference, circular correction/contest, invalid rule link excluded and no total shown',()=>{const fix={...event,id:'FIX-CORRECTION',statut:'correction',referenceEvenement:'ABSENT'};let p=projectChallenge([row(rules),row(score),row(fix)]);assert.equal(p.historique.length,0);assert.equal(p.score,null);const x={...fix,id:'FIX-CYCLE-A',referenceEvenement:'FIX-CYCLE-B'},y={...fix,id:'FIX-CYCLE-B',referenceEvenement:'FIX-CYCLE-A'};p=projectChallenge([row(rules),row(score),row(x),row(y)]);assert.equal(p.historique.length,0);assert.equal(p.score,null)});
test('season inclusivity and out of bounds, malformed record type, no reset, explicit zero only',()=>{const zero={...score,maitre:0,ia:0,date:'2027-09-19'};assert.equal(projectChallenge([row(rules),row(zero)],{asOf:'2027-09-19'}).score.maitre,0);assert.equal(projectChallenge([row(rules),row({...zero,date:'2027-09-20'})]).score,null);assert.equal(projectChallenge([row(rules),{type:'heading_1',text:row(score).text}]).score,null);assert.equal(projectChallenge([]).score,null)});

test('future-dated score/history never displayed as achieved',()=>{const p=projectChallenge([row(rules),row({...score,date:'2027-02-01'}),row({...event,date:'2027-02-01'})],{asOf:'2026-12-31'});assert.equal(p.score,null);assert.equal(p.historique.length,0);assert.equal(p.invalid,2)});
test('invalid structured data preserves complete original register for private inspection',()=>{const bad={type:'paragraph',text:PREFIX+'{broken'};const p=projectChallenge([row(rules),row(score),bad,legacy]);assert.equal(p.score,null);assert.deepEqual(p.legacyIndices,[0,1,2,3])});
test('direct correction to a rejected terminal reference with null next reference is itself rejected',()=>{
 const badTarget={...event,id:'FIX-BAD-TARGET',versionRegles:99,referenceEvenement:null};
 const correction={...event,id:'FIX-BAD-CORR',date:'2026-12-03',statut:'correction',points:-1,referenceEvenement:badTarget.id};
 for(const records of [[rules,score,badTarget,correction],[rules,score,correction,badTarget]]){
  const p=projectChallenge(records.map(row));assert.equal(p.score,null);assert.deepEqual(p.historique,[]);assert.equal(p.invalid,2);assert.deepEqual(p.legacyIndices,[0,1,2,3]);
 }
});
test('direct and transitive corrections/contests to invalid terminal are all rejected independent of order',()=>{
 const bad={...event,id:'FIX-BAD-TARGET',versionRegles:99,referenceEvenement:null};
 const a={...event,id:'FIX-REF-A',date:'2026-12-02',statut:'contesté',points:null,referenceEvenement:bad.id};
 const b={...event,id:'FIX-REF-B',date:'2026-12-03',statut:'correction',points:-1,referenceEvenement:a.id};
 const c={...event,id:'FIX-REF-C',date:'2026-12-04',statut:'contesté',points:null,referenceEvenement:b.id};
 const valid={...event,id:'FIX-VALID'};
 for(const chain of [[bad,a,b,c],[c,b,a,bad],[b,bad,c,a]]){
  const p=projectChallenge([row(rules),row(score),row(valid),...chain.map(row)]);assert.equal(p.score,null);assert.deepEqual(p.historique.map(x=>x.id),[valid.id]);assert.equal(p.invalid,4);
 }
});
