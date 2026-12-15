import assert from 'node:assert/strict';
import {inAppCouncil,modelRepliesPath} from '../p0-inline-route.js';
import {sha256,clock} from '../p0-inline-grants.js';
import {actionId} from '../inapp-contract/resume.mjs';
const origin='https://jonaxi-test.damiendethoor.workers.dev',token='a'.repeat(64),digest=await sha256(token);
const events=Array.from({length:8},(_,i)=>({seq:i+1,actor:i%2===0?'master':i%4===1?'axi':'oni',client_id:'smoke-'+(i%2===0?'reserve':'reply')+'-'+Math.floor(i/2),body:i%2===0?'DO NOT EXPOSE':'Réponse fictive '+i}));
let ledgerReads=0,mode='ok',grants=0;
const env={JONAXI_TEST_MODE:'true',P0_COUNCIL_INLINE_FIXTURE:'true',
 AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})}}}}},
 P0_COUNCIL_GRANTS:{prepare(){return {bind(){return {first:async()=>({action_id:actionId,session_digest:digest,member_id:'maitre-jedi',expires_at:clock()+60,revoked:mode==='revoked'&&++grants>1?1:0})}}}}},
 P0_COUNCIL_IPHONE_LEDGER:{idFromName(name){assert.equal(name,'synthetic-355af0010000000000000022');return name},get(){return {async fetch(req){
   assert.equal(req.method,'GET');const url=new URL(req.url);assert.equal(url.origin,'https://council.internal');assert.equal(url.pathname,'/history');ledgerReads++;const after=+url.searchParams.get('after');
   return Response.json({events:events.filter(e=>e.seq>after).map(e=>({...e,client_id:mode==='bad'&&e.seq===4?'unapproved':e.client_id}))})
 }}}}};
const hit=(suffix='?after=0',opts={})=>inAppCouncil(new Request((opts.origin??origin)+modelRepliesPath+suffix,{method:opts.method??'GET',headers:opts.headers??{}}),env,opts.token??token);
assert.equal((await hit('?after=0',{origin:'https://example.test'})).status,404);
assert.equal((await hit('?after=0',{method:'POST'})).status,404);
assert.equal((await hit('?after=0',{token:'bad'})).status,404);
assert.equal((await hit('?after=0',{headers:{'Sec-Fetch-Site':'cross-site'}})).status,404);
for(const suffix of ['','?after=1','?after=02','?after=0&fixture=arbitrary','?after=0&after=2'])assert.equal((await hit(suffix)).status,404);
assert.equal(ledgerReads,0);
const first=await (await hit()).json();
assert.deepEqual(first.items.map(x=>x.seq),[2,4,6,8]);
assert.equal(first.nextCursor,8);
assert.equal(first.agentsConnected,false);
assert(!JSON.stringify(first).includes('DO NOT EXPOSE'));
assert(!JSON.stringify(first).includes('smoke-reply'));
const rest=await (await hit('?after=4')).json();
assert.deepEqual(rest.items.map(x=>x.seq),[6,8]);
assert.deepEqual((await (await hit('?after=8')).json()).items,[]);
mode='bad';assert.equal((await hit()).status,404);
mode='revoked';assert.equal((await hit()).status,404);
console.log('Fixed private room, four allowlisted TEST replies, cursor, no reservations, wrong origin/method/token/query denied, grant rechecked.');
