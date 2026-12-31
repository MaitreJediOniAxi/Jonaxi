import test from 'node:test';
import assert from 'node:assert/strict';
import {readBriefingMarker,markerPrefix,validSegment} from '../web-modules/briefing-marker.mjs';
import {resumeRoute} from '../web-modules/resume.mjs';
import {resumeLoadView} from '../web-shell/views/resume.mjs';
const a='2026-12-29T23:00:00.000Z',b='2026-12-30T23:00:00.000Z',c='2026-12-31T10:00:00.000Z',now=Date.parse(c);
const snap=(at,fields)=>({verified:true,at,proofRef:'SNAP-FIX',...fields});
const win=(from,to,records,complete=true)=>({complete,from,to,records});
function fixture(){return {schema:2,source:'AXI',scope:'JONAXI',proofRef:'REPORT-FIX',feed:{schema:1,asOf:c,
 snapshots:[snap('2026-12-29T22:45:00.000Z',{boundary:a,latestBeforeBoundary:true,verifiedSteps:154}),snap('2026-12-30T22:46:00.000Z',{boundary:b,latestBeforeBoundary:true,verifiedSteps:171}),snap('2026-12-29T22:50:00.000Z',{boundary:a,latestBeforeBoundary:true,inbox:575}),snap('2026-12-30T22:51:00.000Z',{boundary:b,latestBeforeBoundary:true,inbox:585}),snap(c,{toReview:14})],
 yesterdayActions:win(a,b,[{verified:true,at:a,atPrecision:'minute',actionId:'A-FIX',status:'Exécuté',receiptId:'R-FIX'}]),
 yesterdayMail:win(a,b,[{verified:true,at:a,receiptId:'M-FIX',kind:'move',moved:29,independent:true}]),
 todayMilestones:null,alerts:{complete:false,at:c,records:[{verified:true,alertId:'AL-FIX',code:'surveillance',status:'open',proofRef:'AL-PROOF-FIX'}]}}};}
const rich=s=>({type:'text',plain_text:s,text:{content:s,link:null},href:null});
const block=(f=fixture(),raw=markerPrefix+JSON.stringify(f))=>({object:'block',type:'paragraph',archived:false,in_trash:false,has_children:false,paragraph:{rich_text:raw.match(/.{1,1900}/gs).map(rich)}});
const get=(rows,opts={})=>readBriefingMarker(rows,{complete:true,now,...opts});
test('single canonical marker, positive partial alerts, independent lot not artificial IDs',()=>{
 const x=get([block()]);assert.equal(x.partial,true);assert.equal(x.alertCount,null);assert.equal(x.knownOpenAlertCount,1);
 assert.match(x.summary,/^Un avis de surveillance/);assert.match(x.summary,/29 déplacements attestés par lots/);assert.match(x.summary,/1 fiche exécutée pour 1 opération distincte/);assert.match(x.summary,/23:45/);assert.match(x.summary,/23:50/);assert.doesNotMatch(JSON.stringify(x),/SNAP-FIX|AL-PROOF|REPORT-FIX|A-FIX/);
});
test('presence unique and complete, no near-match, stale or contradictory marker',()=>{
 const m=block();assert.equal(get([]),null);assert.equal(get([m,m]),null);assert.equal(get([m,block(fixture(),'BRIEFING-DAILY-V1 malformed')]),null);assert.equal(get([m],{complete:false}),null);assert.equal(get([m],{now:now+90*60000}),null);
 const f=fixture();f.source='OTHER';assert.equal(get([block(f)]),null);
 assert.equal(get([block(fixture(),markerPrefix+JSON.stringify(fixture()).replace('"schema":2','"schema":2,"schema":2'))]),null);
});
test('strict types, proof, allowlist, no text/link leak, true complete only',()=>{
 for(const bad of [
  f=>f.feed.alerts.records[0].raw='secret@example.invalid',
  f=>f.feed.alerts.records[0].verified=false,
  f=>delete f.feed.snapshots[0].proofRef,
  f=>delete f.feed.yesterdayMail.records[0].independent,
  f=>f.feed.yesterdayActions.records[0].atPrecision='minute-ish',
  f=>{f.feed.yesterdayActions.records[0].at='2026-12-29T23:00:15.000Z'},
  f=>f.feed.yesterdayActions.complete='true',
  f=>f.feed.todayMilestones={complete:true,from:b,to:c,records:[{verified:true,at:b,code:'raw-data',proofRef:'X'}]}
 ]){const f=fixture();bad(f);assert.equal(get([block(f)]),null);}
 const m=block();m.paragraph.rich_text[0].text.link={url:'https://example.invalid'};assert.equal(get([m]),null);
});
test('full minute stays within civil day; precise window not fabricated',()=>{
 const f=fixture();f.feed.yesterdayActions.records[0].at='2026-12-30T22:59:00.000Z';assert.ok(get([block(f)]));
 f.feed.yesterdayActions.to='2026-12-30T22:59:30.000Z';assert.equal(get([block(f)]),null);
});
const reply=(body,status=200)=>({body,status});
const env={AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:1})}}}}},NOTION_TOKEN:'fixture-token',JONAXI_INTELLIGENT_BRIEFING_ENABLED:'true'};
const path='https://example.invalid/api/modules/resume';
test('real authenticated route, complete page read only, OFF/default and absent marker fallback',async()=>{
 const savedFetch=globalThis.fetch,savedNow=Date.now;
 let calls=0;Date.now=()=>now;
 try{
  const fake=(pages)=>{calls=0;globalThis.fetch=async(url,opts)=>{assert.match(url,/api\.notion\.com\/v1\/blocks\//);assert.equal(opts.method,undefined);return new Response(JSON.stringify(pages[calls++]),{status:200})}};
  const page={results:[block()],has_more:false,next_cursor:null};
  fake([page]);
  assert.equal((await resumeRoute(new Request(path),env,null,reply)).status,401);
  assert.equal((await resumeRoute(new Request(path,{method:'POST'}),env,'a'.repeat(64),reply)).status,405);assert.equal(calls,0);
  const x=await resumeRoute(new Request(path),env,'a'.repeat(64),reply,{loadRegistry:async()=>null});assert.equal(calls,1);assert.equal(x.status,200);assert.equal(x.body.intelligent.knownOpenAlertCount,1);assert.doesNotMatch(JSON.stringify(x.body),/BRIEFING-DAILY|AL-PROOF|REPORT-FIX/);
  fake([page]);const disabled=await resumeRoute(new Request(path),{...env,JONAXI_INTELLIGENT_BRIEFING_ENABLED:'false'},'a'.repeat(64),reply,{loadRegistry:async()=>null});assert.equal(disabled.body.intelligent,null);assert.equal(calls,1);
  fake([{results:[],has_more:false}]);const absent=await resumeRoute(new Request(path),env,'a'.repeat(64),reply,{loadRegistry:async()=>null});assert.equal(absent.body.intelligent,null);
  fake([{results:[block()],has_more:true,next_cursor:null}]);const incomplete=await resumeRoute(new Request(path),env,'a'.repeat(64),reply,{loadRegistry:async()=>null});assert.equal(incomplete.body.intelligent,null);assert.equal(incomplete.body.partial,true);
  fake([{results:[block()],has_more:true,next_cursor:'next'},{results:[block()],has_more:false}]);const dup=await resumeRoute(new Request(path),env,'a'.repeat(64),reply,{loadRegistry:async()=>null});assert.equal(dup.body.intelligent,null);assert.equal(calls,2);
  assert.match(resumeLoadView,/attachBriefingVoice\(\{parent:daily,briefing:intelligent/);assert.match(resumeLoadView,/Le briefing intelligent n’est pas disponible/);assert.doesNotMatch(resumeLoadView,/pilotageVoice|\.map\(row=>row\.title\+/);
 }finally{globalThis.fetch=savedFetch;Date.now=savedNow;}
});
test('current Actions and alerts actual independent times within 30 minutes',()=>{
 const f=fixture();f.feed.snapshots.at(-1).at='2026-12-31T09:46:59.000Z';f.feed.alerts.at='2026-12-31T09:51:00.000Z';
 let x=get([block(f)]);assert.match(x.summary,/Dernière vérification à 10:51/);assert.match(x.summary,/Au relevé de 10:46, il restait 14/);assert.equal(x.knownOpenAlertCount,1);
 f.feed.snapshots.at(-1).at='2026-12-31T09:29:59.000Z';f.feed.alerts.at='2026-12-31T09:29:59.000Z';
 x=get([block(f)]);assert.doesNotMatch(x.summary,/14 éléments|avis de surveillance/);assert.equal(x.alertCount,null);
});
test('strict Notion flags: absent, wrong type, archived, trashed or children rejected',()=>{
 for(const key of ['has_children','archived','in_trash'])for(const wrong of [true,'true','false',0,null,undefined]){
  const m=block();if(wrong===undefined)delete m[key];else m[key]=wrong;assert.equal(get([m]),null,key+' '+wrong);
 }
});
test('multi rich_text segment valid and oversized single segment rejected',()=>{
 const f=fixture();f.feed.yesterdayActions.records=Array.from({length:50},(_,i)=>({verified:true,at:a,actionId:'ACTION-FIX-'+i,status:'Exécuté',receiptId:'RECEIPT-FIX-'+i}));
 const m=block(f);assert.ok(m.paragraph.rich_text.length>1);assert.ok(m.paragraph.rich_text.every(t=>t.plain_text.length<=2000));assert.ok(get([m]));
 const raw=markerPrefix+JSON.stringify(f);assert.ok(raw.length>5807);m.paragraph.rich_text=[rich(raw)];assert.equal(get([m]),null);
 const split=block(f);split.paragraph.rich_text[0]=rich(split.paragraph.rich_text[0].plain_text+'\uD83D');split.paragraph.rich_text[1]=rich('\uDE00'+split.paragraph.rich_text[1].plain_text);assert.equal(get([split]),null);
});
test('authenticated receipt lots without unique IDs support operations but not distinct mails',()=>{
 const f=fixture();f.feed.yesterdayMail.records=[
  {verified:true,at:a,receiptId:'M-FIX-1',kind:'move',moved:14,independent:false},
  {verified:true,at:a,receiptId:'M-FIX-2',kind:'move',moved:15,independent:false}];
 f.feed.yesterdayMail.records.push({...f.feed.yesterdayMail.records[1]});
 const x=get([block(f)]);assert.match(x.summary,/29 déplacements attestés par lots ; nombre de messages distincts non établi/);assert.doesNotMatch(x.summary,/29 messages/);
 f.feed.yesterdayMail.complete=false;assert.match(get([block(f)]).summary,/au moins 29 déplacements attestés par lots/);
 f.feed.yesterdayMail.records.at(-1).moved=16;assert.doesNotMatch(get([block(f)]).summary,/déplacements attestés/);
});
test('partial milestone coverage preserves verified creation without claiming full coverage',()=>{
 const f=fixture();f.feed.todayMilestones=win(b,c,[{verified:true,at:b,code:'empty-base-created',proofRef:'CREATE-FIX'}],false);
 const x=get([block(f)]);assert.match(x.summary,/Aujourd’hui, une nouvelle base vide a été créée/);assert.equal(x.partial,true);
});

test('Notion text limit is UTF-16 units with complete Unicode scalars',()=>{
 assert.equal(validSegment('é'.repeat(2000)),true);assert.equal(validSegment('é'.repeat(2001)),false);
 assert.equal(validSegment('😀'.repeat(1000)),true);assert.equal(validSegment('😀'.repeat(1001)),false);
 assert.equal(validSegment('x'.repeat(1999)+'😀'),false);
 assert.equal(validSegment('x'+String.fromCharCode(0xD83D)),false);assert.equal(validSegment(String.fromCharCode(0xDE00)+'x'),false);
 assert.equal(validSegment(''),false);assert.equal(validSegment(null),false);
});
