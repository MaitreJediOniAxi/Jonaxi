import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const html=cockpitMarkup(),start=html.indexOf('async function openPwaPrivateModule('),end=html.indexOf('function council(){',start),src=html.slice(start,end);
function fixture({source=src,result=()=>({status:200,ok:true,json:async()=>({ready:true,conseil:true,pilotage:true,embed:true})})}={}){
 let probe=null,children=[],requests=[],embeds=[],external=[],internal=[],locks=[],timer,clear=0;const make=()=>({isConnected:true,textContent:'',onclick:null});
 const d={hidden:true,querySelector:()=>probe,append(...x){children.push(...x)}};
 const c={d,location:{origin,assign:u=>external.push(u),replace:u=>external.push(u)},document:{hidden:false,createElement:make},locked:false,councilExternal:false,pwaInternalUntil:0,openModule(){if(probe)probe.isConnected=false;probe=make();d.hidden=false;children=[]},closePwaEmbed:()=>false,goPwaEmbed:n=>{embeds.push(n);return true},goPwaInternal:p=>internal.push(p),lock(reason){locks.push(reason);c.locked=true},AbortController,fetch:async(url,o)=>{requests.push([url,o]);return result()},setTimeout(fn,ms){timer=fn;return 1},clearTimeout(){clear++}};
 vm.createContext(c);const run=code=>vm.runInContext(code,c);run(source);
 return {c,d,run,getProbe:()=>probe,children:()=>children,requests,embeds,external,internal,locks,timeout:()=>timer(),clear:()=>clear,home(){if(probe)probe.isConnected=false;d.hidden=true;probe=null;children=[]}};
}
test('Exact old .117 Axi failure auto-locks and sends to Site, including obsolete callback',async()=>{
 // Exact historical .117 handler; embedded so a shallow CI checkout can reproduce it.
 const js="document.getElementById('jarvis').onclick=async()=>{if(typeof document==='object'&&document.hidden)return;if(typeof location==='object'&&location.origin==='https://jonaxi-api.damiendethoor.workers.dev'){councilExternal=true;try{const r=await fetch('/api/pwa-dialogue-status',{cache:'no-store'});if(r.ok){const x=await r.json();if(x.ready===true){if(x.embed===true&&typeof goPwaEmbed==='function'&&goPwaEmbed('dialogue'))return;goPwaInternal('/app/dialogue/');return}}}catch{}if(typeof document==='object'&&document.hidden)return;if(typeof lock==='function')lock('fallback-external');location.assign('https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site/');return}jarvis();};";
 let settle;const targets=[],locks=[],button={},ctx={document:{hidden:false,getElementById:()=>button},location:{origin,assign:x=>targets.push(x)},councilExternal:false,lock:x=>locks.push(x),fetch:()=>new Promise(r=>settle=r)};vm.runInNewContext(js,ctx);const pending=button.onclick();ctx.view='Accueil';settle({status:503,ok:false});await pending;assert.equal(ctx.councilExternal,true);assert.deepEqual(locks,['fallback-external']);assert.equal(targets[0],'https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site/');
});
test('Three private modules use exact authenticated embed only when ready & embed true',async()=>{
 for(const [name,path] of [['dialogue','/api/pwa-dialogue-status'],['conseil','/api/pwa-other-status'],['pilotage','/api/pwa-other-status']]){const f=fixture();await f.run("openPwaPrivateModule('"+name+"')");assert.deepEqual(f.embeds,[name]);assert.equal(f.requests[0][0],path);assert.equal(f.requests[0][1].cache,'no-store');assert.equal(f.c.councilExternal,false);assert.deepEqual(f.external,[]);assert.deepEqual(f.locks,[])}
 const f=fixture();await f.run("openPwaPrivateModule('oni')");assert.equal(f.requests.length,0);
});
test('503, false readiness, rejection and frozen body remain local with explicit recovery',async()=>{
 for(const response of [()=>({status:503,ok:false}),()=>({status:200,ok:true,json:async()=>({ready:false,embed:true})}),()=>Promise.reject(Error('offline')),()=>({status:200,ok:true,json:()=>Promise.reject(Error('bad JSON'))})]){const f=fixture({result:response});await f.run("openPwaPrivateModule('dialogue')");assert.deepEqual(f.external,[]);assert.deepEqual(f.embeds,[]);assert.deepEqual(f.locks,[]);assert.match(f.getProbe().textContent,/Tu restes dans JONAXI/);assert.equal(f.children().length,2)}
 const f=fixture({result:()=>({status:200,ok:true,json:()=>new Promise(()=>{})})});const pending=f.run("openPwaPrivateModule('dialogue')");await new Promise(setImmediate);f.timeout();await pending;assert.match(f.getProbe().textContent,/indisponible/);assert.equal(f.requests[0][1].signal.aborted,true);assert.deepEqual(f.external,[]);
});
test('Late status after Accueil / Actions / another module never opens or locks',async()=>{
 for(const outcome of [{status:503,ok:false},{status:401,ok:false},{status:200,ok:true,json:async()=>({ready:true,embed:true})}]){
 let answer;const f=fixture({result:()=>new Promise(r=>answer=r)});const pending=f.run("openPwaPrivateModule('dialogue')");f.home();answer(outcome);await pending;assert.deepEqual(f.external,[]);assert.deepEqual(f.embeds,[]);assert.deepEqual(f.locks,[]);
 }
 let answer;const f=fixture({result:()=>new Promise(r=>answer=r)});const pending=f.run("openPwaPrivateModule('dialogue')");f.c.document.hidden=true;answer({status:503,ok:false});await pending;assert.deepEqual(f.external,[]);assert.equal(f.children().length,0);
});
test('401/403 valid current view locks session, never opens external Site; explicit external exit locks before redirect',async()=>{
 for(const status of [401,403]){const f=fixture({result:()=>({status,ok:false})});await f.run("openPwaPrivateModule('dialogue')");assert.deepEqual(f.locks,['session-invalid']);assert.equal(f.c.councilExternal,false);assert.deepEqual(f.external,[])}
 const f=fixture({result:()=>({status:503,ok:false})});await f.run("openPwaPrivateModule('dialogue')");f.children()[1].onclick();assert.deepEqual(f.locks,['fallback-external']);assert.deepEqual(f.external,['https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site/']);assert.equal(f.c.councilExternal,true);
});

test('Face ID success deep links return to authenticated cockpit, not standalone remote route',async()=>{const {default:worker}=await import('../worker.js');const code=await(await worker.fetch(new Request(origin+'/face.js'),{})).text();const a=code.indexOf('location.replace(new URLSearchParams(location.search)'),b=code.indexOf(",'Connexion Face ID validée.')",a);assert.ok(a>0&&b>a);const expr=code.slice(a,b);for(const [open,expected] of [['dialogue-private','dialogue'],['conseil-pwa','conseil'],['pilotage-pwa','pilotage']]){let to;vm.runInNewContext(expr,{URLSearchParams,location:{origin,search:'?open='+open,replace:x=>to=x}});assert.equal(to,'/cockpit?fresh=1&open='+expected)}});

test('Ready bridge with iframe disabled opens only same-origin standalone route',async()=>{for(const [name,key] of [['dialogue','ready'],['conseil','conseil'],['pilotage','pilotage']]){const f=fixture({result:()=>({status:200,ok:true,json:async()=>({[key]:true})})});await f.run("openPwaPrivateModule('"+name+"')");assert.deepEqual(f.internal,['/app/'+name+'/']);assert.deepEqual(f.external,[]);assert.deepEqual(f.embeds,[]);assert.deepEqual(f.locks,[])}});
