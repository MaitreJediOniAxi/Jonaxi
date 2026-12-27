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


test('Apple mobile explicitly starts actual speech when supported, with separate keyboard fallback',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView({dictationEnabled:true}).text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 for(const navigator of [{userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)',platform:'iPhone',maxTouchPoints:5},{userAgent:'Mozilla/5.0 Macintosh',platform:'MacIntel',maxTouchPoints:5}]){
  const ids=new Map(),reads=[];const node=()=>({children:[],dataset:{},setAttribute(){},replaceChildren(...args){this.children=args}});
  const document={body:{dataset:{councilDictation:'on'}},getElementById(id){if(!ids.has(id))ids.set(id,node());return ids.get(id);},querySelectorAll:()=>[]};
  const draft=document.getElementById('draft');draft.value='Début';draft.focus=()=>{draft.focused=true};draft.setSelectionRange=(a,b)=>{draft.range=[a,b]};
  let recognition,started=0;class Speech{constructor(){recognition=this}start(){started++}abort(){this.onend()}}
  real(document,async(path,options)=>{reads.push([path,options.method??'GET']);return Response.json({items:[],more:false,cursor:0});},{navigator,webkitSpeechRecognition:Speech,addEventListener(){}},{},{origin});
  await new Promise(setImmediate);const mic=ids.get('mic');assert.equal(mic.disabled,false);mic.onclick();
  assert.equal(started,1);assert.match(ids.get('status').textContent,/Activation/);assert.equal(draft.focused,undefined);
  recognition.onstart();assert.match(ids.get('status').textContent,/Micro activé/);recognition.onaudiostart();assert.match(ids.get('status').textContent,/Dictée en cours/);
  recognition.onerror({error:'not-allowed'});assert.match(ids.get('status').textContent,/Micro refusé/);mic.onclick();assert.equal(draft.focused,true);assert.equal(draft.value,'Début');assert.deepEqual(draft.range,[5,5]);
  assert.match(ids.get('status').textContent,/micro du clavier iPhone/);assert.deepEqual(reads,[['/api/council/live?after=0','GET']]);
 }
});

test('private exchanges are read-only, signed, bounded and do not enter the message composer',async()=>{
 const origin='https://jonaxi-api.damiendethoor.workers.dev',path='/api/council/exchanges';
 const env={AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})}}}}},COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_DB_PINNED:'true',COUNCIL_LIVE_ROOMS:{},COUNCIL_EXCHANGES_ENABLED:'true',COUNCIL_DICTATION_ENABLED:'true',COUNCIL_ATTACHMENTS_ENABLED:'true',NOTION_TOKEN:'fixture'};
 const headers={Cookie:'__Host-jonaxi='+key,'Sec-Fetch-Site':'same-origin'};
 const id='00000000-0000-0000-0000-000000000001';
 const row=(plain_text,created_time='2026-12-22T18:00:00Z')=>({id,created_time,type:'paragraph',paragraph:{rich_text:[{plain_text}]}});
 const fetchBefore=globalThis.fetch;let reads=0;
 globalThis.fetch=async (url,init)=>{reads++;assert.equal(new URL(url).origin,'https://api.notion.com');assert.equal(init.method,'GET');return Response.json({has_more:false,results:[row('ONI-SYNCHRO-FICTIF-20261222 | Onicron → Conseil | Fictif'),row('AXI-RETOUR-ONI-FICTIF-20261222 | Axicron → Onicron | Exemple [source](https://example.com)'),row('AXI-FAUX-20261222 | Onicron → Axicron | exclu'),row('AXI-REPRISE-PROJETS | 2026-12-22 18:00 | exclu')]});};
 try{
  assert.equal((await worker.fetch(new Request(origin+path),env)).status,404);
  assert.equal((await worker.fetch(new Request(origin+path,{method:'POST',headers}),env)).status,404);
  assert.equal((await worker.fetch(new Request(origin+path,{headers}),{...env,COUNCIL_EXCHANGES_ENABLED:'false'})).status,404);
  assert.equal((await worker.fetch(new Request(origin+path,{headers}),{...env,JONAXI_TEST_MODE:'true'})).status,404);
  assert.equal(reads,0);
  const html=await (await worker.fetch(new Request(origin+'/conseil/direct',{headers}),env)).text();
  assert.match(html,/data-council-exchanges="on"/);
  assert.ok(html.indexOf('id="councilExchanges"')<html.indexOf('id="messages"'));
  assert.ok(html.indexOf('id="status"')<html.indexOf('id="councilExchanges"'));const composer=html.slice(html.indexOf('<div class="compose">'),html.indexOf('</div>',html.indexOf('<div class="compose">')));assert.match(composer,/id="send"/);assert.doesNotMatch(composer,/id="councilExchanges"|id="messages"/);
  assert.match(html,/data-council-dictation="on"/);assert.match(html,/data-council-attachments="on"/);
  const res=await worker.fetch(new Request(origin+path,{headers}),env);assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal(reads,1);
  const data=await res.json();assert.equal(data.items.length,2);assert.ok(data.items.some(r=>r.ref==='ONI-SYNCHRO-FICTIF-20261222'));assert.doesNotMatch(JSON.stringify(data),/example\.com|exclu/);
 }finally{globalThis.fetch=fetchBefore}
});

test('fixed GitHub command requires the owner, a dedicated binding and an explicit click; one receipt survives re-read',async()=>{
 const origin='https://jonaxi-api.damiendethoor.workers.dev',path='/api/council/commands/github-33';
 let owner=true,stored=null,calls=0;
 const auth={prepare(){return {bind(){return {first:async()=>owner?{ok:1}:null}}}}};
 const receipts={prepare(sql){return {bind(...args){return {first:async()=>stored?{status:stored.status,result:stored.result}:null,run:async()=>{
  if(sql.startsWith('INSERT')){if(stored)return {meta:{changes:0}};stored={status:'pending',result:null};return {meta:{changes:1}};}
  assert.match(sql,/^UPDATE/);assert.equal(stored.status,'pending');stored={status:args[0],result:args[1]};return {meta:{changes:1}};
 }}}}}};
 const env={AUTH_DB:auth,COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_DB_PINNED:'true',COUNCIL_LIVE_ROOMS:{},COUNCIL_GITHUB33_ENABLED:'true',COUNCIL_GITHUB33_ORIGIN:origin,COUNCIL_GITHUB33_D1:receipts};
 const prev=globalThis.fetch;
 globalThis.fetch=async (url,options)=>{calls++;assert.equal(url,'https://api.github.com/repos/MaitreJediOniAxi/Jonaxi/issues/33');assert.equal(options.method,'GET');return Response.json({number:33,url:'fictif',html_url:'https://github.com/MaitreJediOniAxi/Jonaxi/issues/33',state:'open',title:'Ticket fictif',updated_at:'2026-12-22T18:00:00Z',privateLookingField:'FICTIF-NON-PROJETE'});};
 const headers={Cookie:'__Host-jonaxi='+key,Origin:origin,'Sec-Fetch-Site':'same-origin'};
 const call=(suffix,method='GET',h=headers,e=env)=>worker.fetch(new Request(origin+path+suffix,{method,headers:h}),e,{});
 try{
  assert.equal((await call('/status','GET',{})).status,404);
  assert.equal((await call('','POST',{...headers,Origin:'https://other.invalid'})).status,404);
  assert.equal((await call('/status','GET',headers,{...env,JONAXI_TEST_MODE:'true'})).status,404);
  assert.equal((await call('/status','GET',headers,{...env,COUNCIL_GITHUB33_D1:auth})).status,404);
  assert.equal(calls,0);
  const html=await (await worker.fetch(new Request(origin+'/conseil/direct',{headers}),env)).text();assert.match(html,/data-council-github33="on"/);assert.match(html,/Chantier GitHub n° 33/);
  assert.ok(html.indexOf('id="github33Open"')<html.indexOf('id="messages"'));
  assert.equal((await (await call('/status')).json()).receipt,null);
  assert.equal(calls,0);
  await Promise.all([call('','POST'),call('','POST'),call('','POST')]);assert.equal(calls,1);
  const receipt=(await (await call('/status')).json()).receipt;assert.equal(receipt.status,'complete');assert.equal(receipt.result.number,33);assert.doesNotMatch(JSON.stringify(receipt),/FICTIF-NON-PROJETE/);
  assert.deepEqual((await (await call('','POST')).json()).receipt,receipt);assert.equal(calls,1);
  owner=false;assert.equal((await call('/status')).status,404);
 }finally{globalThis.fetch=prev}
});

test('command panel opens independently of messages and never submits automatically',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView({github33Enabled:true}).text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 const ids=new Map(),reads=[];
 const node=()=>({children:[],dataset:{},setAttribute(){},append(...a){this.children.push(...a)},replaceChildren(...args){this.children=args}});
 const document={body:{dataset:{councilGithub33:'on'}},getElementById(id){if(!ids.has(id))ids.set(id,node());return ids.get(id);},createElement:node,querySelectorAll:()=>[]};
 const draft=document.getElementById('draft');draft.value='Brouillon préservé';document.getElementById('github33Panel').hidden=true;
 const receipt={status:'complete',result:{number:33,state:'open',title:'Ticket fictif',updatedAt:'2026-12-22T18:00:00Z'}};
 let completed=false;
 real(document,async (path,options)=>{const verb=options.method??'GET';reads.push([path,verb]);if(path==='/api/council/live?after=0')return Response.json({items:[],more:false,cursor:0});if(verb==='POST')completed=true;return Response.json({receipt:completed?receipt:null});},{addEventListener(){}},{},{origin});
 await new Promise(setImmediate);assert.deepEqual(reads,[['/api/council/live?after=0','GET']]);
 ids.get('github33Open').onclick();await new Promise(setImmediate);assert.equal(ids.get('github33Read').disabled,false);
 ids.get('github33Read').onclick();ids.get('github33Read').onclick();await new Promise(setImmediate);assert.equal(ids.get('github33Read').disabled,true);assert.match(ids.get('github33Status').textContent,/Reçu unique/);
 ids.get('github33Open').onclick();ids.get('github33Open').onclick();await new Promise(setImmediate);
 assert.equal(reads.filter(r=>r[1]==='POST').length,1);assert.equal(draft.value,'Brouillon préservé');assert.equal(ids.get('messages').children.length,0);
});

test('native provider is shown only on proven history rows; inactive relay never changes the legacy composer',async()=>{
 const inactive=await liveView().text(),active=await liveView({nativeEnabled:true}).text();
 assert.doesNotMatch(inactive,/data-council-native="on"/);
 assert.match(active,/data-council-native="on"/);
 assert.match(inactive,/Axicron et Onicron · réponses générées par Gemma/);
 assert.match(active,/Connexion des agents natifs en cours de vérification/);
 const script=inactive.match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1];
 const el=()=>({children:[],dataset:{},style:{setProperty(){}},append(...a){this.children.push(...a)},prepend(...a){this.children.unshift(...a)},replaceChildren(...a){this.children=a;},querySelector(){return this;},cloneNode(){return el();}});
 const ids=new Map(),doc={getElementById(id){if(!ids.has(id))ids.set(id,el());return ids.get(id);},createElement:el,querySelectorAll:()=>[el(),el(),el()]};
 new Function('document','fetch','window','parent','location',script)(doc,async()=>Response.json({cursor:3,more:false,items:[{seq:1,turn:'x',role:'maitre',body:'fictif'},{seq:2,turn:'x',role:'axi',body:'retour natif',provider:'native'},{seq:3,turn:'x',role:'oni',body:'moteur'}]}),{addEventListener(){}},{},{origin});
 await new Promise(setImmediate);
 const labels=ids.get('messages').children[0].children.map(a=>a.children[1].children[0].textContent);
 assert.deepEqual(labels,['● Maître Jedi','● Axicron · agent natif','● Onicron · Gemma']);
 const endpoint=origin+'/api/council/native/relay/read';
 assert.equal((await worker.fetch(new Request(endpoint,{method:'POST',body:'{}'}),{})).status,404);
});

test('real failed receipt survives one explicit recovery, with concurrency and owner isolation',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {openReceiptD1,schema}=await import('../council-github33/receipt-d1.mjs');
 const {receiptGateway}=await import('../council-github33/receipt.mjs');
 const {readPublicIssue}=await import('../council-github33/github33.mjs');
 for(const successful of [true,false]){
  const db=new DatabaseSync(':memory:');try{
   db.exec(schema);db.prepare("INSERT INTO council_command_github33 VALUES ('github-public-issue-33',123,'failed',NULL)").run();
   const proxy={prepare(sql){const stmt=db.prepare(sql);const wrap=args=>({first:async()=>stmt.get(...args)??null,run:async()=>({meta:{changes:Number(stmt.run(...args).changes)}})});return {...wrap([]),bind:(...args)=>wrap(args)};}};
   let calls=0;const gateway=receiptGateway({checkOwner:r=>r.headers.get('Owner')==='yes',ledger:openReceiptD1(proxy),read:()=>readPublicIssue(async()=>{calls++;return successful?Response.json({number:33,html_url:'https://github.com/maitrejedioniaxi/Jonaxi/issues/33',state:'open',title:'Ticket fictif',updated_at:'2026-12-23T12:00:00Z'}):new Response('{}',{status:429});})});
   const req=(method='GET',owner=true)=>new Request('https://example.invalid',{method,headers:owner?{Owner:'yes'}:{}});
   assert.equal((await gateway(req('POST',false),'retry')).status,404);assert.equal(calls,0);
   assert.equal((await gateway(req(),'status')).receipt.retryAvailable,true);assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name='council_command_github33_retry'").get().n,0);
   assert.equal((await gateway(req('POST'),'submit')).receipt.retryAvailable,true);assert.equal(calls,0);
   const both=await Promise.all([gateway(req('POST'),'retry'),gateway(req('POST'),'retry')]);assert.ok(both.every(x=>x.status===200));assert.equal(calls,1);
   let result=(await gateway(req(),'status')).receipt;assert.equal(result.recovery,true);assert.equal(result.retryAvailable,false);assert.equal(result.status,successful?'complete':'failed');if(successful)assert.equal(result.result.number,33);else assert.equal(result.failure,'limite-github');
   assert.deepEqual((await gateway(req('POST'),'retry')).receipt,result);assert.equal(calls,1);
   const old=db.prepare('SELECT arrived_ms,status,result FROM council_command_github33').get();assert.deepEqual({...old},{arrived_ms:123,status:'failed',result:null});assert.equal(db.prepare('SELECT COUNT(*) AS n FROM council_command_github33_retry').get().n,1);
  }finally{db.close();}
 }
});

test('failed GitHub receipt permits a deliberate recovery click once, never on panel opening',async()=>{
 const real=new Function('document','fetch','window','parent','location',(await liveView({github33Enabled:true}).text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 const ids=new Map(),reads=[];const node=()=>({children:[],dataset:{},setAttribute(){},append(...a){this.children.push(...a)},replaceChildren(...args){this.children=args}});
 const document={body:{dataset:{councilGithub33:'on'}},getElementById(id){if(!ids.has(id))ids.set(id,node());return ids.get(id);},createElement:node,querySelectorAll:()=>[]};
 document.getElementById('github33Panel').hidden=true;const draft=document.getElementById('draft');draft.value='Brouillon';let completed=false;
 real(document,async(path,options)=>{reads.push([path,options.method??'GET']);if(path==='/api/council/live?after=0')return Response.json({items:[],more:false,cursor:0});if(path.endsWith('/retry'))completed=true;return Response.json({receipt:completed?{status:'complete',recovery:true,retryAvailable:false,result:{number:33,state:'open',title:'Titre fictif',updatedAt:'2026-12-23T12:00:00Z'}}:{status:'failed',retryAvailable:true,result:null}});},{addEventListener(){}},{},{origin});
 await new Promise(setImmediate);ids.get('github33Open').onclick();await new Promise(setImmediate);const button=ids.get('github33Read');assert.equal(button.textContent,'Réessayer la lecture');assert.equal(button.disabled,false);assert.equal(reads.filter(x=>x[1]==='POST').length,0);
 button.onclick();button.onclick();await new Promise(setImmediate);assert.equal(button.disabled,true);assert.match(ids.get('github33Status').textContent,/Premier échec conservé/);assert.equal(reads.filter(x=>x[1]==='POST').length,1);assert.equal(reads.filter(x=>x[1]==='POST')[0][0],'/api/council/commands/github-33/retry');assert.equal(draft.value,'Brouillon');
});

test('long exchange register is retrieved in bounded batches through the latest signed row',async()=>{
 const {exchangesRoute}=await import('./exchanges.mjs');
 const origin='https://jonaxi-api.damiendethoor.workers.dev',path='/api/council/exchanges';
 const env={COUNCIL_EXCHANGES_ENABLED:'true',NOTION_TOKEN:'fixture'};
 const owner=async()=>true;let calls=0;
 const source=async(url,init)=>{calls++;assert.equal(init.method,'GET');const u=new URL(url);const offset=Number((u.searchParams.get('start_cursor')||'opaque-0').split('-')[1]);const end=Math.min(offset+100,2601);
 const results=Array.from({length:end-offset},(_,i)=>({id:'00000000-0000-4000-8000-'+String(offset+i).padStart(12,'0'),type:'paragraph',created_time:new Date(Date.UTC(2026,11,1)+60000*(offset+i)).toISOString(),paragraph:{rich_text:[{plain_text:'AXI-RELEVE-'+String(offset+i).padStart(6,'0')+' | Axicron → Conseil Jedi | Fictif'}]}}));
 return Response.json({results,has_more:end<2601,next_cursor:end<2601?'opaque-'+end:null});};
 const call=q=>exchangesRoute(new Request(origin+path+q),env,owner,source);
 assert.equal((await call('?batch=1&cursor=../../other')).status,404);assert.equal(calls,0);
 let cursor=null,items=[],batches=0;
 do{const r=await call('?batch=1'+(cursor?'&cursor='+encodeURIComponent(cursor):''));assert.equal(r.status,200);const d=await r.json();items.push(...d.items);cursor=d.next;batches++;}while(cursor);
 assert.equal(calls,27);assert.equal(batches,7);assert.equal(items.map(x=>x.ref).sort().at(-1),'AXI-RELEVE-002600');
 assert.equal((await exchangesRoute(new Request(origin+path+'?batch=1'),env,async()=>false,source)).status,404);
});
test('batched exchange reads recover from a bounded upstream 429 and report an unready source',async()=>{
 const {exchangesRoute}=await import('./exchanges.mjs');
 const url='https://jonaxi-api.damiendethoor.workers.dev/api/council/exchanges?batch=1';
 const env={COUNCIL_EXCHANGES_ENABLED:'true',NOTION_TOKEN:'fixture'};
 let count=0;
 const source=async()=>++count===1?new Response(null,{status:429,headers:{'Retry-After':'0'}}):Response.json({results:[],has_more:false});
 const result=await exchangesRoute(new Request(url),env,async()=>true,source);
 assert.equal(result.status,200);assert.equal(count,2);assert.equal((await result.json()).next,null);
 count=0;
 const limited=await exchangesRoute(new Request(url),env,async()=>true,async()=>{count++;return new Response(null,{status:429,headers:{'Retry-After':'30'}})});
 assert.equal(limited.status,503);assert.equal(count,1);assert.equal((await limited.json()).reason,'rate_limit');
});

test('a later 429 preserves the first real page and gives the exact next cursor',async()=>{
 const {exchangesRoute}=await import('./exchanges.mjs');
 const path=origin+'/api/council/exchanges?batch=1';
 const env={COUNCIL_EXCHANGES_ENABLED:'true',NOTION_TOKEN:'fixture'};
 const row=(id,ref,stamp)=>({id,type:'paragraph',created_time:stamp,paragraph:{rich_text:[{plain_text:ref+' | Axicron → Onicron | Texte fictif'}]}});
 const signed=row('00000000-0000-0000-0000-000000000001','AXI-REPRISE-PAGE-1','2026-12-23T12:00:00Z');
 const last=row('00000000-0000-0000-0000-000000000002','AXI-REPRISE-PAGE-2','2026-12-24T12:00:00Z');
 let interrupted=true;const calls=[];
 const source=async(url)=>{const cursor=new URL(url).searchParams.get('start_cursor');calls.push(cursor);
  if(!cursor)return Response.json({results:[signed],has_more:true,next_cursor:'suite_1'});
  if(interrupted)return new Response(null,{status:429,headers:{'Retry-After':'60'}});
  return Response.json({results:[last],has_more:false});
 };
 const r=await exchangesRoute(new Request(path),env,async()=>true,source);
 assert.equal(r.status,200);const data=await r.json();assert.equal(data.partial,true);assert.equal(data.reason,'rate_limit');assert.equal(data.next,'suite_1');assert.equal(data.items[0].ref,'AXI-REPRISE-PAGE-1');assert.deepEqual(calls,[null,'suite_1']);
 interrupted=false;
 const final=await exchangesRoute(new Request(path+'&cursor='+data.next),env,async()=>true,source);
 const result=await final.json();assert.equal(result.next,null);assert.equal(result.items[0].ref,'AXI-REPRISE-PAGE-2');assert.deepEqual(calls,[null,'suite_1','suite_1']);
});

test('visible partial exchanges resume the unread cursor without replaying the draft or restarting',async()=>{
 const map=new Map(),reads=[];
 const node=()=>({children:[],dataset:{},value:'',hidden:false,style:{setProperty(){}},append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a;},prepend(...a){this.children.unshift(...a);},setAttribute(){},addEventListener(){}});
 const doc={body:{dataset:{councilExchanges:'on'}},getElementById(id){if(!map.has(id))map.set(id,node());return map.get(id)},querySelectorAll:()=>[],createElement:node};
 doc.getElementById('councilExchangesPanel').hidden=true;doc.getElementById('councilExchangesResume').hidden=true;
 doc.getElementById('draft').value='Brouillon préservé';
 const real=new Function('document','fetch','window','parent','location',(await liveView({exchangesEnabled:true}).text()).match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1]);
 let attempt=0;
 const row=(ref,date)=>({ref,date,signataire:'Axicron',destinataire:'Onicron',text:'Fictif'});
 const a=row('AXI-PAGE-1','2026-12-23T12:00:00Z'),b=row('AXI-PAGE-2','2026-12-24T12:00:00Z');
 real(doc,async(path,options)=>{reads.push([path,options.method??'GET']);if(path==='/api/council/live?after=0')return Response.json({items:[],more:false,cursor:0});
  if(attempt++===0)return Response.json({items:[a],next:'suite_1',partial:true,reason:'rate_limit'});
  assert.equal(path,'/api/council/exchanges?batch=1&cursor=suite_1');return Response.json({items:[a,b],next:null});
 },{addEventListener(){}},{},{origin});
 await new Promise(setImmediate);await map.get('councilExchanges').onclick();
 assert.equal(map.get('councilExchangesList').children.length,1);assert.equal(map.get('councilExchangesResume').hidden,false);assert.match(map.get('councilExchangesStatus').textContent,/partiels conservés/);
 await map.get('councilExchangesResume').onclick();assert.equal(map.get('councilExchangesList').children.length,2);assert.equal(map.get('councilExchangesList').children[0].children[2].textContent,'AXI-PAGE-2');assert.equal(map.get('councilExchangesResume').hidden,true);assert.match(map.get('councilExchangesStatus').textContent,/Derniers échanges/);
 assert.equal(map.get('draft').value,'Brouillon préservé');assert.deepEqual(reads,[['/api/council/live?after=0','GET'],['/api/council/exchanges?batch=1','GET'],['/api/council/exchanges?batch=1&cursor=suite_1','GET']]);
});


test('Conseil web production has an explicit private outbound link and read-only journal link, old controls preserved',async()=>{const html=await liveView({webCouncilEnabled:true,realEnabled:true,exchangesEnabled:true,attachmentsEnabled:true,dictationEnabled:true}).text();assert.match(html,/id="openCouncilWeb" href="https:\/\/jonaxi-conseil-test\.scentedivy65\.chatgpt\.site\/" target="_blank" rel="noopener noreferrer"/);assert.match(html,/id="openCouncilJournal" href="https:\/\/jonaxi-conseil-test\.scentedivy65\.chatgpt\.site\/#journal"/);assert.ok(html.indexOf('id="webCouncilAccess"')<html.indexOf('id="realModePanel"'));assert.match(html,/id="councilExchanges"/);assert.match(html,/id="clip"/);assert.match(html,/id="mic"/);assert.doesNotMatch(await liveView({webCouncilEnabled:false}).text(),/id="openCouncilWeb"/);});
