import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const db={prepare(){return {bind(){return {first:async()=>({ok:1})}}}}};
const env={AUTH_DB:db};let fetches=0;globalThis.fetch=async()=>{fetches++;throw Error('navigation must not touch data')};
const call=(path,{auth=false,method='GET'}={})=>worker.fetch(new Request(origin+path,{method,headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),env);
const modules={resume:'Résumé',agenda:'Agenda',actions:'Actions',messagerie:'Messagerie',projets:'Projets',veilles:'Veilles','reseaux-sociaux':'Réseaux sociaux',dialogue:'Dialogue JONAXI','mails-a-traiter':'Mails à traiter',routines:'Routines',challenge:'Challenge'};
for(const slug of Object.keys(modules)){
 const raw=await call('/modules/'+slug+'?open=other&next=https://example.invalid');assert.equal(raw.status,303);assert.equal(raw.headers.get('Location'),origin+'/face?open='+slug);
 const locked=await call('/cockpit?fresh=1&open='+slug);assert.equal(locked.status,303);assert.equal(locked.headers.get('Location'),origin+'/face?open='+slug);
 const unlocked=await call('/cockpit?fresh=1&open='+slug,{auth:true});assert.equal(unlocked.status,200);assert.equal(unlocked.headers.get('Cache-Control'),'no-store');
 assert.equal((await call('/modules/'+slug,{method:'POST'})).status,404);
 if(!['dialogue','mails-a-traiter','routines'].includes(slug))assert.equal((await call('/api/modules/'+slug)).status,401);
}
for(const path of ['/modules/constructor','/modules/__proto__','/modules/unknown','/modules/agenda/'])assert.equal((await call(path)).status,404);
assert.equal((await call('/cockpit?fresh=1&open=https://example.invalid')).headers.get('Location'),origin+'/face');assert.equal(fetches,0);
const body=await (await call('/cockpit?fresh=1',{auth:true})).text();const sections=[...body.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]);sections.forEach(s=>new vm.Script(s));const main=sections.find(s=>s.includes('function openModule('));const func=main.slice(main.indexOf('function replaceCockpitPath('),main.indexOf('function jarvis()'));let paths=[],children=[],hidden=false;const d={replaceChildren(){children=[]},append(...a){children.push(...a)},set hidden(x){hidden=x},scrollIntoView(){}};const ctx={history:{replaceState(_a,_b,p){paths.push(p)}},document:{createElement(){return {focus(){}}}},window:{scrollTo(){}},d,dialogueRequestsInModule(){},refreshCockpitStatus(){}};vm.createContext(ctx);vm.runInContext(func,ctx);
for(const [slug,title] of Object.entries(modules)){vm.runInContext(`openModule(${JSON.stringify(title)},'Chargement')`,ctx);assert.equal(paths.at(-1),'/modules/'+slug);assert.equal(hidden,false);children[0].onclick();assert.equal(paths.at(-1),'/cockpit');assert.equal(hidden,true)}
vm.runInContext("openModule('constructor','X')",ctx);assert.equal(paths.at(-1),'/cockpit');
const face=await (await call('/face.js')).text();new vm.Script(face);assert.ok(face.includes("['messagerie','projets','veilles','reseaux-sociaux','dialogue','mails-a-traiter','routines','challenge'].includes(new URLSearchParams(location.search).get('open'))"));const init=sections.at(-1);assert.ok(init.includes("['messagerie','projets','veilles','reseaux-sociaux','challenge'].includes(openAdditionalModule)"));assert.ok(init.includes("openAdditionalModule==='dialogue')document.getElementById('jarvis')?.click()"));for(const slug of ['messagerie','projets','veilles','actions','challenge'])assert.ok(main.includes("b.id='jonaxi-"+slug+"-module'"));assert.ok(init.includes("fetch('/logout',{method:'POST',keepalive:true})"));
console.log('Onze routes privées, destinations fermées, session et Face ID, ouverture et retour dans l’enveloppe ; aucune lecture métier ni écriture.');
