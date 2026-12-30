import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
import {savePilotageHistory,readPilotageHistory,clearPilotageHistory} from '../pilotage-history.mjs';
import {pilotageRoute} from '../pilotage.mjs';
const now=Date.now(),key='a'.repeat(64),plan={at:new Date(now-1000).toISOString(),complete:true,projects:[{title:'Fixture',requests:[{title:'Fixture',status:'En cours',priority:'P1',agent:'Axicron',steps:[]}]}]};
function db(){let row=null;return {prepare(sql){return {bind(...args){return {async run(){let changes=0;if(sql.startsWith('INSERT')){
 if(sql.includes('CASE WHEN')){const [owner_scope,at,read_started_at,plan]=args;if(!row||row.owner_scope!==owner_scope||row.revoked_at<read_started_at&&row.at<=at){const revoked_at=row?.owner_scope===owner_scope?row.revoked_at:0;row={owner_scope,at,read_started_at,revoked_at,plan};changes=1}}
 else{const [owner_scope,at,revoked_at]=args;if(!row||row.owner_scope===owner_scope&&row.revoked_at<=revoked_at&&row.read_started_at<=revoked_at){row={owner_scope,at,read_started_at:0,revoked_at,plan:''};changes=1}}
 }return {meta:{changes}};},async first(){const [scope,min,max]=args;return row?.owner_scope===scope&&row.at>=min&&row.at<=max?{at:row.at,plan:row.plan}:null;}}}}}}}

const env=()=>({NOTION_TOKEN:'fixture-token',PILOTAGE_READ_KEY_SHA256:key,AUTH_DB:db()});
test('cold owner history is exact, scoped, expires, rejects raw details, and clears',async()=>{
 const e=env();assert.equal(await readPilotageHistory(e,now),null);assert.equal(await savePilotageHistory(e,plan,now,now-2000),true);assert.deepEqual(await readPilotageHistory(e,now),plan);
 assert.equal(await readPilotageHistory({...e,PILOTAGE_READ_KEY_SHA256:'b'.repeat(64)},now),null);assert.equal(await readPilotageHistory({...e,NOTION_TOKEN:''},now),null);
 assert.equal(await readPilotageHistory(e,now+86400001),null);assert.equal(await savePilotageHistory(e,{...plan,raw:'PRIVATE'},now,now-2000),false);
 await clearPilotageHistory(e,now);assert.equal(await readPilotageHistory(e,now),null);await savePilotageHistory(e,plan,now,now-2000);assert.equal(await readPilotageHistory(e,now),null,'older completion cannot reseed after auth denial');
});
test('authorized success seeds snapshot, cold transient error returns 503 historical plan, upstream auth refusal purges',async()=>{
 const bearer='c'.repeat(64),e={...env(),PILOTAGE_READ_KEY_SHA256:createHash('sha256').update(bearer).digest('hex')};let time=now;
 const req=()=>new Request('https://jonaxi-api.damiendethoor.workers.dev/api/pilotage/live',{headers:{Authorization:'Bearer '+bearer,'X-Jonaxi-Workplan':'1'}});
 const good=await pilotageRoute(req(),e,{now:()=>time,load:async()=>({projects:[],modules:[],partial:false})});assert.equal(good.status,200);const original=(await good.json()).workPlan;assert.ok(original.complete);
 time+=21000;const stale=await pilotageRoute(req(),e,{now:()=>time,load:async()=>{throw Error('Notion HTTP 429')}});assert.equal(stale.status,503);const out=await stale.json();assert.equal(out.synchronized,false);assert.deepEqual(out.historicalWorkPlan,original);assert.equal(out.tasks,undefined);
 const denied=await pilotageRoute(req(),e,{now:()=>time,load:async()=>{throw Error('Notion HTTP 403')}});assert.equal(denied.status,404);assert.equal(await readPilotageHistory(e,time),null);
 const noHistory=await pilotageRoute(req(),e,{now:()=>time,load:async()=>{throw Error('Notion HTTP 429')}});assert.equal((await noHistory.json()).historicalWorkPlan,undefined);
});
test('missing migration or DB fails safely without blocking live read path',async()=>{
 const e={...env(),AUTH_DB:{prepare(){throw Error('fixture missing migration')}}};
 assert.equal(await savePilotageHistory(e,plan,now,now-2000),false);assert.equal(await readPilotageHistory(e,now),null);
});

test('schema initialized only on exact missing table during authorized save or opt-in auth tombstone',async()=>{
 function lazy(){let created=false,ddl=0,writes=0;return {stats:()=>({created,ddl,writes}),prepare(sql){if(sql.startsWith('CREATE TABLE'))return{async run(){ddl++;created=true}};return{bind(){return{async run(){if(!created)throw Error('D1_ERROR: no such table: jonaxi_pilotage_snapshot: SQLITE_ERROR');writes++;},async first(){if(!created)throw Error('D1_ERROR: no such table: jonaxi_pilotage_snapshot');return null;}}}}}}}
 let d=lazy(),e={...env(),AUTH_DB:d};assert.equal(await readPilotageHistory(e,now),null);assert.deepEqual(d.stats(),{created:false,ddl:0,writes:0});
 await clearPilotageHistory(e,now,false);assert.equal(d.stats().ddl,0);
 assert.equal(await savePilotageHistory(e,plan,now,now-2000),true);assert.deepEqual(d.stats(),{created:true,ddl:1,writes:1});
 await savePilotageHistory(e,plan,now,now-2000);assert.equal(d.stats().ddl,1);
 d=lazy();e={...env(),AUTH_DB:d};await clearPilotageHistory(e,now,true);assert.deepEqual(d.stats(),{created:true,ddl:1,writes:1});
});

test('cross-isolate old read started before auth tombstone but completed later cannot seed history; newer start can recover',async()=>{
 const e=env();await clearPilotageHistory(e,now,true);
 const late={...plan,at:new Date(now+1000).toISOString()};
 assert.equal(await savePilotageHistory(e,late,now+1000,now-3000),'fenced');assert.equal(await readPilotageHistory(e,now+1000),null);
 assert.equal(await savePilotageHistory(e,late,now+1000,now+1),true);
 await clearPilotageHistory(e,now,true);assert.deepEqual(await readPilotageHistory(e,now+1000),late);
});
test('new complete projection safe fallback accepts exact taxonomy, not eligibility or arbitrary reason',async()=>{
 const e=env(),fresh={...plan,projects:[{title:'Fixture',scope:'JONAXI',requests:[{title:'Fixture',status:'À vérifier',displayStatus:'En attente',waitReason:'Vérification à qualifier',workEligible:false,priority:'P1',agent:'Axicron',steps:[{title:'Contrôle',status:'À vérifier',displayStatus:'À contrôler',workEligible:false,agent:'Axicron'}]}]}]};
 assert.equal(await savePilotageHistory(e,fresh,now,now-2000),true);
 assert.deepEqual(await readPilotageHistory(e,now),fresh);
 const bad=structuredClone(fresh);bad.projects[0].requests[0].workEligible=true;assert.equal(await savePilotageHistory(e,bad,now,now-2000),false);
 const leak=structuredClone(fresh);leak.projects[0].requests[0].waitReason='texte libre';assert.equal(await savePilotageHistory(e,leak,now,now-2000),false);
});
test('live readiness can be saved but never becomes true on historical fallback',async()=>{
 const e=env(),fresh={...plan,readyFile:{confirmed:true,at:plan.at},projects:[{title:'Fixture',scope:'JONAXI',requests:[{title:'Fixture',status:'En cours',displayStatus:'En cours',workEligible:false,priority:'P1',agent:'Axicron',steps:[{title:'Contrôle',status:'À vérifier',displayStatus:'À contrôler',workEligible:true,agent:'Axicron'}]}]}]};
 assert.equal(await savePilotageHistory(e,fresh,now,now-2000),true);
 const stale=await readPilotageHistory(e,now);assert.deepEqual(stale.readyFile,{confirmed:false,at:null});
 assert.equal(stale.projects[0].requests[0].steps[0].workEligible,false);assert.equal(fresh.projects[0].requests[0].steps[0].workEligible,true);
});
