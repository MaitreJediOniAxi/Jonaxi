import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import worker from '../worker.js';
const origin='https://candidate.example', id='dlg-'+'a'.repeat(40), other='dlg-'+'b'.repeat(40);
const council='https://app.notion.com/p/433c3da5045b814aa705e7ecd2851999#'+'b'.repeat(32);
const seg=(kind,data,t='2026-12-13T19:00:00Z')=>({type:'paragraph',created_time:t,paragraph:{rich_text:[{plain_text:kind+' | '+JSON.stringify(data)}]}});
const request=(more={})=>seg('PROJECT-REQUEST-V1',{id,title:'Demande de recette',module:'veilles',status:'À évaluer',owner:'Axicron',sources:[{channel:'JONAXI',ref:id}],...more});
const step=(more={},t='2026-12-13T19:01:00Z')=>seg('PROJECT-REQUEST-STEP-V1',{requestId:id,stepId:'PRISE-EN-CHARGE',title:'Prise en charge',status:'Vérifié',owner:'Axicron',proof:council,...more},t);
const env={NOTION_TOKEN:'mock',AUTH_DB:{prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind:()=>({first:async()=>({ok:true})})}}}};
let blocks=[],calls=0;
globalThis.fetch=async (u,o={})=>{assert.equal(new URL(u).hostname,'api.notion.com');assert.equal(o.method??'GET','GET');calls++;return Response.json({results:blocks,has_more:false})};
const read=async (rows,test=false,auth=true)=>{blocks=rows;return worker.fetch(new Request(origin+'/api/modules/projets',{headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),{...env,JONAXI_TEST_MODE:String(test)});};
const item=async (...params)=>{const r=await read(...params);assert.equal(r.status,200);return (await r.json()).modules.flatMap(m=>m.requests).find(x=>x.id===id);};
assert.equal((await read([],false,false)).status,401);assert.equal(calls,0);
const just=await item([request()]);assert.deepEqual(just.dialoguePickup,{state:'received'});assert.equal(just.activity,null);
for(const invalid of [
 step({owner:'Onicron'}),step({requestId:other}),step({proof:'https://app.notion.com/p/433c3da5045b814aa705e7ecd2851999'}),step({proof:'https://chatgpt.com/c/other'}),step({status:'À vérifier'}),step({stage:'test'})
])assert.deepEqual((await item([request(),invalid],true)).dialoguePickup,{state:'received'});
const accepted=await item([request(),step()]);
assert.equal(accepted.dialoguePickup.state,'recorded');assert.equal(accepted.dialoguePickup.owner,'Axicron');assert.equal(accepted.dialoguePickup.proof,council);assert.equal(accepted.activity,null);assert.notEqual(accepted.status,'En cours');assert.equal(accepted.steps.length,0);
const newer=await item([request(),step(),step({status:'À vérifier'},'2026-12-13T19:02:00Z')]);assert.equal(newer.dialoguePickup.state,'received');
const staged=await item([request({stage:'test'}),step()],true);assert.equal(staged.dialoguePickup.state,'received');assert.equal((await item([request({stage:'test'}),step({stage:'test'})],true)).dialoguePickup.state,'recorded');
assert.equal((await item([request({stage:'test'}),step({stage:'test'})],false)),undefined);
const unknown=await item([request({sources:[{channel:'Axicron',ref:id}]}),step()]);assert.equal(unknown.dialoguePickup,undefined);
const w=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const pos=w.indexOf('    if(r.dialoguePickup)');const end=w.indexOf('    if(r.sourceText)',pos);
const helper='(r)=>{'+JSON.parse('"'+w.slice(pos,end)+'"')+'}';
function render(r){const els=[];const make=(tag,text)=>({tag,text});vm.runInNewContext(helper,{make,area:{append:x=>els.push(x)}})(r);return els;}
assert.match(render(just)[0].text,/non confirmée/);
const ui=render(accepted);assert.match(ui[0].text,/consignée : Axicron/);assert.equal(ui[1].href,council);
console.log('Prise en charge Dialogue : reçu distinct de l’attribution et de l’activité, preuve liée, récusations, isolement TEST et libellé de la fiche vérifiés.');
