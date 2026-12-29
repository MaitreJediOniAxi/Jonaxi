import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {navigationShell,pinStandaloneNavigation} from '../pwa-navigation.mjs';
test('Internal navigation retains session only for explicit same-origin links; background locks and revokes',async()=>{
 const html=navigationShell('<body><a href="/face">Accueil</a><a href="/modules/actions">Actions</a><a href="/modules/conseil">Conseil</a></body>','dialogue-private');assert.match(html,/href="\/cockpit\?fresh=1"/);assert.match(html,/href="\/cockpit\?fresh=1&open=actions"/);assert.match(html,/href="\/app\/conseil\/"/);
 let now=1000,revokes=0,assigned=[],replaced=[],events={},doc={hidden:false,documentElement:{style:{}},addEventListener:(k,fn)=>events[k]=fn},ctx={Date:class extends Date{static now(){return now}},document:doc,URL,location:{origin:'https://example.test',href:'https://example.test/app/dialogue/',assign:u=>assigned.push(u),replace:u=>replaced.push(u)},fetch:(url)=>{if(url==='/logout')revokes++;return Promise.resolve({ok:true})},addEventListener:(k,fn)=>events[k]=fn};vm.createContext(ctx);vm.runInContext(html.match(/<script>([\s\S]*)<\/script>/)[1],ctx);
 const click=url=>events.click({isTrusted:true,button:0,target:{closest:()=>({href:url})},preventDefault(){throw Error('native click must not be prevented')}});click('https://example.test/cockpit?fresh=1');assert.deepEqual(assigned,[]);doc.hidden=true;events.visibilitychange();events.pagehide();assert.equal(revokes,0);assert.equal(doc.documentElement.style.visibility,'hidden');doc.hidden=false;events.visibilitychange();assert.equal(revokes,1);assert.deepEqual(replaced,['/face?open=dialogue-private']);
});

test('Three gateway home links: same origin, no revocation on navigation; actual background and fallback lock',async()=>{
 const {adaptPage}=await import('../pwa-dialogue-gateway.mjs');const {adapt}=await import('../pwa-other-gateway.mjs');
 const source='<html><body><a href="https://jonaxi-api.damiendethoor.workers.dev/face">Accueil</a></body></html>';
 const origin='https://jonaxi-api.damiendethoor.workers.dev';
 for(const [name,slug,html] of [['dialogue','dialogue-private',adaptPage(source)],['conseil','conseil-pwa',adapt('conseil',source)],['pilotage','pilotage-pwa',adapt('pilotage',source)]]){
  assert.match(html,/href="\/cockpit\?fresh=1"/);
  function boot(){let now=1000,revokes=0,assigned=[],replaced=[],events={},pending=[],doc={hidden:false,documentElement:{style:{}},addEventListener:(k,fn)=>events[k]=fn};const ctx={Date:class extends Date{static now(){return now}},document:doc,URL,location:{origin,href:origin+'/app/'+name+'/',assign:u=>assigned.push(u),replace:u=>replaced.push(u)},fetch:url=>{if(url==='/logout')revokes++;return Promise.resolve({ok:true})},addEventListener:(k,fn)=>events[k]=fn,setTimeout:fn=>pending.push(fn)};vm.createContext(ctx);vm.runInContext(html.match(/<script>([\s\S]*)<\/script>/)[1],ctx);return{doc,events,assigned,replaced,pending,revokes:()=>revokes,time:n=>now=n,click:(url,extra={})=>{let prevented=false;events.click({isTrusted:true,button:0,target:{closest:()=>({href:url,...extra})},preventDefault(){prevented=true}});return prevented}}}
  let b=boot();assert.equal(b.click(origin+'/cockpit?fresh=1'),false);assert.deepEqual(b.assigned,[]);b.doc.hidden=true;b.events.visibilitychange();b.events.pagehide();b.time(4000);for(const cb of b.pending)cb();assert.equal(b.revokes(),0);assert.equal(b.doc.documentElement.style.visibility,'hidden');
  b=boot();b.doc.hidden=true;b.events.visibilitychange();assert.equal(b.revokes(),1);b.doc.hidden=false;b.events.visibilitychange();assert.deepEqual(b.replaced,['/face?open='+slug]);assert.equal(b.revokes(),1);
  b=boot();b.click(origin+'/cockpit?fresh=1');b.doc.hidden=true;b.events.visibilitychange();b.time(4000);for(const cb of b.pending)cb();assert.equal(b.revokes(),1);b.doc.hidden=false;b.events.visibilitychange();assert.deepEqual(b.replaced,['/face?open='+slug]);
  b=boot();assert.equal(b.click('https://external.example/'),false);assert.equal(b.revokes(),1);assert.equal(b.doc.documentElement.style.visibility,'hidden');assert.deepEqual(b.assigned,[]);
  b=boot();assert.equal(b.click(origin+'/cockpit?fresh=1',{target:'_blank'}),false);b.doc.hidden=true;b.events.visibilitychange();assert.equal(b.revokes(),1);
  b=boot();b.events.pageshow({persisted:true});assert.equal(b.revokes(),1);assert.deepEqual(b.replaced,['/face?open='+slug]);
 }
});

// Pin only the existing mobile navigation, outside the scrolling composer ancestor.
test('Fixed standalone nav is moved once outside the scrolling main and returned on desktop',()=>{
 let fixed=true,onResize,marker;const parent={insertBefore(node,before){if(node===nav)nav.parentNode=this;else{marker=node;node.parentNode=this}}};const body={appendChild(node){assert.equal(node,nav);node.parentNode=this}};const nav={parentNode:parent};
 const document={body,querySelector:()=>nav,createComment:()=>({nextSibling:null})};const window={addEventListener:(type,fn)=>{assert.equal(type,'resize');onResize=fn}};const getComputedStyle=()=>({position:fixed?'fixed':'static'});
 vm.runInNewContext('('+pinStandaloneNavigation.toString()+')('+JSON.stringify('nav')+')',{document,window,getComputedStyle});assert.equal(nav.parentNode,body);assert.equal(marker.parentNode,parent);
 onResize();assert.equal(nav.parentNode,body);fixed=false;onResize();assert.equal(nav.parentNode,parent);fixed=true;onResize();assert.equal(nav.parentNode,body);
});
