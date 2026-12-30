import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {nativeCards,nativePaths,nativeFallbackMarkup,nativeNavigationClick} from '../web-shell/native-navigation.mjs';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const click={isTrusted:true,defaultPrevented:false,button:0};
function link(href,extra={}){return{dataset:{jonaxiNative:'1'},target:'',hasAttribute:()=>false,getAttribute:k=>k==='href'?href:null,...extra}}
test('12 server-rendered native anchors are present even without executing scripts; exact same-origin allowlist',async()=>{
 const html=cockpitMarkup(),expected=nativeCards.map(c=>c[2]);assert.equal(expected.length,12);
 assert.equal((nativeFallbackMarkup.match(/<a data-jonaxi-native="1"/g)||[]).length,12);
 for(const href of expected){assert.ok(html.includes('href="'+href.replaceAll('&','&amp;')+'"'));assert.equal(nativeNavigationClick(click,link(href),origin,nativePaths),true)}
 assert.ok(html.includes('installNativeHomeLinks();'));assert.ok(!nativeCards.some(c=>c[0]==='jarvis'));assert.equal(nativeNavigationClick(click,link('/app/dialogue/'),origin,nativePaths),true);assert.ok(html.includes('fallback.hidden=true'));
 assert.equal(nativeNavigationClick(click,link('/cockpit?fresh=1'),origin,nativePaths),true);
 for(const href of ['#','/face','/cockpit','/cockpit?fresh=1&open=evil','/app/oni/','/app/dialogue/?embed=1','https://example.invalid/cockpit?fresh=1','https://jonaxi-api.damiendethoor.workers.dev/cockpit?fresh=1','https://user@jonaxi-api.damiendethoor.workers.dev/cockpit?fresh=1','https://jonaxi-api.damiendethoor.workers.dev:443/cockpit?fresh=1','//jonaxi-api.damiendethoor.workers.dev/cockpit?fresh=1','/cockpit?fresh=1#x','/cockpit?fresh=1&open=actions&x=1'])assert.equal(nativeNavigationClick(click,link(href),origin,nativePaths),false,href);
});
test('Only simple trusted same-window native click qualifies for bounded handoff',()=>{
 const href='/cockpit?fresh=1&open=actions';
 for(const extra of [{isTrusted:false},{defaultPrevented:true},{button:1},{button:2},{metaKey:true},{ctrlKey:true},{shiftKey:true},{altKey:true}])assert.equal(nativeNavigationClick({...click,...extra},link(href),origin,nativePaths),false);
 for(const extra of [{target:'_blank'},{target:'frame'},{hasAttribute:()=>true},{dataset:{}}])assert.equal(nativeNavigationClick(click,link(href,extra),origin,nativePaths),false);
 const html=cockpitMarkup(),js=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
 assert.match(js,/nativeNavigationClick\(e,a,location.origin,jonaxiNativePaths\)\)\{pwaInternalUntil=Date\.now\(\)\+2000;pwaDeparted=false;\}/);
 assert.match(js,/visibilityState==='hidden'\)lock\('background'\)/);
 assert.match(js,/fetch\('\/logout',\{method:'POST',keepalive:true\}\)/);
 assert.match(js,/if\(pwaInternalUntil>Date\.now\(\)\)\{pwaDeparted=true/);
});
test('Native core and standalone routes remain owner-guarded; no token or session creation',async()=>{
 let revokes=0;const AUTH_DB={prepare(){return{bind(){return{first:async()=>({ok:1}),run:async()=>{revokes++;return{meta:{changes:1}}}}}}}};
 const env={AUTH_DB,JONAXI_PWA_ROUTING_ACTIVE:'true',JONAXI_PWA_EMBED_ENABLED:'false'};
 for(const [, ,href] of nativeCards){
  const anon=await worker.fetch(new Request(origin+href),env);assert.equal(anon.status,303);assert.match(anon.headers.get('Location'),/\/face/);
  const owner=await worker.fetch(new Request(origin+href,{headers:{Cookie:'__Host-jonaxi='+'f'.repeat(64)}}),env);assert.equal(owner.status,href.startsWith('/app/')?503:200);assert.equal(owner.headers.get('Set-Cookie'),null);
 }
 const health=await(await worker.fetch(new Request(origin+'/health/version'),env)).json();assert.equal(health.version,'V1.49.141');assert.equal(health.pwaInternalNavigation,false);assert.equal(health.pwaNavigationMode,'same-origin-standalone');assert.equal(revokes,0);
});
