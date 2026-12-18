import test from 'node:test';
import assert from 'node:assert/strict';
import {productionGateway,origin,path} from './service.mjs';
for(const [label,storage,status,allowed,expected] of [
 ['unclaimed pending', {state:'replayed',phase:'pending'},200,true,1],
 ['completed', {state:'replayed',phase:'done'},200,true,0],
 ['stopped', {state:'replayed',phase:'stopped'},200,true,0],
 ['conflict', {state:'conflict'},409,true,0],
 ['anonymous', {state:'replayed',phase:'pending'},200,false,0],
 ['fresh', {state:'reserved'},202,true,1],
 ['malformed replay', 'invalid',200,true,0]
]) test(label,async()=>{
 const tasks=[],runs=[];const id='7'.repeat(32),body={id,text:'Essai fictif local'};
 const stub={async fetch(r){if(r.url.endsWith('/turn'))return typeof storage==='string'?new Response(storage,{status}):Response.json(storage,{status});runs.push(await r.json());return new Response(null,{status:204});}};
 const gate=productionGateway({enabled:true,ownerSession:async()=>allowed,rooms:{idFromName:()=>1,get:()=>stub},waitUntil:p=>tasks.push(p)});
 const resp=await gate(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));
 assert.equal(resp.status,allowed?status:404);
 if(allowed&&typeof storage!=='string')assert.deepEqual(await resp.json(),storage);
 await Promise.all(tasks);assert.equal(runs.length,expected);
 if(expected)assert.deepEqual(runs[0],body);
});
