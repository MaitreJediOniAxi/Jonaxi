import {test} from 'node:test';
import assert from 'node:assert/strict';
import {signedRelayRequest,verifyRelayRequest,createCapability,verifyCapability,allowedCallback} from './protocol.mjs';
const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const fake=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const now=Date.now(),turn='1'.repeat(32),nonce='2'.repeat(32);
const payload={agent:'axi',subscription_id:'sub_'+'a'.repeat(40),url:'https://connectors.api.openai.com/webhook/mcp-events/fixture',secret:'whsec_'+btoa('x'.repeat(32)),expires_at:now+3600000};
function store(){const seen=new Set();return async(n)=>{if(seen.has(n))return false;seen.add(n);return true}}
test('signed register bound to path, origin, exact body and nonce',async()=>{
 const consume=store(),r=await signedRelayRequest(privateKey,'register',payload,now,nonce);
 assert.deepEqual(await verifyRelayRequest(r.clone(),publicKey,consume,now),{operation:'register',payload});
 assert.equal(await verifyRelayRequest(r.clone(),publicKey,consume,now),null);
 assert.equal(await verifyRelayRequest(new Request(r.url.replace('/register','/revoke'),{method:'POST',headers:r.headers,body:await r.clone().text()}),publicKey,store(),now),null);
 assert.equal(await verifyRelayRequest(new Request(r.url.replace('jonaxi-api','jonaxi-test'),{method:'POST',headers:r.headers,body:await r.clone().text()}),publicKey,store(),now),null);
 assert.equal(await verifyRelayRequest(new Request(r.url,{method:'POST',headers:r.headers,body:JSON.stringify({...payload,agent:'oni'})}),publicKey,store(),now),null);
 assert.equal(await verifyRelayRequest(r.clone(),fake.publicKey,store(),now),null);
 assert.equal(await verifyRelayRequest(r.clone(),publicKey,store(),now+90001),null);
});
test('refuse unverified destinations and unknown fields, no actual network',async()=>{
 for(const url of ['http://connectors.api.openai.com/webhook/mcp-events/fixture','https://connectors.api.openai.com.evil.example/webhook/mcp-events/fixture','https://127.0.0.1/webhook/mcp-events/fixture','https://connectors.api.openai.com/webhook/mcp-events/fixture?secret=x','https://connectors.api.openai.com/other/fixture']){assert.equal(allowedCallback(url),false);await assert.rejects(signedRelayRequest(privateKey,'register',{...payload,url},now))}
 await assert.rejects(signedRelayRequest(privateKey,'register',{...payload,privateText:'forbidden'},now));
 await assert.rejects(signedRelayRequest(privateKey,'register',{...payload,expires_at:now+5*3600000},now));
});
test('capability cannot read or reply for another role or turn, expires and hash is persisted only',async()=>{
 const {record,token}=await createCapability('axi',turn,now);
 assert(!JSON.stringify(record).includes(token));
 assert.equal(await verifyCapability(record,'axi',turn,token,now),true);
 assert.equal(await verifyCapability(record,'oni',turn,token,now),false);
 assert.equal(await verifyCapability(record,'axi','3'.repeat(32),token,now),false);
 assert.equal(await verifyCapability(record,'axi',turn,'1'.repeat(64),now),false);
 assert.equal(await verifyCapability(record,'axi',turn,token,now+300000),false);
 const p={agent:'axi',turn,token,response:'Réponse fictive'};
 const r=await signedRelayRequest(privateKey,'reply',p,now);
 assert.deepEqual(await verifyRelayRequest(r,publicKey,store(),now),{operation:'reply',payload:p});
 await assert.rejects(signedRelayRequest(privateKey,'reply',{...p,response:'x'.repeat(1201)},now));
});
