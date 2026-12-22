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

test('private download refuses a same-size modified attachment, missing hash or type mismatch',async()=>{
 const {attachmentDownload}=await import('./attachments.mjs');
 const {createHash}=await import('node:crypto');
 const original=new TextEncoder().encode('%PDF-1.7\ncontenu privé fictif');
 const hash=createHash('sha256').update(original).digest('hex');
 const item={name:'piece.pdf',type:'application/pdf',size:original.byteLength,sha256:hash,data:original};
 const result=await attachmentDownload(item);
 assert.equal(result.status,200);
 assert.equal(result.headers.get('Cache-Control'),'private, no-store');
 assert.equal(result.headers.get('Content-Disposition'),'attachment; filename="piece.pdf"');
 assert.deepEqual(new Uint8Array(await result.arrayBuffer()),original);
 const altered=original.slice();altered[altered.length-1]^=1;
 assert.equal(await attachmentDownload({...item,data:altered}),null);
 assert.equal(await attachmentDownload({...item,sha256:undefined}),null);
 assert.equal(await attachmentDownload({...item,type:'image/jpeg',name:'piece.jpg'}),null);
 assert.equal(await attachmentDownload({...item,name:'piece.jpg'}),null);
});

// Native gates and safety invariants are included in the existing required CI suite.
import './native-relay.test.mjs';
import './protocol.test.mjs';
import './dispatch.test.mjs';
import './broker.test.mjs';
