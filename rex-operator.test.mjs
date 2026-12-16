import test from 'node:test';
import assert from 'node:assert/strict';
import {rexAppRoute,routePath} from './rex-app-adapter.mjs';
import {sha256} from './p0-inline-grants.js';
const origin='https://jonaxi-test.damiendethoor.workers.dev', token='8'.repeat(64);
const create=(url=origin+routePath, method='POST', headers={},body)=>new Request(url,{method,headers,body});
const post=(header=token,headers={})=>create(origin+routePath,'POST',{Origin:origin,Authorization:'Bearer '+header,...headers});
async function sandbox(override={}){
 const call=[],wait=[];const t=Math.floor(Date.now()/1000);const digest=await sha256(token);
 const env={AUTH_DB:{},P0_COUNCIL_GRANTS:{prepare(){assert.fail('user enrollment touched');}},
  P0_COUNCIL_IPHONE_LEDGER:{idFromName(x){assert.equal(x,'synthetic-rex-event-20261216-v1');return x;},
   get(id){return {fetch:r=>{call.push(r);return Promise.resolve(r.method==='GET'?Response.json({events:[]}):new Response(null,{status:200}));}};}},
  JONAXI_TEST_MODE:'true',P0_COUNCIL_REX_APP:'true',P0_REX_OPERATOR_TEST:digest+':'+(t-10)+':'+(t+50),...override};
 const ctx={waitUntil:p=>wait.push(p)};
 return {env,ctx,call,wait,go:r=>rexAppRoute(r,env,ctx,()=>assert.fail('user session touched'))};
}
test('exact timed machine token uses only the fixed TEST path and no user enrollment',async()=>{
 const x=await sandbox();assert.equal((await x.go(post())).status,202);
 await x.wait[0];assert.equal(x.call[0].url,'https://council.internal/rex-event-test');assert.equal(x.call[0].headers.has('Authorization'),false);
 const r=await x.go(create(origin+routePath+'?after=0','GET',{Authorization:'Bearer '+token}));
 assert.equal(r.status,200);assert.deepEqual((await r.json()).items,[]);assert.equal(x.call.length,2);
});
test('wrong, absent, premature, overlong, or expired token, or any cookie, causes no dispatch',async()=>{
 const now=Math.floor(Date.now()/1000),key=await sha256(token);
 for(const [req,settings] of [[post('0'.repeat(64)),{}],[post(token,{Cookie:'x=y'}),{}],
 [post(),{P0_REX_OPERATOR_TEST:''}],[post(),{P0_REX_OPERATOR_TEST:key+':'+(now-60)+':'+now}],
 [post(),{P0_REX_OPERATOR_TEST:key+':'+(now+5)+':'+(now+20)}],[post(),{P0_REX_OPERATOR_TEST:key+':'+(now-1)+':'+(now+650)}],
 [post(),{P0_COUNCIL_REX_APP:'false'}],[post(),{JONAXI_TEST_MODE:'false'}]]){
  const x=await sandbox(settings);assert.equal((await x.go(req)).status,404);assert.equal(x.call.length,0);
 }
});
test('other paths, host, body, cross-site, or cursor do not pass the synthetic endpoint',async()=>{
 const x=await sandbox();const h={Origin:origin,Authorization:'Bearer '+token};
 for(const r of [post(token,{'Sec-Fetch-Site':'cross-site'}),create(origin+routePath,'POST',h,'anything'),
  create(origin+'/api/actions','POST',h),create(origin+routePath+'?after=-1','GET',h),
  create('https://jonaxi-api.damiendethoor.workers.dev'+routePath,'POST',h)]){
  assert.equal((await x.go(r)).status,404);
 }assert.equal(x.call.length,0);
});

test('operator preflight independently validates the credential and the fixed registry read without publishing',async()=>{
 const x=await sandbox();
 const probe=(key=token,method='GET',opt={})=>create(origin+routePath+'?after=0',method,
  {Authorization:'Bearer '+key,'X-Jonaxi-REX-Control':'preflight',...opt});
 for(const r of [probe('f'.repeat(64)),probe(token,'POST'),probe(token,'GET',{'Sec-Fetch-Site':'cross-site'})]){
  assert.equal((await x.go(r)).status,404);
 }assert.equal(x.call.length,0);
 const response=await x.go(probe());
 assert.deepEqual(await response.json(),{fixture:true,operator:'verified',binding:'empty'});
 assert.equal(x.call.length,1);assert.equal(x.call[0].method,'GET');assert.equal(x.wait.length,0);
 x.env.P0_COUNCIL_IPHONE_LEDGER.get=()=>({fetch(){throw Error('opaque transport');}});
 const down=await x.go(probe());assert.deepEqual(await down.json(),{fixture:true,operator:'verified',binding:'unavailable'});
});
