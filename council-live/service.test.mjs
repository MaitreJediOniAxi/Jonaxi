import test from 'node:test';
import assert from 'node:assert/strict';
import {productionGateway,origin,path} from './service.mjs';
const request=(site=origin,q='?after=0',init={})=>new Request(site+path+q,init);
const post=(opts={})=>request(origin,'',{method:'POST',body:JSON.stringify({id:'1'.repeat(32),text:'Fictif'}),headers:{Origin:origin,'Content-Type':'application/json'},...opts});
function setup(){const calls=[];return {calls,rooms:{idFromName(x){calls.push(x);return x;},get(){return {async fetch(x){calls.push(x);return Response.json({ok:true});}};}}};}
test('wrong environment, origin, bearer, unauthenticated and cross-site requests never reach storage',async()=>{
 const x=setup(), ok=async()=>true, base={enabled:true,ownerSession:ok,rooms:x.rooms};
 for(const [req,ctx] of [[request(),{...base,ownerSession:async()=>false}],[request(),{...base,testMode:true}],
 [request('https://jonaxi-test.damiendethoor.workers.dev'),base],[request(origin,'?after=0',{headers:{Authorization:'Bearer fake'}}),base],
 [request(origin,'?after=0',{headers:{'Sec-Fetch-Site':'cross-site'}}),base],[request(),{...base,enabled:false}]]){
  assert.equal((await productionGateway(ctx)(req)).status,404);
 }
 assert.deepEqual(x.calls,[]);
});
test('a session must remain valid while reading, then refuse replay to a third-party origin',async()=>{
 const x=setup();let n=0;const spec={enabled:true,rooms:x.rooms,ownerSession:async()=>++n===1};
 assert.equal((await productionGateway(spec)(request())).status,404);
 assert.equal(x.calls[1].url,'https://council-live.internal/history?after=0');
 const out=await productionGateway({...spec,ownerSession:async()=>true})(post({headers:{Origin:'https://example.com','Content-Type':'application/json'}}));
 assert.equal(out.status,404);assert.equal(x.calls.length,2);
});
test('bounded owner message has one isolated destination; no user supplied room',async()=>{
 const x=setup(),g=productionGateway({enabled:true,rooms:x.rooms,ownerSession:async()=>true});
 assert.equal((await g(post())).status,200);
 assert.equal(x.calls[0],'jonaxi-owner-council-live-v1');
 assert.equal(x.calls[1].url,'https://council-live.internal/turn');
 assert.equal((await g(post({body:JSON.stringify({id:'x',text:'Fictif',room:'test'})}))).status,400);
 assert.equal((await g(post({body:JSON.stringify({id:'x',text:'a'.repeat(2100)})}))).status,400);
 assert.equal(x.calls.length,2);
});
