import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';

const host='https://jonaxi-test.damiendethoor.workers.dev';
const session='__Host-jonaxi='+'a'.repeat(64);
const env={JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){
  assert.match(sql,/SELECT 1 FROM auth_sessions/);
  return {bind:()=>({first:async()=>({ok:1})})};
}}};
const paragraph=(...rich_text)=>({type:'paragraph',paragraph:{rich_text}});
const text=(plain_text,href)=>({plain_text,href});
const harley=paragraph(
  text('VEILLE-HARLEY-2026-12-13 | Axi'),
  text('cron | Veille | Compte rendu '),
  text('annonce','https://example.com/annonce'),
  text(' non cliquable','javascript:alert(1)')
);
let mode='ok',calls=[];
globalThis.fetch=async (target,init)=>{
  const url=new URL(target);
  calls.push(url.href);
  assert.equal(url.origin,'https://api.notion.com');
  assert.equal(url.pathname,'/v1/blocks/433c3da5-045b-81da-ab0c-f9ceebc55c30/children');
  assert.equal(init.headers.Authorization,'Bearer fixture');
  if(mode==='blocked')return new Response(null,{status:404});
  if(mode==='empty')return Response.json({results:[paragraph(text('Autre contenu'))],has_more:false});
  if(url.searchParams.has('start_cursor'))return Response.json({
    results:[harley,paragraph(text('VEILLE-IONIQ5-2026-12-14 | Onicron | Veille | Bilan véhicule'))],
    has_more:false
  });
  return Response.json({results:[paragraph(text('Note interne')),harley],has_more:true,next_cursor:'page-2'});
};
const call=(path='/api/modules/veilles',withSession=true,method='GET',settings=env)=>
  worker.fetch(new Request(host+path,{method,headers:withSession?{cookie:session}:{}}),settings);
const old=documentPlaceholder();
assert.equal((await (await call('/health/version')).json()).veilles,'reports-01');
assert.equal((await call(undefined,false)).status,401);
assert.equal((await call(undefined,true,'POST')).status,405);
assert.equal((await call(undefined,true,'GET',{...env,NOTION_TOKEN:''})).status,503);
assert.equal(calls.length,0);
const route=await call();
assert.equal(route.status,200);
assert.equal(route.headers.get('Cache-Control'),'no-store');
const data=await route.json();
assert.equal(calls.length,2);
assert.deepEqual(data.items.map(x=>x.id),['VEILLE-IONIQ5-2026-12-14','VEILLE-HARLEY-2026-12-13']);
assert.deepEqual(data.items[1].parts,[{text:'Compte rendu '},{text:'annonce',href:'https://example.com/annonce'},{text:' non cliquable'}]);
mode='empty';
assert.deepEqual((await (await call()).json()).items,[]);
mode='blocked';
assert.equal((await call()).status,502);

const cockpit=await call('/cockpit?fresh=1');
assert.equal(cockpit.status,200);
const html=await cockpit.text();
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.ok(scripts.length);
for(const script of scripts)new vm.Script(script);
const script=scripts.find(x=>x.includes('async function loadVeilles'));
assert.ok(script.includes("if(name.slice(split+1)==='Veilles'){loadVeilles();return}"));
const functionBody=script.slice(script.indexOf('async function loadVeilles'),script.indexOf('function openModule('));
function documentPlaceholder(){
  const make=(tag)=>({tag,children:[],textContent:'',isConnected:true,append(...children){this.children.push(...children)}});
  let status;
  const panel=make('detail');
  panel.querySelector=()=>status;
  return {make,panel,open(title,message){assert.equal(title,'Veilles');panel.children=[];status=make('p');status.textContent=message},status:()=>status};
}
let response=Response.json(data);
const sandbox={
  d:old.panel,openModule:old.open,
  document:{createElement:old.make,createTextNode:text=>({tag:'#text',text})},
  fetch:async(path,opts)=>{assert.equal(path,'/api/modules/veilles');assert.equal(opts.cache,'no-store');return response},
  URL,Error
};
vm.createContext(sandbox);
await vm.runInContext(functionBody+'\nloadVeilles()',sandbox);
const [list,refresh]=old.panel.children;
assert.equal(list.children.length,2);
assert.equal(list.children[1].children[0].textContent,'HARLEY · 13/12/2026');
assert.equal(list.children[1].children[1].children.filter(x=>x.tag==='a').length,1);
assert.equal(list.children[1].children[1].children.find(x=>x.tag==='a').rel,'noopener noreferrer');
assert.equal(refresh.hidden,false);
response=new Response('not json',{status:404});
await vm.runInContext('loadVeilles()',sandbox);
assert.match(old.status().textContent,/HTTP 404/);
response=Response.json({error:'Session non autorisée'},{status:401});
await vm.runInContext('loadVeilles()',sandbox);
assert.match(old.status().textContent,/Session expirée/);
console.log('Veilles: lecture protégée, deux pages, tri, dédoublonnage, liens, état vide, erreurs et rendu testés.');
