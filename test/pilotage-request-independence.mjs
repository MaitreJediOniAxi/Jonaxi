import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pilotageRoute} from '../pilotage.mjs';
let seed=1;
function fixture(){
 const bearer=(seed++).toString(16).padStart(64,'0'),key=createHash('sha256').update(bearer).digest('hex');
 return {env:{PILOTAGE_READ_KEY_SHA256:key},req:()=>new Request('https://jonaxi-api.damiendethoor.workers.dev/api/pilotage/live',{headers:{Authorization:'Bearer '+bearer,'X-Jonaxi-Workplan':'1'}})};
}
const data={projects:[],modules:[],partial:false};
test('a later request cannot await I/O owned by a never-resolving canceled request',async()=>{
 const {env,req}=fixture();let calls=0,entered,resolveFirst;const began=new Promise(r=>entered=r);
 const load=()=>{calls++;if(calls===1){entered();return new Promise(r=>resolveFirst=r)}return Promise.resolve(data)};
 const first=pilotageRoute(req(),env,{load});await began;
 let timer;try{
 const second=await Promise.race([pilotageRoute(req(),env,{load}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('second request poisoned by first')),500)})]);
 assert.equal(second.status,200);assert.equal(calls,2);assert.equal((await second.json()).workPlan.complete,true);
 }finally{clearTimeout(timer);resolveFirst(data);await first}
 const third=await pilotageRoute(req(),env,{load});assert.equal(third.status,200);assert.equal(calls,2,'only completed projection reused');
});
test('incomplete hierarchy cannot be reused as valid cache; next request retries independently',async()=>{
 const {env,req}=fixture();let calls=0;
 const load=async()=>++calls===1?{...data,modules:[{title:'Fixture',requests:[{id:'x',title:'Fixture',status:'invalid',steps:[]}]}]}:data;
 const one=await pilotageRoute(req(),env,{load});assert.equal(one.status,200);assert.equal((await one.json()).workPlan,null);
 const two=await pilotageRoute(req(),env,{load});assert.equal(two.status,200);assert.equal((await two.json()).workPlan.complete,true);assert.equal(calls,2);
});
test('authorized transient errors emit safe reason only; source authentication failure is not a stale fallback',async()=>{
 for(const [error,phase,status] of [[Error('Notion HTTP 429'),'source-rate-limit',503],[Error('source-partielle'),'source-pagination',503],[new DOMException('fixture','TimeoutError'),'source-deadline',503],[Error('private arbitrary error'),'source-unavailable',503],[Error('Notion HTTP 401'),undefined,404]]){
  const {env,req}=fixture();const r=await pilotageRoute(req(),env,{load:async()=>{throw error}});assert.equal(r.status,status);const j=await r.json();assert.equal(j.phase,phase);assert.doesNotMatch(JSON.stringify(j),/private arbitrary error|fixture/);
 }
});

test('source authentication refusal fences older successful in-flight read; newer complete authorized read may recover',async()=>{
 const {env,req}=fixture();let entered,resolveFirst;const began=new Promise(r=>entered=r);
 const first=pilotageRoute(req(),env,{load:()=>{entered();return new Promise(r=>resolveFirst=r)}});await began;
 const denied=await pilotageRoute(req(),env,{load:async()=>{throw Error('Notion HTTP 403')}});assert.equal(denied.status,404);
 resolveFirst(data);assert.equal((await first).status,404);
 let calls=0;const fresh=await pilotageRoute(req(),env,{load:async()=>{calls++;return data}});assert.equal(fresh.status,200);assert.equal(calls,1);
});
