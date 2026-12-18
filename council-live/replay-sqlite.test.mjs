import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {LiveCouncilService,productionGateway,origin,path} from './service.mjs';
test('exact SQLite journal: resuming one dropped launch creates one pair only', async()=>{
 const db=new DatabaseSync(':memory:');
 try{
  const storage={sql:{exec(q,...args){const p=db.prepare(q);const rows=/^SELECT\b/i.test(q)?p.all(...args):(p.run(...args),[]);return {toArray:()=>rows};}},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
  const calls=[],pending=[];let store, drops=2;
  const rooms={idFromName:()=> 'synthetic-only',get:()=>({async fetch(r){if(r.url.endsWith('/run')&&drops>0){drops--;throw Error('delivery not made');}return store.fetch(r);}})};
  store=new LiveCouncilService({id:'synthetic-only',storage},{COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_LIVE_ROOMS:rooms,COUNCIL_ENGINE:{async generate({role}){calls.push(role);return role==='axi'?'Axi fictif':'Oni fictif';}}});
  const gateway=productionGateway({enabled:true,rooms,ownerSession:async()=>true,waitUntil:p=>pending.push(p)});
  const id='a'.repeat(32);
  const post=()=>gateway(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id,text:'Scénario fictif'})}));
  const read=(after=0)=>gateway(new Request(origin+path+'?after='+after)).then(r=>r.json());
  assert.equal((await post()).status,202);
  await Promise.all(pending);assert.deepEqual(calls,[]);assert.equal((await read()).items.length,1);
  assert.deepEqual((await Promise.all([post(),post()])).map(r=>r.status),[200,200]);
  await Promise.all(pending);
  assert.deepEqual(calls,['axi','oni']);
  assert.deepEqual((await read()).items.map(x=>x.role),['maitre','axi','oni']);assert.deepEqual((await read(3)).items,[]);
  assert.equal((await post()).status,200);await Promise.all(pending);assert.deepEqual(calls,['axi','oni']);
 }finally{db.close();}
});
