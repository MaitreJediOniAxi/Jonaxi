import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {mailView} from '../web-shell/views/messagerie.mjs';
class E {
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.textContent='';this.isConnected=true;this.value=''}
 append(...x){for(const e of x){e.isConnected=true;e.parent=this;this.children.push(e)}}
 replaceChildren(...x){const detach=e=>{e.isConnected=false;e.children.forEach(detach)};this.children.forEach(detach);this.children=[];this.append(...x)}
 setAttribute(){}
 querySelector(tag){return this.children.find(x=>x.tagName===tag)}
}
const epoch='11111111-2222-4333-8444-555555555555',req='bbbbbbbb-2222-4333-8444-555555555555';
const at=new Date().toISOString();
const fixtures=[{id:'p',name:'00 — Actions',total:0,unread:0,complete:true,at,stale:false},{id:'a',name:'00 — Actions/À traiter',total:2,unread:2,complete:true,at,stale:false},{id:'x',name:'À synchroniser',total:null,unread:null,complete:false,at:null,stale:true}];
const record=(id,subject,unread=true)=>({id,date:'2026-12-30T06:00:00Z',subject,sender:'Fictif',unread});
const descend=(el,t)=>[el,...el.children.flatMap(x=>descend(x,t))].filter(t);
const settle=()=>new Promise(r=>setImmediate(r));
function setup({stale=false,fail=false,malformed=false,relayDirectory=true,relayFolder=true,mode}={}){
 const d=new E('main'),calls=[],posts=[];let marked=false;
 const readMailQueueJson=async url=>{
  calls.push(url);if(url.includes('view=directory'))return {at,epoch,readRelayEnabled:relayDirectory,readRelayMode:mode,folders:fixtures.map(f=>({...f,unread:f.id==='a'&&marked?1:f.unread})),stale};
  if(url.includes('view=folder')){const u=new URL(url,'https://fixture');const folder=fixtures.find(f=>f.id===u.searchParams.get('folder'));const offset=+u.searchParams.get('offset');
   const items=folder.id==='a'?[record(offset?'mail-b':'mail-a',offset?'Fictif deux':'Fictif un',!!offset||!marked)]:[];
   return {at,readRelayEnabled:relayFolder,readRelayMode:mode,epoch:malformed?'bad':epoch,folder:{...folder,unread:folder.id==='a'&&marked?1:folder.unread},offset,items,nextOffset:folder.id==='a'&&offset===0?1:null,stale};
  }
  if(url.includes('read-status')){marked=true;return {state:'confirmed'}}
  return {partial:false,items:[{text:'MAIL-ACTION | mail-a | À traiter | Fictif | analyse | proposition | source'}]};
 };
 const ctx={name:'Messagerie',d,document:{createElement:t=>new E(t),getElementById:()=>null},openModule:()=>d.replaceChildren(new E('p')),readMailQueueJson,crypto:{randomUUID:()=>req},fetch:async(url,opt)=>{posts.push({url,opt});return {ok:!fail,json:async()=>({state:'requested',requestId:req})}},Date,Intl};
 vm.runInNewContext('(function(){'+mailView+'})()',ctx);
 return {d,calls,posts,get:txt=>descend(d,x=>x.textContent.includes(txt))[0],all:txt=>descend(d,x=>x.textContent.includes(txt))};
}
test('arborescence, incomplete, chaque page et dates, action exacte, non optimiste',async()=>{
 const x=setup();await settle();assert.ok(x.get('index incomplet'));
 x.get('À synchroniser · index incomplet').onclick();await settle();assert.ok(x.get('Index de ce dossier non confirmé'));assert.equal(x.calls.filter(c=>c.includes('folder=x')).length,0);
 x.get('‹ Dossiers').onclick();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();
 assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('30/12/2026'));assert.ok(x.get('1 / 2'));
 x.get('Charger les mails suivants').onclick();await settle();assert.ok(x.get('Fictif deux'));assert.ok(x.get('2 / 2'));
 await x.get('Marquer comme lu').onclick();assert.equal(x.posts.length,1);assert.deepEqual(JSON.parse(x.posts[0].opt.body),{folder:'a',epoch,id:'mail-a',offset:0,requestId:req});
 assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('Demandé'));assert.ok(x.get('Marquer comme lu').disabled);
 await x.get('Vérifier la demande').onclick();await settle();assert.ok(x.get('Lu · Fictif un'));assert.ok(!x.get('Non lu · Fictif un'))
});
test('stale: date affichée, aucune commande; mauvais epoch: aucun faux zéro',async()=>{
 const x=setup({stale:true});await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();assert.ok(x.get('Fictif un'));assert.ok(!x.get('Marquer comme lu'));assert.ok(x.get('périmé'));
 const y=setup({malformed:true});await settle();y.get('00 — Actions ·').onclick();await settle();assert.ok(y.get('non confirmée'));assert.ok(!y.get('Aucun mail dans ce dossier'))
});

test('relai OFF ou attestation absente : lecture seulement, aucun bouton ni POST',async()=>{
 for(const flags of [{relayDirectory:false},{relayFolder:false},{relayDirectory:null},{relayFolder:'true'}]){
  const x=setup(flags);await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();
  assert.ok(x.get('Non lu · Fictif un'));const status=x.get('Marquer comme lu — synchronisation non raccordée');assert.equal(status.tagName,'p');assert.ok(!status.onclick);assert.equal(x.posts.length,0);
 }
});

test('qualification : clics simultanés sur deux mails ne déclenchent qu’une demande réelle',async()=>{
 const x=setup({mode:'qualification'});await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();
 x.get('Charger les mails suivants').onclick();await settle();const buttons=x.all('Marquer comme lu · qualification');assert.equal(buttons.length,2);
 const first=buttons[0].onclick(),second=buttons[1].onclick();assert.ok(buttons.every(x=>x.disabled));await Promise.all([first,second]);
 assert.equal(x.posts.length,1);assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('Non lu · Fictif deux'));assert.ok(x.all('Marquer comme lu · qualification').every(b=>b.disabled));
});
