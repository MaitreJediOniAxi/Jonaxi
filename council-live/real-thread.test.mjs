import test from 'node:test';
import assert from 'node:assert/strict';
import {realRoute,realReadiness} from './real-thread.mjs';
import {liveView} from './view.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',path='/api/council/real',page='00000000-0000-4000-8000-000000000001',turn='a'.repeat(32);
const owner='COUNCIL-REAL-MESSAGE-V1 | ',answer='COUNCIL-REAL-REPLY-V1 | ';
const b=(text,n,t='2026-12-24T09:00:00Z',parent=page)=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),type:'paragraph',parent:{type:"block_id",block_id:parent},created_time:t,paragraph:{rich_text:[{plain_text:text}]}});
test('real delayed thread saves only authenticated messages; exact replay and two distinct recorded answers',async()=>{
 let list=[],writes=0,reads=0,locks=new Set(),allowed=true,sourceAuthorized=true;
 const container={id:page,type:'toggle',parent:{type:'page_id',page_id:'433c3da5-045b-814a-a705-e7ecd2851999'},toggle:{rich_text:[{plain_text:'FIL-REEL-CONSEIL-V2 — Conversation réelle privée'}]}};
 const db={prepare(sql){return {bind(id){return {run:async()=>{if(sql.startsWith('INSERT')){if(locks.has(id))return {meta:{changes:0}};locks.add(id);return {meta:{changes:1}};}locks.delete(id);return {meta:{changes:1}}}}}}}};
 const env={AUTH_DB:db,COUNCIL_LIVE_ENABLED:'true',COUNCIL_REAL_ENABLED:'true',COUNCIL_REAL_BLOCK:page,NOTION_TOKEN:'fixture'};
 const source=async(url,o)=>{const u=new URL(url);assert.equal(u.origin,'https://api.notion.com');assert.equal(o.redirect,o.method==='GET'?'manual':'error');assert.equal(o.headers.Authorization,'Bearer fixture');
  if(o.method==='GET'){reads++;if(u.pathname.endsWith(page))return sourceAuthorized?Response.json(container):Response.json({error:'not-found'},{status:404});if(u.pathname.endsWith('/children'))return Response.json({results:list,has_more:false});return Response.json(list.find(x=>u.pathname.endsWith(x.id)));}
  writes++;const row=JSON.parse(o.body).children[0];const line=row.paragraph.rich_text.map(x=>x.text.content).join('');const item=b(line,writes+1);list.push(item);return Response.json({results:[item]});
 };
 const call=(method='GET',text='Bonjour',over={})=>realRoute(new Request(origin+path,{method,headers:method==='POST'?{Origin:origin,'Content-Type':'application/json',...over}:over,...(method==='POST'?{body:JSON.stringify({id:turn,text})}:{})}),env,async()=>allowed,source);
 allowed=false;assert.equal((await call('POST')).status,404);assert.equal(writes,0);allowed=true;
 assert.equal((await call('POST','Hello',{Origin:'https://other.invalid'})).status,404);
 assert.equal((await call('POST','x'.repeat(1201))).status,400);
 sourceAuthorized=false;let denied=await call();assert.equal(denied.status,503);assert.equal((await denied.json()).reason,'source_access');assert.equal((await call('POST')).status,503);assert.equal(writes,0);sourceAuthorized=true;
 container.parent.page_id='wrong';denied=await call();assert.equal((await denied.json()).reason,'source_identity');assert.equal(writes,0);container.parent.page_id='433c3da5-045b-814a-a705-e7ecd2851999';
 let r=await call('POST');assert.equal(r.status,201);assert.equal((await r.json()).ok,true);assert.equal(writes,1);
 r=await call('POST');assert.equal(r.status,200);assert.equal((await r.json()).replayed,true);assert.equal(writes,1);
 assert.equal((await call('POST','Autre')).status,409);
 list.push(b(answer+JSON.stringify({turn,agent:'axi',text:'Réponse réelle consignée Axi'}),4,'2026-12-24T09:01:00Z'));
 list.push(b(answer+JSON.stringify({turn,agent:'oni',text:'Réponse réelle consignée Oni'}),5,'2026-12-24T09:02:00Z'));
 list.push(b(answer+JSON.stringify({turn,agent:'oni',text:'Hors registre'}),6,'2026-12-24T09:02:00Z','other'));
 const data=await (await call()).json();assert.equal(data.mode,'real-delayed');assert.equal(data.turns.length,1);assert.deepEqual(data.turns[0].replies.map(x=>x.agent),['axi','oni']);assert.equal(data.turns[0].blockId,undefined);assert.equal(writes,1);
 list.push(b(answer+JSON.stringify({turn,agent:'oni',text:'Doublon ambigu'}),7,'2026-12-24T09:03:00Z'));
 assert.deepEqual((await (await call()).json()).turns[0].replies.map(x=>x.agent),['axi']);
 assert.equal((await realRoute(new Request(origin+path),{...env,JONAXI_TEST_MODE:'true'},async()=>true,source)).status,404);
 assert.ok(reads>0);
});
test('same avatar view shows real mode explicitly, with a separate legacy history switch',async()=>{
 const html=await liveView({realEnabled:true,attachmentsEnabled:true,dictationEnabled:true}).text();assert.match(html,/data-council-real="on"/);assert.match(html,/Agents réels — réponses différées/);assert.match(html,/Historique Gemma et pièces/);
 const script=html.match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)[1];
 const S=new Function('document','fetch','window','parent','location','setTimeout','clearTimeout',script);
 const map=new Map(),reads=[];
 const n=()=>({children:[],dataset:{},value:'',hidden:false,style:{setProperty(){}},append(...a){this.children.push(...a)},replaceChildren(...a){this.children=a;},prepend(...a){this.children.unshift(...a);},setAttribute(){},addEventListener(){},querySelector(){return this},cloneNode(){return n()}});
 const doc={body:{dataset:{councilReal:'on',councilAttachments:'on',councilDictation:'on'}},getElementById(id){if(!map.has(id))map.set(id,n());return map.get(id)},querySelectorAll:()=>[n(),n(),n(),n(),n()],querySelector:()=>n(),createElement:n};
 let saved=null,offline=true;const render=()=>Response.json({mode:'real-delayed',turns:saved?[{turn:saved.id,text:saved.text,date:'2026-12-24T09:00:00Z',replies:[]}]:[]});
 S(doc,async(url,o)=>{reads.push([url,o.method??'GET']);if(o.method==='POST'){saved=JSON.parse(o.body);return Response.json({ok:true,id:saved.id}, {status:201})}return offline?Response.json({reason:'source_access'},{status:503}):render()},{addEventListener(){},navigator:{}},{},{origin},()=>1,()=>{});
 await new Promise(setImmediate);assert.equal(map.get('clip').disabled,true);assert.equal(map.get('send').disabled,false);assert.match(map.get('status').textContent,/Accès au registre refusé/);
 map.get('draft').value='Salut Axi et Oni';await map.get('send').onclick();assert.equal(saved,null);assert.equal(map.get('draft').value,'Salut Axi et Oni');offline=false;
 map.get('draft').value='Salut Axi et Oni';await map.get('send').onclick();await new Promise(setImmediate);assert.equal(saved.text,'Salut Axi et Oni');assert.equal(map.get('draft').value,'');
 assert.equal(map.get('messages').children.length,1);assert.deepEqual(reads,[['/api/council/real','GET'],['/api/council/real','GET'],['/api/council/real','GET'],['/api/council/real','POST'],['/api/council/real','GET']]);
});

test('readiness checks only the dedicated block and a bounded child page, never exposes contents',async()=>{
 const block='00000000-0000-4000-8000-000000000075',env={AUTH_DB:{},COUNCIL_LIVE_ENABLED:'true',COUNCIL_REAL_ENABLED:'true',COUNCIL_REAL_BLOCK:block,NOTION_TOKEN:'fixture'};
 let count=0;const get=async(url,o)=>{count++;assert.equal(o.method,'GET');const u=new URL(url);if(u.pathname.endsWith('/children')){assert.equal(u.search,'?page_size=100');return Response.json({results:[{text:'PRIVATE'}],has_more:false});}
 assert.equal(u.pathname,'/v1/blocks/'+block);return Response.json({id:block,type:'toggle',parent:{type:'page_id',page_id:'433c3da5-045b-814a-a705-e7ecd2851999'},toggle:{rich_text:[{plain_text:'FIL-REEL-CONSEIL-V2 — Conversation réelle privée'}]}});};
 assert.deepEqual(await realReadiness(env,get,()=>1000),{ready:true,stage:'ready'});assert.equal(count,2);assert.deepEqual(await realReadiness(env,get,()=>1001),{ready:true,stage:'ready'});assert.equal(count,2);
 const denied={...env,COUNCIL_REAL_BLOCK:'00000000-0000-4000-8000-000000000076'};assert.deepEqual(await realReadiness(denied,async()=>Response.json({}, {status:404}),()=>1002),{ready:false,stage:'container_source_access',baseline:'access'});
});
