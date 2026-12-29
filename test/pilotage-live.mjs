import test from 'node:test';
import assert from 'node:assert/strict';
import {projectRecords,requestRegister} from '../projects.js';
import {pilotageProjection,pilotageRoute} from '../pilotage.mjs';
import {createHash} from 'node:crypto';
const origin='https://jonaxi-api.damiendethoor.workers.dev',route=origin+'/api/pilotage/live';
const now=Date.now();
const at=i=>new Date(now-60000+i).toISOString();
const req='conseil-realtime-p0-jalon6',owner='Axicron',proof='https://github.com/MaitreJediOniAxi/Jonaxi/pull/62';
const block=(type,prefix,x,i)=>({type,created_time:at(i),[type]:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
const open=block('code','PROJECT-REQUEST-V1',{id:req,title:'PRIVÉ-FIXTURE',module:'conseil',status:'En cours',owner,sources:[{channel:'Axicron',ref:'FIXTURE'}]},0);
const e=(type,stepId,status,i,extra={})=>block(type,'PROJECT-REQUEST-STEP-V1',{requestId:req,stepId,title:'PRIVÉ-FIXTURE',detail:'NE PAS TRANSMETTRE',status,owner,proof,ref:'AXI-FIXTURE',...extra},i);
const rows=[open,e('paragraph','AGENTS','En cours',1,{activity:{state:'active',owner,label:'PRIVÉ-FIXTURE',until:new Date(now+60000).toISOString()}}),e('code','AGENTS','En attente',2),e('code','RECONCILIATION-RESIDUS','Terminé',3),e('code','IMPORT-REX-SELECTIF','Vérifié',4),e('code','INDEX-RECHERCHE-ARCHIVE','Vérifié',5),e('code','AGENTS','Vérifié',6,{stage:'test'}),e('code','P3-ARCHITECTURE-AGENTS','Vérifié',7)];
const projects=projectRecords(rows,false),modules=requestRegister(rows,projects,false);
const source={projects,modules,partial:false};
test('code blocks and latest waiting states are honored; test records never overwrite production',()=>{
 const d=modules.find(m=>m.id==='conseil').requests[0];
 assert.equal(d.steps.find(s=>s.stepId==='AGENTS').status,'En attente');
 assert.equal(d.steps.find(s=>s.stepId==='AGENTS').activity,null);
 assert.equal(d.steps.find(s=>s.stepId==='RECONCILIATION-RESIDUS').status,'Vérifié');
 assert.equal(d.steps.find(s=>s.stepId==='IMPORT-REX-SELECTIF').status,'Vérifié');
});
test('projection has exactly 19 groups and only fixed generic labels, verified source and no raw text',()=>{
 const p=pilotageProjection(source,now);
 assert.equal(p.tasks.length,19);
 assert.equal(new Set(p.tasks.map(t=>t.id)).size,19);
 assert.equal(p.tasks.find(t=>t.id==='P1-03').status,'done');
 assert.equal(p.tasks.find(t=>t.id==='P1-02').status,'wait');
 assert.equal(p.tasks.find(t=>t.id==='P2-01').status,'done');
 assert.equal(p.tasks.find(t=>t.id==='P4-07').priority,'P2');
 assert.equal(p.activities.length,0);
 assert(!JSON.stringify(p).includes('PRIVÉ-FIXTURE'));assert(!JSON.stringify(p).includes('NE PAS TRANSMETTRE'));assert(!JSON.stringify(p).includes(proof));
 assert.throws(()=>pilotageProjection({...source,partial:true},now));
});
test('active only while an actual owned unexpired signal exists',()=>{
 const ms=requestRegister([open,e('code','AGENTS','En cours',1,{activity:{state:'active',owner,label:'fixture',until:new Date(now+10000).toISOString()}})],[],false);
 const p=pilotageProjection({projects:[],modules:ms},now);assert.equal(p.tasks.find(t=>t.id==='P1-02').status,'open');assert.equal(p.tasks.find(t=>t.id==='P1-02').until,new Date(now+10000).toISOString());assert.equal(p.pendingDetails.find(t=>t.id==='P1-02').pending[0].until,new Date(now+10000).toISOString());
 const future=pilotageProjection({projects:[],modules:ms},now+11000);assert.equal(future.tasks.find(t=>t.id==='P1-02').status,'wait');assert.equal(future.tasks.find(t=>t.id==='P1-02').until,undefined);assert.equal(future.pendingDetails.find(t=>t.id==='P1-02').pending[0].until,undefined);
});
test('only scoped bearer GET can reach source; failure never emits partial status; short cache',async()=>{
 const token='a'.repeat(64),other='b'.repeat(64),hash=t=>createHash('sha256').update(t).digest('hex');
 const env={PILOTAGE_READ_KEY_SHA256:hash(token)};
 let calls=0;const load=async()=>{calls++;return source;};
 for(const r of [new Request(route),new Request(route,{headers:{Authorization:'Bearer '+other}}),new Request(route+'?anything=1',{headers:{Authorization:'Bearer '+token}}),new Request(route,{method:'POST',headers:{Authorization:'Bearer '+token}}),new Request(route,{headers:{Cookie:'fixture',Authorization:'Bearer '+token}})])
  assert.equal((await pilotageRoute(r,env,{load,now:()=>now})).status,404);
 assert.equal((await pilotageRoute(new Request(route,{headers:{Authorization:'Bearer '+token}}),{...env,JONAXI_TEST_MODE:'true'},{load,now:()=>now})).status,404);
 assert.equal(calls,0);
 const req=()=>new Request(route,{headers:{Authorization:'Bearer '+token}});
 assert.equal((await pilotageRoute(req(),env,{load,now:()=>now})).status,200);
 assert.equal((await pilotageRoute(req(),env,{load,now:()=>now+1000})).status,200);assert.equal(calls,1);
 const failure=await pilotageRoute(req(),env,{load:async()=>({...source,partial:true}),now:()=>now+21000});
 assert.equal(failure.status,503);assert.deepEqual(await failure.json(),{error:'lecture-incomplete',synchronized:false});
});

test('legacy Conseil Jedi and Dot source identities remain linked to the exact operational requests',()=>{
 const oldCouncil=block('code','PROJECT-REQUEST-V1',{id:req,title:'Conseil fixture',module:'architecture',status:'En cours',owner,sources:[{channel:'Conseil Jedi',ref:'AXI-P0-JALON6-FIXTURE'}]},0);
 const oldDot=block('paragraph','PROJECT-REQUEST-V1',{id:'hermes-vps-recette-jonaxi',title:'Étude fixture',module:'architecture',status:'À évaluer',owner,sources:[{channel:'Dot',ref:'Sentinel_fixture'}]},0);
 const ms=requestRegister([oldCouncil,oldDot,e('code','RECONCILIATION-RESIDUS','Vérifié',1),e('code','IMPORT-REX-SELECTIF','Vérifié',2),e('code','INDEX-RECHERCHE-ARCHIVE','Vérifié',3),e('code','P3-ARCHITECTURE-AGENTS','Vérifié',4)],[],false);
 const p=pilotageProjection({projects:[],modules:ms},now);
 for(const id of ['P1-03','P2-01','P2-02','P3-01'])assert.equal(p.tasks.find(t=>t.id===id).status,'done',id);
 const d=ms.find(m=>m.id==='architecture').requests;
 assert(d.some(x=>x.id===req&&x.sources[0].channel==='Conseil Jedi'));
 assert(d.some(x=>x.id==='hermes-vps-recette-jonaxi'&&x.sources[0].channel==='Dot'));
});

test('recent recorded proof history derives only bounded real timestamps and no private proof text or estimate',()=>{
 const p=pilotageProjection(source,now);assert.equal(p.remainingEstimate,null);assert.deepEqual(p.recentProofs.map(x=>x.id),['P3-01','P2-02','P2-01','P1-03']);assert(p.recentProofs.every(x=>Number.isFinite(Date.parse(x.recordedAt))&&Date.parse(x.recordedAt)<=now));assert(p.recentProofs.every(x=>Object.keys(x).sort().join(',')==='id,recordedAt'));assert(!JSON.stringify(p.recentProofs).includes('PRIVÉ-FIXTURE'));
});

test('operational reconciliation keeps verified proof while a separate independent review waits; explicit blocker remains visible',()=>{
 const id='synchro-oni-pilotage',request=block('code','PROJECT-REQUEST-V1',{id,title:'Rapprochement',module:'architecture',status:'En cours',owner:'Axicron',sources:[{channel:'Axicron',ref:'FIXTURE-ECART'}]},0);
 const st=(stepId,owner,status,i,extra={})=>block('code','PROJECT-REQUEST-STEP-V1',{requestId:id,stepId,title:stepId,status,owner,proof,ref:'FIXTURE-ECART-'+i,detail:'preuve '+owner,...extra},i);
 const base=[request,st('ETAT','Onicron','Vérifié',1),st('ECART','Axicron','Vérifié',2),st('ECART','Onicron','À vérifier',3)];
 const resolve=records=>{const modules=requestRegister(records,[],false),entry=modules.flatMap(m=>m.requests).find(d=>d.id===id).steps.find(s=>s.stepId==='ECART');return {entry,group:pilotageProjection({projects:[],modules,partial:false},now).tasks.find(t=>t.id==='P4-07')};};
 let x=resolve(base);assert.equal(x.entry.owner,'Axicron');assert.equal(x.entry.status,'Vérifié');assert.equal(x.entry.independentReview.status,'À vérifier');assert.match(x.entry.detail,/Contrôle indépendant Oni/);assert.equal(x.group.status,'done');
 x=resolve([...base,st('ECART','Onicron','Bloqué',4)]);assert.equal(x.entry.status,'Bloqué');assert.equal(x.group.status,'block');
 x=resolve([...base,st('ECART','Axicron','À vérifier',4)]);assert.equal(x.group.status,'wait');
 x=resolve([request,st('ETAT','Onicron','Vérifié',1),st('ECART','Onicron','À vérifier',3)]);assert.equal(x.group.status,'wait');
});

// The text-feedback fix must be covered by the same captures group, not a separate list.
test('P4-05 remains pending until all four exact return criteria have evidence',()=>{
 const id='captures-retours-actions', keys=['SELECTEUR','ACCES-DIRECT','RATTACHEMENT','RETOUR-TEXTE'];
 const proof='https://github.com/MaitreJediOniAxi/Jonaxi/pull/72';
 const data=(status,include=true)=>({projects:[],modules:[{id:'actions',requests:[{id,steps:keys.slice(0,include?4:3).map((stepId,i)=>({stepId,status:i===3?status:'Vérifié',proof,owner:'Axicron',at:at(i)}))}]}]});
 const group=d=>pilotageProjection(d,now).tasks.find(t=>t.id==='P4-05');
 assert.deepEqual([group(data('À vérifier')).status,group(data('À vérifier')).required,group(data('À vérifier')).verified],['wait',4,3]);
 assert.equal(group(data('Vérifié')).status,'done');
 assert.equal(group(data('Bloqué')).status,'block');
 assert.equal(group(data('Vérifié',false)).status,'block');
});

test('new technical milestones are exact and visible outside the 19 groups without revealing private text or stale activity',()=>{
 const ms=requestRegister([open,e('code','SOCLE-WEB-SERVICES-7','Vérifié',1),e('code','SOCLE-WEB-PAGES','À vérifier',2),e('code','SOCLE-WEB-VUES','En cours',3,{activity:{state:'active',owner,label:'PRIVÉ-FIXTURE',until:new Date(now+10000).toISOString()}}),e('code','UNKNOWN-SECRET','Vérifié',4)],[],false);
 const p=pilotageProjection({projects:[],modules:ms},now);assert.equal(p.tasks.length,19);assert.deepEqual(p.technicalMilestones.map(x=>[x.id,x.status]),[['SOCLE-WEB-PAGES','wait'],['SOCLE-WEB-VUES','open'],['SOCLE-WEB-SERVICES-7','done']]);assert.equal(p.activities.some(x=>x.text==='Sept vues isolées'),true);assert.equal(p.technicalMilestones.find(x=>x.id==='SOCLE-WEB-VUES').until,new Date(now+10000).toISOString());assert.equal(p.technicalMilestones.find(x=>x.id==='SOCLE-WEB-PAGES').until,undefined);assert.doesNotMatch(JSON.stringify(p),/PRIVÉ-FIXTURE|UNKNOWN-SECRET|NE PAS TRANSMETTRE/);const expired=pilotageProjection({projects:[],modules:ms},now+11000);assert.equal(expired.technicalMilestones.find(x=>x.id==='SOCLE-WEB-VUES').status,'wait');assert.equal(expired.technicalMilestones.find(x=>x.id==='SOCLE-WEB-VUES').until,undefined);assert.equal(expired.activities.length,0);assert.equal(expired.remainingEstimate,null);
});

test('pending details are exact remaining indices with safe states, not guessed tasks or raw project text',()=>{
 const p=pilotageProjection(source,now);const agent=p.pendingDetails.find(x=>x.id==='P1-02');assert.deepEqual(agent.pending,[{index:0,state:'waiting',agent:'Axi'}]);assert.equal(p.pendingDetails.some(x=>x.id==='P1-03'),false);assert.equal(p.pendingDetails.find(x=>x.id==='P4-05').pending.length,4);assert(p.pendingDetails.find(x=>x.id==='P4-05').pending.every(x=>x.state==='missing'));assert.doesNotMatch(JSON.stringify(p.pendingDetails),/PRIVÉ-FIXTURE|NE PAS TRANSMETTRE|github/);assert.equal(p.tasks.length,19);assert.equal(p.remainingEstimate,null);
});

test('Registry counts only normalized JONAXI demand leaves, routine catalog apart, exact current assignments and safe aggregate',()=>{
 const routineId='c2dd4d52-0b57-4d2a-9df5-baf3ef451d44',legacy='9745912a-6558-47ff-b8a2-ff7cb5f16161';
 const valid={owner:'Axicron',assignedAgent:'Orchicron',assignmentRef:'AXI-ATTRIBUTION-SPECIALITES-20261227-2340'};
 const step=(stepId,status,extra={})=>({stepId,status,title:'PRIVÉ-FIXTURE',detail:'NE PAS TRANSMETTRE',...extra});
 const d=(id,steps)=>({id,steps,title:'PRIVÉ-FIXTURE'});
 const data={partial:false,modules:[{id:'architecture',requests:[d('d1',[step('A','Vérifié'),step('B','À vérifier',valid),step('C','En pause',valid)])]}],projects:[
 {id:legacy,category:'JONAXI',steps:[step('LEGACY','À vérifier')],requests:[d('d2',[step('A','Bloqué',{...valid,assignmentRef:'invalid'}),step('B','En cours',{...valid,assignedAgent:'Technicron'})])]},
 {id:routineId,category:'Autre',steps:[step('ROUTINE-HIST','Vérifié')],requests:[d('routine',[step('A','Vérifié'),step('B','À vérifier')])]},
 {id:'private',category:'Maison et plans',requests:[d('private',[step('A','À vérifier',valid)])]}
 ]};
 const x=pilotageProjection(data,now).projectRegistry;
 assert.deepEqual([x.requestCount,x.stepCount,x.verifiedSteps,x.routineRequestCount,x.routineStepCount],[2,5,1,1,2]);
 assert.deepEqual(x.remainingStepStatuses,{review:1,blocked:1,paused:1,inProgress:1,other:0});
 assert.deepEqual(x.remainingByAgent.find(e=>e.agent==='Orchicron'),{agent:'Orchicron',remaining:2,paused:1});
 assert.deepEqual(x.remainingByAgent.find(e=>e.agent===null),{agent:null,remaining:1,paused:0});
 assert.equal(x.remainingByAgent.reduce((n,r)=>n+r.remaining,0),x.stepCount-x.verifiedSteps);
 assert(!JSON.stringify(x).includes('PRIVÉ-FIXTURE'));assert(!JSON.stringify(x).includes('NE PAS TRANSMETTRE'));
 assert.equal(pilotageProjection({...data,projects:data.projects.filter(p=>p.id!==routineId)},now).projectRegistry,null);
 const duplicated={...data,modules:[...data.modules,...data.modules]};assert.equal(pilotageProjection(duplicated,now).projectRegistry,null);
 const bad={...data,modules:[{id:'architecture',requests:[d('d1',[step('A','À vérifier'),step('A','Bloqué')])]}]};assert.equal(pilotageProjection(bad,now).projectRegistry,null);
});
