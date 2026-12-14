import assert from 'node:assert/strict';
import vm from 'node:vm';
import {pilotageData,pilotageAsset} from '../dashboard-route.js';
const env={NOTION_TOKEN:'fixture'};
const reply=(body,status=200)=>({body,status});
const block=t=>({type:'paragraph',paragraph:{rich_text:[{plain_text:t}]}});
const paths=[
 ['access',()=>new Response('private debug do not show',{status:403}),'projects-access'],
 ['busy',()=>new Response('',{status:429}),'projects-busy'],
 ['missing',()=>Response.json({results:[],has_more:false}),'reference-missing'],
 ['duplicate',()=>Response.json({results:[block('DASHBOARD-BASELINE-V1 | {}'),block('DASHBOARD-BASELINE-V1 | {}')],has_more:false}),'reference-ambiguous'],
 ['invalid',()=>Response.json({results:[block('DASHBOARD-BASELINE-V1 | bad')],has_more:false}),'reference-unverifiable'],
 ['incomplete',u=>Response.json({results:[],has_more:true,next_cursor:(+(new URL(u).searchParams.get('start_cursor')??0)+1).toString()}),'projects-incomplete'],
 ['unavailable',()=>{throw new TypeError('private debug do not show')},'projects-unavailable']
];
const original=globalThis.fetch;
try {
 assert.equal((await pilotageData({},reply)).body.reason,'projects-configuration');
 for(const [name,f,result] of paths){
  globalThis.fetch=async (u,o)=>{assert.match(new URL(u).hostname,/^api\.notion\.com$/);assert.equal(o.method??'GET','GET');return f(u);};
  const r=await pilotageData(env,reply);assert.equal(r.body.reason,result,name);
  assert.equal(Object.hasOwn(r.body,'view'),false);assert.doesNotMatch(JSON.stringify(r),/private debug|fixture/);
 }
 const prev=AbortSignal.timeout;
 try {
  AbortSignal.timeout=()=>AbortSignal.abort();
  globalThis.fetch=async (u,{signal})=>signal.throwIfAborted();
  assert.equal((await pilotageData(env,reply)).body.reason,'projects-timeout');
 }finally{AbortSignal.timeout=prev;}
}finally{globalThis.fetch=original;}
const js=await pilotageAsset(false).text();
for(const [reason,expected] of [['projects-timeout',/dans le délai/],['projects-access',/Accès au relevé/],['<img src=secret>',/n’a pas pu être chargé/]]){
 const root={replaceChildren(){}},notice={},fallback={hidden:false};const doc={querySelector(x){return {'#pilotage':root,'#pilotage-status':notice,'#pilotage-proposition':fallback}[x]}};
 const p=vm.runInNewContext(js,{document:doc,fetch:async()=>({ok:false,status:502,json:async()=>({reason})}),URL,Intl});await p;
 assert.equal(fallback.hidden,false);assert.match(notice.textContent,expected);assert.doesNotMatch(notice.textContent,/secret/);
}
console.log('Nine diagnostic cases and three browser messages: no response data or false score.');
