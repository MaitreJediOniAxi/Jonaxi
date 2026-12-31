import test from 'node:test';
import assert from 'node:assert/strict';
import {PREFIX,PREFIX_V2,projectChallenge} from '../web-modules/challenge-season.mjs';
const source={type:'registre-prive',ref:'FIXTURE'};
const common=(type,id,date='2026-12-01')=>({saison:'2026-2027',type,id,date});
const score={...common('score','FIX-SCORE'),revision:1,etat:'provisoire',maitre:42,ia:7,axi:null,oni:3,versionRegles:null,source};
const event={...common('evenement','FIX-EVENT'),statut:'attribué',beneficiaire:'ia',agent:'oni',points:0.5,motif:'Motif fictif de demi-point.',source,referenceEvenement:null,versionRegles:null};
const row=(x,prefix=PREFIX_V2)=>({type:'paragraph',text:prefix+JSON.stringify(x)});
test('V2 exact half-point collective attribution and V1 provisional score coexist; no sum',()=>{
 const p=projectChallenge([row(score,PREFIX),row(event)]);assert.equal(p.invalid,0);assert.equal(p.score.ia,7);assert.equal(p.score.oni,3);assert.equal(p.historique[0].points,0.5);assert.equal(p.historique[0].beneficiaire,'ia');assert.equal(p.historique[0].agent,'oni');
});
test('V2 explicit score can contain halves, individual optional, never infer equality/sum',()=>{
 const s={...score,maitre:42.5,ia:7.5,axi:null,oni:3.5};const p=projectChallenge([row(s)]);assert.equal(p.score.maitre,42.5);assert.equal(p.score.ia,7.5);assert.equal(p.score.oni,3.5);assert.equal(p.score.axi,null);
 const zero={...s,maitre:0,ia:0.5,oni:0};assert.equal(projectChallenge([row(zero)]).score.ia,0.5);
});
test('V2 rewards +0.5, negative correction only and source reference exact; originals retained',()=>{
 const reward={...event,id:'FIX-REWARD',date:'2026-12-02',statut:'récompense',agent:'axi'};
 const correction={...event,id:'FIX-CORRECTION',date:'2026-12-03',statut:'correction',points:-0.5,referenceEvenement:event.id};
 const p=projectChallenge([row(score,PREFIX),row(event),row(reward),row(correction)]);assert.equal(p.invalid,0);assert.deepEqual(p.historique.map(x=>x.points),[-0.5,0.5,0.5]);assert.equal(p.score.ia,7);
 for(const statut of ['attribué','contesté','récompense'])assert.equal(projectChallenge([row({...event,statut,points:-0.5})]).historique.length,0);
});
test('reject non-half fractions, type coercion, noncanonical numbers and bounds, never round',()=>{
 for(const bad of [0.1,0.25,0.75,1.00001,'0.5',true,{},100000.5,-0.5])assert.equal(projectChallenge([row({...score,maitre:bad})]).score,null);
 for(const bad of [0.1,0.25,0.75,1.00001,'0.5',true,{},1000.5,-0.5])assert.equal(projectChallenge([row({...event,points:bad})]).historique.length,0);
 const scientific=row({...event,points:0.5});scientific.text=scientific.text.replace('"points":0.5','"points":5e-1');assert.equal(projectChallenge([scientific]).historique.length,0);
});
test('V1 strict integer contract still enforced; V2 non-confirmed all null and no obsolete fallback',()=>{
 assert.equal(projectChallenge([row({...score,ia:7.5},PREFIX)]).score,null);assert.equal(projectChallenge([row(event,PREFIX)]).historique.length,0);
 const last={...score,id:'FIX-LATEST',revision:2,date:'2026-12-02',etat:'non-confirme',maitre:null,ia:null,axi:null,oni:null};assert.equal(projectChallenge([row(score,PREFIX),row(last)]).score,null);assert.equal(projectChallenge([row({...last,ia:0.5})]).invalid,1);
});
test('mixed version duplicate identifiers/revisions and malformed V2 records suppress totals',()=>{
 const p=projectChallenge([row(score,PREFIX),row(score)]);assert.equal(p.score,null);assert.ok(p.invalid>0);
 const invalid=row({...event,points:0.5,privateText:'x'});assert.equal(projectChallenge([row(score,PREFIX),invalid]).score,null);
});
