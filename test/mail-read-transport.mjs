import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {MAIL_READ_SITE_ORIGIN as origin,transportReady,isReadWakeReady,wakeReadRequest} from '../web-modules/mail-read-transport.mjs';
const now=Date.parse('2026-12-30T16:30:00Z'),clock=()=>now,key='a'.repeat(64),service='fixture-only-service',requestId='c1942551-b2da-4023-8a3d-66bd105d0001';
const env={JONAXI_MAIL_READ_SITE_ORIGIN:origin,JONAXI_MAIL_READ_BRIDGE_KEY:key,JONAXI_MAIL_READ_SITE_SERVICE:service};
test('exact registered owner-private Site origin pinned; alternate suffix, path, slash, query, port, userinfo, http and other Sites refused',()=>{
 assert.equal(origin,'https://jonaxi-mail-read.scentedivy65.chatgpt.site');assert.equal(transportReady(env),true);
 for(const x of [origin+'/',origin+'/path',origin+'?x=1',origin+':443',origin+'#fragment',origin.replace('https:','http:'),origin.replace('mail-read','mail-read-2'),origin.replace('scentedivy65','other'),origin.replace('https://','https://user@'),origin.replace('mail-read','dialogue-prive-axi')])assert.equal(transportReady({...env,JONAXI_MAIL_READ_SITE_ORIGIN:x}),false,x);
 for(const e of [{...env,JONAXI_MAIL_READ_SITE_SERVICE:key},{...env,JONAXI_PWA_BRIDGE_KEY:key},{...env,JONAXI_PWA_DIALOGUE_SERVICE:service},{...env,JONAXI_PWA_ONI_SERVICE:service},{...env,JONAXI_PWA_COUNCIL_SERVICE:service},{...env,JONAXI_PWA_PILOTAGE_SERVICE:service},{...env,JONAXI_MAIL_READ_SITE_SERVICE:undefined}])assert.equal(transportReady(e),false);
});
test('signed payload only exact ready/wake, UUID and expiry, dedicated service, independent nonce and HMAC; no private message data',async()=>{
 const seen=[];const read=async(url,o)=>{
  const path=new URL(url).pathname,body=JSON.parse(o.body);
  assert.equal(url,origin+path);assert.equal(o.method,'POST');assert.equal(o.redirect,'manual');
  assert.equal(o.headers['OAI-Sites-Authorization'],'Bearer '+service);assert.equal(o.headers['X-Mail-Read-Time'],String(now));
  const nonce=o.headers['X-Mail-Read-Nonce'];assert.match(nonce,/^[a-f0-9]{32}$/);assert.equal(seen.includes(nonce),false);seen.push(nonce);
  const digest=createHash('sha256').update(o.body).digest('hex');
  assert.equal(o.headers['X-Mail-Read-Mac'],createHmac('sha256',key).update(JSON.stringify(['jonaxi-mail-read-wake-v1',path,now,nonce,digest])).digest('hex'));
  if(path==='/mail-read-bridge/ready'){assert.deepEqual(body,{});return Response.json({ready:true})}
  assert.equal(path,'/mail-read-bridge/wake');assert.deepEqual(body,{requestId,expires:now+300000});return Response.json({requestId,accepted:true});
 };
 assert.equal(await isReadWakeReady(env,{read,clock}),true);assert.equal(await wakeReadRequest(env,{requestId,expires:now+300000},{read,clock}),true);assert.equal(seen.length,2);
 for(const expires of [now-1,now+300001,undefined])assert.equal(await wakeReadRequest(env,{requestId,expires},{read,clock}),false);
 assert.equal(await wakeReadRequest(env,{requestId:'bad',expires:now+1000},{read,clock}),false);
 assert.equal(seen.length,2);
});
test('refuse manual 3xx or opaqueredirect or followed redirect, never parse body or forward to alternate destination',async()=>{
 for(const r of [new Response(null,{status:302,headers:{Location:'https://other.invalid/private'}}),{status:307,ok:false,json(){throw Error('do not parse')}},{type:'opaqueredirect',status:0,ok:false,json(){throw Error('do not parse')}},{status:200,ok:true,redirected:true,json(){throw Error('do not parse')}},{status:200,ok:true,url:'https://other.invalid/private',json(){throw Error('do not parse')}}]){
  let count=0;const read=async(url,o)=>{count++;assert.equal(o.redirect,'manual');assert.ok(url===origin+'/mail-read-bridge/ready'||url===origin+'/mail-read-bridge/wake');return r};
  assert.equal(await isReadWakeReady(env,{read,clock}),false);assert.equal(await wakeReadRequest(env,{requestId,expires:now+1000},{read,clock}),false);assert.equal(count,2);
 }
 let calls=0;const read=async()=>{calls++;throw Error('unreachable')};assert.equal(await isReadWakeReady({...env,JONAXI_MAIL_READ_SITE_ORIGIN:origin+'/other'},{read,clock}),false);assert.equal(calls,0);
});
test('source route, dedicated D1 migration and tracked configuration qualification only; Worker unchanged UI entry and no global claim',async()=>{
 const {readFileSync}=await import('node:fs');const file=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
 const worker=file('worker.js'),relay=file('web-modules/mail-read-relay.mjs'),schema=file('mail-read-schema.sql'),cfg=JSON.parse(file('wrangler.jsonc'));
 assert.match(worker,/if\(mailReadPath\(url\.pathname\)\)return mailReadRoute\(request,env,\{owner:\(\)=>verifiedOwner\(env,token\),readFolder:readMailFolder\}\)/);
 assert.match(worker,/return messagerieRoute\(request,env,token,reply,\{owner:\(\)=>verifiedOwner\(env,token\)\}\)/);
 assert.doesNotMatch(relay,/CREATE\s+TABLE/i);assert.match(schema,/CREATE TABLE IF NOT EXISTS jonaxi_mail_read_v1/);assert.match(schema,/UNIQUE\(target,epoch\)/);
 assert.equal(cfg.d1_databases.find(d=>d.binding==='AUTH_DB').database_name,'jonaxi-auth');
 assert.equal(cfg.vars.JONAXI_ENABLE_MAIL_READ_RELAY,'qualification');
 assert.equal(Object.keys(cfg.vars).some(k=>k.startsWith('JONAXI_MAIL_READ_')),false);
});
