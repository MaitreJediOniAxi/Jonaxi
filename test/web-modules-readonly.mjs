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
let pages=0;globalThis.fetch=async (url)=>{pages++;const u=new URL(url);assert.equal(u.searchParams.get('start_cursor'),pages===1?null:String(pages-1));return Response.json({results:[],has_more:true,next_cursor:String(pages)})};assert.equal((await (await call(routes[0])).json()).partial,true);assert.equal(pages,5);pages=0;assert.equal((await (await call(routes[1])).json()).partial,true);assert.equal(pages,10);
globalThis.fetch=async()=>new Response(null,{status:503});for(const path of routes)assert.equal((await call(path)).status,502);
console.log('Agenda et Résumé : même origine, session obligatoire, lecture seule, pagination bornée et panne amont sans régression.');
