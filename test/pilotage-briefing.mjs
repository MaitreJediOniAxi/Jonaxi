import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {latestPilotageBriefing,latestAgentReports,resumeRoute} from '../web-modules/resume.mjs';
import {resumeRowsView,resumeLoadView} from '../web-shell/views/resume.mjs';
const now=Date.parse('2026-01-02T10:00:00Z');
const fixture={at:'2026-01-02T09:30:00Z',scope:'JONAXI',total:8,verified:3,inTest:1,inProgress:2,blockedParents:0,blockedSteps:1,blockers:['Étape fictive à reprendre']};
const block=(record,prefix='PILOTAGE-BRIEFING-V1 | ')=>({type:'paragraph',paragraph:{rich_text:[{plain_text:prefix+JSON.stringify(record)}]}});
test('latest valid dedicated snapshot, strict disjoint task totals and independent steps',()=>{
 const old={...fixture,at:'2026-01-02T08:30:00Z'};
 assert.deepEqual(latestPilotageBriefing([block(old),block(fixture)],now),{...fixture,stale:false});
 assert.equal(latestPilotageBriefing([block(old)],now).stale,true);
 for(const bad of [{...fixture,total:2},{...fixture,scope:'OTHER'},{...fixture,verified:-1},{...fixture,inProgress:1.2},{...fixture,at:'2026-01-02T10:01:00Z'},{...fixture,at:'2026-02-31T10:00:00Z'},{...fixture,score:99},{...fixture,blockers:[' ']},{...fixture,blockedSteps:NaN}]){
  assert.equal(latestPilotageBriefing([block(bad)],now),null);
 }
 assert.equal(latestPilotageBriefing([block(fixture),block({...fixture,verified:2})],now),null);
 assert.deepEqual(latestPilotageBriefing([block(fixture),block(fixture)],now),{...fixture,stale:false});
});
test('dedicated briefing cannot be substituted by a terminal agent report or free text',()=>{
 const a={agent:'pilotage',run:'fixture-run',state:'done',at:fixture.at,mission:'Autre mission',result:'8 tâches fictives',next:'Suite fictive'};
 assert.equal(latestPilotageBriefing([block(a,'AGENT-LATEST-V1 | ')],now),null);
 assert.equal(latestAgentReports([block(fixture),block(a,'AGENT-LATEST-V1 | ')],now)[0].result,a.result);
});
class El {
 constructor(tag){this.tagName=tag;this.children=[];this.isConnected=true;this.textContent='';this.className='';this.hidden=false;this.dataset={};}
 append(...nodes){this.children.push(...nodes)}
 setAttribute(){}
 querySelector(s){return s==='p'?this.children.find(c=>c.tagName==='p'):null}
 get text(){return [this.textContent,...this.children.map(c=>c.text)].join(' ')}
}
async function render(payload,speak=false){
 const d=new El('main');d.append(new El('p'));
 let clicked=0,spoken=[];
 const speechSynthesis={cancel(){},speak(u){spoken.push(u.text)}};
 const ctx={d,window:{speechSynthesis},speechSynthesis,SpeechSynthesisUtterance:class{constructor(text){this.text=text;}},document:{createElement:t=>new El(t),getElementById:id=>id==='jonaxi-projets-module'?{click(){clicked++}}:null},fetch:async()=>({ok:true,json:async()=>payload}),innerCard:()=>new El('div')};
 vm.createContext(ctx);vm.runInContext(resumeRowsView+'\n'+resumeLoadView,ctx);await vm.runInContext('loadResume('+speak+')',ctx);
 return {d,spoken,clicks:()=>clicked};
}
test('real entry loadResume projects dedicated counts before agents and includes valid vocal briefing',async()=>{
 const {d,spoken,clicks}=await render({items:[],agents:[],pilotage:{...fixture,stale:false}},true);
 assert.match(d.text,/3 tâches réussies/);assert.match(d.text,/1 tâche en test/);assert.match(d.text,/2 tâches en cours/);
 assert.match(d.text,/0 tâches bloquées · 1 étape bloquée/);
 assert.ok(d.text.indexOf('Pilotage JONAXI')<d.text.indexOf('Comptes rendus par agent'));
 assert.equal(spoken.length,1);assert.match(spoken[0],/3 tâches réussies/);
 const button=d.children.flatMap(x=>x.children).find(x=>x.textContent==='Détails dans Projets');button.onclick();assert.equal(clicks(),1);
});
test('missing snapshot does not invent counts; stale and partial snapshots clearly dated',async()=>{
 const missing=await render({items:[],agents:[],pilotage:null},true);
 assert.match(missing.d.text,/non disponible/);assert.doesNotMatch(missing.d.text,/0 tâches/);assert.equal(missing.spoken.length,0);
 const stale=await render({items:[],agents:[],pilotage:{...fixture,stale:true}},true);
 assert.match(stale.d.text,/Dernier relevé daté/);assert.match(stale.spoken[0],/Ancien relevé à actualiser.*3 tâches réussies/);
 const partial=await render({items:[],agents:[],pilotage:{...fixture,stale:false},partial:true},true);
 assert.match(partial.d.text,/Relevé incomplet, actualisation nécessaire/);assert.doesNotMatch(partial.d.text,/3 tâches réussies/);assert.equal(partial.spoken.length,0);
});

test('authenticated GET preserves pagination and theme/agent projection, rejects unauthenticated and POST',async()=>{
 const saved=globalThis.fetch;
 const reply=(body,status=200)=>({body,status});
 const env={AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:1})}}}}},NOTION_TOKEN:'fixture-token'};
 let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify(calls===1?{results:[block(fixture)],has_more:true,next_cursor:'fixture-page2'}:{results:[block({agent:'pilotage',run:'fixture',state:'done',at:fixture.at,mission:'Mission fictive',result:'Terminé',next:'Suite fictive'},'AGENT-LATEST-V1 | '),{type:'paragraph',paragraph:{rich_text:[{plain_text:'RESUME-2026-01-02-09-JONAXI | Synthèse fictive'}]}}],has_more:false}),{status:200})};
 try{
  const path='https://example.invalid/api/modules/resume';
  assert.equal((await resumeRoute(new Request(path),env,null,reply)).status,401);
  assert.equal((await resumeRoute(new Request(path,{method:'POST'}),env,'a'.repeat(64),reply)).status,405);
  assert.equal(calls,0);
  const x=await resumeRoute(new Request(path),env,'a'.repeat(64),reply);
  assert.equal(x.status,200);assert.equal(calls,2);assert.equal(x.body.pilotage.total,fixture.total);assert.equal(x.body.agents[0].agent,'pilotage');assert.equal(x.body.items.length,1);assert.equal(x.body.partial,false);
 }finally{globalThis.fetch=saved;}
});

test('route partial pagination must not expose counts even if first page contains valid snapshot',async()=>{
 const saved=globalThis.fetch;
 let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({results:calls===1?[block(fixture)]:[],has_more:true,next_cursor:'fixture-page'+calls}),{status:200})};
 try{
  const env={AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:1})}}}}},NOTION_TOKEN:'fixture-token'};
  const x=await resumeRoute(new Request('https://example.invalid/api/modules/resume'),env,'a'.repeat(64),(body,status=200)=>({body,status}));
  assert.equal(x.status,200);assert.equal(calls,10);assert.equal(x.body.partial,true);assert.equal(x.body.pilotage,null);
 }finally{globalThis.fetch=saved;}
});
