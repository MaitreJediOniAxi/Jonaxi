import test from 'node:test';
import assert from 'node:assert/strict';
import {rexAppRoute,rexAction,routePath} from './rex-app-adapter.mjs';
const origin='https://jonaxi-test.damiendethoor.workers.dev';
const token='9'.repeat(64), req=(body,withCookie=true)=>new Request(origin+routePath,{method:'POST',
 headers:{Origin:origin,...(withCookie?{Cookie:'__Host-jonaxi='+token}:{})},body});
function setup(check){
 const calls=[];const work=[]; let grants=0;
 const env={AUTH_DB:{},JONAXI_TEST_MODE:'true',P0_COUNCIL_REX_APP:'true',P0_COUNCIL_GRANTS:{prepare(sql){
  assert.match(sql,/g\.revoked=0 AND e\.revoked=0/);
  return {bind(d,scoped,expires,expires2){assert.match(d,/^[0-9a-f]{64}$/);assert.notEqual(d,token);
   assert.equal(scoped,rexAction);assert.equal(expires,expires2);
   return {async first(){return {allowed:check(++grants)?1:0};}};
  }};
 }},P0_COUNCIL_IPHONE_LEDGER:{idFromName(x){return x;},get(x){assert.equal(x,'synthetic-rex-event-20261216-v1');
  return {fetch(r){calls.push(r);return Promise.resolve(new Response(null,{status:200}));}};
 }}};
 return {env,calls,work,ctx:{waitUntil(p){work.push(p);}},auth(db,t){return db===env.AUTH_DB&&t===token;}};
}
test('real app adapter binds existing signed-in cookie to exact TEST grant and object, no configuration change',async()=>{
 const x=setup(()=>true);const r=await rexAppRoute(req(),x.env,x.ctx,x.auth);
 assert.equal(r.status,202);assert.equal(x.work.length,1);await x.work[0];
 assert.equal(x.calls[0].url,'https://council.internal/rex-event-test');
});
test('disabled flags, missing cookie, expired grants or grant revoked before POST never start the ledger',async()=>{
 for(const kind of ['flag','prod','anonymous','expired','revoked','free-text']){
  const x=setup(n=>kind==='revoked'?n===1:kind!=='expired');
  if(kind==='flag')x.env.P0_COUNCIL_REX_APP='false';
  if(kind==='prod')x.env.JONAXI_TEST_MODE='false';
  const r=await rexAppRoute(req(kind==='free-text'?'fictitious payload':undefined,kind!=='anonymous'),x.env,x.ctx,x.auth);
  assert.equal(r.status,404,kind);assert.equal(x.calls.length,0);
 }
});
