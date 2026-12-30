import {cockpitMarkup} from '../web-shell/cockpit.mjs';import assert from 'node:assert/strict';import vm from 'node:vm';
const html=cockpitMarkup(),js=html.match(/<script>([\s\S]*?)<\/script>/)[1];new vm.Script(js);
const source=js.slice(js.indexOf('let mailHomeCountFlight='),js.indexOf('const cockpitRoutineProject='));
assert.ok(source.includes('view=count'));assert.ok(!source.includes('loadMailQueues()'));
let now=Date.parse('2026-12-30T21:00:00.000Z'),count=14,stale=false,fail=false,reads=0;const badge={textContent:'Non évalués',title:''};
const ctx={Date:class extends Date{static now(){return now}},Intl,document:{querySelector:s=>s==='#mailToday small'?badge:null},mailCountRevision:0,readMailQueueJson:async(path,timeout)=>{assert.equal(path,'/api/modules/messagerie?view=count');assert.equal(timeout,28000);reads++;if(fail)throw Error('503');return {count,at:new Date(now-(stale?3600000:60000)).toISOString(),stale}}};vm.createContext(ctx);vm.runInContext(source,ctx);await vm.runInContext('Promise.all([refreshDaily(),refreshDaily()])',ctx);assert.equal(reads,1);assert.equal(badge.textContent,'14');assert.match(badge.title,/Relevé iCloud/);
stale=true;await vm.runInContext('refreshDaily()',ctx);assert.equal(badge.textContent,'14 · périmé');fail=true;await vm.runInContext('refreshDaily()',ctx);assert.equal(badge.textContent,'Non confirmé');
fail=false;stale=false;count=0;await vm.runInContext('refreshDaily()',ctx);assert.equal(badge.textContent,'0');count=null;await vm.runInContext('refreshDaily()',ctx);assert.equal(badge.textContent,'Non confirmé');
assert.ok(js.includes("read('projets?view=fast')"));assert.ok(!js.includes("read('projets?view=count')"));console.log('Accueil authentifié : compteur léger, coalescence, stale, erreur, zéro attesté et scan Projets unique.');
