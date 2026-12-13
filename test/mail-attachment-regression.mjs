import assert from 'node:assert/strict';
import worker from '../worker.js';
const page='433c3da5-045b-8104-99a5-cec249b32ddd';
const id='12345678-1234-1234-1234-123456789012';
const session='__Host-jonaxi='+'a'.repeat(64);
const env={NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){
  assert.match(sql,/SELECT 1 FROM auth_sessions/);
  return {bind:()=>({first:async()=>({ok:1})})};
}}};
const para=plain_text=>({type:'paragraph',paragraph:{rich_text:[{plain_text}]}});
const pdf=(name,blockId=id)=>({id:blockId,parent:{page_id:page},type:'pdf',pdf:{type:'file',file:{url:'https://example.com/temporary'},caption:[{plain_text:name}]}});
let calls=[],block=pdf('Échéance été.pdf');
globalThis.fetch=async target=>{
  const u=new URL(target);calls.push(u.href);
  assert.equal(u.origin,'https://api.notion.com');
  if(u.pathname.endsWith('/children'))return Response.json(u.searchParams.has('start_cursor')?
    {results:[block,para('MAIL-ATTACHMENT | B | autre.pdf'),para('unrelated'),pdf('autre.pdf','orphan')],has_more:false}:
    {results:[para('MAIL-ATTACHMENT | A | Échéance été.pdf')],has_more:true,next_cursor:'page2'});
  return Response.json(block);
};
const call=(path,auth=true)=>worker.fetch(new Request('https://test.example'+path,{headers:auth?{cookie:session}:{}}),env);
const route='/api/mail-attachment?id=';
assert.equal((await call(route+id,false)).status,401);
assert.equal((await call(route+'invalid')).status,400);
assert.equal(calls.length,0);
const ok=await call(route+id);
assert.equal(ok.status,302);
assert.equal(ok.headers.get('location'),'https://example.com/temporary');
assert.equal(ok.headers.get('cache-control'),'no-store');
assert.equal(ok.headers.get('referrer-policy'),'no-referrer');
block={...block,parent:{page_id:'other'}};
assert.equal((await call(route+id)).status,403);
block=pdf('Échéance été.pdf');
const list=await call('/api/modules/messagerie');
assert.equal(list.status,200);
assert.deepEqual((await list.json()).items.filter(x=>x.type==='attachment'),[{type:'attachment',text:'MAIL-FILE | A | Échéance été.pdf',blockId:id}]);
assert.equal(calls.filter(x=>x.includes('/children')).length,2);
console.log('Attachment route: authorization, scope, temporary redirect, Unicode, pagination and orphan rejection passed (fixtures only).');
