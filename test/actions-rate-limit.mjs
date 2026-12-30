import test from 'node:test';
import assert from 'node:assert/strict';
import {actionsRoute} from '../web-modules/actions.mjs';
const env={AUTH_DB:{prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind(){return {first:async()=>({ok:true})}}}}},NOTION_TOKEN:'synthetic'};
const token='a'.repeat(64),origin='https://jonaxi-api.damiendethoor.workers.dev';
const action=(id)=>({id,type:'paragraph',paragraph:{rich_text:[{plain_text:'ACT-FIXTURE | Axicron | Fixture | À valider | Local'}]}});
const page=(results,has_more=false,next_cursor=null)=>Response.json({results,has_more,next_cursor});
const limited=(delay='0')=>new Response('',{status:429,headers:delay===null?{}:{'Retry-After':delay}});
const reply=(body,status=200)=>({body,status});
async function withMock(fn,callback){
 const original=globalThis.fetch,calls=[];
 globalThis.fetch=async (url,options={})=>{calls.push({url:String(url),method:options.method??'GET',signal:options.signal,at:Date.now()});return fn(calls.at(-1),calls.length)};
 try{return await callback(calls)}finally{globalThis.fetch=original}
}
const run=(path='/api/modules/actions',options={},auth=token)=>actionsRoute(new Request(origin+path,options),env,auth,reply);
test('429 on second page retries same cursor and returns staged actions once',async()=>{
 await withMock((call,n)=>n===1?page([action('a')],true,'next'):n===2?limited():page([action('b')]),async calls=>{
   const r=await run();assert.equal(r.status,200);assert.deepEqual(r.body.items.map(x=>x.id),['a','b']);
   assert.equal(calls.length,3);assert.equal(calls[1].url,calls[2].url);assert.match(calls[2].url,/start_cursor=next/);assert.ok(calls[2].at-calls[1].at>=240);assert.ok(calls.every(c=>c.method==='GET'&&c.signal));
 });
});
test('429 budget is global and persistent limit never returns partial cards',async()=>{
 await withMock((call,n)=>n===2?page([action('a')],true,'next'):limited(),async calls=>{
  const r=await run();assert.equal(r.status,503);assert.match(r.body.error,/Actualise/);assert.equal(r.body.items,undefined);assert.equal(calls.length,4);assert.equal(calls[2].url,calls[3].url);
 });
});
test('Retry-After missing, excessive, malformed, or auth errors do not retry',async()=>{
 for(const create of [()=>limited(null),()=>limited('3'),()=>limited('0.5'),()=>new Response('',{status:403}),()=>new Response('',{status:500})]){
  await withMock(create,async calls=>{const r=await run();assert.ok([502,503].includes(r.status));assert.equal(calls.length,1);assert.equal(r.body.items,undefined)});
 }
});
test('invalid or repeated pagination fails closed, no partial action controls',async()=>{
 for(const make of [()=>Response.json({results:[]}),()=>page([],true,''),()=>page([],true,'loop'),()=>page([],false,'unexpected')]){
  await withMock(make,async calls=>{const r=await run();assert.equal(r.status,502);assert.equal(r.body.items,undefined);assert.ok(calls.length<=2)});
 }
});
test('the existing five-page cap keeps an explicit partial list',async()=>{
 await withMock((c,n)=>page([action(String(n))],true,'cursor'+n),async calls=>{const r=await run();assert.equal(r.status,200);assert.equal(r.body.partial,true);assert.equal(calls.length,5)});
});
test('Agenda is unchanged; POST verification and invalid session never retry',async()=>{
 await withMock(()=>limited(),async calls=>{const r=await run('/api/modules/agenda');assert.equal(r.status,502);assert.equal(calls.length,1);assert.equal(calls[0].signal,undefined)});
 await withMock(()=>limited(),async calls=>{const r=await run('/api/modules/actions',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',status:'Approuvé'})});assert.equal(r.status,502);assert.equal(calls.length,1)});
 await withMock(()=>{throw Error('must not fetch')},async calls=>{const r=await run('/api/modules/actions',{},'bad');assert.equal(r.status,401);assert.equal(calls.length,0)});
});
test('request cancellation stops the rate limit wait without second GET',async()=>{
 const controller=new AbortController();
 await withMock(()=>{setTimeout(()=>controller.abort(),25);return limited('1')},async calls=>{const r=await run('/api/modules/actions',{signal:controller.signal});assert.equal(r.status,502);assert.equal(calls.length,1)});
});
