import test from 'node:test';
import assert from 'node:assert/strict';
import {mediaShell,mediaApi} from './council-media-test.mjs';
const {default:worker}=await import(process.env.JONAXI_TEST_BUNDLE||'./worker.js');

test('protected TEST view formats agent emphasis, preserves owner text and only reads the isolated history on reopen', async()=>{
 const origin='https://jonaxi-test.damiendethoor.workers.dev', token='a'.repeat(64);
 const db=row=>({prepare(){return {bind(){return {first:async()=>row};}};}});
 const env={AUTH_DB:db({ok:1}),P0_COUNCIL_GRANTS:db({allowed:1}),P0_COUNCIL_MEDIA_STORE:{},JONAXI_TEST_MODE:'true',P0_COUNCIL_MEDIA_FIXTURE:'true'};
 function make(tag){return {tag,value:'',children:[],dataset:{},style:{setProperty(){}},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes},querySelector(){return this;},cloneNode(){return make('image');},addEventListener(){}};}
 for(let reload=0;reload<2;reload++){
  const page=await worker.fetch(new Request(origin+mediaShell,{headers:{Cookie:'__Host-jonaxi='+token}}),env);
  assert.equal(page.status,200);
  const html=await page.text();
  const script=html.match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script);
  assert.match(html,/data-council-attachments="on" data-council-dictation="on"/);
  const el=new Map(), agents=Array.from({length:5},()=>make('agent')), calls=[], navigation=[];
  const doc={getElementById(id){if(!el.has(id))el.set(id,make(id));return el.get(id);},createElement:make,querySelectorAll:()=>agents};
  const items=[
   {seq:1,role:'maitre',body:'**Mon texte**',turn:'fixture'},
   {seq:2,role:'axi',body:'Café **<fictif>**',turn:'fixture'},
   {seq:3,role:'oni',body:'[Café](https://example.invalid)',turn:'fixture'}
  ];
  const render=new Function('document','fetch','window','parent','location',script);
  render(doc,async (path,options)=>{
   calls.push([path,options.method??'GET']);
   return Response.json({items,cursor:3,more:false});
  },{addEventListener(){}},{},{origin,assign:path=>navigation.push(path)});
  await new Promise(setImmediate);
  assert.deepEqual(calls,[[mediaApi+'?after=0','GET']]);
  const bubbles=el.get('messages').children.map(msg=>msg.children[1].children[1]);
  assert.equal(bubbles.length,3);
  assert.equal(bubbles[0].textContent,'**Mon texte**');
  assert.deepEqual(bubbles[1].children.map(x=>[x.tag,x.textContent]),[['span','Café '],['strong','<fictif>']]);
  assert.equal(bubbles[2].textContent,'[Café](https://example.invalid)');
  el.get('back').onclick();
  assert.deepEqual(navigation,['/cockpit?fresh=1']);
 }
 const call=(site,headers,e=env)=>worker.fetch(new Request(site+mediaShell,{headers}),e);
 const signed={Cookie:'__Host-jonaxi='+token};
 for(const r of [call(origin,{}),call(origin,signed,{...env,P0_COUNCIL_GRANTS:db(null)}),call(origin,signed,{...env,P0_COUNCIL_MEDIA_FIXTURE:'false'}),call('https://jonaxi-api.damiendethoor.workers.dev',signed)])assert.equal((await r).status,404);
});
