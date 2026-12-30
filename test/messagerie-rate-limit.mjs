import test from 'node:test';
import assert from 'node:assert/strict';
import {messagerieRoute} from '../web-modules/messagerie.mjs';

const origin='https://owner.example/api/modules/messagerie',token='a'.repeat(64);
const db={prepare(sql){assert.match(sql,/^SELECT 1 FROM auth_sessions/);return {bind(){return {first:async()=>({ok:true})}}}}};
const env={AUTH_DB:db,NOTION_TOKEN:'fixture-token'};
const reply=(body,status=200)=>({body,status});
const block=text=>({type:'paragraph',paragraph:{rich_text:[{plain_text:text}]}});
const page=(results,next_cursor=null)=>Response.json({results,has_more:next_cursor!==null,next_cursor});
const throttle=delay=>new Response(null,{status:429,headers:delay===null?{}:{'Retry-After':delay}});
const blockId='01234567-0123-4567-89ab-0123456789ab';
function fixture(responses,opts={}){
 const calls=[],waits=[];
 const read=async(url,o)=>{const u=new URL(url);assert.equal(u.origin,'https://api.notion.com');assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');assert.equal(o.headers.Authorization,'Bearer fixture-token');assert.ok(o.signal);calls.push(u.searchParams.get('start_cursor'));return typeof responses==='function'?responses(u,o):responses.shift()};
 const wait=async(ms,signal)=>{signal.throwIfAborted();waits.push(ms)};
 const run=(request=new Request(origin),auth=token,e=env)=>messagerieRoute(request,e,auth,reply,{read,wait,...opts});
 return {calls,waits,run};
}

test('first read 429 then complete two-page result preserves exact items and attachment boundary',async()=>{
 const marker='MAIL-ATTACHMENT | id-1 | retained.pdf | '+blockId;
 const f=fixture([throttle('1'),page([block('first'),block(marker)],'next'),page([{type:'pdf',id:blockId,pdf:{type:'file',file:{url:'https://fixture.invalid'}}},block('last')])]);
 const r=await f.run();
 assert.equal(r.status,200);assert.equal(r.body.partial,false);assert.deepEqual(f.calls,[null,null,'next']);assert.deepEqual(f.waits,[1000,350]);
 assert.deepEqual(r.body.items,[{type:'paragraph',text:'first'},{type:'paragraph',text:marker},{type:'paragraph',text:'last'},{type:'attachment',text:'MAIL-FILE | id-1 | retained.pdf',blockId}]);
 assert.ok(!JSON.stringify(r.body).includes('fixture.invalid'));
});
test('rate limit budget global across pages, no partial mail and no initial fabricated fallback',async()=>{
 const f=fixture([throttle('0'),page([block('old-1')],'next'),throttle('1'),throttle('2'),throttle('3'),throttle('1')]);
 const r=await f.run();assert.equal(r.status,503);assert.match(r.body.error,/limite temporairement/);assert.ok(!('items' in r.body));assert.equal(f.calls.length,6);assert.deepEqual(f.waits,[350,350,1000,2000,3000]);
});
test('missing, malformed and long Retry-After fail closed immediately',async()=>{
 for(const d of [null,'4','60','1.5','tomorrow','01']){const f=fixture([throttle(d)]);const r=await f.run();assert.equal(r.status,503);assert.equal(f.calls.length,1);assert.deepEqual(f.waits,[])}
});
test('auth, mutations and missing token never touch Notion',async()=>{
 const f=fixture([]);assert.equal((await f.run(new Request(origin),'invalid')).status,401);
 for(const method of ['POST','PATCH','DELETE'])assert.equal((await f.run(new Request(origin,{method}))).status,405);
 assert.equal((await f.run(new Request(origin),token,{AUTH_DB:db})).status,503);assert.equal(f.calls.length,0);
});
test('upstream non-429 status never retried, no partial mail',async()=>{
 for(const code of [401,403,404,500,502,503]){const f=fixture([new Response(null,{status:code})]);const r=await f.run();assert.equal(r.status,502);assert.ok(!('items' in r.body));assert.equal(f.calls.length,1)}
});
test('pagination rejects malformed, repeated or terminal non-null cursors',async()=>{
 for(const payload of [{results:[],has_more:true,next_cursor:null},{results:[],has_more:false,next_cursor:'bad'},{results:[],has_more:true,next_cursor:' padded '},{results:[],has_more:1,next_cursor:'bad'},{results:null,has_more:false,next_cursor:null}]){
  const f=fixture([Response.json(payload)]);assert.equal((await f.run()).status,502);assert.equal(f.calls.length,1);
 }
 const f=fixture([page([block('one')],'same'),page([block('dup')],'same')]);const r=await f.run();assert.equal(r.status,502);assert.ok(!('items' in r.body));assert.equal(f.calls.length,2);
});
test('30-page bound fails closed rather than an incomplete or empty actionable list',async()=>{
 let i=0;const f=fixture(()=>page([block('record')],String(++i)));const r=await f.run();assert.equal(r.status,503);assert.equal(f.calls.length,30);assert.equal(f.waits.length,29);assert.ok(!('items' in r.body));
});
test('deadline during rate limit delay prevents next fetch',async()=>{
 const f=fixture([throttle('3')],{timeoutMs:10,wait:(ms,signal)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('test did not abort')),300);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason)},{once:true})})});
 const r=await f.run();assert.equal(r.status,503);assert.match(r.body.error,/Délai/);assert.equal(f.calls.length,1);
});
test('request abort during read and timeout on first read fail closed',async()=>{
 const ac=new AbortController();
 const f=fixture((url,{signal})=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('test did not abort')),300);signal.addEventListener('abort',()=>{clearTimeout(timer);reject(signal.reason)},{once:true})}),{timeoutMs:20});
 const r=await f.run(new Request(origin,{signal:ac.signal}));assert.equal(r.status,503);assert.equal(f.calls.length,1);
 ac.abort();const g=fixture([]);assert.equal((await g.run(new Request(origin,{signal:ac.signal}))).status,503);assert.equal(g.calls.length,0);
});
test('failed later independent read never exposes old successful summary',async()=>{
 const f=fixture([page([block('only prior response')]),throttle(null)]);
 assert.equal((await f.run()).status,200);const r=await f.run();assert.equal(r.status,503);assert.ok(!('items' in r.body));assert.equal(f.calls.length,2);
});
