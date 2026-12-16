import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LiveCouncilJournal} from './journal.mjs';
const ms=Date.parse('2026-12-16T19:00:00Z');
const id=n=>n.toString(16).padStart(32,'0');
function memory(){
 const db=new DatabaseSync(':memory:');
 return {sql:{exec(q,...params){if(q.startsWith("CREATE ")){db.exec(q);return {toArray:()=>[]};} const t=db.prepare(q);const rows=t.columns().length?t.all(...params):(t.run(...params),[]);return {toArray:()=>rows};}},
 transactionSync(fn){db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r;}catch(e){db.exec('ROLLBACK');throw e;}}};
}
test('exact replay persists once, altered replay rejects',()=>{
 const s=memory(),j=new LiveCouncilJournal(s);
 assert.equal(j.reserve(id(1),'Fictif',ms).state,'reserved');
 assert.equal(j.reserve(id(1),'Fictif',ms).state,'replayed');
 assert.equal(j.reserve(id(1),'Deuxième',ms).state,'conflict');
 assert.equal(new LiveCouncilJournal(s).history().items.length,1);
});
test('distinct roles in fixed order; recover only Oni after Axi without duplication',()=>{
 const s=memory(),j=new LiveCouncilJournal(s);
 j.reserve(id(1),'Fictif',ms);
 assert.equal(j.appendReply(id(1),'oni','Oni',ms+1),false);
 assert.equal(j.appendReply(id(1),'axi','Axi',ms+1),true);
 assert.equal(j.appendReply(id(1),'axi','Axi',ms+2),false);
 assert.equal(j.appendReply(id(1),'oni','Oni',ms+3),true);
 assert.equal(j.appendReply(id(1),'oni','Oni',ms+4),false);
 assert.deepEqual(new LiveCouncilJournal(s).history(2).items.map(x=>x.role),['oni']);
 assert.deepEqual(j.reserve(id(1),'Fictif',ms),{state:'replayed',phase:'done'});
});
test('day quota counts failed jobs too, and rejects invalid text and cursor',()=>{
 const j=new LiveCouncilJournal(memory());
 assert.equal(j.reserve(id(99),'🙃'.repeat(301),ms).state,'invalid');
 for(let i=1;i<=8;i++){assert.equal(j.reserve(id(i),'Fictif',ms).state,'reserved');j.stop(id(i));}
 assert.equal(j.reserve(id(9),'Fictif',ms).state,'daily-limit');
 assert.equal(j.appendReply(id(1),'axi','Axi',ms+2),false);
 assert.equal(j.reserve(id(9),'Fictif',ms+86400000).state,'reserved');
 assert.equal(j.history(-1),null);
});

import {LiveCouncilService,productionGateway,origin,path} from './service.mjs';
test('integrated owner route: both mocked services receive correct input, replay makes no calls, no TEST crossover',async()=>{
 const s=memory(),pending=[],calls=[];
 const key='jonaxi-owner-council-live-v1';
 const rooms={idFromName:v=>v,get(k){assert.equal(k,key);return {fetch:r=>new LiveCouncilService({storage:s,id:key,waitUntil:x=>pending.push(x)},env).fetch(r)};}};
 const env={COUNCIL_LIVE_ROOMS:rooms,COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',
  COUNCIL_ENGINE:{async generate(x){calls.push(x);return x.role==='axi'?'Avis Axi fictif':'Avis Oni fictif';}}};
 const g=productionGateway({enabled:true,rooms,ownerSession:async()=>true,waitUntil:x=>pending.push(x)});
 const send=()=>new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id:id(21),text:'Message fictif'})});
 env.COUNCIL_FREE_PLAN_VERIFIED='false';
 assert.equal((await g(send())).status,404);assert.equal(calls.length,0);
 env.COUNCIL_FREE_PLAN_VERIFIED='true';
 assert.equal((await g(send())).status,202);
 await Promise.all(pending);
 assert.deepEqual(calls,[{role:'axi',input:'Message fictif'},{role:'oni',input:'Message fictif',prior:'Avis Axi fictif'}]);
 assert.equal((await g(send())).status,200);assert.equal(calls.length,2);
 const resumed=await(await g(new Request(origin+path+'?after=2'))).json();
 assert.deepEqual(resumed.items.map(x=>x.role),['oni']);
 env.JONAXI_TEST_MODE='true';
 assert.equal((await g(send())).status,404);
});

test('a concurrent or delayed background request can never re-run a claimed turn',()=>{
 const j=new LiveCouncilJournal(memory());
 j.reserve(id(7),'Fictif',ms);
 assert.deepEqual({...j.claim(id(7),ms+1)},{created:ms,body:'Fictif'});
 assert.equal(j.claim(id(7),ms+2),null);
 j.reserve(id(8),'Fictif',ms);
 assert.equal(j.claim(id(8),ms+15000),null);
 assert.equal(j.reserve(id(8),'Fictif',ms+15001).phase,'stopped');
});
