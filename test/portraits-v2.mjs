import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hashBody,signature} from '../bridge-shared.mjs';
import {portraitV2BridgePath,portraitV2Enabled,portraitV2Path,rewritePortraitV2References} from '../portrait-v2-paths.mjs';
import {privatePortraitV2,adapt} from '../pwa-other-gateway.mjs';
import {adaptPage} from '../pwa-dialogue-gateway.mjs';
import {adaptOni} from '../pwa-oni-gateway.mjs';
import {liveView} from '../council-live/view.mjs';
import {themeV8Css} from '../web-shell/theme-v8.mjs';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const key='a'.repeat(64), service='fixture-only-not-real-service-key';
const env={JONAXI_PORTRAITS_V2_DISPLAY:'true',JONAXI_PWA_ROUTING_ACTIVE:'true',JONAXI_COUNCIL_ORIGIN_VERIFIED:'true',COUNCIL_OWNER_DB_PINNED:'true',JONAXI_PWA_CONSEIL_KEY:key,JONAXI_PWA_CONSEIL_SERVICE:service};
const fixture=new Uint8Array([82,73,70,70,4,0,0,0,87,69,66,80]); // synthetic marker, no real artwork
const digest=await hashBody(fixture);
const headers={'Content-Type':'image/webp','Content-Length':String(fixture.length),'X-Jonaxi-Asset-SHA256':digest,'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const req=(role='axi',options={},base=origin,tail='')=>new Request(base+'/assets/agent-portrait/'+role+tail,options);
const answer=(over={},status=200,body=fixture)=>new Response(body,{status,headers:{...headers,...over}});
const ok=async()=>true;
test('exact roles, enabled release config with OFF guards and narrow pin, no V1 figure route or asset metadata expansion',async()=>{
 const cfg=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
 assert.equal(cfg.vars.JONAXI_PORTRAITS_V2_DISPLAY,'true');
 assert.equal(portraitV2Enabled(env),true);
 assert.equal(portraitV2BridgePath('/assets/agent-portrait/axi'),'/assets/identity-portraits-v2/axi.webp');
 assert.equal(portraitV2BridgePath('/assets/agent-portrait/oni'),'/assets/identity-portraits-v2/oni.webp');
 for(const p of ['/assets/challenge/axi-figure','/assets/agent-portrait/claude','/assets/identity-portraits-v2/axi.webp','/assets/agent-portrait/axi/'])assert.equal(portraitV2Path(p),false);
 let calls=0;for(const e of [{...env,JONAXI_PORTRAITS_V2_DISPLAY:'false'},{...env,JONAXI_TEST_MODE:'true'},{...env,COUNCIL_OWNER_DB_PINNED:'false'},{...env,JONAXI_PORTRAITS_V2_INSTALL:'true'},{...env,JONAXI_PWA_ROUTING_ACTIVE:'false'},{...env,JONAXI_COUNCIL_ORIGIN_VERIFIED:'false'}])assert.equal((await privatePortraitV2(req(),e,()=>{calls++;return true},()=>{calls++;return answer()})).status,404);assert.equal(calls,0);
});
test('both exact signed GETs, distinct role paths and nonce, verify only, no returned digest and no-store',async()=>{
 const calls=[];let ownerReads=0;for(const role of ['axi','oni']){
  const r=await privatePortraitV2(req(role),env,async()=>{ownerReads++;return true},async (u,o)=>{
   const path='/assets/identity-portraits-v2/'+role+'.webp';assert.equal(u,'https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site/pwa-bridge/conseil'+path);
   assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');assert.equal(o.body,undefined);
   const h=o.headers;assert.equal(h['OAI-Sites-Authorization'],'Bearer '+service);assert.match(h['X-Jonaxi-Bridge-Nonce'],/^[a-f0-9]{32}$/);
   assert.equal(h['X-Jonaxi-Bridge-Mac'],await signature(key,'GET',path,Number(h['X-Jonaxi-Bridge-Time']),h['X-Jonaxi-Bridge-Nonce'],'',await hashBody(new Uint8Array(0))));calls.push(h['X-Jonaxi-Bridge-Nonce']);return answer();
  });
  assert.equal(r.status,200);assert.equal(r.headers.get('Content-Type'),'image/webp');assert.equal(r.headers.get('Cache-Control'),'private, no-store');assert.equal(r.headers.get('Cross-Origin-Resource-Policy'),'same-origin');assert.equal(r.headers.get('X-Jonaxi-Asset-SHA256'),null);assert.deepEqual(new Uint8Array(await r.arrayBuffer()),fixture);
 }assert.equal(ownerReads,4);assert.equal(new Set(calls).size,2);
});
test('reject role not exact, post/head, cross-site, query, credentials and range before upstream; revoked owner fails closed',async()=>{
 let calls=0;const upstream=async()=>{calls++;return answer()};
 const cases=[req('claude'),req('axi',{method:'POST'}),req('axi',{method:'HEAD'}),req('axi',{headers:{'Sec-Fetch-Site':'cross-site'}}),req('axi',{headers:{'Sec-Fetch-Site':'same-site'}}),req('axi',{headers:{Origin:'https://example.invalid'}}),req('axi',{},origin,'?x=1'),req('axi',{},origin,'#frag'),req('axi',{},'https://example.invalid'),req('axi',{headers:{Range:'bytes=0-1'}}),req('axi',{headers:{Authorization:'Bearer fixture'}}),req('axi',{headers:{'OAI-Sites-Authorization':'fixture'}}),req('axi',{headers:{'X-Jonaxi-Bridge-Mac':'fixture'}})];
 for(const r of cases)assert.equal((await privatePortraitV2(r,env,ok,upstream)).status,404);
 assert.equal((await privatePortraitV2(req(),env,async()=>false,upstream)).status,404);assert.equal(calls,0);
 let reads=0;assert.equal((await privatePortraitV2(req(),env,async()=>++reads===1,upstream)).status,503);assert.equal(calls,1);assert.equal(reads,2);
});
test('no forwarding of unsafe or tampered upstream metadata, no fallback on failure',async()=>{
 for(const [over,status,body] of [
  [{'Content-Type':'image/jpeg'},200,fixture],[{'Content-Length':'524289'},200,fixture],[{'Content-Length':'11'},200,fixture],[{'Content-Length':'000012'},200,fixture],[{'X-Jonaxi-Asset-SHA256':'b'.repeat(64)},200,fixture],[{'Cache-Control':'public, private, no-store'},200,fixture],[{'Cache-Control':'private, no-storex'},200,fixture],[{'Cross-Origin-Resource-Policy':'cross-origin'},200,fixture],[{'X-Content-Type-Options':'invalid'},200,fixture],[{'Referrer-Policy':'unsafe-url'},200,fixture],[{'Content-Encoding':'gzip'},200,fixture],[{'Content-Range':'bytes 0-11/13'},200,fixture],[{Location:'https://example.invalid'},302,fixture],[{},404,fixture],[{},200,new Uint8Array(13)],[{},200,new Uint8Array(11)],[{},200,new Uint8Array(12)]
 ]){const r=await privatePortraitV2(req(),env,ok,()=>answer(over,status,body));assert.equal(r.status,503);assert.equal(r.headers.get('Location'),null);assert.equal(r.headers.get('X-Jonaxi-Asset-SHA256'),null);assert.equal((await r.arrayBuffer()).byteLength,0)}
});
test('PWA source adaptation exact only: both Conseil CSS and private shortcut images, no V1 figure or unknown route',()=>{
 const source='<style>.a{background:url(\'/assets/identity-portraits-v2/axi.webp\')}.o{background:url(\'/assets/identity-portraits-v2/oni.webp\')}</style><img src="/assets/identity-portraits-v2/oni.webp"><img src="/assets/identity-portraits-v2/axi.webp"><img data-src="/assets/identity-portraits-v2/axi.webp"><img src="/assets/identity-portraits-v2/axe.webp"><img src="/assets/identity-portraits-v2/axi.webp?other=1"><img src="/assets/axi-identity-v1/figure.webp">';
 const s=rewritePortraitV2References(source);assert.match(s,/url\('\/assets\/agent-portrait\/axi'\)/);assert.match(s,/url\('\/assets\/agent-portrait\/oni'\)/);
 assert.match(s,/<img src="\/assets\/agent-portrait\/axi">/);assert.match(s,/<img src="\/assets\/agent-portrait\/oni">/);
 assert.match(s,/data-src="\/assets\/identity-portraits-v2\/axi.webp"/);assert.match(s,/axe.webp/);assert.match(s,/axi.webp\?other=1/);assert.match(s,/axi-identity-v1\/figure.webp/);
 for(const fn of [h=>adapt('conseil',h),h=>adaptPage(h),h=>adaptOni(h)]){const x=fn('<html><body>'+source+'</body></html>');assert.match(x,/src="\/assets\/agent-portrait\/axi"/);assert.match(x,/src="\/assets\/agent-portrait\/oni"/);assert.match(x,/url\('\/assets\/agent-portrait\/axi'\)/);assert.match(x,/url\('\/assets\/agent-portrait\/oni'\)/)}
});
test('legacy direct shell V2 has both local portraits and initial fallback, OFF unchanged, home and badges have initial fallbacks',async()=>{
 const old=await liveView({axiIdentityEnabled:false}).text(),updated=await liveView({portraitsV2Enabled:true}).text();assert.doesNotMatch(old,/portrait-v2-frame/);
 assert.match(updated,/A<img class="avatar"[^>]+src="\/assets\/agent-portrait\/axi"/);assert.match(updated,/O<img class="avatar"[^>]+src="\/assets\/agent-portrait\/oni"/);
 assert.match(updated,/portrait-v2-frame img/);assert.match(updated,/img.complete&&!img.naturalWidth/);
 assert.match(cockpitMarkup(),/img\.replaceWith\(fallback\)/);assert.match(themeV8Css,/\.v8-portrait-row \.portrait-initial\[data-agent=axi\]/);assert.match(themeV8Css,/\.v8-portrait-row \.portrait-initial\[data-agent=oni\]/);
 const version=await (await worker.fetch(new Request(origin+'/health/version'),{})).json();assert.equal(version.portraitsV2Enabled,false);assert.equal(version.version,'V1.49.168');
});
test('Worker route rechecks actual pinned-session SQL before and after bounded transport; invalid pin or ordinary session never fetch',async()=>{
 const token='b'.repeat(64),old=globalThis.fetch;let calls=0,reads=0,pinned=true;
 globalThis.fetch=async()=>{calls++;return answer()};
 const DB={prepare(sql){assert.match(sql,/council_live_owner_sessions/);assert.match(sql,/EXISTS \(SELECT 1 FROM council_live_owner_credential p JOIN passkeys k/);return {bind(){return {first:async()=>{reads++;return pinned?{ok:1}:null}}}}}};
 const setting={...env,COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_LIVE_ROOMS:{},AUTH_DB:DB};
 try{
  const ownerReq=req('oni',{headers:{cookie:'__Host-jonaxi='+token}});const good=await worker.fetch(ownerReq,setting);assert.equal(good.status,200);assert.equal(calls,1);assert.equal(reads,2);
  pinned=false;const bad=await worker.fetch(ownerReq,setting);assert.equal(bad.status,404);assert.equal(calls,1);
  const anonymous=await worker.fetch(req(),setting);assert.equal(anonymous.status,404);assert.equal(calls,1);
  pinned=true;const disarm=await worker.fetch(ownerReq,{...setting,COUNCIL_OWNER_DB_PINNED:'false'});assert.equal(disarm.status,404);assert.equal(calls,1);
 }finally{globalThis.fetch=old}
});
test('timeout aborts frozen upstream and frozen reader at bounded deadline; no response body or redirect',async()=>{
 const hold=setTimeout(()=>{},13500);
 try{
  const frozen=()=>new Promise(()=>{});
  const started=Date.now();const a=await privatePortraitV2(req(),env,ok,frozen);assert.equal(a.status,503);assert.ok(Date.now()-started<7500);
  const stream=new ReadableStream({pull:frozen,cancel:frozen});
  const startRead=Date.now();const b=await privatePortraitV2(req(),env,ok,()=>new Response(stream,{headers}));assert.equal(b.status,503);assert.ok(Date.now()-startRead<7500);assert.equal((await b.arrayBuffer()).byteLength,0);
 }finally{clearTimeout(hold)}
});
