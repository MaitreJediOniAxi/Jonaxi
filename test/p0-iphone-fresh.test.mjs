import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import worker from '../worker.js';
import {clock,sha256,freshIphoneAction as testSendAction} from '../p0-inline-grants.js';
import {freshIphonePath as testSendPath,freshIphoneRoom as testSendRoom} from '../p0-send-test.js';
function d1(){
 const db=new DatabaseSync(':memory:');
 return {db,prepare:s=>({bind:(...p)=>({first:()=>db.prepare(s).get(...p)})})};
}
// Wire fixture for the two private CouncilLedger calls used by this test.
class CouncilLedger {
 constructor({storage}){this.storage=storage; storage.sql.exec("CREATE TABLE IF NOT EXISTS events(seq INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT, client_id TEXT, body TEXT, UNIQUE(actor,client_id))");}
 async fetch(request){
  const u=new URL(request.url), sql=this.storage.sql;
  if(u.pathname==='/history')return Response.json({events:sql.exec('SELECT * FROM events WHERE seq>? ORDER BY seq',Number(u.searchParams.get('after'))).toArray()});
  const v=await request.json();
  return this.storage.transactionSync(()=>{
   const row=sql.exec('SELECT * FROM events WHERE actor=? AND client_id=?',v.actor,v.clientId).toArray()[0];
   if(row)return row.body===v.body?Response.json({event:row,replayed:true}):Response.json({}, {status:409});
   const event=sql.exec('INSERT INTO events(actor,client_id,body) VALUES(?,?,?) RETURNING *',v.actor,v.clientId,v.body).toArray()[0];
   return Response.json({event,replayed:false},{status:201});
  });
 }
}
const root=mkdtempSync(join(tmpdir(),'jonaxi-send-test-'));
function room(path){
 let db, instance;
 const open=()=>{db=new DatabaseSync(path); instance=new CouncilLedger({storage:{
  sql:{exec(q,...args){if(q.startsWith('CREATE')){db.exec(q);return {toArray:()=>[]}}const st=db.prepare(q);return {toArray:()=>st.all(...args)}}},
  transactionSync(fn){db.exec('BEGIN');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
 }});};
 open();
 return {binding:{idFromName(name){assert.equal(name,testSendRoom);return name;},get(){return instance}},restart(){db.close();open()},close(){db.close()}};
}
const origin='https://jonaxi-test.damiendethoor.workers.dev', auth=d1(),grants=d1(),token='a'.repeat(64),old='b'.repeat(64), expires=clock()+300;
auth.db.exec('CREATE TABLE auth_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER)');
grants.db.exec(readFileSync(new URL('../p0-inline-grants.synthetic.sql',import.meta.url),'utf8'));
async function add(token,action,c){
 const d=await sha256(token), k=await sha256(c);
 auth.db.prepare('INSERT INTO auth_sessions VALUES (?,?)').run(d,expires);
 grants.db.prepare('INSERT INTO council_test_enrollments VALUES (?,?,?,?,0)').run(k,action,'maitre-jedi',expires);
 grants.db.prepare('INSERT INTO council_test_grants VALUES (?,?,?,?,?,0)').run(d,action,k,'maitre-jedi',expires);
}
grants.db.exec(readFileSync(new URL('../p0-send-test-operator.sql',import.meta.url),'utf8'));
const operatorToken='f'.repeat(64), operatorDigest=await sha256(operatorToken);
grants.db.prepare('INSERT INTO council_new_send_operator VALUES (?,?,?)').run(operatorDigest,clock(),clock()+200);
await add(token,testSendAction,'synthetic-new');
await add(old,'ACT-RECETTE-NOUVEL-ENVOI-CONSEIL-TEST-20261216','synthetic-old');
let modelCalls=0,release,started;const model=new Promise(r=>release=r);const kickoff=new Promise(r=>started=r);
const ledger=room(join(root,'success.sqlite')), failed=room(join(root,'failure.sqlite'));
const env={JONAXI_TEST_MODE:'true',P0_COUNCIL_FRESH_IPHONE:'true',P0_COUNCIL_NEW_SEND_TEST:'true',P0_COUNCIL_NEW_SEND_OPERATOR:'true',P0_COUNCIL_GRANTS:grants,AUTH_DB:auth,P0_COUNCIL_IPHONE_LEDGER:ledger.binding,AI:{run(id,v){modelCalls++;assert.equal(id,'@cf/google/gemma-4-26b-a4b-it');assert.ok(v.messages[0].content.includes('message fictif'));started();return model;}}};
const req=({method='POST',browser=token,site=origin,source=origin,route=testSendPath,body={clientId:'p0-jonaxi-message-001'},config=env,operator}={})=>worker.fetch(new Request(site+route,{method,headers:{...(browser?{Cookie:'__Host-jonaxi='+browser}:{}),Origin:source,'Content-Type':'application/json',...(operator?{'X-Jonaxi-Test-Operator':operator}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})}),config);
try{
 for(const args of [{operator:operatorToken},{browser:'',operator:operatorToken},{browser:'',operator:operatorToken,route:'/session'},{browser:''},{browser:old},{site:'https://jonaxi-api.damiendethoor.workers.dev'},{source:'https://example.test'},{body:{clientId:'other'}},{body:{clientId:'p0-jonaxi-message-001',text:'free text'}},{config:{...env,P0_COUNCIL_FRESH_IPHONE:undefined}}]){
  assert.equal((await req(args)).status,404);
 }
 assert.equal(modelCalls,0);
 const fresh=await req({method:'GET',route:testSendPath+'?after=0'});assert.equal((await fresh.json()).phase,'ready');
 const first=req();await kickoff;
 const repeat=await req(); assert.equal(repeat.status,202);assert.equal((await repeat.json()).items.length,1);
 release({response:'PONG JONAXI'});const reply=await first;assert.equal(reply.status,201);const packet=await reply.json();assert.equal(packet.origin,'app-session');assert.deepEqual(packet.items.map(x=>x.seq),[1,2]);
 assert.equal(modelCalls,1);
 ledger.restart();
 const retry=await req();assert.equal(retry.status,200);assert.equal((await retry.json()).replayed,true);assert.equal(modelCalls,1);
 assert.deepEqual((await (await req({method:'GET',route:testSendPath+'?after=1'})).json()).items.map(x=>x.seq),[2]);
 assert.deepEqual((await (await req({method:'GET',route:testSendPath+'?after=2'})).json()).items,[]);
 assert.equal((await req({method:'GET',route:testSendPath+'?after=1&after=0'})).status,404);
 const failenv={...env,P0_COUNCIL_IPHONE_LEDGER:failed.binding,AI:{run(){modelCalls++;throw Error('uncertain');}}};
 assert.equal((await req({config:failenv})).status,202);
 failed.restart();
 assert.equal((await req({config:failenv})).status,202);assert.equal(modelCalls,2);
 grants.db.exec('UPDATE council_test_grants SET revoked=1');
 grants.db.exec('DELETE FROM council_new_send_operator');
 assert.equal((await req({browser:'',operator:operatorToken})).status,404);
 assert.equal((await req({method:'GET',route:testSendPath+'?after=0'})).status,404);
 assert.equal((await req()).status,404);
 assert.equal(modelCalls,2);
 console.log('Worker route + SQLite sur disque : réponse, rejeu concurrent, réouverture, curseurs, refus anciens droits/PROD et zéro réappel après incertitude.');
}finally{ledger.close();failed.close();rmSync(root,{recursive:true,force:true});}
