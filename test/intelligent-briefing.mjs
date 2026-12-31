import test from 'node:test';
import assert from 'node:assert/strict';
import {projectIntelligentBriefing as p} from '../web-modules/intelligent-briefing.mjs';
import {frenchVoiceChoices,briefingVoiceView,briefingIsCurrent} from '../web-shell/views/briefing-voice.mjs';
import {resumeRowsView,resumeLoadView} from '../web-shell/views/resume.mjs';
const a='2026-12-29T23:00:00.000Z',b='2026-12-30T23:00:00.000Z',c='2026-12-31T10:00:00.000Z';
const asOf=Date.parse(c);
const event=(at=b,extra={})=>({verified:true,at,...extra});
const win=(from,to,records)=>({complete:true,from,to,records});
function fixture(){
 return {schema:1,asOf:c,
 snapshots:[event(a,{verifiedSteps:154,inbox:575}),event(b,{verifiedSteps:171,inbox:585}),event(c,{toReview:14})],
 yesterdayActions:win(a,b,[event(a,{actionId:'x',receiptId:'r1',status:'Exécuté'}),event(a,{actionId:'y',receiptId:'r1',status:'Exécuté'}),event(a,{actionId:'z',receiptId:'r2',status:'Exécuté'}),event(a,{actionId:'x',receiptId:'r1',status:'Exécuté'})]),
 yesterdayMail:win(a,b,[event(a,{receiptId:'m1',kind:'move',moved:14,independent:true}),event(a,{receiptId:'m2',kind:'move',moved:15,independent:true})]),
 todayMilestones:win(b,c,[event(b,{code:'empty-base-created'})]),
 alerts:{complete:true,at:c,records:[{verified:true,alertId:'al1',code:'surveillance',status:'open'}]}};
}
test('natural, prioritized report, distinct verified net/actions/operations/moves',()=>{
 const x=p(fixture(),asOf);assert.equal(x.partial,false);assert.equal(x.alertCount,1);
 assert.match(x.summary,/^Un avis de surveillance/);assert.match(x.summary,/augmenté de 17/);assert.match(x.summary,/3 fiches exécutées pour 2 opérations distinctes/);assert.match(x.summary,/29 déplacements attestés par lots/);assert.match(x.summary,/575 à 585/);assert.match(x.summary,/base vide/);assert.match(x.summary,/14 éléments à traiter/);assert.ok(x.summary.endsWith('vérifier cet avis.'));
 console.log(x.summary);
});
test('partial mail coverage reports verified movement count as lower bound',()=>{const f=fixture();f.yesterdayMail.complete=false;const x=p(f,asOf);assert.equal(x.partial,true);assert.match(x.summary,/au moins 29 déplacements attestés par lots/);});
test('duplicate conflict and unsupported source claims',()=>{const f=fixture();f.yesterdayActions.records.push(event(a,{actionId:'x',receiptId:'r9',status:'Exécuté'}));const x=p(f,asOf);assert.equal(x.partial,true);assert.doesNotMatch(x.summary,/fiches exécutées/);});
test('opaque message IDs dedup across lots and duplicate receipt',()=>{const f=fixture();f.yesterdayMail.records=[event(a,{receiptId:'m1',kind:'move',moved:2,messageIds:['a','b']}),event(a,{receiptId:'m2',kind:'move',moved:2,messageIds:['b','c']}),event(a,{receiptId:'m2',kind:'move',moved:2,messageIds:['c','b']})];assert.match(p(f,asOf).summary,/4 déplacements attestés par lots \(3 messages distincts\)/);});
test('mixed unproven lots report moves only, not distinct messages',()=>{const f=fixture();f.yesterdayMail.records.push(event(a,{receiptId:'m3',kind:'move',moved:1,messageIds:['a']}));assert.match(p(f,asOf).summary,/30 déplacements attestés par lots ; nombre de messages distincts non établi/);});
test('stale future or previous civil day unavailable',()=>{assert.equal(p(fixture(),asOf+90*60000),null);assert.equal(p(fixture(),asOf-1),null);});
test('boundary exclusive in Europe/Paris',()=>{const f=fixture();f.yesterdayActions.records.push(event(b,{actionId:'out',receiptId:'rx',status:'Exécuté'}));assert.doesNotMatch(p(f,asOf).summary,/fiches exécutées/);});
test('summer DST actual 23h day',()=>{const f=fixture();const s='2027-03-27T23:00:00.000Z',e='2027-03-28T22:00:00.000Z',n='2027-03-29T10:00:00.000Z';f.asOf=n;f.snapshots=[event(s,{verifiedSteps:10,inbox:80}),event(e,{verifiedSteps:12,inbox:80}),event(n,{toReview:0})];f.yesterdayActions=win(s,e,[]);f.yesterdayMail=win(s,e,[]);f.todayMilestones=win(e,n,[]);f.alerts={complete:true,at:n,records:[]};assert.equal(p(f,Date.parse(n)).partial,false);});
test('unverified alert feed never says none and strips arbitrary text',()=>{const f=fixture();f.alerts.records[0].verified=false;f.todayMilestones.records[0].raw='secret@example.invalid';const x=p(f,asOf);assert.equal(x.alertCount,null);assert.match(x.summary,/nombre total d’alertes importantes reste à vérifier/);assert.doesNotMatch(JSON.stringify(x),/secret|al1|r1/);});
test('no gender inference; only local fr-FR and no fallback network',()=>{const female={name:'Voix inconnue',lang:'fr-FR',localService:true,voiceURI:'v1'};assert.deepEqual(frenchVoiceChoices([female,{name:'Female',lang:'fr-FR',localService:false,voiceURI:'v2'},{name:'Female',lang:'fr-CA',localService:true,voiceURI:'v3'}]),[female]);});
test('compiled browser fragment',()=>{assert.doesNotThrow(()=>new Function(resumeRowsView+'\n'+resumeLoadView));assert.match(briefingVoiceView,/u.voice=voice/);assert.doesNotMatch(resumeLoadView,/pilotageVoice/);});

test('alert IDs not categories: 2 security + 1 deadline, duplicate ignored',()=>{
 const f=fixture();f.alerts.records=[{verified:true,alertId:'one',code:'security',status:'open'},{verified:true,alertId:'two',code:'security',status:'open'},{verified:true,alertId:'three',code:'deadline',status:'open'},{verified:true,alertId:'one',code:'security',status:'open'},{verified:true,alertId:'four',code:'security',status:'resolved'}];
 const x=p(f,asOf);assert.equal(x.alertCount,3);assert.equal(x.knownOpenAlertCount,3);assert.equal(x.partial,false);assert.match(x.summary,/^Un point de sécurité/);assert.match(x.summary,/3 avis importants ouverts/);
});
test('partial alert coverage retains positive verified alert and unknown total',()=>{
 const f=fixture();f.alerts.complete=false;f.alerts.records.push({verified:false,alertId:'fake',code:'security',status:'open'});
 const x=p(f,asOf);assert.equal(x.partial,true);assert.equal(x.alertCount,null);assert.equal(x.knownOpenAlertCount,1);assert.match(x.summary,/^Un avis de surveillance/);assert.match(x.summary,/nombre total d’alertes importantes reste à vérifier/);assert.doesNotMatch(x.summary,/sécurité/);
});
test('contradictory status of one ID does not hide another verified open alert',()=>{
 const f=fixture();f.alerts.records.push({verified:true,alertId:'al1',code:'surveillance',status:'resolved'},{verified:true,alertId:'al2',code:'deadline',status:'open'});
 const x=p(f,asOf);assert.equal(x.alertCount,null);assert.equal(x.knownOpenAlertCount,1);assert.match(x.summary,/^Une échéance importante/);assert.doesNotMatch(x.summary,/surveillance/);
});
test('Paris midnight invalidates fresh-looking render and playback; same helper both',()=>{
 const winter={schema:1,asOf:'2026-12-30T22:59:00.000Z',summary:'Une phrase.'};
 assert.equal(briefingIsCurrent(winter,Date.parse('2026-12-30T22:59:30.000Z')),true);
 assert.equal(briefingIsCurrent(winter,Date.parse('2026-12-30T23:00:00.000Z')),false);
 const summer={...winter,asOf:'2027-07-14T21:59:00.000Z'};
 assert.equal(briefingIsCurrent(summer,Date.parse('2027-07-14T22:00:00.000Z')),false);
 assert.match(resumeLoadView,/briefingIsCurrent\(x.intelligent\)/);
 assert.match(briefingVoiceView,/if\(briefing&&!briefingIsCurrent\(briefing\)\)/);
 assert.match(resumeLoadView,/Synthèse intelligente non disponible ou à actualiser/);
 assert.match(briefingVoiceView,/Résumé à actualiser avant lecture/);
});
test('metric-specific near-boundary actual timestamps, no invented exact midnight',()=>{
 const f=fixture();f.snapshots=[
  event('2026-12-29T22:45:00.000Z',{boundary:a,latestBeforeBoundary:true,verifiedSteps:154}),
  event('2026-12-30T22:46:00.000Z',{boundary:b,latestBeforeBoundary:true,verifiedSteps:171}),
  event('2026-12-29T22:50:00.000Z',{boundary:a,latestBeforeBoundary:true,inbox:575}),
  event('2026-12-30T22:51:00.000Z',{boundary:b,latestBeforeBoundary:true,inbox:585}),
  event(c,{toReview:14})];
 const x=p(f,asOf);assert.equal(x.partial,false);
 assert.match(x.summary,/29\/12.*23:45.*30\/12.*23:46.*augmenté de 17/);
 assert.match(x.summary,/relevés mail du 29\/12.*23:50.*30\/12.*23:51.*575 à 585/);
 assert.match(x.summary,/Hier, 3 fiches/);
 f.snapshots[1].latestBeforeBoundary=false;assert.doesNotMatch(p(f,asOf).summary,/augmenté de 17/);assert.match(p(f,asOf).summary,/575 à 585/);
 f.snapshots[2].at='2026-12-29T22:29:00.000Z';assert.doesNotMatch(p(f,asOf).summary,/575 à 585/);
});
