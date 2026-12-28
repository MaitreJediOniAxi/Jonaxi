import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
import {releaseStatusScript} from '../web-shell/release-status.mjs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import worker from '../worker.js';

function setup(){
 let server='V1.49.124',calls=[],nav=[],locks=[],drafts=[],frame=false,modal=false,pending=[],status=200,tick,child={},deferred;
 const make=()=>({textContent:'',hidden:false,disabled:false,setAttribute(){},append(){},onclick:null});
 const d={hidden:false,firstElementChild:child,querySelector(q){if(q==='h2')return {textContent:'Actions'};if(q==='iframe')return frame?{}:null;return modal?{}:null},querySelectorAll:()=>drafts,before(){}};
 const doc={hidden:false,createElement:make,addEventListener(){}};
 const c={d,document:doc,location:{origin:'https://jonaxi-api.damiendethoor.workers.dev',replace:p=>nav.push(p)},locked:false,pwaInternalUntil:0,goPwaInternal:p=>nav.push(p),sessionStorage:{get length(){return pending.length},key:i=>pending[i]},actionDecisionGuards:new Map(),lock:r=>locks.push(r),setTimeout,clearTimeout,AbortController,setInterval(fn){tick=fn},fetch:async(p,opts)=>{calls.push([p,opts]);if(p==='/session'&&deferred)return deferred;return p==='/health/version'?{ok:true,status:200,json:async()=>({version:server})}:{ok:status===200,status,json:async()=>({authenticated:status===200})}}};
 vm.createContext(c);const run=js=>vm.runInContext(js,c);run(releaseStatusScript);run('installReleaseStatus()');
 return {c,d,doc,calls,nav,locks,run,setServer:v=>server=v,setDrafts:v=>drafts=v,setFrame:v=>frame=v,setModal:v=>modal=v,setPending:v=>pending=v,setStatus:v=>status=v,setDeferred:v=>deferred=v,tick:()=>tick()};
}
const flush=()=>new Promise(r=>setImmediate(r));
test('Active old Actions detects new release on automatic read, never reloads until explicit safe gesture',async()=>{
 const x=setup();await flush();assert.equal(x.run('releaseButton.hidden'),true);assert.match(x.run('releaseLabel.textContent'),/Version chargée : V1.49.124 · Serveur : V1.49.124/);
 x.setServer('V1.49.125');x.tick();await flush();
 assert.equal(x.c.d.hidden,false);assert.equal(x.run('releaseButton.hidden'),false);assert.match(x.run('releaseLabel.textContent'),/V1.49.124 · Serveur : V1.49.125/);assert.deepEqual(x.nav,[]);assert.ok(x.calls.every(([p,o])=>p==='/health/version'&&o.cache==='no-store'&&!o.method));
 assert.equal(await x.run('updateLoadedVersion()'),true);assert.deepEqual(x.nav,['/cockpit?fresh=1&open=actions']);assert.equal(x.calls.at(-1)[0],'/session');
});
test('Explicit update blocks unsubmitted draft, modal, iframe and persisted or memory-only uncertainty',async()=>{
 const x=setup();x.setServer('V1.49.125');await flush();await x.run('maybeReloadVersion()');
 for(const [setter,value,reset] of [[x.setDrafts,[{value:'draft'}],[]],[x.setModal,true,false],[x.setFrame,true,false],[x.setPending,['jonaxi-action-pending:fixture'],[]]]){setter(value);assert.equal(await x.run('updateLoadedVersion()'),false);setter(reset)}
 x.c.actionDecisionGuards.set('fixture',{});assert.equal(await x.run('updateLoadedVersion()'),false);x.c.actionDecisionGuards.clear();assert.deepEqual(x.nav,[]);assert.equal(x.calls.filter(([p])=>p==='/session').length,0);
});
test('A changing module or new draft during authenticated check cancels update; invalid session locks',async()=>{
 const x=setup();x.setServer('V1.49.125');await flush();await x.run('maybeReloadVersion()');let done;const promise=new Promise(r=>done=r);x.setDeferred(promise);const update=x.run('updateLoadedVersion()');x.d.firstElementChild={};done({ok:true,status:200,json:async()=>({authenticated:true})});assert.equal(await update,false);assert.deepEqual(x.nav,[]);x.setDeferred(null);x.setStatus(401);assert.equal(await x.run('updateLoadedVersion()'),false);assert.deepEqual(x.locks,['session-invalid']);assert.deepEqual(x.nav,['/face']);
});
test('Background pauses version probe; unknown server is not reported as installed',async()=>{
 const x=setup();await flush();const count=x.calls.length;x.doc.hidden=true;x.tick();await flush();assert.equal(x.calls.length,count);x.doc.hidden=false;x.setServer('malformed');await x.run('maybeReloadVersion()');assert.match(x.run('releaseLabel.textContent'),/Serveur : non vérifié/);assert.equal(x.run('releaseButton.hidden'),true);
});
test('Verify production CI literal marker matches real health and installed cockpit and Face ID script',async()=>{
 const source=fileURLToPath(new URL('../worker.js',import.meta.url));
 const expected=execFileSync('sed',['-nE',String.raw`s/.*return reply\(\{version:"([^"]+)",build:"([^"]+)"[,}].*/\1 \2/p`,source],{encoding:'utf8'}).trim();
 assert.equal(expected,'V1.49.124 cockpit-accueil-versions-compactes-01');
 const base='https://jonaxi-api.damiendethoor.workers.dev';const health=await worker.fetch(new Request(base+'/health/version'),{});assert.equal(health.status,200);const metadata=await health.json();assert.equal(expected,metadata.version+' '+metadata.build);
 const html=cockpitMarkup();assert.ok(html.includes("installedClientVersion='"+metadata.version+"'"));assert.match(html,/not\(#jonaxi-release-status\)/);const face=await worker.fetch(new Request(base+'/face'),{}),js=await worker.fetch(new Request(base+'/face.js'),{});assert.match(await face.text(),/id="face-release"/);const script=await js.text();assert.ok(script.includes("faceVersion='"+metadata.version+"'"));assert.doesNotThrow(()=>new Function(script));assert.equal(face.headers.get('Cache-Control'),'no-store');assert.equal(js.headers.get('Cache-Control'),'no-store');
});
