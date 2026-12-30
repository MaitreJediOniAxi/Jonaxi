import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mailQueueView} from '../web-shell/views/messagerie.mjs';

const mail={items:[{type:'paragraph',text:'MAIL-ACTION | fixture'}],partial:false};
const receipts={ids:['fixture'],partial:false};
const api='/api/modules/messagerie',council='/api/council?view=mail-receipts';
const response=(x,ok=true)=>({ok,json:async()=>x});
const clone=x=>JSON.parse(JSON.stringify(x));
function setup(fetcher,{timer=setTimeout,clear=clearTimeout}={}){
 const calls=[];const ctx=vm.createContext({AbortController,setTimeout:timer,clearTimeout:clear,fetch:async(path,opts)=>{calls.push(path);assert.equal(opts.cache,'no-store');assert.ok(opts.signal);assert.ok(!opts.method);return fetcher(path,opts)}});
 vm.runInContext(mailQueueView,ctx);
 return {run:()=>vm.runInContext('loadMailQueues()',ctx),calls};
}
test('mail first then receipts, overlapping callers share a single pending request; next call refreshes',async()=>{
 let give;let wait=new Promise(r=>give=r);
 const f=setup(path=>path===api?wait:response(receipts));
 const a=f.run(),b=f.run();
 assert.equal(a,b);assert.deepEqual(f.calls,[api]);
 give(response(mail));assert.deepEqual(clone(await a),{mail,receipts});assert.deepEqual(f.calls,[api,council]);
 wait=Promise.resolve(response(mail));await f.run();assert.deepEqual(f.calls,[api,council,api,council]);
});
test('failed or partial mail aborts before receipts and no previous mail reused',async()=>{
 let failed=false;const f=setup(path=>path===api?(failed?response({...mail,partial:true}):response(mail)):response(receipts));await f.run();failed=true;
 await assert.rejects(f.run(),/incomplet/);assert.deepEqual(f.calls,[api,council,api]);
 failed=false;await f.run();assert.deepEqual(f.calls,[api,council,api,api,council]);
});
test('partial, malformed, missing or rejected receipt read keeps full mail and explicit partial marker',async()=>{
 const partial=setup(path=>path===api?response(mail):response({ids:['fixture'],partial:true}));assert.deepEqual(clone(await partial.run()),{mail,receipts:{ids:['fixture'],partial:true}});
 for(const r of [{ids:['fixture']},{ids:[1],partial:false},null,'bad']){const f=setup(path=>path===api?response(mail):response(r));assert.deepEqual(clone(await f.run()),{mail,receipts:{ids:[],partial:true}})}
 const f=setup(path=>path===api?response(mail):response({error:'429'},false));assert.deepEqual(clone(await f.run()),{mail,receipts:{ids:[],partial:true}});
});
test('receipt timeout preserves mail, mail timeout fails closed, both use bounded timers',async()=>{
 const times=[];const timer=(fn,ms)=>{times.push(ms);return setTimeout(fn,3)};
 const hanging=(path,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}));
 const a=setup((path,o)=>path===api?response(mail):hanging(path,o),{timer});
 assert.deepEqual(clone(await a.run()),{mail,receipts:{ids:[],partial:true}});assert.deepEqual(times,[28000,8000]);
 const b=setup(hanging,{timer});await assert.rejects(b.run(),/aborted/);assert.deepEqual(b.calls,[api]);
});
