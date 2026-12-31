import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {latestPilotageBriefing,latestAgentReports,resumeRoute} from '../web-modules/resume.mjs';
import {resumeRowsView,resumeLoadView} from '../web-shell/views/resume.mjs';
const now=Date.parse('2026-01-02T10:00:00Z');
const fixture={at:'2026-01-02T09:30:00Z',scope:'JONAXI',total:8,verified:3,inTest:1,inProgress:2,blockedParents:0,blockedSteps:1,blockers:['Étape fictive à reprendre']};
const canonical={at:'2026-01-02T09:30:00Z',scope:'JONAXI',canonical:true,stale:false,total:8,verified:3,inTest:1,inProgress:2,closed:1,reviewParents:1,blockedSteps:1,stepCount:20,verifiedSteps:15,remainingSteps:5,routineRequestCount:2,routineStepCount:3,blockers:[]};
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
 constructor(tag){this.tagName=tag;this.children=[];this.isConnected=true;this.textContent='';this.className='';this.hidden=false;this.dataset={};this.value='';}
 append(...nodes){this.children.push(...nodes);if(this.tagName==='select'&&!this.value&&nodes[0])this.value=nodes[0].value;}
 replaceChildren(...nodes){this.children=[];this.value='';this.append(...nodes)}
 setAttribute(){}
 querySelector(s){return s==='p'?this.children.find(c=>c.tagName==='p'):null}
 get text(){return [this.textContent,...this.children.map(c=>c.text)].join(' ')}
}
async function render(payload,speak=false){
 const d=new El('main');d.append(new El('p'));
 let clicked=0,spoken=[];
 const voice={name:'Voix fictive',voiceURI:'local-fr',lang:'fr-FR',localService:true};
 const speechSynthesis={cancel(){},getVoices:()=>[voice],speak(u){spoken.push(u.text);assert.equal(u.voice,voice);assert.equal(u.lang,'fr-FR');}};
 const ctx={d,window:{localStorage:{getItem:()=>JSON.stringify({profile:'intimate',voiceURI:'local-fr'}),setItem(){}},speechSynthesis,SpeechSynthesisUtterance:class{constructor(text){this.text=text;}}},speechSynthesis,MutationObserver:class{observe(){}disconnect(){}},document:{body:new El('body'),createElement:t=>new El(t),getElementById:id=>id==='jonaxi-projets-module'?{click(){clicked++}}:null},fetch:async()=>({ok:true,json:async()=>payload}),innerCard:()=>new El('div')};
 vm.createContext(ctx);vm.runInContext(resumeRowsView+'\n'+resumeLoadView,ctx);await vm.runInContext('loadResume('+speak+')',ctx);
 return {d,spoken,clicks:()=>clicked};
}
test('real entry loadResume projects dedicated counts before agents and includes valid vocal briefing',async()=>{
 const {d,spoken,clicks}=await render({items:[],agents:[],pilotage:{...fixture,stale:false}},true);
 assert.match(d.text,/3 tâches réussies/);assert.match(d.text,/1 tâche en test/);assert.match(d.text,/2 tâches en cours/);
 assert.match(d.text,/0 tâches bloquées · 1 étape bloquée/);
 assert.ok(d.text.indexOf('Pilotage JONAXI')<d.text.indexOf('Comptes rendus par agent'));
 assert.equal(spoken.length,1);assert.match(spoken[0],/briefing intelligent n’est pas disponible/);assert.doesNotMatch(spoken[0],/3 tâches réussies/);
 const button=d.children.flatMap(x=>x.children).find(x=>x.textContent==='Détails dans Projets');button.onclick();assert.equal(clicks(),1);
});
test('missing snapshot does not invent counts; stale and partial snapshots clearly dated',async()=>{
 const missing=await render({items:[],agents:[],pilotage:null},true);
 assert.match(missing.d.text,/non disponible/);assert.doesNotMatch(missing.d.text,/0 tâches/);assert.match(missing.spoken[0],/briefing intelligent n’est pas disponible/);
 const stale=await render({items:[],agents:[],pilotage:{...fixture,stale:true}},true);
 assert.match(stale.d.text,/Dernier relevé daté/);assert.match(stale.spoken[0],/briefing intelligent n’est pas disponible/);assert.doesNotMatch(stale.spoken[0],/3 tâches réussies/);
 const partial=await render({items:[],agents:[],pilotage:{...fixture,stale:false},partial:true},true);
 assert.match(partial.d.text,/Relevé incomplet, actualisation nécessaire/);assert.doesNotMatch(partial.d.text,/3 tâches réussies/);assert.match(partial.spoken[0],/briefing intelligent n’est pas disponible/);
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
  const x=await resumeRoute(new Request(path),env,'a'.repeat(64),reply,{loadRegistry:async()=>canonical});
  assert.equal(x.status,200);assert.equal(calls,2);assert.deepEqual(x.body.pilotage,canonical);assert.equal(x.body.agents[0].agent,'pilotage');assert.equal(x.body.items.length,1);assert.equal(x.body.partial,false);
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

test('canonical briefing gives the same project counts as the dashboard and separates routines/closures',async()=>{
 const {pilotageBriefingProjection,projectRegistryProjection}=await import('../pilotage.mjs');
 const d=(id,status,steps)=>({id,status,steps,title:'PRIVATE-FIXTURE'});
 const leaf=(stepId,status)=>({stepId,status,detail:'PRIVATE-FIXTURE'});
 const data={partial:false,modules:[{requests:[d('a','Vérifiée',[leaf('A','Vérifié')]),d('b','Clôturée',[leaf('B','En pause')]),d('c','En cours',[leaf('C','Bloqué')])]}],
  projects:[{id:'p',category:'JONAXI',requests:[d('d','En test',[leaf('D','En test')])]},
   {id:'c2dd4d52-0b57-4d2a-9df5-baf3ef451d44',requests:[d('routine','En attente',[leaf('E','Vérifié')])]},
   {id:'private',category:'Maison',requests:[d('private','En cours',[leaf('F','Vérifié')])]}]};
 const registry=projectRegistryProjection(data),brief=pilotageBriefingProjection(data,now);
 assert.equal(brief.total,registry.requestCount);assert.equal(brief.stepCount,registry.stepCount);assert.equal(brief.verifiedSteps,registry.verifiedSteps);
 assert.equal(brief.remainingSteps,3);assert.equal(brief.verified,1);assert.equal(brief.closed,1);assert.equal(brief.inProgress,1);assert.equal(brief.inTest,1);assert.equal(brief.blockedSteps,1);
 assert.equal(brief.routineRequestCount,registry.routineRequestCount);assert.equal(brief.routineStepCount,registry.routineStepCount);
 assert.doesNotMatch(JSON.stringify(brief),/PRIVATE-FIXTURE/);
 assert.equal(pilotageBriefingProjection({...data,partial:true},now),null);
 assert.equal(pilotageBriefingProjection({...data,modules:[...data.modules,...data.modules]},now),null);
 const invalid=structuredClone(data);invalid.modules[0].requests[0].status='unverified';assert.equal(pilotageBriefingProjection(invalid,now),null);
});
test('canonical voice and compact display distinguish demand/step/routine numbers; never label closure as success',async()=>{
 const x=await render({items:[],agents:[],pilotage:canonical},true);
 assert.match(x.d.text,/8 demandes recensées/);assert.match(x.d.text,/20 étapes · 15 vérifiées · 5 restantes/);
 assert.match(x.d.text,/2 routines · 3 étapes hors total/);assert.match(x.d.text,/3 demandes vérifiées/);assert.match(x.d.text,/1 demande clôturée/);
 assert.match(x.spoken[0],/briefing intelligent n’est pas disponible/);assert.doesNotMatch(x.spoken[0],/8 demandes recensées|20 étapes|2 routines/);
 assert.doesNotMatch(x.d.text,/tâches réussies|undefined/);
});
test('unavailable canonical source does not promote a valid old V1 record, and a slow read cannot prevent the résumé',async()=>{
 const saved=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({results:[block(fixture),{type:'paragraph',paragraph:{rich_text:[{plain_text:'RESUME-2026-01-02-09-JONAXI | Synthèse fictive'}]}}],has_more:false}));
 const env={AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:1})}}}}},NOTION_TOKEN:'fixture-token'};
 const reply=(body,status=200)=>({body,status});
 try{const x=await resumeRoute(new Request('https://example.invalid/api/modules/resume'),env,'a'.repeat(64),reply,{loadRegistry:()=>new Promise(()=>{}),registryBudget:1});
  assert.equal(x.status,200);assert.equal(x.body.pilotage,null);assert.equal(x.body.items.length,1);
 }finally{globalThis.fetch=saved;}
});

test('dashboard and briefing reuse a completed plain-data cache without expanding the Site response',async()=>{
 const {pilotageRoute,readPilotageBriefing}=await import('../pilotage.mjs');
 const token='e'.repeat(64),digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');
 const env={PILOTAGE_READ_KEY_SHA256:digest};
 const data={partial:false,modules:[{title:'Module fixture',requests:[{id:'one',title:'Demande fixture',status:'Vérifiée',steps:[{stepId:'A',title:'Étape fixture',status:'Vérifié'}]}]}],
 projects:[{id:'c2dd4d52-0b57-4d2a-9df5-baf3ef451d44',title:'Routines fixture',requests:[]}]};
 let calls=0;const options={load:async()=>{calls++;return data},now:()=>now};
 const brief=await readPilotageBriefing(env,options);const site=await pilotageRoute(new Request('https://jonaxi-api.damiendethoor.workers.dev/api/pilotage/live',{headers:{Authorization:'Bearer '+token}}),env,options);
 assert.equal(calls,1);const json=await site.json();assert.equal(site.status,200);assert.equal(json.projectRegistry.requestCount,brief.total);
 assert.equal(json.projectRegistry.verifiedSteps,brief.verifiedSteps);assert.equal(json.briefing,undefined);assert.equal(json.projectRegistry.verified,undefined);
 assert.equal((await readPilotageBriefing(env,options)).total,brief.total);assert.equal(calls,1);assert.equal(await readPilotageBriefing({...env,JONAXI_TEST_MODE:'true'},options),null);assert.equal(calls,1);
});

test('owner briefing voice reads only current verified prose, not thematic or pilotage details',async()=>{
 const intelligent={schema:1,asOf:new Date().toISOString(),summary:'Un avis important fictif reste à examiner.',stamp:'relevé fictif',partial:false};
 const x=await render({items:[],agents:[],pilotage:canonical,intelligent},true);
 assert.equal(x.spoken.length,1);assert.equal(x.spoken[0],intelligent.summary);assert.match(x.d.text,/Un avis important fictif/);assert.doesNotMatch(x.spoken[0],/20 étapes/);
});
