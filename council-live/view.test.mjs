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
  function element(tag){return {tag,value:'',children:[],dataset:{},style:{setProperty(){}},append(...x){this.children.push(...x)},prepend(...x){this.children.unshift(...x)},replaceChildren(...x){this.children=x},querySelector(){return this;},cloneNode(){return element('image');}};}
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
   return Response.json({items:roles.map((role,i)=>({seq:i+1,role,body:'<fictif>',turn:'same'})),cursor:3,more:false});
  },{addEventListener(){}},{postMessage:(v,site)=>back.push([v.type,site])},{origin});
  await new Promise(setImmediate);
  assert.deepEqual(reads,[['/api/council/live?after=0','GET']]);
  assert.equal(elements.get('messages').children.flatMap(g=>g.children).length,3);
  assert.equal(elements.get('messages').children[0].children[2].children[1].children[1].textContent,'<fictif>');
  elements.get('back').onclick();
  assert.deepEqual(back,[['jonaxi-council-close',origin]]);
 }
});

test('older private ledger: reopen shows a missing answer without sending or losing the stored message',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView().text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 const older=Date.now()-60000;
 const row=(seq,role,turn,created=older)=>({seq,role,turn,created,body:'Message fictif'});
 for(const [batches,expected,count] of [
  [[[row(1,'maitre','interrupted')]],'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.',1],
  [[[row(1,'maitre','partial'),row(2,'axi','partial')]],'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.',2],
  [[[row(1,'maitre','old'),row(2,'axi','old'),row(3,'maitre','new')],[row(4,'oni','new')]],'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.',4],
  [[[row(1,'maitre','new'),row(2,'oni','new')],[row(3,'axi','new')]],'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.',3],
  [[[row(1,'maitre','first'),row(2,'axi','first'),row(3,'oni','first')],[row(4,'maitre','second')]],'Message enregistré. Réponses non confirmées. Ne renvoie pas le message.',4],
  [[[row(1,'maitre','done'),row(2,'axi','done')],[row(3,'oni','done')]],'Fil retrouvé.',3],
  [[[row(1,'maitre','pending',Date.now()-50)]],'Message enregistré. Réponses en attente.',1]
 ]){
  const element=()=>({children:[],dataset:{},style:{setProperty(){}},append(...a){this.children.push(...a)},prepend(...a){this.children.unshift(...a)},replaceChildren(...a){this.children=a;},querySelector(){return this;},cloneNode(){return element();}});
  const map=new Map(),reads=[];
  const doc={getElementById(id){if(!map.has(id))map.set(id,element());return map.get(id);},createElement:element,querySelectorAll:()=>[element(),element(),element()]};
  real(doc,async (url,options)=>{
   assert.equal(options.method,undefined);
   reads.push(url);
   const items=batches[reads.length-1];
   return Response.json({items,cursor:items.at(-1).seq,more:reads.length<batches.length});
  },{addEventListener(){}},{},{origin});
  await new Promise(setImmediate);
  assert.equal(map.get('status').textContent,expected);
  assert.equal(map.get('messages').children.flatMap(g=>g.children).length,count);
  assert.equal(reads.length,batches.length);
 }
});

test('newest exchange first, reply order stable across pages, no writes on reopen',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView().text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 const element=()=>({children:[],dataset:{},style:{setProperty(){}},append(...a){this.children.push(...a)},prepend(...a){this.children.unshift(...a)},replaceChildren(...a){this.children=a;},querySelector(){return this;},cloneNode(){return element();}});
 const ids=new Map();
 const doc={getElementById(id){if(!ids.has(id))ids.set(id,element());return ids.get(id);},createElement:element,querySelectorAll:()=>[element(),element(),element()]};
 const row=(seq,turn,role)=>({seq,turn,role,body:role,created:Date.now()-60000});
 const pages=[[row(1,'old','maitre'),row(2,'old','axi')],[row(3,'new','maitre'),row(4,'old','oni'),row(5,'new','axi')],[row(6,'new','oni')]];
 let i=0;
 real(doc,async (url,options)=>{
  assert.equal(options.method,undefined);
  const items=pages[i++];
  return Response.json({items,cursor:items.at(-1).seq,more:i<pages.length});
 },{addEventListener(){}},{},{origin});
 await new Promise(setImmediate);
 assert.equal(i,3);
 const groups=ids.get('messages').children;
 assert.deepEqual(groups.map(g=>g.dataset.turn),['new','old']);
 assert.deepEqual(groups.map(g=>g.children.map(a=>a.children[1].children[1].textContent)),[rolesExpected,rolesExpected]);
 assert.equal(ids.get('status').textContent,'Fil retrouvé.');
});
const rolesExpected=['maitre','axi','oni'];

test('status is announced exactly once beside the editable draft',async()=>{
 const html=await liveView().text();
 assert.equal((html.match(/id="status"/g)??[]).length,1);
 assert.match(html,/<div class="compose"><small id="status" role="status" aria-atomic="true"><\/small>/);
 assert.match(html,/aria-label="Brouillon du Conseil" aria-describedby="status"/);
 assert.ok(html.indexOf('id="status"')<html.indexOf('id="draft"'));
 assert.equal((html.match(/id="send"/g)??[]).length,1);
});

test('dictation reports only text actually inserted, and keyboard fallback never sends',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView({dictationEnabled:true}).text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 let recognition;const ids=new Map(),reads=[];
 const node=()=>({children:[],dataset:{},setAttribute(){},replaceChildren(...args){this.children=args}});
 const document={body:{dataset:{councilDictation:'on'}},getElementById(id){if(!ids.has(id))ids.set(id,node());return ids.get(id);},querySelectorAll:()=>[]};
 const draft=document.getElementById('draft');draft.value='Début';draft.focus=()=>{draft.focused=true};draft.setSelectionRange=(a,b)=>{draft.range=[a,b]};draft.scrollHeight=12;
 class Speech{constructor(){recognition=this}start(){}stop(){this.onend()}abort(){this.onend()}}
 real(document,async (path,options)=>{reads.push([path,options.method??'GET']);return Response.json({items:[],more:false,cursor:0});},{SpeechRecognition:Speech,addEventListener(){}},{},{origin});
 await new Promise(setImmediate);const mic=ids.get('mic');assert.equal(mic.disabled,false);mic.onclick();
 const final=words=>({resultIndex:0,results:[Object.assign([{transcript:words}],{isFinal:true})]});
 recognition.onresult(final('bonjour'));assert.equal(draft.value,'Début bonjour');assert.deepEqual(draft.range,[13,13]);assert.match(ids.get('status').textContent,/Texte de la dictée ajouté/);
 recognition.onend();mic.onclick();const old=recognition;old.onerror({error:'not-allowed'});old.onresult(final('tardif'));assert.equal(draft.value,'Début bonjour');assert.equal(draft.focused,undefined);mic.onclick();assert.equal(draft.focused,true);assert.match(ids.get('status').textContent,/micro du clavier iPhone/);
 assert.deepEqual(reads,[['/api/council/live?after=0','GET']]);
});
