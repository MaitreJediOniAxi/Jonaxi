import {workerSource} from './worker-source.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const worker=workerSource();
const out=worker.match(/return new Response\(("(?:[^"\\]|\\.)*"),\{headers:\{"Content-Type":"text\/html; charset=utf-8".*?/gs).map(s=>s.match(/"(?:[^"\\]|\\.)*"/)[0]).map(JSON.parse).find(s=>s.includes('ÉTAT DES TRAVAUX'));
assert.ok(out);
const js=out.match(/<script>([\s\S]*?)<\/script>/)[1];
new vm.Script(js);
const recent=js.slice(js.indexOf('const cockpitRoutineProject='),js.indexOf('function cockpitStatusRows('));
const src=recent+'\n'+js.slice(js.indexOf('const cockpitRefreshMs='),js.indexOf('let projectActionsScope=null;'));
assert.ok(src.includes('async function refreshCockpitStatus'));
let now=Date.parse('2026-12-13T16:50:00Z'), mode='complete', pending=null, actionSnapshot=null, projectCount=null;
function el(tag,text){return {tag,textContent:text,children:[],dataset:{},append(...x){this.children.push(...x)},after(x){target.children.splice(1,0,x)}}}
const target={children:[el('small','ÉTAT DES TRAVAUX')],querySelector(s){return s==='small'?this.children[0]:this.children.find(e=>e.className==='cockpit-clock')},querySelectorAll(){return[]},replaceChildren(...x){this.children=x}};
const ctx={AbortController,document:{getElementById:()=>target,createElement:el},Date:class extends Date{static now(){return now}},d:{hidden:true},fetch:async (p,opt)=>{assert.equal(opt.cache,'no-store'); if(mode==='partial'&&p.endsWith('/actions'))return {ok:false};return {ok:true,json:async()=>p.includes('view=count')?{active:2}:p.endsWith('/actions')?{items:[{id:'one'}]}:{modules:[],projects:[{status:'En cours'}],partial:false}}},refreshDaily:()=>{},cockpitStatusRows:()=>({owner:[],testing:[],active:[],waiting:[],ready:[],blocked:[]}),refreshActionCount:x=>{actionSnapshot=x},setProjectBadge:n=>{projectCount=n},setTimeout:(fn,ms)=>{if(ms===30000)pending=fn;return ms},clearTimeout:()=>{}};
vm.createContext(ctx);vm.runInContext(src,ctx);
await vm.runInContext('refreshCockpitStatus()',ctx);
assert.match(target.children[1].textContent,/17:50:00.*17:50:30/);assert.equal(actionSnapshot.items.length,1);assert.equal(projectCount,2);assert.equal(typeof pending,'function');
const link=target.children.find(e=>e.className==='pilotage-link');
assert.equal(link.href,'https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site');
assert.equal(link.referrerPolicy,'no-referrer');assert.equal(link.target,undefined);
const fallback=target.children.find(e=>e.dataset.kind==='live-fallback');
assert.equal(fallback.open,false);assert.equal(fallback.children[0].textContent,'Suivi direct JONAXI (secours)');assert.equal(fallback.children[1].className,'cockpit-status-grid');
assert.ok(out.includes('https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site'));
assert.ok(out.includes("const openActionsFromSite=new URLSearchParams(location.search).get('open')==='actions'"));
assert.ok(out.includes("if(openActionsFromSite)document.getElementById('jonaxi-actions-module')?.click()"));
assert.ok(worker.includes('/face?open=actions'));
assert.ok(worker.includes("new URLSearchParams(location.search).get('open')==='actions'?'&open=actions'"));assert.ok(worker.includes("'&open=conseil-archives'"));
now+=30000;mode='partial';await pending();
assert.match(target.children[1].textContent,/17:50:00.*17:51:00.*Relevé incomplet/);assert.equal(actionSnapshot,null);
now+=30000;mode='complete';await pending();
assert.match(target.children[1].textContent,/17:51:00.*17:51:30/);assert.doesNotMatch(target.children[1].textContent,/incomplet/);
console.log('Horloge du cockpit : HTML/JS, heure de Paris, compteurs, échec partiel, récupération vérifiés');

// The production Council click remains local when the integrated bridge is unavailable.
const nav=js.slice(js.indexOf('let councilExternal=false;'),js.indexOf('async function councilChoose()'));let assigned=[],oldClicks=0,locks=[],children=[];const probe={isConnected:true,textContent:''},panel={hidden:false,querySelector:()=>probe,append(...x){children.push(...x)}};
const navCtx={location:{origin:'https://jonaxi-api.damiendethoor.workers.dev',assign:u=>assigned.push(u)},councilChoose:()=>oldClicks++,d:panel,locked:false,document:{hidden:false,createElement:()=>({})},openModule(){},AbortController,fetch:async()=>({ok:false,status:503}),setTimeout,clearTimeout,lock:r=>locks.push(r)};vm.createContext(navCtx);vm.runInContext(nav+';council()',navCtx);await new Promise(setImmediate);assert.deepEqual(assigned,[]);assert.equal(oldClicks,0);assert.equal(vm.runInContext('councilExternal',navCtx),false);assert.match(probe.textContent,/Tu restes dans JONAXI/);assert.equal(children.length,2);children[1].onclick();assert.deepEqual(assigned,['https://jonaxi-conseil-test.scentedivy65.chatgpt.site/']);assert.deepEqual(locks,['fallback-external']);assert.equal(vm.runInContext('councilExternal',navCtx),true);navCtx.location.origin='https://jonaxi-test.damiendethoor.workers.dev';vm.runInContext('council()',navCtx);assert.equal(oldClicks,1);assert.equal(assigned.length,1);
const footer=[...out.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];const lockSrc=footer.slice(footer.indexOf('let locked=false;'),footer.indexOf('session();refreshDaily()'));let revokes=0,redirects=[];const lctx={councilExternal:true,pwaInternalUntil:0,document:{documentElement:{style:{}}},fetch:(u,o)=>{assert.equal(u,'/logout');assert.equal(o.keepalive,true);revokes++;return Promise.resolve({})},location:{replace:u=>redirects.push(u)}};vm.createContext(lctx);vm.runInContext(lockSrc+';lock();lock()',lctx);assert.equal(revokes,1);assert.equal(lctx.document.documentElement.style.visibility,'hidden');assert.equal(redirects.length,0);lctx.councilExternal=false;vm.runInContext('locked=false;lock()',lctx);assert.deepEqual(redirects,['/face']);lctx.pwaInternalUntil=Date.now()+2000;vm.runInContext('locked=false;lock()',lctx);assert.equal(revokes,2);lctx.pwaInternalUntil=0;vm.runInContext('lock()',lctx);assert.equal(revokes,3);assert.ok(footer.includes('else if(openCouncilArchives)void councilChoose()'));console.log('Conseil direct : PROD navigation unique, TEST inchangé, verrou sécurité et logout préservés, archives accessibles sur demande.');
