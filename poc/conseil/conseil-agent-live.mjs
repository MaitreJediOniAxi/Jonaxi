import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CouncilLedger,makeCouncilEndpoint} from './council-transport.mjs';
const dir=mkdtempSync(join(tmpdir(),'jonaxi-p0-')), file=join(dir,'events.sqlite');
let db, ledger;
function reopen(){
 db?.close();db=new DatabaseSync(file);db.exec('PRAGMA synchronous=FULL');
 const storage={sql:{exec(sql,...args){
  if(sql.startsWith('CREATE ')){db.exec(sql);return {toArray:()=>[]};}
  const s=db.prepare(sql);return {toArray:()=>s.all(...args)};
 }},transactionSync(cb){db.exec('BEGIN IMMEDIATE');try{const x=cb();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}};
 ledger=new CouncilLedger({storage});
}
reopen();
const origin='https://test.invalid';

const endpoint=makeCouncilEndpoint({origin,councilId:'synthetic',authenticate:async req=>{
 const actor=req.headers.get('x-fixture');return actor==='master'||actor==='oni'?{actor}:null;
},authorize:p=>!!p,ledgerFor:()=>({fetch:(a,b)=>ledger.fetch(new Request(a,b))}),pollMs:25,streamMs:800});
const req=(actor,body,id,opts={})=>endpoint(new Request(origin+'/api/p0/council'+(opts.query??''),{method:body===undefined?'GET':'POST',headers:{'x-fixture':actor,...(body===undefined?{}:{'content-type':'application/json',origin:opts.origin??origin}),...opts.headers},body:body===undefined?undefined:JSON.stringify({body,clientId:id,actor:'not-a-trusted-identity'})}));
const stream=async(actor,opts)=>{const res=await req(actor,undefined,undefined,opts);assert.equal(res.status,200);return res.body.getReader();};
const see=async rd=>{const decoder=new TextDecoder();while(true){const k=await rd.read();if(k.done)return null;const p=decoder.decode(k.value).split('\n').find(l=>l.startsWith('data: '));if(p)return JSON.parse(p.slice(6));}};
import {connect} from './app-server-test.mjs';
import {randomUUID} from 'node:crypto';

const id = randomUUID();
const memory = 'Tu es un agent TEST fictif. Rôle: veilleur. Décision: piste azur. REX: vérifier le vent. Aucun outil. Réponds uniquement au format référence | rôle | décision | REX, sans les libellés.';
const question = 'Référence '+id+'. Rappelle ton rôle, la décision et le REX.';
let agent;
try {
  agent = await connect(dir);
  const thread = await agent.start(memory);
  console.log('TEST thread',thread,'message',id);
  const inbox = await stream('oni');
  assert.equal((await req('master',question,id)).status,201);
  const event = await see(inbox);
  await inbox.cancel();
  assert.equal(event.actor,'master');
  assert.equal(event.client_id,id);
  assert.equal(event.body,question);
  console.log('P0 SSE master',event.seq);
  let result;
  try {
    result = await agent.answer(thread,event.body);
  } catch (error) {
    await agent.close();
    reopen();
    assert.equal((await req('master',question,id)).status,200);
    const retry = await stream('oni');
    assert.deepEqual(await see(retry),event);
    assert.equal(await see(retry),null);
    console.log('P0 restart: retry 200, SSE [1], no reply');
    agent = await connect(dir);
    const saved = await agent.resume(thread);
    assert.equal(saved.id,thread);
    console.log('thread/resume same id, turns',saved.turns.length);
    throw error;
  }
  const {answer,turnId} = result;
  assert.ok(answer.trim().toLowerCase() === id+' | veilleur | piste azur | vérifier le vent','memory mismatch');
  const replyId = 'reply-'+event.client_id;
  assert.equal((await req('oni',answer,replyId)).status,201);
  const reader = await stream('master',{query:'?after=1'});
  const response = await see(reader);
  await reader.cancel();
  assert.equal(response.actor,'oni');
  assert.equal(response.body,answer);
  console.log('P0 SSE oni',response.seq,answer);
  await agent.close();
  reopen();
  agent = await connect(dir);
  const resumed = await agent.resume(thread);
  assert.equal(resumed.id,thread);
  assert.equal(resumed.turns.length,1);
  assert.equal(resumed.turns[0].id,turnId);
  assert.ok(resumed.turns[0].items.some(i=>i.type==='agentMessage' && i.text===answer));
  assert.equal((await req('master',question,id)).status,200);
  assert.equal((await req('oni',answer,replyId)).status,200);
  assert.equal((await req('oni','conflit',replyId)).status,409);
  const replay = await stream('master',{headers:{'Last-Event-ID':'1'}});
  assert.deepEqual(await see(replay),response);
  assert.equal(await see(replay),null);
  console.log('PASS resume same thread, 1 turn, retries 200/200 conflict 409, SSE after 1 = [2]');
} finally {
  await agent?.close();
  db.close();
  rmSync(dir,{recursive:true,force:true});
}
