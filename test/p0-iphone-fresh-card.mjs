import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const source=await readFile(new URL('../worker.js',import.meta.url),'utf8');
const extract=source.slice(source.indexOf('function renderFreshCouncilSend('),source.indexOf('function renderCouncilIphoneSetup('));
const js=JSON.parse('"'+extract+'"');
const pending=[];
const el=()=>({children:[],append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},setAttribute(){}});
const steps=[];
let phase='ready',hold;
const reply=()=>{const items=phase==='answered'?[{seq:1,role:'TEST',message:'Message fictif'},{seq:2,role:'Gemma',message:'PONG JONAXI'}]:[];
 return Response.json({fixture:true,origin:'app-session',agentsConnected:false,phase,items});
};
const build=runInNewContext(js+'\nrenderFreshCouncilSend',{
 document:{createElement:el},queueMicrotask:fn=>pending.push(fn),
 fetch:async(path,o)=>{
  steps.push(o.method??'GET');
  if(o.method==='POST'){
   assert.deepEqual(JSON.parse(o.body),{clientId:'p0-jonaxi-message-001'});
   await new Promise(resolve=>{hold=resolve});
   phase='answered';return new Response(null,{status:201});
  }return reply();
 }
});
const parts=['ACT-RECETTE-IPHONE-ENVOI-P0-20261216','Axicron','Recette','À valider','Exécutant : Damien','Demande-ID : conseil-realtime-p0-jalon6'];
const origin='jonaxi-test.damiendethoor.workers.dev';
assert.equal(build({},parts,'jonaxi-api.damiendethoor.workers.dev',true),null);
assert.equal(build({},parts,origin,false),null);
assert.equal(build({},parts.with(0,'ACT-AUTRE'),origin,true),null);
const card=build({},parts,origin,true),[,,log,send,,result]=card.children;
assert.equal(send.disabled,true);
await pending.shift()();
assert.deepEqual(steps,['GET']);assert.equal(send.disabled,false);
const first=send.onclick();await send.onclick();
assert.deepEqual(steps,['GET','POST']);hold();await first;
assert.equal(send.disabled,true);assert.equal(log.children.length,2);
assert.match(result.textContent,/une seule fois/);
const again=build({},parts,origin,true);
await pending.shift()();
assert.equal(again.children[2].children.length,2);
assert.equal(again.children[3].disabled,true);
assert.deepEqual(steps,['GET','POST','GET','GET']);
console.log('Fiche Actions TEST exacte : aucun envoi à l’ouverture, double appui filtré, relecture sans second POST.');
