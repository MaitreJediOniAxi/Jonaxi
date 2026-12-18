import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const local=process.env.JONAXI_MINIFLARE;
test('two actual local Workers, real DO SQLite: retry without duplicate inference',async()=>{
 const {Miniflare}=await import(local);
 const libs=await Promise.all(['service.mjs','journal.mjs','workers-ai.mjs'].map(async path=>({type:'ESModule',path,contents:await readFile(new URL(path,import.meta.url),'utf8')})));
 const mod=(path,contents)=>({type:'ESModule',path,contents});
 const app=mod('app.mjs',`import {productionGateway} from './service.mjs';
 export default {fetch(r,e,ctx){return productionGateway({enabled:true,ownerSession:async()=>r.headers.get('Cookie')==='fixture=approved',rooms:e.COUNCIL_LIVE_ROOMS,waitUntil:p=>ctx.waitUntil(p)})(r);}};`);
 const store=mod('store.mjs',`import {LiveCouncilService} from './service.mjs';
 export class Fixture extends LiveCouncilService {
  constructor(s,e){const count={};super(s,{...e,AI:{async run(_model,{messages}){const input=JSON.parse(messages[1].content);const role=input.reponse_a_examiner?'oni':'axi';const k=input.message+role;if(count[k])throw Error('duplicate model call');count[k]=1;return {response:role+' fictif'};}}});this.count=count;this.attempts={};}
  async fetch(r){const u=new URL(r.url);if(u.pathname==='/run'){
   const {id}=await r.clone().json();const n=this.attempts[id]=(this.attempts[id]??0)+1;
   if(id.startsWith('a')&&n===1)return new Response(null,{status:503});
   if(id.startsWith('b')&&n===1){await super.fetch(r);return new Response(null,{status:503});}
  }return super.fetch(r);}
 }
 export default {fetch(){return new Response(null,{status:404});}};`);
 const date='2026-08-06',ns='COUNCIL_LIVE_ROOMS';
 const mf=new Miniflare({workers:[
 {name:'fixture-app',compatibilityDate:date,modules:[app,...libs],durableObjects:{[ns]:{className:'Fixture',scriptName:'fixture-store'}}},
 {name:'fixture-store',compatibilityDate:date,modules:[store,...libs],bindings:{COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true'},durableObjects:{[ns]:{className:'Fixture',useSQLite:true}}}
 ]});
 try{
 const origin='https://jonaxi-api.damiendethoor.workers.dev',path=origin+'/api/council/live',Cookie='fixture=approved';
 const read=async(after=0)=>(await mf.dispatchFetch(path+'?after='+after,{headers:{Cookie}})).json();
 const post=(id,text,cookie=Cookie)=>mf.dispatchFetch(path,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id,text})});
 assert.equal((await post('f'.repeat(32),'Fictif anonyme','other')).status,404);
 assert.deepEqual((await read()).items,[]);
 for(const p of ['a','b']){const id=p.repeat(32),body='Fictif '+p;
  assert.equal((await post(id,body)).status,202);
  let rows=[];
  for(let n=0;n<80;n++){rows=(await read()).items.filter(x=>x.turn===id);if(rows.length===3)break;await new Promise(r=>setTimeout(r,25));}
  assert.deepEqual(rows.map(x=>x.role),['maitre','axi','oni']);
  assert.deepEqual(rows.slice(1).map(x=>x.body),['axi fictif','oni fictif']);
  assert.equal((await post(id,body)).status,200);
  assert.deepEqual((await read(rows.at(-1).seq)).items,[]);
 }
 }finally{await mf.dispose();}
});
