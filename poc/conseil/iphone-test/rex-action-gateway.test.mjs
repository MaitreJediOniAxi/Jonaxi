import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRexActionRoute,routePath} from './rex-action-gateway.mjs';
const origin='https://jonaxi-test.damiendethoor.workers.dev';
const get=(after=0,url=origin)=>new Request(url+routePath+'?after='+after);
const post=(header=origin,body)=>new Request(origin+routePath,{method:'POST',headers:{Origin:header},body});
const e=(seq,actor,id,t)=>({seq,actor,client_id:id,body:'Fictif',created_at:t});
const valid=[e(1,'master','rex-event-fixture-20261216',100),e(3,'axi','workers-ai-pilot-axi',1355),e(6,'oni','workers-ai-pilot-oni',2265)];
test('authenticated publication returns before replies; same fixture and cursor show assigned roles and timings',async()=>{
 let jobs=[],paths=[],done;const gate=new Promise(r=>done=r);
 const f=makeRexActionRoute({enabled:true,authorize:()=>true,waitUntil:p=>jobs.push(p),
  ledgerFor:id=>{assert.equal(id,'synthetic-rex-event-20261216-v1');return {fetch:r=>{paths.push(r.url);
    return r.method==='POST'?gate:Response.json({events:valid});
  }}}
 });
 const x=await f(post());assert.equal(x.status,202);assert.equal(jobs.length,1);assert.match(paths[0],/rex-event-test$/);
 done(Response.json({}));await jobs[0];
 const all=await(await f(get())).json();assert.deepEqual(all.items.map(r=>r.afterPublicationMs),[0,1255,2165]);
 const resume=await(await f(get(3))).json();assert.deepEqual(resume.items.map(x=>[x.role,x.sequence]),[['oni',6]]);
});
test('OFF, no grant, PROD, wrong origin, free text and scope loss cannot submit',async()=>{
 for(const [req,enabled,checks] of [[post(),false,[true]],[post(),true,[false]],[get(0,'https://jonaxi-api.damiendethoor.workers.dev'),true,[true]],[post('https://example.org'),true,[true]],[post(origin,'text'),true,[true]],[post(),true,[true,false]]]){
  const f=makeRexActionRoute({enabled,authorize:()=>checks.shift(),ledgerFor:()=>({fetch:()=>assert.fail('provider')}),waitUntil:()=>assert.fail('enqueued')});
  assert.equal((await f(req)).status,404);
 }
});
test('invalid transcript and expired entitlement after read never leak output',async()=>{
 for(const [events,validGrant] of [[[{...valid[0],actor:'oni'}],true],[valid,false]]){
  let n=0;const f=makeRexActionRoute({enabled:true,authorize:()=>++n===1||validGrant,
   ledgerFor:()=>({fetch:()=>Response.json({events})})});
  const r=await f(get());assert.equal(r.status,404);assert.equal(await r.text(),'');
 }
});
import {DatabaseSync} from 'node:sqlite';
import {CouncilLedger} from '../cloud-test/rex-ledger.mjs';
test('Gateway to actual SQLite ledger and model adapter: two replies, also after a fresh route instance',async()=>{
 const db=new DatabaseSync(':memory:'),scope='synthetic-rex-event-20261216-v1';
 const storage={sql:{exec(q,...args){if(q.startsWith('CREATE')){db.exec(q);return {toArray:()=>[]};}const stmt=db.prepare(q);return {toArray:()=>stmt.columns().length?stmt.all(...args):(stmt.run(...args),[])};}},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}};
 const jobs=[];let calls=0;
 const env={AI:{async run(_model,input){calls++;
  assert.match(input.messages[0].content,/même fiche Actions/);
  assert.match(input.messages[0].content,/essai local ne valide pas/);
  return {response:'Reprendre la même fiche et distinguer essai local et iPhone.'};
 }},AXI_P0_SYNTHETIC_TEST:'yes',P0_REX_EVENT_TEST:'isolated-one-shot-v1',
 P0_TEST_LEDGER:{idFromName:s=>s}};
 const config={enabled:true,authorize:()=>true,waitUntil:p=>jobs.push(p),
  ledgerFor:id=>{assert.equal(id,scope);return {fetch:r=>new CouncilLedger({storage,id},env).fetch(r)};}};
 for(let i=0;i<2;i++){
  const route=makeRexActionRoute(config);
  assert.equal((await route(post())).status,202);await jobs[i];
  const q=await(await route(get())).json();assert.deepEqual(q.items.map(x=>x.role),['publication','axi','oni']);
  assert.equal(calls,2);const from=await(await route(get(q.items[1].sequence))).json();
  assert.deepEqual(from.items.map(x=>x.role),['oni']);
 }
 db.close();
});
