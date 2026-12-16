import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const b=source.indexOf('async function showNewCouncilSendRecipe('), e=source.indexOf('function council(){',b);
assert.ok(b>=0&&e>b);
const script=JSON.parse('"'+source.slice(b,e)+'"');
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.hidden=false;this.textContent='';}
 append(...nodes){for(const node of nodes)node.parentNode=this;this.children.push(...nodes)}
 setAttribute(name,val){this[name]=val;}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 insertBefore(node,anchor){const i=this.children.indexOf(anchor);assert.ok(i>=0);node.parentNode=this;this.children.splice(i,0,node);}
 querySelector(sel){return sel==='[data-p0-new-send]'?this.children.find(e=>e.dataset?.p0NewSend):null}
}
const target='https://jonaxi-test.damiendethoor.workers.dev',scope={};
const list=[],calls=[];
let allowed=false,phase='ready',hold,begin;
const packet=()=>({fixture:true,agentsConnected:false,phase,items:phase==='ready'?[]:phase==='unconfirmed'?[{seq:1,role:'TEST',message:'fictif'}]:[{seq:1,role:'TEST',message:'fictif'},{seq:2,role:'Gemma TEST',message:'PONG'}]});
const ctx=vm.createContext({location:{origin:target},document:{createElement:t=>new E(t)},scope,
 fetch:async (path,options)=>{
  calls.push({path,options});if(!allowed)return {ok:false};
  if(options.method==='POST'){begin();await new Promise(r=>hold=r);phase='answered';}
  return {ok:true,json:async()=>packet()};
 }});
vm.runInContext(script+'\nscope.mount=showNewCouncilSendRecipe;',ctx);
const box=new E('div'),anchor=new E('div');box.append(anchor);
await scope.mount(box,anchor);assert.equal(box.children.length,1);
allowed=true;await scope.mount(box,anchor);assert.equal(box.children.length,2);
assert.equal(box.children[0].tagName,'details');
const [title,help,button,reload,status,log]=box.children[0].children;
assert.equal(button.hidden,false);
let signal=new Promise(r=>begin=r);
const first=button.onclick();await signal;
await button.onclick();
assert.equal(calls.filter(r=>r.options.method==='POST').length,1);
assert.deepEqual(JSON.parse(calls.find(r=>r.options.method==='POST').options.body),{clientId:'p0-jonaxi-message-001'});
assert.equal(box.children[0].children.some(c=>c.tagName==='a'||c.tagName==='input'||c.tagName==='textarea'),false);
hold();await first;
assert.equal(log.children.length,2);assert.equal(button.hidden,true);
await reload.onclick();assert.equal(log.children.length,2);assert.equal(calls.filter(r=>r.options.method==='POST').length,1);
await scope.mount(box,anchor);assert.equal(box.children.length,2);
const prod=new E('div'),a=new E('div');prod.append(a);
ctx.location.origin='https://jonaxi-api.damiendethoor.workers.dev';
const callsBefore=calls.length;await scope.mount(prod,a);assert.equal(calls.length,callsBefore);assert.equal(prod.children.length,1);
console.log('Interface simulée : aucun panneau sans autorisation, un seul envoi au double appui, deux lignes relues sans nouvel envoi, aucune action PROD.');
