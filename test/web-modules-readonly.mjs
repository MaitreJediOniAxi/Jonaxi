import assert from 'node:assert/strict';
import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const cookie='__Host-jonaxi='+'a'.repeat(64);
const db={prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind(){return {first:async()=>({ok:1})}}}}};
const env={AUTH_DB:db,NOTION_TOKEN:'fixture'};
const routes=['/api/modules/agenda','/api/modules/resume'];
const call=(path,{auth=true,method='GET',config=env}={})=>worker.fetch(new Request(origin+path,{method,headers:auth?{Cookie:cookie}:{}}),config);
let reads=0;
globalThis.fetch=async (url,options)=>{reads++;assert.equal(options.headers.Authorization,'Bearer fixture');const u=new URL(url);assert.equal(u.hostname,'api.notion.com');return Response.json({results:[{type:'paragraph',paragraph:{rich_text:[{plain_text:'RESUME-2026-12-26-12-MAIL | Bilan de référence'}]}},{type:'paragraph',paragraph:{rich_text:[{plain_text:'RESUME-2026-12-26-10-MAIL | Précédent'}]}},{type:'paragraph',paragraph:{rich_text:[{plain_text:'Note hors synthèse'}]}}],has_more:false})};
for(const path of routes){assert.equal((await call(path,{auth:false})).status,401);assert.equal((await call(path,{method:'POST'})).status,405);assert.equal((await call(path,{config:{AUTH_DB:db}})).status,503)}
assert.equal(reads,0);
const agenda=await call(routes[0]);assert.equal(agenda.headers.get('Cache-Control'),'no-store');assert.equal((await agenda.json()).items.length,3);
const summary=await call(routes[1]);assert.equal(summary.headers.get('Cache-Control'),'no-store');assert.deepEqual((await summary.json()).items.map(x=>x.text),['RESUME-2026-12-26-12-MAIL | Bilan de référence','RESUME-2026-12-26-10-MAIL | Précédent']);
assert.equal(reads,2);
const receipt=(patch={})=>({agent:'messagerie',run:'MAIL-20261226-1120',state:'done',at:'2026-12-26T11:20:00Z',mission:'Tri horaire',result:'Deux notifications classées.',next:'Prochain passage.',...patch});
const mk=(value,type='paragraph')=>({type,[type]:{rich_text:[{plain_text:typeof value==='string'?value:'AGENT-WORK-V1 | '+JSON.stringify(value)}]}});
const agentBlocks=[
 mk(receipt({run:'MAIL-OLD',at:'2026-12-26T10:20:00Z',result:'Ancien relevé.'})),
 mk(receipt()),
 mk(receipt()), // relecture identique
 mk(receipt({run:'MAIL-ACTIVE',state:'active',at:'2026-12-26T12:00:00Z',until:'2026-12-26T12:30:00Z',result:'En cours'})),
 mk(receipt({agent:'oni',run:'ONI-1',state:'blocked',mission:'Contrôle indépendant',result:'Source manquante.',next:'Attendre le document.'}),'code'),
 mk(receipt({agent:'axi',run:'AXI-1',state:'done',at:'2026-12-26T09:00:00Z',mission:'Publication vérifiée',result:'Référence exacte.',next:'Observer.'})),
 mk(receipt({agent:'routines',run:'FUTUR',at:'2999-12-26T12:00:00Z'})),
 mk(receipt({agent:'routines',run:'DATE-INVALIDE',at:'2026-02-31T09:00:00Z'})),
 mk(receipt({agent:'pilotage',run:'BAD-OWNER',result:'x',next:'x',privateField:'inattendu'})),
 mk(receipt({agent:'autre',run:'AUTRE',result:'Ne pas afficher.'})),
 mk(receipt({agent:'qualite',run:'DUP',state:'done',result:'A'})),mk(receipt({agent:'qualite',run:'DUP',state:'blocked',result:'B'})),
 mk(receipt({agent:'developpement',run:'DUP-OWNER',state:'done'})),mk(receipt({agent:'polyvalent',run:'DUP-OWNER',state:'done'})),
 mk(receipt({agent:'routines',run:'NOT-PUBLISHED',state:'active'})),
 mk('AGENT-WORK-V1 | {'),
 mk('Texte hors protocole AGENT-WORK-V1 | '+JSON.stringify(receipt({agent:'pilotage',run:'FAUX'}))),
 mk('RESUME-2026-12-26-12-MAIL | Bilan de référence')
];
globalThis.fetch=async()=>Response.json({results:agentBlocks,has_more:false});
const withAgents=await (await call(routes[1])).json();assert.deepEqual(withAgents.agents.map(r=>r.agent),['axi','oni','messagerie']);assert.equal(withAgents.agents[2].result,'Deux notifications classées.');assert.equal(withAgents.agents[1].state,'blocked');assert.deepEqual(withAgents.agents[0],receipt({agent:'axi',run:'AXI-1',state:'done',at:'2026-12-26T09:00:00Z',mission:'Publication vérifiée',result:'Référence exacte.',next:'Observer.'}));assert.deepEqual(withAgents.items.map(r=>r.text),['RESUME-2026-12-26-12-MAIL | Bilan de référence']);assert.match(JSON.stringify(withAgents),/Source manquante/);assert.doesNotMatch(JSON.stringify(withAgents),/Ne pas afficher|Ancien relevé|privateField|FUTUR|DUP-OWNER/);
let pages=0;globalThis.fetch=async (url)=>{pages++;const u=new URL(url);assert.equal(u.searchParams.get('start_cursor'),pages===1?null:String(pages-1));return Response.json({results:[],has_more:true,next_cursor:String(pages)})};assert.equal((await (await call(routes[0])).json()).partial,true);assert.equal(pages,5);pages=0;assert.equal((await (await call(routes[1])).json()).partial,true);assert.equal(pages,10);
globalThis.fetch=async()=>new Response(null,{status:503});for(const path of routes)assert.equal((await call(path)).status,502);
console.log('Agenda et Résumé : même origine, session obligatoire, lecture seule, pagination bornée et panne amont sans régression.');
