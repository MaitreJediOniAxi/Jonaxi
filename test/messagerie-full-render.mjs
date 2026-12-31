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
function setup({stale=false,fail=false,malformed=false,relayDirectory=true,relayFolder=true,mode,reason,markedInitial=false,statusUpdatesMail=true,wakeAccepted,v2Directory,v2Folder,v2Status=true}={}){
 const d=new E('main'),calls=[],posts=[];let marked=markedInitial,lastV2=null;
 const readMailQueueJson=async url=>{
  calls.push(url);if(url.includes('view=directory'))return {at,epoch,readRelayEnabled:relayDirectory,readRelayMode:mode,readRelayReason:reason,readStateV2:v2Directory,folders:fixtures.map(f=>({...f,unread:f.id==='a'&&marked?1:f.unread})),stale};
  if(url.includes('view=folder')){const u=new URL(url,'https://fixture');const folder=fixtures.find(f=>f.id===u.searchParams.get('folder'));const offset=+u.searchParams.get('offset');
   const items=folder.id==='a'?[record(offset?'mail-b':'mail-a',offset?'Fictif deux':'Fictif un',!!offset||!marked)]:[];
   return {at,readRelayEnabled:relayFolder,readRelayMode:mode,readRelayReason:reason,readStateV2:v2Folder,epoch:malformed?'bad':epoch,folder:{...folder,unread:folder.id==='a'&&marked?1:folder.unread},offset,items,nextOffset:folder.id==='a'&&offset===0?1:null,stale};
  }
  if(url.includes('state-v2/status')){if(statusUpdatesMail&&v2Status)marked=lastV2.desiredRead;return {...lastV2,state:v2Status?'confirmed':'requested'}}
  if(url.includes('read-status')){if(statusUpdatesMail)marked=true;return {requestId:req,state:'confirmed'}}
  return {partial:false,items:[{text:'MAIL-ACTION | mail-a | À traiter | Fictif | analyse | proposition | source'}]};
 };
 const ctx={name:'Messagerie',d,document:{createElement:t=>new E(t),getElementById:()=>null},openModule:()=>d.replaceChildren(new E('p')),readMailQueueJson,crypto:{randomUUID:()=>req},fetch:async(url,opt)=>{posts.push({url,opt});if(url.includes('state-v2/request')){lastV2=JSON.parse(opt.body);return {ok:!fail,json:async()=>({...lastV2,state:'requested',wakeAccepted})}}return {ok:!fail,json:async()=>({state:'requested',requestId:req,wakeAccepted})}},Date,Intl};
 vm.runInNewContext('(function(){'+mailView+'})()',ctx);
 return {d,calls,posts,setMarked:value=>{marked=value},setRelay:(dir,folder,why)=>{relayDirectory=dir;relayFolder=folder;reason=why},get:txt=>descend(d,x=>x.textContent.includes(txt))[0],all:txt=>descend(d,x=>x.textContent.includes(txt))};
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
 const x=setup({stale:true});await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();assert.ok(x.get('Fictif un'));assert.ok(x.get('Marquer comme lu').disabled);assert.ok(x.get('périmé'));
 const y=setup({malformed:true});await settle();y.get('00 — Actions ·').onclick();await settle();assert.ok(y.get('non confirmée'));assert.ok(!y.get('Aucun mail dans ce dossier'))
});

test('relai OFF ou attestation absente : bouton visible mais désactivé et aucun POST',async()=>{
 for(const flags of [{relayDirectory:false},{relayFolder:false},{relayDirectory:null},{relayFolder:'true'}]){
  const x=setup(flags);await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();
  assert.ok(x.get('Non lu · Fictif un'));const mark=x.get('Marquer comme lu');assert.equal(mark.tagName,'button');assert.ok(mark.disabled);await mark.onclick();assert.ok(x.get('Relais lecture non confirmé ou désactivé'));assert.equal(x.posts.length,0);
 }
});

test('qualification : clics simultanés sur deux mails ne déclenchent qu’une demande réelle',async()=>{
 const x=setup({mode:'qualification'});await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();
 x.get('Charger les mails suivants').onclick();await settle();const buttons=x.all('Marquer comme lu · qualification');assert.equal(buttons.length,2);
 const first=buttons[0].onclick(),second=buttons[1].onclick();assert.ok(buttons.every(x=>x.disabled));await Promise.all([first,second]);
 assert.equal(x.posts.length,1);assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('Non lu · Fictif deux'));assert.ok(x.all('Marquer comme lu · qualification').every(b=>b.disabled));
});

async function openInbox(x){await settle();x.get('00 — Actions ·').onclick();await settle();x.get('À traiter ·').onclick();await settle();}
test('controls visible outside collapsed details and inverse direction always disabled, no POST',async()=>{
 const x=setup({markedInitial:true});await openInbox(x);const b=x.get('Marquer comme non lu');assert.equal(b.tagName,'button');assert.ok(b.disabled);assert.equal(b.onclick,null);assert.equal(b.parent.parent.className,'v8-mail-row');assert.equal(b.parent.parent.children[0].tagName,'details');assert.ok(x.get('Marquage non lu non raccordé'));assert.equal(x.posts.length,0);
});
test('coarse owner diagnostics explain qualification, configuration, schema or readiness failure',async()=>{
 for(const [code,label] of [['qualification-used','Qualification déjà engagée'],['configuration','Configuration du relais lecture non confirmée'],['schema','Stockage du relais lecture non confirmé'],['relay-unconfirmed','Raccordement ou abonnement du relais non confirmé']]){
  const x=setup({relayDirectory:false,relayFolder:false,reason:code});await openInbox(x);assert.ok(x.get('Marquer comme lu').disabled);assert.ok(x.get(label));assert.equal(x.posts.length,0);
 }
});
test('pending status stays visible after one-shot qualification closes, exact receipt no optimistic flip',async()=>{
 const x=setup({mode:'qualification',statusUpdatesMail:false});await openInbox(x);await x.get('Marquer comme lu').onclick();assert.equal(x.posts.length,1);
 x.setRelay(false,false,'qualification-used');x.get('‹ Dossiers').onclick();await settle();x.get('À traiter ·').onclick();await settle();
 assert.ok(x.get('Marquer comme lu').disabled);assert.ok(x.get('Vérifier la demande'));await x.get('Vérifier la demande').onclick();await settle();assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('Reçu lu confirmé · relevé pas encore actualisé'));assert.equal(x.posts.length,1);
});
test('wake uncertain cannot trigger a second mutation or optimistic read status',async()=>{
 const x=setup({wakeAccepted:false});await openInbox(x);await x.get('Marquer comme lu').onclick();assert.ok(x.get('Action iCloud incertaine · ne pas répéter'));assert.ok(x.get('Non lu · Fictif un'));await x.get('Marquer comme lu').onclick();assert.equal(x.posts.length,1);
});

const v2Caps={version:2,read:{enabled:true,mode:'qualification'},unread:{enabled:true,mode:'qualification'}};
test('V2 inverse sends only exact immutable unread direction, waits receipt + index, no V1 request',async()=>{
 const x=setup({markedInitial:true,relayDirectory:false,relayFolder:false,v2Directory:v2Caps,v2Folder:v2Caps});await openInbox(x);
 const b=x.get('Marquer comme non lu');assert.ok(!b.disabled);await b.onclick();
 assert.equal(x.posts.length,1);assert.equal(x.posts[0].url,'/api/mail/state-v2/request');assert.deepEqual(JSON.parse(x.posts[0].opt.body),{version:2,direction:'unread',expectedRead:true,desiredRead:false,folder:'a',epoch,id:'mail-a',offset:0,requestId:req});
 assert.ok(x.get('Lu · Fictif un'));assert.ok(!x.get('Non lu · Fictif un'));await x.get('Vérifier la demande').onclick();await settle();assert.ok(x.get('Non lu · Fictif un'));assert.equal(x.posts.length,1);
});
test('V2 direction absent/mismatched or V1 contradictory leaves inverse disabled',async()=>{
 for(const cases of [{v2Folder:null},{v2Folder:{...v2Caps,unread:{enabled:true,mode:'active'}}},{v2Folder:{...v2Caps,unread:{enabled:false}}},{relayDirectory:true,relayFolder:true}]){
  const x=setup({markedInitial:true,relayDirectory:false,relayFolder:false,v2Directory:v2Caps,v2Folder:v2Caps,...cases});await openInbox(x);assert.ok(x.get('Marquer comme non lu').disabled);assert.equal(x.posts.length,0);
 }
});
test('confirmed V2 receipt alone does not flip status until exact source refresh',async()=>{
 const x=setup({markedInitial:true,relayDirectory:false,relayFolder:false,v2Directory:v2Caps,v2Folder:v2Caps,statusUpdatesMail:false});await openInbox(x);await x.get('Marquer comme non lu').onclick();await x.get('Vérifier la demande').onclick();await settle();
 assert.ok(x.get('Lu · Fictif un'));assert.ok(x.get('Reçu V2 confirmé · relevé à actualiser'));assert.equal(x.posts.length,1);
});

test('source changes before V2 receipt: pending stays and attribution remains unconfirmed',async()=>{
 const x=setup({markedInitial:true,relayDirectory:false,relayFolder:false,v2Directory:v2Caps,v2Folder:v2Caps,v2Status:false});await openInbox(x);await x.get('Marquer comme non lu').onclick();x.setMarked(false);
 x.get('‹ Dossiers').onclick();await settle();x.get('À traiter ·').onclick();await settle();
 x.get('Actualiser les dossiers').onclick();await openInbox(x);
 assert.ok(x.get('Non lu · Fictif un'));assert.ok(x.get('Relevé dans l’état désiré · reçu V2 non confirmé'));assert.ok(x.get('Vérifier la demande'));assert.equal(x.posts.length,1);
});
