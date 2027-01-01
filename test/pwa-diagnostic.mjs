import test from 'node:test';
import assert from 'node:assert/strict';
import {diagnostic} from '../pwa-diagnostic.mjs';
import {signature,hashBody} from '../bridge-shared.mjs';
import worker from '../worker.js';
const host='https://jonaxi-api.damiendethoor.workers.dev',version='V1.49.157',names=['dialogue','conseil','pilotage'],titles={dialogue:'Dialogue privé · JONAXI',conseil:'JONAXI — Conseil Jedi',pilotage:'JONAXI — Cockpit de pilotage'},keys={dialogue:'a'.repeat(64),conseil:'b'.repeat(64),pilotage:'c'.repeat(64)};
const env={JONAXI_COUNCIL_ORIGIN_VERIFIED:'true',JONAXI_PWA_ROUTING_ACTIVE:'true',AUTH_DB:{prepare(){throw Error('diagnostic must not access session DB')}}};
for(const n of names){env['JONAXI_PWA_'+n.toUpperCase()+'_KEY']=keys[n];env['JONAXI_PWA_'+n.toUpperCase()+'_SERVICE']='fixture-service-token-'+n;}
const path=n=>'/api/pwa-diagnostic/'+n;
const shell=n=>'<title>'+titles[n]+'</title><body><nav aria-label="'+(n==='conseil'?'Navigation JONAXI':'Raccourcis JONAXI')+'"></nav>PRIVATE_FIXTURE</body>';
const html=(text,status=200,headers={})=>new Response(text,{status,headers:{'Content-Type':'text/html;charset=UTF-8',...headers}});
const signed=async(n,stamp=Date.now(),nonce='d'.repeat(32),signPath=path(n))=>({'X-Jonaxi-Diagnostic-Time':String(stamp),'X-Jonaxi-Diagnostic-Nonce':nonce,'X-Jonaxi-Diagnostic-Mac':await signature(keys[n],'GET',signPath,stamp,nonce,'',await hashBody(new ArrayBuffer(0)))});
const call=(n,headers,fetcher,overrides={},requestOptions={},url=host+path(n))=>diagnostic(new Request(url,{...requestOptions,headers}),{...env,...overrides},fetcher,version);
const strict=(x,n,qualified,status,routingActive=true,serviceConfigured=true)=>{assert.deepEqual(Object.keys(x).sort(),['at','bridgeReady','module','ms','qualified','routingActive','serviceConfigured','status','version']);assert.equal(x.routingActive,routingActive);assert.equal(x.serviceConfigured,serviceConfigured);assert.equal(x.bridgeReady,qualified);assert.equal(x.module,n);assert.equal(x.version,version);assert.equal(x.status,status);assert.equal(x.qualified,qualified);assert.ok(Number.isSafeInteger(x.ms)&&x.ms>=0);assert.equal(new Date(x.at).toISOString(),x.at);assert.ok(JSON.stringify(x).length<4096);assert.doesNotMatch(JSON.stringify(x),/PRIVATE_FIXTURE|fixture-service|https:|token|key/i);};
test('Three fixed services: exact signed GET only, independent module/path, strict metadata, no session/cookie',async()=>{
 let calls=0;
 const live=await (await worker.fetch(new Request(host+'/health/version'),env)).json();assert.equal(live.version,version);
 const before=globalThis.fetch;
 globalThis.fetch=async (u,o)=>{calls++;const n=new URL(u).pathname.split('/')[2];assert.ok(names.includes(n));assert.equal(new URL(u).pathname,'/pwa-bridge/'+n+'/');assert.equal(new URL(u).search,'');assert.equal(o.method,'GET');if(o.redirect==='error')throw new TypeError('fixture old runtime rejects redirect error');assert.equal(o.redirect,'manual');assert.equal(o.headers.Cookie,undefined);assert.equal(o.headers.Origin,undefined);assert.equal(o.headers['OAI-Sites-Authorization'],'Bearer fixture-service-token-'+n);
 const stamp=Number(o.headers['X-Jonaxi-Bridge-Time']),nonce=o.headers['X-Jonaxi-Bridge-Nonce'];assert.equal(o.headers['X-Jonaxi-Bridge-Mac'],await signature(keys[n],'GET','/',stamp,nonce,'',await hashBody(new ArrayBuffer(0))));return html(shell(n));};
 try{for(const n of names){const headers=await signed(n);const r=await worker.fetch(new Request(host+path(n),{headers}),env);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('Set-Cookie'),null);strict(await r.json(),n,true,200);assert.notEqual(headers['X-Jonaxi-Diagnostic-Mac'],await signature(keys[n],'GET','/',Number(headers['X-Jonaxi-Diagnostic-Time']),headers['X-Jonaxi-Diagnostic-Nonce'],'',await hashBody(new ArrayBuffer(0))));}assert.equal(calls,3);}finally{globalThis.fetch=before}
});
test('Reject unsigned/cross-module/cross-route/stale/query/Origin/browser auth/TEST/method, zero upstream calls',async()=>{
 let calls=0;const f=async()=>{calls++;throw Error('unexpected upstream')};const h=await signed('dialogue');
 for(const [headers,status] of [[{},403],[await signed('conseil'),403],[await signed('dialogue',Date.now()-31000),403],[await signed('dialogue',Date.now()+31000),403],[await signed('dialogue',Date.now(),'d'.repeat(32),'/'),403],[{...h,Origin:'https://example.invalid'},403],[{...h,Cookie:'fixture'},403],[{...h,Authorization:'Bearer fixture'},403],[{...h,'Content-Type':'text/plain'},403],[{...h,'Content-Length':'2'},403],[{...h,'X-Jonaxi-Diagnostic-Time':'0'+h['X-Jonaxi-Diagnostic-Time']},403]])assert.equal((await call('dialogue',headers,f)).status,status);
 assert.equal((await call('dialogue',h,f,{}, {},host+path('dialogue')+'?path=/mcp')).status,404);
 assert.equal((await call('dialogue',h,f,{}, {},'https://example.invalid'+path('dialogue'))).status,404);
 assert.equal((await call('dialogue',h,f,{}, {},host+'/api/pwa-diagnostic/oni')).status,404);
 assert.equal((await call('dialogue',h,f,{JONAXI_TEST_MODE:'true'})).status,404);
 assert.equal((await call('dialogue',h,f,{}, {method:'POST'})).status,404);
 assert.equal(calls,0);
});
test('Configuration inactive/missing and qualification failures never return shell or follow redirects',async()=>{
 let calls=0;const f=async()=>{calls++;return html(shell('dialogue'))};
 for(const [ov,routing,configured] of [
 [{JONAXI_PWA_ROUTING_ACTIVE:'false'},false,true],
 [{JONAXI_PWA_DIALOGUE_SERVICE:undefined},true,false],
 [{JONAXI_PWA_DIALOGUE_SERVICE:'short'},true,false],
 [{JONAXI_PWA_ROUTING_ACTIVE:'false',JONAXI_PWA_DIALOGUE_SERVICE:undefined},false,false]
 ]){
 const r=await call('dialogue',await signed('dialogue'),f,ov);assert.equal(r.status,200);strict(await r.json(),'dialogue',false,null,routing,configured);
 }assert.equal(calls,0);
 const fixtures=[
 [html('<title>'+titles.dialogue+'</title><body>PRIVATE_FIXTURE</body>'),200],
 [html(shell('conseil')),200],
 [html(shell('dialogue').replace('aria-label=','data-aria-label=')),200],
 [html('<body><title>'+titles.dialogue+'</title><nav aria-label="Raccourcis JONAXI"></nav></body>'),200],
 [html(shell('dialogue').replace('</body>','')),200],
 [html(shell('dialogue').replace('</nav>','</nav><nav></nav>')),200],
 [html(shell('dialogue'),201),201],
 [html(shell('dialogue'),302,{Location:'https://example.invalid'}),302],
 [html(shell('dialogue'),200,{'Content-Type':'text/plain'}),200],
 [html(shell('dialogue'),200,{'Content-Length':String(2097153)}),200],
 [html(shell('dialogue')+'x'.repeat(2097153)),200],
 [new Response(Uint8Array.from([255]),{headers:{'Content-Type':'text/html'}}),200]
 ];
 for(const [upstream,status] of fixtures){const r=await call('dialogue',await signed('dialogue'),async(_u,o)=>{assert.equal(o.redirect,'manual');return upstream});assert.equal(r.headers.get('Location'),null);strict(await r.json(),'dialogue',false,status);}
 const x=await call('dialogue',await signed('dialogue'),async()=>{throw Error('fixture redirect rejected')});strict(await x.json(),'dialogue',false,null);
});
test('Existing signed GET replay window remains read-only, scope fixed; expiry blocks upstream',async()=>{
 const h=await signed('dialogue');let calls=0;const f=async()=>{calls++;return html(shell('dialogue'))};
 strict(await (await call('dialogue',h,f)).json(),'dialogue',true,200);
 strict(await (await call('dialogue',h,f)).json(),'dialogue',true,200);
 assert.equal(calls,2);assert.equal((await call('dialogue',await signed('dialogue',Date.now()-31000),f)).status,403);assert.equal(calls,2);
});
test('Real 6s deadline covers frozen fetch, body read and non-resolving cancel',async()=>{
 let cancellations=0;
 const f=async()=>new Promise(()=>{});
 const body=async()=>({status:200,headers:new Headers({'Content-Type':'text/html'}),body:{getReader:()=>({read:()=>new Promise(()=>{}),cancel:()=>{cancellations++;return new Promise(()=>{})},releaseLock(){}})}});
 const start=performance.now();const [a,b]=await Promise.all([call('dialogue',await signed('dialogue'),f),call('conseil',await signed('conseil'),body)]);
 const ms=performance.now()-start;assert.ok(ms>=5800&&ms<6500,'deadline elapsed '+ms);assert.equal(cancellations,1);
 strict(await a.json(),'dialogue',false,null);strict(await b.json(),'conseil',false,200);
});

test('Unqualified Conseil origin is OFF for absent and false; strictly no upstream',async()=>{
 let calls=0; const f=async()=>{calls++;throw Error('no upstream allowed')};
 for(const value of [undefined,'false']){
  const r=await call('conseil',await signed('conseil'),f,{JONAXI_COUNCIL_ORIGIN_VERIFIED:value});
  assert.equal(r.status,200);strict(await r.json(),'conseil',false,null,false,true);
 }assert.equal(calls,0);
});
