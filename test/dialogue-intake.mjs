import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
import {projectsRoute,dialogueDestination} from '../projects.js';
let state=[],writes=0;
globalThis.fetch=async (u,o={})=>{if(o.method==='PATCH'){writes++;const b=JSON.parse(o.body).children;state.push(...b);return Response.json({results:b});}return Response.json({results:state,has_more:false});};
const origin='https://test.example', url=origin+'/api/modules/projets?view=dialogue', reply=(x,status=200)=>Response.json(x,{status});
const send=(text,env={NOTION_TOKEN:'mock',JONAXI_TEST_MODE:'true'},from=origin)=>projectsRoute(new Request(url,{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({message:text})}),env,reply);
const text='JONAXI : ajouter une échéance dans Projets.  ';

assert.equal((await send(text,undefined,'https://other.example')).status,403);
const a=await send(text);assert.equal(a.status,201);const data=await a.json();assert.equal(data.module,'projets');
assert.equal((await send(text)).status,200);assert.equal(writes,1);
const record=JSON.parse(state[0].paragraph.rich_text[0].text.content.split(' | ')[1]);assert.equal(record.message,text);assert.equal(record.stage,'test');assert.equal(record.status,'À évaluer');
const live=await send(text,{NOTION_TOKEN:'mock'});assert.equal(live.status,201);const liveData=await live.json();assert.notEqual(liveData.id,data.id);const storedLive=JSON.parse(state[1].paragraph.rich_text[0].text.content.split(' | ')[1]);assert.equal(storedLive.stage,undefined);assert.equal(storedLive.message,text);assert.equal((await send(text,{NOTION_TOKEN:'mock'})).status,200);assert.equal(writes,2);
assert.equal(dialogueDestination('Dossier Maison conteneurs : préparer le plan.',[{id:'maison',title:'Maison conteneurs',category:'Maison et plans'}]).projectId,'maison');
assert.equal(dialogueDestination('JONAXI : relier Actions et Dialogue',[]).module,'architecture');
assert.equal(dialogueDestination('chose sans contexte',[]).module,'dialogue');
const s=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8');const i=s.indexOf('function jarvis(){'),j=s.indexOf('function council(){',i);
new vm.Script(JSON.parse('"'+s.slice(i,j)+'"'));
console.log('Dialogue TEST : contrôle origine, texte exact, routage conservateur, reçu idempotent, aucun envoi.');
