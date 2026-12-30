import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotageSource} from '../projects.js';
const env={NOTION_TOKEN:'fixture-token'};
const json=(results,has_more,next_cursor)=>Response.json({results,has_more,next_cursor});
const empty=()=>json([],false,null);
const rate=(value)=>new Response(null,{status:429,headers:value==null?{}:{'Retry-After':value}});
async function mocked(fn,run){
 const original=globalThis.fetch; globalThis.fetch=fn;
 try{return await run();}finally{globalThis.fetch=original;}
}
test('rate limit honors Retry-After and retries exactly the failed cursor; no duplicate data',async()=>{
 const paths=[],times=[];
 await mocked(async(url,init)=>{
  paths.push(new URL(url).searchParams.get('start_cursor'));times.push(performance.now());
  assert.equal(init.headers.Authorization,'Bearer fixture-token');assert.equal(init.method,undefined);
  switch(paths.length){case 1:return json([],true,'next-fixture');case 2:return rate('1');default:return empty();}
 },async()=>{const r=await pilotageSource(env);assert.equal(r.partial,false);});
 assert.deepEqual(paths,[null,'next-fixture','next-fixture']);assert.ok(times[2]-times[1]>=980);
});
test('global two-retry cap; no new page or repeated rate-limit loop',async()=>{
 let count=0;await mocked(async()=>{count++;return rate('0')},async()=>assert.rejects(pilotageSource(env),/HTTP 429/));assert.equal(count,3);
});
test('invalid, absent, long retry instructions and non-429 errors are not retried',async()=>{
 for(const r of [rate(null),rate('3'),rate('0.5'),rate('foo'),new Response(null,{status:401}),new Response(null,{status:403}),new Response(null,{status:503})]){
  let count=0;await mocked(async()=>{count++;return r},async()=>assert.rejects(pilotageSource(env),/Notion HTTP/));assert.equal(count,1);
 }
});
test('missing or contradictory pagination cannot be presented as complete',async()=>{
 for(const r of [Response.json({results:[]}),json([],0,null),json([],false,'unread-page'),json([],true,null)]){
  await mocked(async()=>r,async()=>assert.rejects(pilotageSource(env),/Pagination Notion invalide/));
 }
});
test('cursor cycle and the 28-page maximum still fail closed',async()=>{
 let calls=0;await mocked(async()=>{calls++;return json([],true,'same')},async()=>assert.rejects(pilotageSource(env),/Pagination Notion invalide/));assert.equal(calls,2);
 calls=0;await mocked(async()=>json([],true,'cursor-'+(++calls)),async()=>assert.rejects(pilotageSource(env),/source-partielle/));assert.equal(calls,28);
});
test('abort during retry wait prevents further requests, preserving deadline',async()=>{
 const timeout=AbortSignal.timeout,abort=new AbortController();let calls=0;
 AbortSignal.timeout=ms=>{assert.equal(ms,20000);return abort.signal;};
 try{
  await mocked(async()=>{calls++;setTimeout(()=>abort.abort(new Error('fixture-deadline')),20);return rate('1')},async()=>assert.rejects(pilotageSource(env),/fixture-deadline/));
 }finally{AbortSignal.timeout=timeout;}
 assert.equal(calls,1);
});

test('native Projets GET fast/count recover same cursor after 429; GET 429 exhausted is visibly unavailable',async()=>{
 const {projectsRoute}=await import('../projects.js');
 const request=mode=>new Request('https://fixture.invalid/api/modules/projets?view='+mode);
 const reply=(value,status=200)=>Response.json(value,{status});
 for(const mode of ['fast','count']){
  let calls=0;await mocked(async()=>++calls===1?rate('0'):empty(),async()=>{
   const r=await projectsRoute(request(mode),env,reply);assert.equal(r.status,200);assert.equal((await r.json()).partial,false);
  });assert.equal(calls,2);
 }
 let calls=0;await mocked(async()=>{calls++;return rate(null)},async()=>{
  const r=await projectsRoute(request('fast'),env,reply);assert.equal(r.status,503);assert.match((await r.json()).error,/temporairement occupée/);
 });assert.equal(calls,1);
});

test('native Projets initial failure is visible outside collapsed fallback; refresh retains complete list, clears on auth refusal',async()=>{
 const {projectsView}=await import('../web-shell/views/projets.mjs');
 const vm=await import('node:vm');
 const make=tag=>({tag,children:[],textContent:'',isConnected:true,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},focus(){},contains(){return false},setAttribute(k,v){this[k]=v},querySelector(){return null}});
 const d=make('detail');let status,timer,response;
 const fixture={id:'fixture',title:'Projet fixture',category:'Autre',status:'En cours',steps:[],documents:[],requests:[]};
 const context=vm.createContext({d,document:{createElement:make,hidden:false,activeElement:null},performance,setTimeout(fn,ms){if(ms===30000)timer=fn;return 1},clearTimeout(){},setProjectBadge(){},openModule(t,m){status=make('p');status.textContent=m;d.replaceChildren(status);d.querySelector=()=>status},fetch:async()=>response()});
 const notice=()=>d.children.find(e=>e['role']==='status');
 const area=()=>d.children.find(e=>e.className==='proj-area');
 response=()=>Response.json({error:'Source temporairement occupée'},{status:503});
 await vm.runInContext(projectsView+';loadProjects()',context);assert.match(notice().textContent,/Aucun relevé complet/);assert.equal(notice().hidden,false);assert.equal(area().children[0].textContent,'Réessayer');
 response=()=>Response.json({projects:[fixture],modules:[],partial:false});await area().children[0].onclick();assert.equal(notice().hidden,true);const old=area().children;
 response=()=>Response.json({projects:[],modules:[],partial:true});await timer();assert.equal(area().children,old);assert.match(notice().textContent,/dernier relevé complet reçu/);
 response=()=>new Response(null,{status:503});await timer();assert.equal(area().children,old);assert.match(notice().textContent,/Activité actuelle non confirmée/);
 response=()=>new Response(null,{status:401});await timer();assert.equal(area().children.length,0);assert.match(notice().textContent,/Accès aux projets non confirmé/);
});

test('POST preflight uses original non-retrying read; no mutation on 429',async()=>{
 const {projectsRoute}=await import('../projects.js');let reads=0;
 const request=new Request('https://fixture.invalid/api/modules/projets',{method:'POST',headers:{Origin:'https://fixture.invalid','Content-Type':'application/json'},body:JSON.stringify({id:'c2dd4d52-0b57-4d2a-9df5-baf3ef451d44',title:'Fixture',category:'Autre',need:'Test synthétique'})});
 await mocked(async(url,init)=>{reads++;assert.notEqual(init.method,'PATCH');return rate('0')},async()=>{
  const r=await projectsRoute(request,env,(value,status=200)=>Response.json(value,{status}));assert.equal(r.status,502);
 });assert.equal(reads,1);
});
