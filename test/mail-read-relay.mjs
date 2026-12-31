import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mailReadRoute,mailReadReady,mailReadAvailable,mailReadPath} from '../web-modules/mail-read-relay.mjs';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {MAIL_READ_SITE_ORIGIN as site} from '../web-modules/mail-read-transport.mjs';
const agent='a'.repeat(64),digest=createHash('sha256').update(agent).digest('hex');
const origin='https://jonaxi-api.damiendethoor.workers.dev',uuid=n=>'c1942551-b2da-4023-8a3d-66bd105d00'+String(n).padStart(2,'0');
function fixture({migrated=true}={}){
 const sql=new DatabaseSync(':memory:');if(migrated)sql.exec(readFileSync(new URL('../mail-read-schema.sql',import.meta.url),'utf8'));
 const statements=[],db={prepare(q){statements.push(q);assert.doesNotMatch(q,/\bCREATE\s+TABLE/i);return wrap(sql.prepare(q),[]);}};
 function wrap(s,args){return {bind(...a){return wrap(s,a)},async run(){return s.run(...args)},async first(){return s.get(...args)??null}}}
 const env={AUTH_DB:db,JONAXI_ENABLE_MAIL_READ_RELAY:'true',JONAXI_MAIL_READ_AGENT_SHA256:digest,JONAXI_MAIL_READ_SITE_ORIGIN:site,JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_SERVICE:'fixture-service-only'};
 const x={id:'exact',folder:'folder',epoch:uuid(1),offset:0,requestId:uuid(2)};
 let now=Date.parse('2026-12-30T16:30:00Z'),snapshot={at:new Date(now).toISOString(),epoch:x.epoch,folder:{id:x.folder},offset:0,items:[{id:x.id,unread:true}],stale:false};
 let reads=0,ready=true,wake=true,changeAfterReady=null;const bridgeCalls=[];
 const readFolder=async()=>{reads++;return snapshot;};
 const bridgeFetch=async(url,o)=>{assert.equal(o.redirect,'manual');assert.equal(o.headers['OAI-Sites-Authorization'],'Bearer fixture-service-only');const path=new URL(url).pathname,b=JSON.parse(o.body);assert.ok(url===site+path);bridgeCalls.push({path,body:b});if(path==='/mail-read-bridge/ready'){if(changeAfterReady)snapshot={...snapshot,...changeAfterReady};return Response.json({ready});}if(path==='/mail-read-bridge/wake')return Response.json({requestId:b.requestId,accepted:wake});throw Error('wrong bridge path');};
 const call=async(path,payload,opts={})=>{
  const headers={'Content-Type':'application/json',...(opts.agent?{Authorization:'Bearer '+agent}:{Origin:origin}),...opts.headers};
  const r=new Request((opts.origin||origin)+path,{method:payload===undefined?'GET':'POST',headers,...(payload===undefined?{}:{body:JSON.stringify(payload)})});
  const result=await mailReadRoute(r,opts.env||env,{owner:async()=>opts.owner!==false,readFolder,clock:()=>now,bridgeFetch});return {status:result.status,body:await result.json()};
 };
 return {sql,env,x,call,setSnapshot:p=>snapshot={...snapshot,...p},advance:ms=>now+=ms,reads:()=>reads,bridgeCalls,statements,setReady:v=>ready=v,setWake:v=>wake=v,setChangeAfterReady:p=>changeAfterReady=p,available:()=>mailReadAvailable(env,{bridgeFetch,clock:()=>now})};
}
const request='/api/mail/read-request',status='/api/mail/read-status',claim='/api/mail/read-claim',finish='/api/mail/read-finish';
test('disabled and conflicting send credential fail closed',async()=>{const f=fixture();assert.equal(mailReadReady({...f.env,JONAXI_RELAY_AGENT_SHA256:digest}),false);assert.equal((await f.call(request,f.x,{env:{...f.env,JONAXI_ENABLE_MAIL_READ_RELAY:'false'}})).status,404);assert.equal(f.reads(),0)});
test('owner session, exact origin, csrf, methods and shape',async()=>{const f=fixture();for(const [x,opts,want] of [[f.x,{owner:false},401],[f.x,{headers:{Origin:'https://evil'}},403],[f.x,{headers:{'Sec-Fetch-Site':'cross-site'}},403],[{...f.x,extra:true},{},400]])assert.equal((await f.call(request,x,opts)).status,want);assert.equal((await f.call(request,undefined)).status,403);assert.equal(f.reads(),0);assert.equal((await f.call(claim,{},{})).status,403)});
test('exact id, folder, epoch, offset, fresh non-lu only',async()=>{for(const p of [{stale:true},{items:[]},{items:[{id:'exact',unread:false}]},{items:[{id:'exact',unread:true},{id:'exact',unread:true}]},{epoch:uuid(8)},{folder:{id:'other'}},{offset:4},{at:'2026-12-30T15:00:00Z'}]){const f=fixture();f.setSnapshot(p);assert.equal((await f.call(request,f.x)).status,409)}});
test('atomic one claim and strictly bound receipt, no optimistic lu',async()=>{const f=fixture();assert.equal((await f.call(request,f.x)).status,202);assert.equal((await f.call(request,f.x)).body.state,'requested');assert.equal((await f.call(request,{...f.x,id:'other'})).status,409);assert.equal((await f.call(request,{...f.x,requestId:uuid(3)})).status,409);assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).body.state,'requested');const j=(await f.call(claim,{requestId:f.x.requestId}, {agent:true})).body.job;assert.equal(j.id,f.x.id);assert.equal(j.folder,f.x.folder);assert.equal((await f.call(claim,{requestId:f.x.requestId}, {agent:true})).body.job,null);assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).body.state,'requested');assert.equal((await f.call(finish,{requestId:j.requestId,claimToken:'b'.repeat(64),state:'confirmed'},{agent:true})).status,409);const receipt={requestId:j.requestId,claimToken:j.claimToken,state:'confirmed'};assert.equal((await f.call(finish,receipt,{agent:true})).body.state,'confirmed');assert.equal((await f.call(finish,receipt,{agent:true})).body.state,'confirmed');assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).body.state,'confirmed')});
test('claim revalidates snapshot, no stale command emission',async()=>{const f=fixture();await f.call(request,f.x);f.setSnapshot({stale:true});assert.equal((await f.call(claim,{requestId:f.x.requestId}, {agent:true})).body.job,null);assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).body.state,'failed')});
test('expired unclaimed job never emitted; uncertain claim blocks another epoch',async()=>{const f=fixture();await f.call(request,f.x);f.advance(300001);assert.equal((await f.call(claim,{requestId:f.x.requestId}, {agent:true})).body.job,null);assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).body.state,'failed');const g=fixture();await g.call(request,g.x);const j=(await g.call(claim,{requestId:g.x.requestId}, {agent:true})).body.job;g.advance(120001);assert.equal((await g.call(status+'?requestId='+g.x.requestId,undefined)).body.state,'uncertain');assert.equal((await g.call(finish,{requestId:j.requestId,claimToken:j.claimToken,state:'confirmed'},{agent:true})).status,409);g.setSnapshot({epoch:uuid(6)});assert.equal((await g.call(request,{...g.x,epoch:uuid(6),requestId:uuid(7)})).status,409);assert.equal((await g.call(claim,{requestId:g.x.requestId}, {agent:true})).body.job,null)});

test('strict route set and production origin, OFF/missing transport zero D1, source or network calls',async()=>{
 const f=fixture();
 for(const path of [request,status,claim,finish])assert.equal(mailReadPath(path),true);
 for(const path of ['/api/mail/read','/api/mail/read-request/','/api/prod-mail-relay/claim','/api/mail/read-claim-all','/api/mail/read-request?offset=0'])assert.equal(mailReadPath(path),false);
 for(const env of [{...f.env,JONAXI_ENABLE_MAIL_READ_RELAY:'false'},{...f.env,JONAXI_TEST_MODE:'true'},{...f.env,JONAXI_MAIL_READ_SITE_SERVICE:undefined},{...f.env,JONAXI_MAIL_READ_SITE_ORIGIN:site+'/wrong'}])assert.equal((await f.call(request,f.x,{env})).status,404);
 assert.equal((await f.call(request,f.x,{origin:'https://jonaxi-test.damiendethoor.workers.dev'})).status,404);
 assert.equal(f.statements.length,0);assert.equal(f.reads(),0);assert.equal(f.bridgeCalls.length,0);
});
test('migration preapplied, availability false and route 503 without schema; no automatic DDL or network',async()=>{
 const f=fixture({migrated:false});assert.equal(await f.available(),false);
 assert.equal((await f.call(request,f.x)).status,503);
 assert.equal(f.statements.every(q=>!/^CREATE/i.test(q)),true);assert.equal(f.bridgeCalls.length,0);
});
test('subscription preflight and snapshot revalidation before insert; no wake on absent readiness or changed source',async()=>{
 const f=fixture();f.setReady(false);
 assert.equal((await f.call(request,f.x)).status,503);
 assert.equal((await f.call(status+'?requestId='+f.x.requestId,undefined)).status,404);
 assert.equal(f.bridgeCalls.length,1);assert.deepEqual(f.bridgeCalls[0],{path:'/mail-read-bridge/ready',body:{}});
 const g=fixture();g.setChangeAfterReady({stale:true});
 assert.equal((await g.call(request,g.x)).status,409);assert.equal(g.bridgeCalls.length,1);
 assert.equal((await g.call(status+'?requestId='+g.x.requestId,undefined)).status,404);
});
test('exact requestId claims only the requested event, no global claim; owner duplicate and lost wake never reemit',async()=>{
 const f=fixture();f.setWake(false);
 const first=await f.call(request,f.x);assert.equal(first.body.wakeAccepted,false);assert.equal(first.status,202);
 assert.equal((await f.call(request,f.x)).body.state,'requested');assert.equal(f.bridgeCalls.filter(c=>c.path.endsWith('/wake')).length,1);
 assert.deepEqual(Object.keys(f.bridgeCalls.at(-1).body).sort(),['expires','requestId']);
 assert.equal((await f.call(claim,{}, {agent:true})).status,400);
 assert.equal((await f.call(claim,{requestId:uuid(20)}, {agent:true})).body.job,null);
 const j=(await f.call(claim,{requestId:f.x.requestId},{agent:true})).body.job;assert.equal(j.requestId,f.x.requestId);
 assert.equal((await f.call(claim,{requestId:f.x.requestId},{agent:true})).body.job,null);
});
test('claim permission cannot reuse bridge, service or send credential; delegated claim lifetime bounded by original event TTL',async()=>{
 const f=fixture();await f.call(request,f.x);
 assert.equal((await f.call(claim,{requestId:f.x.requestId},{agent:true,env:{...f.env,JONAXI_MAIL_READ_BRIDGE_KEY:agent}})).status,403);
 assert.equal((await f.call(claim,{requestId:f.x.requestId},{agent:true,env:{...f.env,JONAXI_RELAY_AGENT_SHA256:digest}})).status,404);
 f.advance(290000);const j=(await f.call(claim,{requestId:f.x.requestId},{agent:true})).body.job;
 assert.equal(j.claimUntil,Date.parse('2026-12-30T16:30:00Z')+300000);
 f.advance(10001);assert.equal((await f.call(finish,{requestId:j.requestId,claimToken:j.claimToken,state:'confirmed'},{agent:true})).status,409);
});
test('qualification atomique globale : deux cibles distinctes et un seul wake, même après échec',async()=>{
 const f=fixture();f.env.JONAXI_ENABLE_MAIL_READ_RELAY='qualification';
 assert.equal(mailReadReady(f.env),true);assert.equal(await f.available(),true);
 f.setSnapshot({items:[{id:'exact',unread:true},{id:'other',unread:true}]});
 const other={...f.x,id:'other',requestId:uuid(17)};
 const [a,b]=await Promise.all([f.call(request,f.x),f.call(request,other)]);
 assert.deepEqual([a.status,b.status].sort(),[202,409]);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM jonaxi_mail_read_v1').get().n,1);
 assert.equal(f.bridgeCalls.filter(x=>x.path.endsWith('/wake')).length,1);assert.equal(await f.available(),false);
 const accepted=a.status===202?f.x:other;assert.equal((await f.call(request,accepted)).status,200);
 f.advance(300001);assert.equal((await f.call(request,{...other,requestId:uuid(18)})).status,409);
 assert.equal((await f.call(status+'?requestId='+accepted.requestId)).body.state,'failed');
 assert.equal(f.sql.prepare('SELECT count(*) n FROM jonaxi_mail_read_v1').get().n,1);
 assert.equal(await f.available(),false);
 assert.equal(await mailReadAvailable({...f.env,JONAXI_ENABLE_MAIL_READ_RELAY:'false'}),false);
});
test('qualification ne consomme aucun droit si stale ou hors production',async()=>{
 const f=fixture();f.env.JONAXI_ENABLE_MAIL_READ_RELAY='qualification';f.setSnapshot({stale:true});
 assert.equal((await f.call(request,f.x)).status,409);
 assert.equal(f.sql.prepare('SELECT count(*) n FROM jonaxi_mail_read_v1').get().n,0);
 assert.equal((await f.call(request,f.x,{env:{...f.env,JONAXI_TEST_MODE:'true'}})).status,404);
});

const readiness='/api/mail/read-readiness';
test('direct neutral readiness requires exact PROD owner GET and no message target or agent grant',async()=>{
 const f=fixture();assert.equal(mailReadPath(readiness),true);
 for(const [path,payload,opts,code] of [[readiness,undefined,{owner:false},401],[readiness,{}, {},403],[readiness+'?requestId='+f.x.requestId,undefined,{},403],[readiness,undefined,{headers:{Origin:'https://example.invalid'}},403],[readiness,undefined,{headers:{'Sec-Fetch-Site':'cross-site'}},403],[readiness,undefined,{agent:true},403],[readiness,undefined,{origin:'https://example.invalid'},404],[readiness,undefined,{env:{...f.env,JONAXI_TEST_MODE:'true'}},404]]){
  assert.equal((await f.call(path,payload,opts)).status,code);
 }
 assert.equal(f.reads(),0);assert.equal(f.statements.length,0);assert.equal(f.bridgeCalls.length,0);
});
test('direct readiness exposes only neutral gate, never calls index, writes request table or wakes agent',async()=>{
 const f=fixture();
 assert.deepEqual((await f.call(readiness,undefined,{env:{...f.env,JONAXI_ENABLE_MAIL_READ_RELAY:'false'}})).body,{mode:'off',enabled:false,reason:'off'});
 assert.deepEqual((await f.call(readiness,undefined,{env:{...f.env,JONAXI_MAIL_READ_BRIDGE_KEY:undefined}})).body,{mode:'active',enabled:false,reason:'configuration'});
 assert.equal(f.statements.length,0);assert.equal(f.bridgeCalls.length,0);
 const unmigrated=fixture({migrated:false});assert.deepEqual((await unmigrated.call(readiness,undefined)).body,{mode:'active',enabled:false,reason:'schema'});
 f.setReady(false);assert.deepEqual((await f.call(readiness,undefined)).body,{mode:'active',enabled:false,reason:'relay-unconfirmed'});
 f.setReady(true);assert.deepEqual((await f.call(readiness,undefined)).body,{mode:'active',enabled:true,reason:'ready'});
 assert.equal(f.reads(),0);assert.ok(f.statements.every(q=>q.startsWith('SELECT ')));assert.ok(f.bridgeCalls.every(c=>c.path==='/mail-read-bridge/ready'&&Object.keys(c.body).length===0));
 const qualified=fixture();qualified.env.JONAXI_ENABLE_MAIL_READ_RELAY='qualification';
 assert.equal((await qualified.call(readiness,undefined)).body.enabled,true);
 await qualified.call(request,qualified.x);const n=qualified.bridgeCalls.length,m=qualified.reads(),s=qualified.statements.length;
 assert.deepEqual((await qualified.call(readiness,undefined)).body,{mode:'qualification',enabled:false,reason:'qualification-used'});
 assert.equal(qualified.bridgeCalls.length,n);assert.equal(qualified.reads(),m);assert.ok(qualified.statements.slice(s).every(q=>q.startsWith('SELECT ')));
});
test('real Worker direct readiness uses pinned owner session, no Notion, no request writes',async()=>{
 const {default:worker}=await import('../worker.js');const token='e'.repeat(64),queries=[],calls=[];
 let pinned=false;
 const env={AUTH_DB:{prepare(q){queries.push(q);assert.ok(q.startsWith('SELECT'));return{bind(){return this},first:async()=>q.includes('council_live_owner_sessions')?(pinned?{ok:1}:null):null}}},COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_DB_PINNED:'true',COUNCIL_LIVE_ROOMS:{},JONAXI_ENABLE_MAIL_READ_RELAY:'qualification',JONAXI_MAIL_READ_AGENT_SHA256:digest,JONAXI_MAIL_READ_SITE_ORIGIN:site,JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_SERVICE:'fixture-service-only'};
 const old=globalThis.fetch;globalThis.fetch=async(url,o)=>{calls.push(url);assert.equal(url,site+'/mail-read-bridge/ready');assert.deepEqual(JSON.parse(o.body),{});assert.equal(o.redirect,'manual');return Response.json({ready:true})};
 const call=cookie=>worker.fetch(new Request(origin+readiness,{headers:cookie?{Cookie:'__Host-jonaxi='+cookie}:{}}),env);
 try{
  assert.equal((await call(null)).status,401);assert.equal(queries.length,0);
  assert.equal((await call(token)).status,401);assert.equal(calls.length,0);
  pinned=true;const x=await call(token);assert.equal(x.status,200);assert.equal(x.headers.get('Cache-Control'),'private, no-store');assert.deepEqual(await x.json(),{mode:'qualification',enabled:true,reason:'ready'});
  assert.equal(calls.length,1);assert.ok(queries.every(q=>q.startsWith('SELECT')));assert.match(queries.at(-1),/jonaxi_mail_read_v1 LIMIT 1/);
 }finally{globalThis.fetch=old;}
});
