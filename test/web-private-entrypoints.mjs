import assert from 'node:assert/strict';import vm from 'node:vm';import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev',db={prepare(){return {bind(){return {first:async()=>({ok:1})}}}}};
let dataFetch=0;globalThis.fetch=async()=>{dataFetch++;throw Error('navigation must not touch data')};
const call=(path,{auth=false,method='GET',test=false}={})=>worker.fetch(new Request(origin+path,{method,headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),{AUTH_DB:db,...(test?{JONAXI_TEST_MODE:'true'}:{})});
for(const slug of ['conseil','pilotage','conseil-archives']){
 for(const auth of [false,true]){const r=await call('/modules/'+slug+'?next=https://evil.invalid',{auth});assert.equal(r.status,303);assert.equal(r.headers.get('Location'),origin+'/face?open='+slug)}
 const locked=await call('/cockpit?fresh=1&open='+slug);assert.equal(locked.headers.get('Location'),origin+'/face?open='+slug);
 const unlocked=await call('/cockpit?fresh=1&open='+slug,{auth:true});assert.equal(unlocked.status,200);assert.equal(unlocked.headers.get('Cache-Control'),'no-store');
 assert.equal((await call('/modules/'+slug,{method:'POST'})).status,404);
 assert.equal((await call('/modules/'+slug,{test:true})).status,404);
 assert.equal((await call('/cockpit?open='+slug,{test:true})).headers.get('Location'),origin+'/face');
}
for(const bad of ['other','constructor','__proto__','https://evil.invalid','pilotage/'])assert.equal((await call('/modules/'+bad)).status,404);
const face=await(await call('/face.js')).text();new vm.Script(face);assert.ok(face.includes("['conseil','pilotage'].includes(new URLSearchParams(location.search).get('open'))"));assert.ok(face.includes("location.origin==='https://jonaxi-api.damiendethoor.workers.dev'"));
const html=await(await call('/cockpit?fresh=1',{auth:true})).text();const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([,s])=>s);scripts.forEach(s=>new vm.Script(s));const init=scripts.at(-1),start=init.indexOf('if(openActionsFromSite)'),end=init.indexOf("document.addEventListener('visibilitychange'",start);assert.ok(start>0&&end>start);const route=init.slice(start,end);
const results=[];const ctx={openActionsFromSite:false,openCouncilArchives:false,openResume:false,openAgenda:false,openAdditionalModule:'conseil',location:{origin,assign:url=>results.push(url)},openPwaOther:(name,fallback)=>results.push(fallback),council:()=>results.push('conseil'),councilChoose:()=>results.push('archives'),document:{addEventListener(){},getElementById:()=>({click(){results.push('core')}})}};vm.createContext(ctx);
vm.runInContext(route,ctx);assert.deepEqual(results,['conseil']);ctx.openAdditionalModule='pilotage';vm.runInContext(route,ctx);assert.equal(results.at(-1),'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site');ctx.openCouncilArchives=true;vm.runInContext(route,ctx);assert.equal(results.at(-1),'archives');ctx.openCouncilArchives=false;ctx.location.origin='https://jonaxi-test.damiendethoor.workers.dev';vm.runInContext(route,ctx);assert.equal(results.length,3);assert.ok(init.includes("fetch('/logout',{method:'POST',keepalive:true})"));assert.equal(dataFetch,0);
console.log('Conseil, pilotage et archives : entrées web privées sur origine PROD, Face ID, destinations fixes, aucune redirection externe avant session ni accès direct TEST.');