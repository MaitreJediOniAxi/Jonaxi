import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {CouncilLog} from '../council-transport.mjs';
import {gemmaEngine} from './workers-ai-pilot.mjs';
import {receiveRexEvent,triggerURL} from './rex-event.mjs';
function state(){
 const db=new DatabaseSync(':memory:');
 return {storage:{sql:{exec(q,...args){if(q.startsWith('CREATE')){db.exec(q);return {toArray:()=>[]};}const stmt=db.prepare(q);return {toArray:()=>stmt.columns().length?stmt.all(...args):(stmt.run(...args),[])};}},transactionSync(fn){db.exec('BEGIN');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}}}};
}
const trigger = () => new Request(triggerURL,{method:'POST'});
test('publication persists before inference, invokes both distinct roles with allowlisted REX, then replays without calls',async()=>{
 const s=state(), roles=[];
 const log=new CouncilLog(s);
 const engine=gemmaEngine({async run(_model,input){
  const before=(await log.history(0).json()).events;
  const first=roles.length===0; roles.push(first?'axi':'oni');
  assert.equal(before[0].actor,'master');assert.equal(before.length,first?1:2);
  assert.match(input.messages[0].content,first?/Tu es axi/:/Tu es oni/);
  assert.match(input.messages[0].content,/même fiche Actions/);
  assert.match(input.messages[0].content,/essai local ne valide pas/);
  if(!first)assert.match(input.messages[1].content,/Même fiche/);
  return {response:first?'Même fiche. Le local ne valide pas iPhone.':'Deux règles retrouvées.'};
 }});
 const env={state:s,engine,authorizedFixture:true};
 const first=await (await receiveRexEvent(trigger(),env)).json();
 assert.equal(first.state,'recorded');assert.equal(first.trigger,'event');assert.equal(first.replayed,false);
 assert.deepEqual(first.sequence.map(x=>x.actor),['master','axi','oni']);
 const second=await (await receiveRexEvent(trigger(),{...env,engine:{generate(){assert.fail('replayed');}}})).json();
 assert.equal(second.replayed,true);assert.deepEqual(second.sequence,first.sequence);
 assert.deepEqual(roles,['axi','oni']);
 assert.deepEqual((await log.history(first.sequence[1].seq).json()).events.map(x=>x.actor),['oni']);
});
test('parallel delivery shares the two-call budget and does not create duplicates',async()=>{
 const s=state();let n=0,release,called;const wait=new Promise(r=>release=r),entered=new Promise(r=>called=r);
 const engine={async generate(){if(++n===1){called();await wait;}return {answer:'fictif',ms:1,input:1,output:1};}};
 const env={state:s,engine,authorizedFixture:true};
 const first=receiveRexEvent(trigger(),env);await entered;
 const replay=await(await receiveRexEvent(trigger(),env)).json();
 assert.equal(replay.state,'pending');assert.equal(replay.attempts,1);
 release();assert.equal((await(await first).json()).state,'recorded');assert.equal(n,2);
});
test('failed inference is stored once and stops the chain, including after replay',async()=>{
 const s=state();let n=0;const env={state:s,authorizedFixture:true,engine:gemmaEngine({async run(){n++;throw Error('quota');}})};
 for(let i=0;i<2;i++){const result=await(await receiveRexEvent(trigger(),env)).json();assert.equal(result.state,'stopped');assert.equal(result.sequence.length,1);}
 assert.equal(n,1);
});
test('unauthorized fixture, foreign room content, arbitrary input and read requests never call the provider',async()=>{
 const s=state(),engine={generate(){assert.fail('provider called');}};
 const env={state:s,engine,authorizedFixture:true};
 for(const [req,e] of [[trigger(),{...env,authorizedFixture:false}],[new Request(triggerURL),env],[new Request(triggerURL,{method:'POST',body:'private text'}),env],[new Request(triggerURL+'?anything=else',{method:'POST'}),env]]){
  assert.equal((await receiveRexEvent(req,e)).status,404);
 }
 new CouncilLog(s).append('master','other','unrelated fixture');
 assert.equal((await receiveRexEvent(trigger(),env)).status,409);
});
import publicWorker,{CouncilLedger as RexLedger} from './rex-ledger.mjs';
import {roleObject,roleBase} from './rex-role.mjs';
test('the fixed private fixture dispatches to two distinct service objects; no public trigger or extra inference',async()=>{
 const room={...state(),id:'synthetic-rex-event-20261216-v8'};
 const states=new Map(), delivered=[], calls=[], inputById=new Map();
 const ns={idFromName(x){return x;},get(id){return {async fetch(req){
  inputById.set(id,await req.clone().text());delivered.push(id); const s=states.get(id)??{...state(),id}; states.set(id,s);
  return new RexLedger(s,e).fetch(req);
 }};}};
 const e={AXI_P0_SYNTHETIC_TEST:'yes',P0_REX_EVENT_TEST:'isolated-one-shot-v1',
   P0_TEST_LEDGER:ns,AI:{async run(_model,data){assert.equal(_model,'@cf/google/gemma-4-26b-a4b-it');assert.equal(data.max_completion_tokens,88);assert.equal(data.temperature,0.2);assert.deepEqual(data.chat_template_kwargs,{enable_thinking:false});calls.push(data.messages);return {response:'1) Après retour ou actualisation, rouvre cette fiche Actions dans le même onglet.\n2) Un test local ne remplace pas la recette iPhone.'};}}};
 const make=(role,body='fictif')=>new Request(roleBase+role,{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body});
 const axId=roleObject(ns,'axi'),onId=roleObject(ns,'oni');
 assert.notEqual(axId,onId);
 assert.equal((await publicWorker.fetch(trigger(),e)).status,404);
 assert.equal((await publicWorker.fetch(make('axi'),e)).status,404);
 assert.equal((await new RexLedger(room,{...e,P0_REX_EVENT_TEST:'off'}).fetch(trigger())).status,404);
 assert.equal((await new RexLedger({...room,id:'foreign'},e).fetch(trigger())).status,404);
 assert.equal((await new RexLedger({...state(),id:axId},e).fetch(make('oni'))).status,404);
 assert.equal(calls.length,0);
 const accepted=await (await new RexLedger(room,e).fetch(trigger())).json();
 assert.equal(accepted.state,'recorded');
 assert.deepEqual(delivered,[axId,onId]);
 assert.equal(states.size,2);
 assert.match(calls[0][0].content,/Tu es axi/);assert.match(calls[0][0].content,/retour, actualisation/);assert.match(calls[1][0].content,/Tu es oni/);
 assert.match(calls[0][1].content,/quel onglet utiliser/);
 assert.match(calls[1][1].content,/deux règles REX/);assert.match(calls[1][1].content,/rouvre cette fiche Actions/);
 assert.deepEqual((await (await new RexLedger(room,e).fetch(trigger())).json()).sequence,accepted.sequence);
 assert.deepEqual(delivered,[axId,onId]);
 assert.equal((await new RexLedger(states.get(axId),e).fetch(make('axi'))).status,409);
 const replay=await (await new RexLedger(states.get(axId),e).fetch(make('axi',inputById.get(axId)))).json();
 assert.equal(replay.role,'axi');assert.equal(replay.service,axId);assert.equal(replay.review,'pending-human');assert.equal(replay.lexicalHint,'rex-same-card');
 assert.equal(calls.length,2);
});
test('a closed POST stream from the Worker binding is equivalent to no body',async()=>{
 const s=state();let n=0;
 const env={state:s,authorizedFixture:true,engine:{async generate(){n++;return {answer:'Fictif',ms:1,input:1,output:1};}}};
 const stream=()=>new Request(triggerURL,{method:'POST',duplex:'half',body:new ReadableStream({start(c){c.close();}})});
 const first=await (await receiveRexEvent(stream(),env)).json();
 assert.equal(first.state,'recorded');
 const replay=await (await receiveRexEvent(stream(),env)).json();
 assert.equal(replay.replayed,true);assert.deepEqual(replay.sequence,first.sequence);assert.equal(n,2);
});

test('provider empty output stops once and records only a safe diagnostic',async()=>{
 const ns={idFromName:s=>s};const s={...state(),id:roleObject(ns,'axi')};let n=0;
 const env={AI:{async run(){n++;return {choices:[{message:{content:''}}]};}},P0_TEST_LEDGER:ns,
  AXI_P0_SYNTHETIC_TEST:'yes',P0_REX_EVENT_TEST:'isolated-one-shot-v1'};
 const make=()=>new Request(roleBase+'axi',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:'Fictif'});
 const once=await new RexLedger(s,env).fetch(make());assert.equal(once.status,503);
 assert.deepEqual(await once.json(),{state:'stopped',reason:'empty-output'});
 const replay=await new RexLedger(s,env).fetch(make());assert.equal(replay.status,409);
 assert.deepEqual(await replay.json(),{state:'stopped',reason:'empty-output'});assert.equal(n,1);
});

test('a response missing return is collected as evidence, never as semantic approval',async()=>{
 const ns={idFromName:s=>s};const s={...state(),id:roleObject(ns,'oni')};let n=0;
 const env={AI:{async run(){n++;return {response:"1) Même fiche Actions après actualisation.\n2) Un essai local ne valide pas la recette iPhone."};}},P0_TEST_LEDGER:ns,
  AXI_P0_SYNTHETIC_TEST:'yes',P0_REX_EVENT_TEST:'isolated-one-shot-v1'};
 const make=()=>new Request(roleBase+'oni',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:'Fictif'});
 const once=await new RexLedger(s,env).fetch(make());assert.equal(once.status,200);
 const result=await once.json();assert.equal(result.lexicalHint,'rex-back');assert.equal(result.review,'pending-human');
 const twice=await new RexLedger(s,env).fetch(make());assert.deepEqual(await twice.json(),result);assert.equal(n,1);
});

test('lexical warnings and incomplete synthetic outputs are evidence only, not validation',async()=>{
 const ns={idFromName:s=>s};
 const make=()=>new Request(roleBase+'axi',{method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:'Fictif'});
 const cases=[
  ['1) Après retour ou actualisation, ne pas reprendre la même fiche Actions dans le même onglet.\n2) Un essai local ne valide pas la recette iPhone.','rex-same-card'],
  ['1) Même fiche Actions après retour et actualisation.\n2) Un essai local ne valide pas la recette iPhone.','rex-tab'],
  ['1) Même fiche Actions après retour et actualisation dans le même onglet.\n2) Un essai local valide la recette iPhone.','rex-iphone'],
  ['Message incomplet et non destiné au journal.','rex-format'],
 ];
 for(const [response,reason] of cases){
  const s={...state(),id:roleObject(ns,'axi')};
  const env={AI:{async run(){return {response};}},P0_TEST_LEDGER:ns,
   AXI_P0_SYNTHETIC_TEST:'yes',P0_REX_EVENT_TEST:'isolated-one-shot-v1'};
  const r=await new RexLedger(s,env).fetch(make());
  assert.equal(r.status,200);const out=await r.json();
  assert.equal(out.review,'pending-human');assert.equal(out.lexicalHint,reason);assert.equal(out.answer,response);
  const [proof]=s.storage.sql.exec('SELECT result FROM rex_role_one_shot').toArray();
  assert.equal(JSON.parse(proof.result).review,'pending-human');
 }
});
