import assert from 'node:assert/strict';
import worker from '../worker.js';
const origin='https://jonaxi-api.damiendethoor.workers.dev',id='22222222-0123-4567-89ab-bbbbbbbbbbbb',page='433c3da5-045b-8141-9889-cc9b4aa87084';
const initial='ACT-LONG-FIXTURE | Axicron | Retour fictif | À valider | '+ 'x'.repeat(2200);
const env={NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind:()=>({first:async()=>({ok:true})})}}}};
let line=initial, writes=0, mismatch=false;
globalThis.fetch=async (url,options)=>{
 assert.equal(url,'https://api.notion.com/v1/blocks/'+id);
 if(options.method==='PATCH'){
  const segments=JSON.parse(options.body).paragraph.rich_text;
  assert.ok(segments.every(x=>x.text.content.length<=1900));
  line=segments.map(x=>x.text.content).join('');writes++;return Response.json({ok:true});
 }
 return Response.json({id,parent:{page_id:page},type:'paragraph',paragraph:{rich_text:[{plain_text:mismatch&&writes?initial:line}]}});
};
const call=(proposal,opts={})=>worker.fetch(new Request(origin+'/api/modules/actions',{method:'POST',headers:{Cookie:'__Host-jonaxi='+'a'.repeat(64),Origin:origin,'Content-Type':'application/json',...opts.headers},body:JSON.stringify({id,expected:initial,status:'À revoir',proposal,...opts.body})}),env);
const reset=()=>{line=initial;writes=0;mismatch=false};
const long='Rapport fictif. 🟢\n'+ 'a'.repeat(539);assert.equal(long.length,558);
let r=await call(long);assert.equal(r.status,200);assert.equal(writes,1);let result=await r.json();assert.equal(result.actionText,line);assert.ok(line.endsWith('Contre-proposition : '+long));assert.match(line,/ \| À revoir \| /);
assert.equal((await call(long)).status,409);assert.equal(writes,1);
reset();r=await call('b'.repeat(3000));assert.equal(r.status,200);assert.equal(writes,1);assert.ok(line.endsWith('b'.repeat(3000)));
reset();assert.equal((await call('b'.repeat(3001))).status,413);assert.equal(writes,0);
assert.equal((await call('a | b')).status,400);assert.equal(writes,0);
assert.equal((await call(long,{headers:{Origin:'https://example.test'}})).status,403);assert.equal(writes,0);
assert.equal((await call(long,{headers:{Cookie:''}})).status,401);assert.equal(writes,0);
assert.equal((await call(long,{body:{expected:'old'}})).status,409);assert.equal(writes,0);
reset();mismatch=true;assert.equal((await call(long)).status,502);assert.equal(writes,1);
console.log('Retours Actions : 558/3000 caractères exacts, fiche longue, relecture après écriture, refus doublon, accès, limite et erreur non silencieuse.');
