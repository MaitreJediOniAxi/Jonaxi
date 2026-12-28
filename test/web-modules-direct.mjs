import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const db={prepare(){return {bind(){return {first:async()=>({ok:1})}}}}};
const env={AUTH_DB:db};
const call=(path,{auth=false,method='GET'}={})=>worker.fetch(new Request(origin+path,{method,headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),env);
for(const slug of ['resume','agenda']){
 for(const auth of [false,true]){const r=await call('/modules/'+slug+'?redirect=https://example.invalid',{auth});assert.equal(r.status,303);assert.equal(r.headers.get('Location'),origin+'/face?open='+slug)}
 const r=await call('/cockpit?fresh=1&open='+slug);assert.equal(r.status,303);assert.equal(r.headers.get('Location'),origin+'/face?open='+slug);
 const a=await call('/cockpit?fresh=1&open='+slug,{auth:true});assert.equal(a.status,200);assert.equal(a.headers.get('Cache-Control'),'no-store');const html=await a.text();assert.ok(html.includes('jonaxi-'+slug+'-module'));
 assert.equal((await call('/modules/'+slug,{method:'POST'})).status,404);
}
assert.equal((await call('/modules/other')).status,404);
const face=await (await call('/face.js')).text();new vm.Script(face);for(const slug of ['resume','agenda'])assert.ok(face.includes("get('open')==='"+slug+"'?'&open="+slug+"'"));
const html=await (await call('/cockpit?fresh=1',{auth:true})).text();const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([,s])=>s);scripts.forEach(s=>new vm.Script(s));const main=scripts.find(s=>s.includes('function openModule('));const m=main.slice(main.indexOf('function replaceCockpitPath('),main.indexOf('function jarvis()'));let paths=[],children=[],hidden=false;const el=()=>({focus(){}}),d={replaceChildren(){children=[]},append(...a){children.push(...a)},set hidden(v){hidden=v},scrollIntoView(){}};const ctx={history:{replaceState(a,b,p){assert.equal(a,null);assert.equal(b,'');paths.push(p)}},document:{createElement:el},window:{scrollTo(){}},d,dialogueRequestsInModule(){},refreshCockpitStatus(){}};vm.createContext(ctx);vm.runInContext(m,ctx);
for(const [title,slug] of [['Résumé','resume'],['Agenda','agenda']]){vm.runInContext(`openModule(${JSON.stringify(title)},'Chargement')`,ctx);assert.equal(paths.at(-1),'/modules/'+slug);assert.equal(hidden,false);children[0].onclick();assert.equal(paths.at(-1),'/cockpit');assert.equal(hidden,true)}
assert.ok(main.includes("b.id='jonaxi-resume-module'"));assert.ok(main.includes("b.id='jonaxi-agenda-module'"));const init=scripts.at(-1);assert.ok(init.includes("else if(openResume)document.getElementById('jonaxi-resume-module')?.click()"));assert.ok(init.includes("else if(openAgenda)document.getElementById('jonaxi-agenda-module')?.click()"));assert.ok(init.includes("fetch('/logout',{method:'POST',keepalive:true})"));
console.log('Deux routes directes, Face ID obligatoire, paramètres limités, navigation dans la session et retour cockpit sans rechargement; aucune donnée réelle.');
