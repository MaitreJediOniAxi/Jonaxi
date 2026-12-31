import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {mailStateV2Route,mailStateV2Capabilities} from '../web-modules/mail-state-v2.mjs';
import {PATH,BRIDGE,EVENTS,grantFor,hash,eventOf,directionOf,planAgentMutation,exactAffected,validOwnerRequest,validEvidence} from '../web-modules/mail-state-v2-contract.mjs';
const ROOT='https://jonaxi-api.damiendethoor.workers.dev',SITE='https://jonaxi-mail-state-v2.scentedivy65.chatgpt.site';
const agent='e'.repeat(64),grantKey='f'.repeat(64),agentSha=await hash(agent),scope='owner-fixture';
const uuid=n=>'c1942551-b2da-4023-8a3d-66bd105d00'+String(n).padStart(2,'0');
const now0=Date.now();
const proof=(expectedRead,desiredRead)=>({beforeRead:expectedRead,afterRead:desiredRead,mutationAttempted:true,affectedExact:true,targetVerified:true});
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('../mail-state-v2-schema.sql',import.meta.url),'utf8'));
 const statements=[],hooks={};const db={prepare(q){statements.push(q);assert.doesNotMatch(q,/CREATE TABLE/i);return wrap(sql.prepare(q),[],q);}};
 const wrap=(s,args,q)=>({bind(...a){return wrap(s,a,q)},async first(){await hooks.beforeFirst?.(q,args);const value=s.get(...args)??null;return hooks.afterFirst?await hooks.afterFirst(q,args,value):value},async run(){await hooks.beforeRun?.(q,args);return s.run(...args)}});
 const v1=new DatabaseSync(':memory:');v1.exec(readFileSync(new URL('../mail-read-schema.sql',import.meta.url),'utf8'));
 const freeze=readFileSync(new URL('../mail-state-v2-v1-freeze.sql',import.meta.url),'utf8'),split=freeze.indexOf('CREATE TRIGGER');
 v1.exec(freeze.slice(0,split));v1.prepare('INSERT INTO jonaxi_mail_v1_freeze(id,proof_ref,frozen_at) VALUES(1,?,?)').run('fixture-freeze-ref',Date.now()-400000);v1.exec(freeze.slice(split));
 const auth={prepare(q){return wrap(v1.prepare(q),[],q)}};
 const env={AUTH_DB:auth,MAIL_STATE_V2_DB:db,JONAXI_MAIL_STATE_V2_CUTOVER_REF:'fixture-freeze-ref',JONAXI_MAIL_STATE_V2_SITE_ORIGIN:SITE,JONAXI_MAIL_STATE_V2_SITE_SERVICE:'fixture-v2-service-only',JONAXI_ENABLE_MAIL_READ_RELAY:'false',JONAXI_ENABLE_MAIL_STATE_V2:'true',JONAXI_MAIL_STATE_V2_READ_MODE:'qualification',JONAXI_MAIL_STATE_V2_UNREAD_MODE:'qualification',JONAXI_MAIL_STATE_V2_UNREAD_AUTHORIZED:'true',JONAXI_MAIL_READ_AGENT_SHA256:'a'.repeat(64),JONAXI_MAIL_READ_SITE_ORIGIN:'https://legacy.example.invalid',JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_SERVICE:'fixture-service-only',JONAXI_MAIL_STATE_V2_BRIDGE_KEY:'c'.repeat(64),JONAXI_MAIL_STATE_V2_AGENT_SHA256:agentSha,JONAXI_MAIL_STATE_V2_GRANT_KEY:grantKey,JONAXI_MAIL_STATE_V2_OWNER_SCOPE:scope};
 let offset=0;const now=()=>Date.now()+offset;let reads=0,ready=true,wake=true,snapshot={at:new Date(now()).toISOString(),epoch:uuid(1),folder:{id:'folder-fix'},offset:0,items:[{id:'mail-fix',unread:true}],stale:false};
 const calls=[],events=[];
 const readFolder=async()=>{reads++;await hooks.beforeRead?.();return snapshot};
 const bridgeFetch=async(url,o)=>{assert.equal(o.redirect,'manual');const x=JSON.parse(o.body),path=new URL(url).pathname;assert.equal(url,SITE+path);calls.push({path,body:x});if(path===BRIDGE+'ready')return Response.json({...directionOf(x),ready});if(path===BRIDGE+'wake'){events.push(x);return Response.json({...eventOf(x),accepted:wake});}throw Error('wrong bridge')};
 const request=(d='read',id=2,epoch=uuid(1))=>({version:2,direction:d,expectedRead:d==='unread',desiredRead:d==='read',folder:'folder-fix',epoch,id:'mail-fix',offset:0,requestId:uuid(id)});
 const grant=async(event=events.at(-1))=>({...event,grant:await grantFor(grantKey,scope,event)});
 const call=async(path,payload,opts={})=>{
  const headers={'Content-Type':'application/json',...(opts.agent?{Authorization:'Bearer '+(opts.agentToken||agent)}:{Origin:ROOT}),...opts.headers};
  const r=new Request((opts.origin||ROOT)+PATH+path,{method:payload===undefined?'GET':'POST',headers,...(payload===undefined?{}:{body:JSON.stringify(payload)})});
  const res=await mailStateV2Route(r,opts.env||env,{owner:async()=>opts.owner!==false,readFolder,clock:now,bridgeFetch});return {status:res.status,body:await res.json()};
 };
 return {sql,v1,env,request,call,grant,calls,events,statements,reads:()=>reads,setSnapshot:x=>snapshot={...snapshot,...x},advance:n=>offset+=n,now,hooks,setReady:x=>ready=x,setWake:x=>wake=x,caps:()=>mailStateV2Capabilities(env,{bridgeFetch,clock:now})};
}
test('OFF and old V1 active cannot traverse V2; no reads, db or bridge',async()=>{
 const f=fixture();for(const env of [{...f.env,JONAXI_ENABLE_MAIL_STATE_V2:'false'},{...f.env,JONAXI_ENABLE_MAIL_READ_RELAY:'qualification'},{...f.env,JONAXI_TEST_MODE:'true'},{...f.env,JONAXI_MAIL_STATE_V2_AGENT_SHA256:f.env.JONAXI_MAIL_READ_AGENT_SHA256}])assert.equal((await f.call('request',f.request(),{env})).status,404);
 assert.equal(f.calls.length,0);assert.equal(f.reads(),0);assert.equal(f.statements.length,0);
});
test('direction is strict, owner and inverse approval independent, exact source expected',async()=>{
 const f=fixture();assert.equal(validOwnerRequest({...f.request(),direction:['read']}),false);
 for(const [req,o,status] of [[f.request(),{owner:false},401],[f.request(),{headers:{Origin:'https://example.invalid'}},403],[f.request(),{headers:{'Sec-Fetch-Site':'cross-site'}},403],[{...f.request(),desiredRead:false},{},400],[f.request('unread'),{env:{...f.env,JONAXI_MAIL_STATE_V2_UNREAD_AUTHORIZED:'false'}},400],[f.request('unread'),{},409]])assert.equal((await f.call('request',req,o)).status,status);
 assert.equal(f.events.length,0);
});
test('separate directions naturally qualified; request and grant cannot be swapped or replayed',async()=>{
 const f=fixture();let req=f.request();let x=await f.call('request',req);assert.equal(x.status,202);assert.equal(f.events.length,1);assert.deepEqual(f.events[0],{...directionOf(req),requestId:req.requestId,expires:f.sql.prepare('SELECT expires FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId).expires});
 assert.equal((await f.call('request',req)).status,200);assert.equal(f.events.length,1);
 let grant=await f.grant();assert.equal((await f.call('claim',{...grant,direction:'unread',expectedRead:true,desiredRead:false},{agent:true})).status,403);
 assert.equal((await f.call('claim',grant,{agent:true,agentToken:'a'.repeat(64)})).status,403);
 const job=(await f.call('claim',grant,{agent:true})).body.job;assert.equal(job.id,req.id);assert.equal(job.desiredRead,true);assert.equal((await f.call('claim',grant,{agent:true})).body.job,null);
 const receipt={...grant,claimToken:job.claimToken,state:'confirmed',evidence:proof(false,true)};
 assert.equal((await f.call('finish',{...receipt,evidence:proof(true,false)},{agent:true})).status,403);
 assert.equal((await f.call('finish',receipt,{agent:true})).body.state,'confirmed');assert.equal((await f.call('finish',receipt,{agent:true})).body.state,'confirmed');
 assert.equal((await f.call('status?requestId='+req.requestId)).body.state,'confirmed');
 // New verified epoch showing the mail read; read qualification does not consume inverse slot.
 f.setSnapshot({epoch:uuid(9),items:[{id:'mail-fix',unread:false}]});req=f.request('unread',3,uuid(9));x=await f.call('request',req);assert.equal(x.status,202);grant=await f.grant();
 const j=(await f.call('claim',grant,{agent:true})).body.job;assert.equal(j.expectedRead,true);assert.equal(j.desiredRead,false);
 assert.equal((await f.call('finish',{...grant,claimToken:j.claimToken,state:'confirmed',evidence:proof(true,false)},{agent:true})).body.state,'confirmed');
 assert.equal(f.sql.prepare("SELECT count(*) n FROM jonaxi_mail_state_v2 WHERE state='confirmed'").get().n,2);
});
test('active mode cannot bypass natural qualification; old V1 unresolved target blocks V2',async()=>{
 const f=fixture();f.env.JONAXI_MAIL_STATE_V2_READ_MODE='active';assert.equal((await f.call('request',f.request())).status,503);assert.equal(f.events.length,0);
 f.env.JONAXI_MAIL_STATE_V2_READ_MODE='qualification';
 const target=await hash(JSON.stringify(['folder-fix','mail-fix']));f.v1.exec('DROP TRIGGER jonaxi_mail_v1_frozen_insert');f.v1.prepare("INSERT INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) VALUES(?,?,?,?,'uncertain',?,?)").run(uuid(98),target,uuid(1),'fixture',now0,now0+1000);
 assert.equal((await f.call('request',f.request())).status,503);assert.equal(f.events.length,0);
});
test('lost wake and timeout never automatically retry or unlock uncertain target',async()=>{
 const f=fixture();f.setWake(false);const req=f.request();assert.equal((await f.call('request',req)).body.wakeAccepted,false);assert.equal((await f.call('request',req)).status,200);assert.equal(f.events.length,1);
 const g=await f.grant(),j=(await f.call('claim',g,{agent:true})).body.job;assert.ok(j);
 f.sql.prepare('UPDATE jonaxi_mail_state_v2 SET claim_until=? WHERE request_id=?').run(Date.now()-1,req.requestId);assert.equal((await f.call('status?requestId='+req.requestId)).body.state,'uncertain');assert.equal((await f.call('claim',g,{agent:true})).body.job,null);
 f.setSnapshot({epoch:uuid(9),at:new Date(f.now()).toISOString()});f.env.JONAXI_MAIL_STATE_V2_READ_MODE='active';
 assert.equal((await f.call('request',f.request('read',8,uuid(9)))).status,503);assert.equal(f.events.length,1);
});
test('claim revalidates exact folder, id, epoch and expected state before releasing job',async()=>{
 for(const delta of [{items:[{id:'mail-fix',unread:false}]},{items:[{id:'other',unread:true}]},{folder:{id:'different'}},{stale:true},{epoch:uuid(8)}]){
  const f=fixture();await f.call('request',f.request());f.setSnapshot(delta);const g=await f.grant();assert.equal((await f.call('claim',g,{agent:true})).body.job,null);assert.equal((await f.call('status?requestId='+f.request().requestId)).body.state,'failed');
 }
});
test('pure agent plan uses is_read false only for authenticated exact unread direction; no mismatched ID or stale source',()=>{
 const f=fixture(),job={...f.request('unread'),claimUntil:now0+120000};const o={folder:job.folder,observedAt:now0,items:[{id:job.id,is_read:true}],complete:true};
 assert.deepEqual(planAgentMutation(job,o,now0),{message_ids:[job.id],is_read:false});
 for(const x of [{...o,folder:'other'},{...o,items:[{id:job.id,is_read:false}]},{...o,items:[...o.items,...o.items]},{...o,complete:false},{...o,observedAt:now0-30001}])assert.equal(planAgentMutation(job,x,now0),null);
 assert.equal(planAgentMutation(job,o,job.claimUntil),null);assert.equal(exactAffected(job,{affected_ids:[job.id],destination_ids:['different']}),false);assert.equal(exactAffected(job,{affected_ids:[job.id]}),true);
 assert.equal(validEvidence(proof(true,false),'confirmed',job),true);assert.equal(validEvidence({...proof(true,false),affectedExact:false},'confirmed',job),false);
});
test('concurrent natural qualification is globally one attempt per direction',async()=>{
 const f=fixture();f.setSnapshot({items:[{id:'mail-fix',unread:true},{id:'second-fix',unread:true}]});
 const other={...f.request('read',3),id:'second-fix'};
 const results=await Promise.all([f.call('request',f.request()),f.call('request',other)]);
 assert.equal(results.filter(x=>x.status===202).length,1);assert.equal(f.events.length,1);assert.equal(f.sql.prepare("SELECT count(*) n FROM jonaxi_mail_state_v2 WHERE mode='qualification' AND direction='read'").get().n,1);
});
test('real Worker routes V2 OFF before any auth or network and retains V1 readiness route',async()=>{
 const {default:worker}=await import('../worker.js');const env={JONAXI_ENABLE_MAIL_STATE_V2:'false',JONAXI_ENABLE_MAIL_READ_RELAY:'qualification',AUTH_DB:{prepare(){throw Error('must not access')}}};
 const r=await worker.fetch(new Request(ROOT+PATH+'request',{method:'POST'}),env);assert.equal(r.status,404);
 const v1=await worker.fetch(new Request(ROOT+'/api/mail/read-readiness'),env);assert.equal(v1.status,401);
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
test('request insert SQL rejects actual delay past near-expiry admission, no row/wake',async()=>{
 const f=fixture();let entered=false,delayed=false;
 f.hooks.afterFirst=(q,args,value)=>{if(q.startsWith('SELECT (CAST(strftime')&&q.endsWith(' AS at')&&!entered){entered=true;return {...value,at:value.at-299850}}return value;};
 f.hooks.beforeFirst=async q=>{if(q.startsWith('INSERT INTO jonaxi_mail_state_v2')){delayed=true;await sleep(250)}};
 assert.equal((await f.call('request',f.request())).status,409);assert.ok(entered&&delayed);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM jonaxi_mail_state_v2').get().n,0);assert.equal(f.events.length,0);
});
test('claim CAS rejects actual delay across grant expiry, no reservation/job',async()=>{
 const f=fixture();const req=f.request();await f.call('request',req);
 const expires=Date.now()+250;f.sql.prepare('UPDATE jonaxi_mail_state_v2 SET expires=? WHERE request_id=?').run(expires,req.requestId);
 const g=await f.grant({...f.events[0],expires});let delayed=false;
 f.hooks.beforeFirst=async q=>{if(q.startsWith("UPDATE jonaxi_mail_state_v2 SET state='claimed'")){delayed=true;await sleep(400)}};
 assert.equal((await f.call('claim',g,{agent:true})).body.job,null);assert.ok(delayed);
 const row=f.sql.prepare('SELECT state,claim_hash FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId);assert.equal(row.state,'failed');assert.equal(row.claim_hash,null);
});
test('claimUntil computed at actual delayed SQL write, not JS admission',async()=>{
 const f=fixture();await f.call('request',f.request());const g=await f.grant(),before=Date.now();let writeAt=0;
 f.hooks.beforeFirst=async q=>{if(q.startsWith("UPDATE jonaxi_mail_state_v2 SET state='claimed'")){await sleep(100);writeAt=Date.now()}};
 const j=(await f.call('claim',g,{agent:true})).body.job;
 assert.ok(writeAt-before>=90);assert.ok(j.claimUntil>=writeAt+119900);assert.ok(j.claimUntil<=Date.now()+120000);
});
test('finish CAS after true delay cannot qualify after claimUntil, state uncertain and receipt null',async()=>{
 const f=fixture();const req=f.request();await f.call('request',req);const g=await f.grant(),j=(await f.call('claim',g,{agent:true})).body.job;
 f.sql.prepare('UPDATE jonaxi_mail_state_v2 SET claim_until=? WHERE request_id=?').run(Date.now()+250,req.requestId);
 let delayed=false;f.hooks.beforeFirst=async q=>{if(q.startsWith('UPDATE jonaxi_mail_state_v2 SET state=?,receipt=?')){delayed=true;await sleep(400)}};
 const finish={...g,claimToken:j.claimToken,state:'confirmed',evidence:proof(false,true)};
 assert.equal((await f.call('finish',finish,{agent:true})).status,409);assert.ok(delayed);
 const row=f.sql.prepare('SELECT state,receipt FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId);assert.equal(row.state,'uncertain');assert.equal(row.receipt,null);
 f.env.JONAXI_MAIL_STATE_V2_READ_MODE='active';assert.equal((await f.caps()).read.enabled,false);
});
test('concurrent exact finish CAS loser re-reads persisted receipt; different receipt refuses',async()=>{
 const f=fixture();const req=f.request();await f.call('request',req);const g=await f.grant(),j=(await f.call('claim',g,{agent:true})).body.job;
 let entered=0,release;const barrier=new Promise(r=>{release=r});
 f.hooks.beforeFirst=async q=>{if(q.startsWith('UPDATE jonaxi_mail_state_v2 SET state=?,receipt=?')){entered++;if(entered===2)release();await barrier;}};
 const evidence=proof(false,true),a={...g,claimToken:j.claimToken,state:'confirmed',evidence},b={...a,evidence:{targetVerified:true,affectedExact:true,mutationAttempted:true,afterRead:true,beforeRead:false}};
 const out=await Promise.all([f.call('finish',a,{agent:true}),f.call('finish',b,{agent:true})]);assert.equal(entered,2);assert.ok(out.every(v=>v.status===200&&v.body.state==='confirmed'));
 f.hooks.beforeFirst=null;const mismatch={...a,state:'uncertain',evidence:{...evidence,affectedExact:false}};
 assert.equal((await f.call('finish',mismatch,{agent:true})).status,409);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM jonaxi_mail_state_v2 WHERE state=\'confirmed\'').get().n,1);
});
test('after claim reservation, slow source revalidation cannot emit expired job; state uncertain',async()=>{
 const f=fixture();const req=f.request();await f.call('request',req);const g=await f.grant();let shortened=false;
 f.hooks.afterFirst=(q,args,row)=>{if(q.startsWith("UPDATE jonaxi_mail_state_v2 SET state='claimed'")&&row){const until=Date.now()+100;f.sql.prepare('UPDATE jonaxi_mail_state_v2 SET claim_until=? WHERE request_id=?').run(until,req.requestId);shortened=true;return {...row,claim_until:until}}return row};
 f.hooks.beforeRead=async()=>{await sleep(200)};
 assert.equal((await f.call('claim',g,{agent:true})).body.job,null);assert.ok(shortened);assert.equal(f.sql.prepare('SELECT state FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId).state,'uncertain');
});
test('grant expiry itself is a SQL finish fence even if stored claimUntil is anomalously later',async()=>{
 const f=fixture();const req=f.request();await f.call('request',req);const g0=await f.grant(),j=(await f.call('claim',g0,{agent:true})).body.job;
 const expires=Date.now()+250;f.sql.prepare('UPDATE jonaxi_mail_state_v2 SET expires=? WHERE request_id=?').run(expires,req.requestId);
 const g=await f.grant({...f.events[0],expires});f.hooks.beforeFirst=async q=>{if(q.startsWith('UPDATE jonaxi_mail_state_v2 SET state=?,receipt=?'))await sleep(400)};
 assert.equal((await f.call('finish',{...g,claimToken:j.claimToken,state:'confirmed',evidence:proof(false,true)},{agent:true})).status,409);
 assert.equal(f.sql.prepare('SELECT state FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId).state,'uncertain');
});
test('concurrent mismatched finishes allow only winner and preserve its exact evidence',async()=>{
 const f=fixture(),req=f.request();await f.call('request',req);const g=await f.grant(),j=(await f.call('claim',g,{agent:true})).body.job;
 let entered=0,release;const barrier=new Promise(r=>{release=r});
 f.hooks.beforeFirst=async q=>{if(q.startsWith('UPDATE jonaxi_mail_state_v2 SET state=?,receipt=?')){if(++entered===2)release();await barrier;}};
 const a={...g,claimToken:j.claimToken,state:'confirmed',evidence:proof(false,true)},b={...a,state:'uncertain',evidence:{...a.evidence,affectedExact:false}};
 const out=await Promise.all([f.call('finish',a,{agent:true}),f.call('finish',b,{agent:true})]);assert.deepEqual(out.map(x=>x.status).sort(),[200,409]);
 const row=f.sql.prepare('SELECT state,receipt FROM jonaxi_mail_state_v2 WHERE request_id=?').get(req.requestId);assert.equal(row.state,out.find(x=>x.status===200).body.state);assert.deepEqual(JSON.parse(row.receipt),row.state==='confirmed'?a.evidence:b.evidence);
});
const LEGACY_RAW_SCOPE=[
 'ANTHROPIC_API_KEY','OPENAI_API_KEY','NOTION_TOKEN','AXI_PRIVATE_KEY',
 'JONAXI_AUTH_KEY','JONAXI_CLAUDE_BRIDGE_KEY','JONAXI_COUNCIL_SITE_SERVICE_TOKEN',
 'JONAXI_MAIL_READ_BRIDGE_KEY','JONAXI_MAIL_READ_SITE_SERVICE','JONAXI_RELAY_AGENT_TOKEN',
 'JONAXI_PWA_BRIDGE_KEY','JONAXI_PWA_CONSEIL_KEY','JONAXI_PWA_CONSEIL_SERVICE','JONAXI_PWA_COUNCIL_SERVICE',
 'JONAXI_PWA_DIALOGUE_KEY','JONAXI_PWA_DIALOGUE_SERVICE','JONAXI_PWA_ONI_KEY','JONAXI_PWA_ONI_SERVICE',
 'JONAXI_PWA_PILOTAGE_KEY','JONAXI_PWA_PILOTAGE_SERVICE',
 'MAIL_READ_AGENT_TOKEN','MAIL_READ_BRIDGE_KEY','MAIL_READ_PAIRING_KEY','FUTURE_SCOPE_SECRET'
];
const LEGACY_HASH_SCOPE=['COUNCIL_OWNER_CREDENTIAL_SHA256','PILOTAGE_READ_KEY_SHA256','JONAXI_MAIL_READ_AGENT_SHA256','JONAXI_RELAY_AGENT_SHA256','JONAXI_RELAY_CANARY_KEY_SHA256','JONAXI_RELAY_EXTRA_DRAFTS_SHA256','FUTURE_SCOPE_SHA256'];
test('all legacy raw credential scopes, direct and SHA alias, fail before owner SQL, source or bridge',async()=>{
 const {stateTransportReady}=await import('../web-modules/mail-state-v2-transport.mjs');
 for(const name of LEGACY_RAW_SCOPE){
  const f=fixture();const bridge=f.env.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,grant=f.env.JONAXI_MAIL_STATE_V2_GRANT_KEY;
  const cases=[
   {...f.env,[name]:agent}, {...f.env,[name]:bridge}, {...f.env,[name]:grant},
   {...f.env,[name]:agentSha}, {...f.env,[name]:' '+agent+' '},
   {...f.env,[name]:'legacy-fixture-secret',JONAXI_MAIL_STATE_V2_BRIDGE_KEY:await hash('legacy-fixture-secret')}
  ];
  for(const env of cases){
   assert.equal(await stateTransportReady(env),false,name);
   assert.equal((await f.call('request',f.request(),{env})).status,404,name);
  }
  assert.equal(f.statements.length,0,name);assert.equal(f.reads(),0,name);assert.equal(f.calls.length,0,name);
 }
});
test('all legacy hash scopes reject V2 agent digest, raw/digest of bridge/grant, and bearer equal old digest',async()=>{
 const {stateTransportReady}=await import('../web-modules/mail-state-v2-transport.mjs');
 for(const name of LEGACY_HASH_SCOPE){
  const f=fixture(),bridge=f.env.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,grant=f.env.JONAXI_MAIL_STATE_V2_GRANT_KEY,oldDigest='9'.repeat(64);
  for(const env of [
   {...f.env,[name]:agentSha}, {...f.env,[name]:await hash(bridge)}, {...f.env,[name]:await hash(grant)},
   {...f.env,[name]:bridge}, {...f.env,[name]:grant},
   {...f.env,[name]:oldDigest,JONAXI_MAIL_STATE_V2_AGENT_SHA256:await hash(oldDigest)}
  ]) {
   assert.equal(await stateTransportReady(env),false,name);
   assert.equal((await f.call('request',f.request(),{env})).status,404,name);
  }
  assert.equal(f.statements.length,0,name);assert.equal(f.reads(),0,name);assert.equal(f.calls.length,0,name);
 }
});
test('V2 internal bridge/grant/agent aliases fail on exact and hashed representations; clean scopes work',async()=>{
 const {stateTransportReady}=await import('../web-modules/mail-state-v2-transport.mjs');
 const f=fixture(),bridge=f.env.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,grant=f.env.JONAXI_MAIL_STATE_V2_GRANT_KEY;
 assert.equal(await stateTransportReady(f.env),true);
 for(const env of [
  {...f.env,JONAXI_MAIL_STATE_V2_GRANT_KEY:bridge},
  {...f.env,JONAXI_MAIL_STATE_V2_AGENT_SHA256:await hash(bridge)},
  {...f.env,JONAXI_MAIL_STATE_V2_AGENT_SHA256:await hash(grant)},
  {...f.env,JONAXI_MAIL_STATE_V2_GRANT_KEY:await hash(bridge)},
  {...f.env,JONAXI_MAIL_STATE_V2_BRIDGE_KEY:agentSha},
  {...f.env,JONAXI_MAIL_STATE_V2_GRANT_KEY:agentSha},
  {...f.env,PILOTAGE_READ_KEY_SHA256:'invalid-config'}
 ]){
  assert.equal(await stateTransportReady(env),false);assert.equal((await f.call('request',f.request(),{env})).status,404);
 }
 assert.equal(f.statements.length,0);assert.equal(f.calls.length,0);assert.equal(f.reads(),0);
});
test('Vigicron counterexample: PWA dialogue service alias with corresponding agent SHA cannot claim existing job or finish',async()=>{
 const f=fixture();await f.call('request',f.request());const g=await f.grant(),count=f.statements.length;
 const alias={...f.env,JONAXI_PWA_DIALOGUE_SERVICE:agent,JONAXI_MAIL_STATE_V2_AGENT_SHA256:await hash(agent)};
 assert.equal((await f.call('claim',g,{agent:true,env:alias})).status,404);assert.equal(f.statements.length,count);
 assert.equal(f.sql.prepare('SELECT state FROM jonaxi_mail_state_v2').get().state,'requested');
 const j=(await f.call('claim',g,{agent:true})).body.job;const before=f.statements.length;
 const receipt={...g,claimToken:j.claimToken,state:'confirmed',evidence:proof(false,true)};
 assert.equal((await f.call('finish',receipt,{agent:true,env:{...f.env,JONAXI_PWA_ONI_SERVICE:agent}})).status,404);assert.equal(f.statements.length,before);
 assert.equal(f.sql.prepare('SELECT state FROM jonaxi_mail_state_v2').get().state,'claimed');
});
test('real Worker refuses compromised configuration before owner/session SQL and new V2 scopes cannot be co-located',async()=>{
 const {default:worker}=await import('../worker.js');const f=fixture();let touches=0;
 const env={...f.env,JONAXI_PWA_DIALOGUE_SERVICE:agent,AUTH_DB:{prepare(){touches++;throw Error('SQL forbidden')}},COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_DB_PINNED:'true',COUNCIL_LIVE_ROOMS:{}};
 const r=await worker.fetch(new Request(ROOT+PATH+'request',{method:'POST',headers:{Cookie:'__Host-jonaxi='+'a'.repeat(64),Origin:ROOT,'Content-Type':'application/json'},body:JSON.stringify(f.request())}),env);
 assert.equal(r.status,404);assert.equal(touches,0);
 const {stateTransportReady}=await import('../web-modules/mail-state-v2-transport.mjs');
 assert.equal(await stateTransportReady({...f.env,MAIL_STATE_V2_AGENT_TOKEN:agent}),false);
 assert.equal(await stateTransportReady({...f.env,FUTURE_SERVICE_TOKEN_BACKUP:agent}),false);
});

test('dedicated V2 binding, exact seal and all global V1 freeze triggers required',async()=>{
 for(const delta of [{MAIL_STATE_V2_DB:undefined},{JONAXI_MAIL_STATE_V2_CUTOVER_REF:undefined},{JONAXI_MAIL_STATE_V2_CUTOVER_REF:'wrong-reference'},{JONAXI_MAIL_STATE_V2_SITE_ORIGIN:'https://jonaxi-mail-read.scentedivy65.chatgpt.site'}]){
  const f=fixture();assert.notEqual((await f.call('request',f.request(),{env:{...f.env,...delta}})).status,202);assert.equal(f.events.length,0);
 }
 const f=fixture();assert.equal((await f.call('request',f.request(),{env:{...f.env,MAIL_STATE_V2_DB:f.env.AUTH_DB}})).status,404);
 assert.throws(()=>f.v1.exec("INSERT INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) VALUES('x','other','e','p','requested',1,2)"),/V1 frozen/);
 assert.throws(()=>f.v1.exec("UPDATE jonaxi_mail_v1_freeze SET proof_ref='fake'"),/immutable/);
 assert.throws(()=>f.v1.exec("INSERT OR REPLACE INTO jonaxi_mail_v1_freeze(id,proof_ref) VALUES(1,'fake-ref')"),/refused/);
 assert.equal((await f.call('request',f.request())).status,202);
 const g=await f.grant();f.v1.exec('DROP TRIGGER jonaxi_mail_v1_frozen_update');
 assert.equal((await f.call('claim',g,{agent:true})).status,503);
 assert.equal(f.sql.prepare("SELECT state FROM jonaxi_mail_state_v2").get().state,'requested');
});
test('seal fresh, absent, malformed or unresolved unrelated V1 rows fail closed',async()=>{
 for(const mode of ['fresh','absent','uncertain','requested','claimed']){
  const f=fixture();f.v1.exec('DROP TRIGGER jonaxi_mail_v1_seal_update;DROP TRIGGER jonaxi_mail_v1_seal_delete;DROP TRIGGER jonaxi_mail_v1_frozen_insert');
  if(mode==='fresh')f.v1.prepare('UPDATE jonaxi_mail_v1_freeze SET frozen_at=?').run(Date.now());
  else if(mode==='absent')f.v1.exec('DELETE FROM jonaxi_mail_v1_freeze');
  else f.v1.prepare("INSERT INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) VALUES('other','unrelated','e','p',?,1,2)").run(mode);
  const freeze=readFileSync(new URL('../mail-state-v2-v1-freeze.sql',import.meta.url),'utf8');
  for(const name of ['jonaxi_mail_v1_seal_update','jonaxi_mail_v1_seal_delete','jonaxi_mail_v1_frozen_insert']){const q=freeze.split('CREATE TRIGGER ').find(x=>x.startsWith(name+' '));f.v1.exec('CREATE TRIGGER '+q.split(' END;')[0]+' END;');}
  assert.equal((await f.call('request',f.request())).status,503,mode);assert.equal(f.events.length,0);
 }
});
test('offline cross-scope comparison exact counterparts, refuses hidden alias and missing coverage',async()=>{
 const {v2CrossScopeSeparated}=await import('../web-modules/mail-state-v2-contract.mjs');
 const f=fixture(),site={MAIL_STATE_V2_OWNER_SITE_ID:scope,MAIL_STATE_V2_BRIDGE_KEY:f.env.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,MAIL_STATE_V2_GRANT_KEY:grantKey,MAIL_STATE_V2_PAIRING_KEY:'8'.repeat(64),MAIL_STATE_V2_AGENT_TOKEN:agent};
 assert.equal(await v2CrossScopeSeparated(f.env,site,{complete:true}),true);
 assert.equal(await v2CrossScopeSeparated(f.env,site),false);
 assert.equal(await v2CrossScopeSeparated(f.env,{...site,MAIL_STATE_V2_OWNER_SITE_ID:'wrong'},{complete:true}),false);
 assert.equal(await v2CrossScopeSeparated(f.env,{...site,MAIL_READ_OWNER_SITE_ID:scope},{complete:true}),false);
 assert.equal(await v2CrossScopeSeparated(f.env,{...site,MAIL_READ_AGENT_TOKEN:f.env.JONAXI_MAIL_STATE_V2_SITE_SERVICE},{complete:true}),false);
 assert.equal(await v2CrossScopeSeparated({...f.env,JONAXI_PWA_ONI_SERVICE:site.MAIL_STATE_V2_PAIRING_KEY},site,{complete:true}),false);
 assert.equal(await v2CrossScopeSeparated(f.env,{...site,MAIL_STATE_V2_AGENT_TOKEN:'7'.repeat(64)},{complete:true}),false);
});

test('actual SQLite seal cannot be planted on unresolved V1 or backdated; once sealed old SQL writes all refuse',()=>{
 const v1=new DatabaseSync(':memory:');v1.exec(readFileSync(new URL('../mail-read-schema.sql',import.meta.url),'utf8'));v1.exec(readFileSync(new URL('../mail-state-v2-v1-freeze.sql',import.meta.url),'utf8'));
 v1.exec("INSERT INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) VALUES('x','other','e','p','requested',1,2)");
 assert.throws(()=>v1.exec("INSERT INTO jonaxi_mail_v1_freeze(id,proof_ref) VALUES(1,'fixture-ref')"),/refused/);
 v1.exec("UPDATE jonaxi_mail_read_v1 SET state='failed'");
 assert.throws(()=>v1.exec("INSERT INTO jonaxi_mail_v1_freeze(id,proof_ref,frozen_at) VALUES(1,'fixture-ref',1)"),/refused/);
 v1.exec("INSERT INTO jonaxi_mail_v1_freeze(id,proof_ref) VALUES(1,'fixture-ref')");
 assert.throws(()=>v1.exec("UPDATE jonaxi_mail_read_v1 SET state='confirmed'"),/frozen/);
 assert.throws(()=>v1.exec("DELETE FROM jonaxi_mail_read_v1"),/frozen/);
 assert.throws(()=>v1.exec("INSERT OR REPLACE INTO jonaxi_mail_read_v1(request_id,target,epoch,payload,state,created,expires) VALUES('x','other','e','p','failed',1,2)"),/frozen/);
 assert.equal(v1.prepare('SELECT state FROM jonaxi_mail_read_v1').get().state,'failed');
});
test('schema collision via two wrappers to same SQL instance does not qualify',async()=>{
 const f=fixture();f.sql.exec(readFileSync(new URL('../mail-read-schema.sql',import.meta.url),'utf8'));
 assert.equal((await f.call('request',f.request())).status,503);assert.equal(f.events.length,0);
});
