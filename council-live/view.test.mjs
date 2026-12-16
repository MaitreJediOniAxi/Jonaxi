import test from 'node:test';
import assert from 'node:assert/strict';
import {liveView} from './view.mjs';
const {default:worker}=await import(process.env.JONAXI_WORKER_BUNDLE||'../worker.js');
import {createHash} from 'node:crypto';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const key='a'.repeat(64),hash=x=>createHash('sha256').update(x).digest('hex');
test('the official view has the five approved portraits, no sample messages or search, and nonce-bound script',async()=>{
 const r=liveView(),html=await r.text();
 assert.equal((html.match(/data:image\/jpeg;base64,/g)??[]).length,5);
 assert.match(html,/Maître Jedi[\s\S]+Axicron[\s\S]+Onicron[\s\S]+Claude[\s\S]+Hermès/);
 assert.doesNotMatch(html,/id="(?:search|find)"|localStorage|maison \?/);
 const nonce=html.match(/<script nonce="([a-f0-9]+)">/)?.[1];
 assert.ok(nonce);assert.ok(r.headers.get('Content-Security-Policy').includes("'nonce-"+nonce+"'"));
 assert.match(r.headers.get('Content-Security-Policy'),/frame-ancestors 'self'/);
 assert.equal(r.headers.get('Cache-Control'),'private, no-store');
});
test('existing Worker entry point denies test, public, unqualified or non-owner views',async()=>{
 const req=(url=origin,headers={Cookie:'__Host-jonaxi='+key})=>new Request(url+'/conseil/direct',{headers});
 const env={AUTH_DB:{prepare(sql){assert.match(sql,/council_live_owner_sessions/);return {bind(d){assert.equal(d,hash(key));return {first:async()=>({ok:true})};}};}},
  COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_CREDENTIAL_SHA256:hash('fictif'),COUNCIL_LIVE_ROOMS:{}};
 assert.equal((await worker.fetch(req(),env)).status,200);
 for(const [request,e] of [[req(origin,{}),env],[req('https://jonaxi-test.damiendethoor.workers.dev'),env],[req(),{...env,JONAXI_TEST_MODE:'true'}],[req(),{...env,COUNCIL_FREE_PLAN_VERIFIED:'false'}]])
  assert.equal((await worker.fetch(request,e)).status,404);
});
test('reopen draws each reply once without sending; return signals the same parent',async()=>{
 const roles=['maitre','axi','oni'];
 for(let run=0;run<2;run++){
  const elements=new Map(),reads=[],back=[];
  function element(tag){return {tag,value:'',children:[],dataset:{},style:{setProperty(){}},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},querySelector(){return this;},cloneNode(){return element('image');}};}
  const agents=roles.map(()=>element('agent'));
  const document={getElementById(id){if(!elements.has(id))elements.set(id,element(id));return elements.get(id);},createElement:element,querySelectorAll:()=>agents};
  const fakeUrl=origin+'/conseil/direct';
  const env={AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})};}};}},
   COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_CREDENTIAL_SHA256:hash('fictif'),COUNCIL_LIVE_ROOMS:{}};
  const page=await worker.fetch(new Request(fakeUrl,{headers:{Cookie:'__Host-jonaxi='+key}}),env);
  assert.equal(page.status,200);
  const source=(await page.text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(source);
  const real=new Function('document','fetch','window','parent','location',source);
  real(document,async (url,opts)=>{
   reads.push([url,opts.method??'GET']);
   return Response.json({items:roles.map((role,i)=>({seq:i+1,role,body:i===2?'**<fictif>** passé':i===0?'**Texte de Damien**':'<fictif>',turn:'same'})),cursor:3,more:false});
  },{addEventListener(){}},{postMessage:(v,site)=>back.push([v.type,site])},{origin});
  await new Promise(setImmediate);
  assert.deepEqual(reads,[['/api/council/live?after=0','GET']]);
  assert.equal(elements.get('messages').children.length,3);
  assert.equal(elements.get('messages').children[0].children[1].children[1].textContent,'**Texte de Damien**');
  assert.equal(elements.get('messages').children[1].children[1].children[1].textContent,'<fictif>');
  const rendered=elements.get('messages').children[2].children[1].children[1].children;
  assert.deepEqual(rendered.map(el=>[el.tag,el.textContent]),[['strong','<fictif>'],['span',' passé']]);
  elements.get('back').onclick();
  assert.deepEqual(back,[['jonaxi-council-close',origin]]);
 }
});
