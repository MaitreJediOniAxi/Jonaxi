import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { projectsRoute,requestRegister } from '../projects.js';
const origin='https://test.example',reply=(x,status=200)=>Response.json(x,{status});
const original="1. Surveille la Road Glide CVO\n2. Planifie un rendez-vous vendredi";
const env={NOTION_TOKEN:'mock',JONAXI_TEST_MODE:'true'};
const req=(view,body,opts=env)=>projectsRoute(new Request(origin+'/api/modules/projets?view='+view,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}),opts,reply);
let writes=0,notion=[];
globalThis.fetch=async (u,o={})=>{assert.match(String(u),/^https:\/\/api.notion.com\/v1\/blocks\//);if(o.method==='PATCH'){writes++;const b=JSON.parse(o.body).children;notion.push(...b);return Response.json({results:b});}return Response.json({results:notion,has_more:false});};
assert.equal((await req('dialogue-route',{message:original,previewSubjects:true})).status,200);
assert.equal(writes,0);
assert.equal((await req('dialogue-split',{message:original})).status,400);
assert.equal((await req('dialogue-split',{message:original,confirmSplit:true},{NOTION_TOKEN:'mock'})).status,404);
assert.equal((await req('dialogue-split',{message:'Faire le lien entre Dialogue et Actions dans JONAXI',confirmSplit:true})).status,409);
assert.equal(writes,0);
const first=await req('dialogue-split',{message:original,confirmSplit:true});
assert.equal(first.status,201);const results=await first.json();
assert.deepEqual(results.requests.map(x=>x.module),['veilles','agenda']);
assert.equal(notion.length,2);
assert.equal(writes,1);
const ds=requestRegister(notion,[],true).flatMap(x=>x.requests);
assert.equal(ds.length,2);assert.ok(ds.every(x=>x.sourceText===original));
assert.equal(requestRegister(notion,[],false).flatMap(x=>x.requests).length,0);
const again=await req('dialogue-split',{message:original,confirmSplit:true});assert.equal(again.status,200);
assert.deepEqual((await again.json()).requests,results.requests);
assert.equal((await req('dialogue',{message:original})).status,409);
assert.equal(writes,1);
const alternate="1. Surveille la Street Glide\n2. Planifie un rendez-vous lundi";
assert.equal((await req('dialogue',{message:alternate})).status,201);
assert.equal((await req('dialogue-split',{message:alternate,confirmSplit:true})).status,409);
assert.equal(writes,2);
const worker=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const x=worker.indexOf('function jarvis(){'),y=worker.indexOf("document.getElementById('jarvis').onclick=jarvis;",x);
const body=JSON.parse('"'+worker.slice(x,y)+'"');
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.isConnected=true;this.value='';this.textContent='';}
 append(...n){this.children.push(...n);}
 replaceChildren(...n){this.children=n;}
 setAttribute(){}
}
const panel=new E("main"),posts=[];
const cx={document:{createElement:t=>new E(t)},openModule(){},d:panel,loadProjects(){},fetch:async(url,options)=>{
 posts.push({url,body:JSON.parse(options.body)});
 return url.endsWith('dialogue-route')
  ?Response.json({destination:{label:'JONAXI',reason:'simulé'},subjects:{mode:'split-proposed',proposed:[{text:'Veille',destination:{label:'Veilles'}},{text:'Rendez-vous',destination:{label:'Agenda'}}]}})
  :Response.json(results);
}};
vm.createContext(cx);vm.runInContext(body+'; jarvis();',cx);
const tools=panel.children[0], msg=tools.children[0], preview=tools.children[1], result=tools.children.at(-1);
msg.value=original;await preview.onclick();assert.equal(posts.length,1);
assert.ok(posts[0].url.endsWith('dialogue-route'));assert.equal(posts[0].body.previewSubjects,true);
const split=result.children.find(x=>x.tagName==='button');assert.equal(split.textContent,'Enregistrer 2 demandes séparées');
split.onclick();await new Promise(r=>setImmediate(r));
assert.equal(posts.length,2);assert.ok(posts[1].url.endsWith('dialogue-split'));assert.equal(posts[1].body.confirmSplit,true);
assert.equal(result.children.length,2);assert.equal(msg.value,'');
console.log('Dialogue : aperçu sans écriture, séparation explicite, saisie originale et rejouabilité contrôlées ; aucun envoi.');
