import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../web-shell/cockpit.mjs',import.meta.url),'utf8');
const extract=(a,b)=>{const st=src.indexOf(a),en=src.indexOf(b,st);return JSON.parse('"'+src.slice(st,en)+'"')};
const parser=extract('function parseMailFolderMirror','async function refreshDaily');
const code=extract("document.getElementById('mailToday').onclick","document.getElementById('nextToday').onclick");
const id=(prefix,i)=>'synthetic-mail-'+prefix+'-'+String(i).padStart(4,'0');
const now=Date.now();
const mk=(folder,n,prefix)=>({folder,items:Array.from({length:n},(_,i)=>({id:id(prefix,i),date:'2026-07-01T22:15:00Z',subject:prefix+' sujet '+i,sender:'Expéditeur fictif',unread:i%2===0}))});
const mirror={at:new Date(now).toISOString(),folders:[mk('À traiter',16,'TRA'),mk('À lire',20,'LIR'),mk('En attente',3,'ATT')]};
const marker=v=>({text:'MAIL-FOLDER-MIRROR-V1 | '+JSON.stringify(v)});
const row=(i,status)=>({text:['MAIL-ACTION',i,status,'Ancien objet','Analyse','Proposition','Source'].join(' | ')});
const data=[marker(mirror),row(id('TRA',0),'À traiter'),row(id('OLD',0),'À traiter'),row(id('LIR',0),'À traiter'),{text:'MAIL-CONTENT | '+id('TRA',0)+' | '+JSON.stringify({kind:'meta',date:'2026-07-01T22:15:00Z',sender:'Expéditeur fictif',rev:'test',count:0})}];
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.dataset={};this.textContent='';this.isConnected=true;}
 append(...nodes){for(const e of nodes){e.parent=this;this.children.push(e)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
 setAttribute(){}
 scrollIntoView(){}
 querySelector(){return this.children.find(x=>x.tagName==='p')}
}
const panel=new E('main'),cockpit=new E('button'),counter=new E('small');
const accepted=new Set();let calls=0;let items=data,sourcePartial=false,receiptPartial=false;
const split=(rows,receipts)=>{const a=[],f=[];for(const item of rows){if(!item.text.startsWith('MAIL-ACTION | '))continue;const fields=item.text.split(' | ');if(receipts.includes(fields[1]))fields[2]='Consigne transmise';(receipts.includes(fields[1])?f:a).push(fields)}return {attention:a,followup:f}};
const cx={document:{createElement:t=>new E(t),getElementById:()=>cockpit,querySelector:()=>counter},openModule:()=>panel.replaceChildren(new E('p')),d:panel,loadMailQueues:async()=>({mail:{items,partial:sourcePartial},receipts:{ids:[...accepted],partial:receiptPartial}}),showMailCount:n=>{counter.textContent=String(n)},mailCountRevision:0,splitMailFollowup:split,crypto:{randomUUID:()=> 'synthetic-request-id'},fetch:async(url,opt)=>{assert.equal(url,'/api/council');assert.equal(opt.method,'POST');calls++;const req=JSON.parse(opt.body);assert.equal(req.message,'MAIL-ACTION '+id('TRA',1)+' : exemple');accepted.add(id('TRA',1));return {ok:true,json:async()=>({ok:true})}}};
vm.runInNewContext(parser+code,cx);
const settle=()=>new Promise(r=>setImmediate(r));
const descend=(el,t)=>[el,...el.children.flatMap(x=>descend(x,t))].filter(t);
const get=t=>descend(panel,x=>x.textContent.includes(t))[0];
const parse=(rows,opts={})=>cx.parseMailFolderMirror({items:rows,...opts},now);
assert.equal(parse(data).folders.get('À traiter').length,16);
assert.equal(parse([row(id('OLD',0),'À traiter')]),null);
assert.equal(parse([marker(mirror),marker(mirror)]),null);
assert.equal(parse(data,{partial:true}),null);
for(const mutate of [
 v=>v.at=new Date(now-1800000).toISOString(),
 v=>v.at=new Date(now+10000).toISOString(),
 v=>v.folders[1].folder='À traiter',
 v=>v.folders[2].items[0].id=v.folders[0].items[0].id,
 v=>v.folders[0].items[0].secret='non admis',
 v=>v.folders[0].items[0].id='invalid\u0001',
 v=>v.folders[0].items[0].unread='yes',
 v=>v.folders[0].items[0].date='not a date'
]){const v=structuredClone(mirror);mutate(v);assert.equal(parse([marker(v)]),null)}
cockpit.onclick();await settle();
assert.equal(counter.textContent,'16');
assert.ok(get('À traiter (16)'));assert.ok(get('À lire (20)'));assert.ok(get('En attente (3)'));
assert.ok(!get('Ancien objet'));assert.ok(get('TRA sujet 0').textContent.includes('À traiter'));
assert.ok(get('TRA sujet 1').textContent.includes('02/07/2026'));
get('TRA sujet 0').onclick();assert.ok(get('Analyse Axicron'));get('Retour aux mails').onclick();
get('TRA sujet 1').onclick();assert.ok(get('Aucune fiche'));assert.ok(get('Copie du mail non synchronisée'));assert.ok(!get('Analyse Axicron'));
const input=descend(panel,x=>x.tagName==='textarea')[0];input.value='exemple';
get('Préparer la consigne').onclick();assert.equal(calls,0);await get('Confirmer la transmission').onclick();assert.equal(calls,1);assert.equal(counter.textContent,'16');assert.ok(get('reste dans son dossier'));
get('À lire (20)').onclick();assert.ok(get('LIR sujet 0'));assert.ok(!get('TRA sujet 0'));get('LIR sujet 0').onclick();assert.ok(!get('Analyse Axicron'));assert.ok(!get('Donner une consigne'));get('Retour aux mails').onclick();
get('En attente (3)').onclick();assert.ok(get('ATT sujet 0'));assert.ok(!get('LIR sujet 0'));
items=[row(id('OLD',0),'À traiter')];cockpit.onclick();await settle();assert.ok(get('non confirmée'));assert.equal(counter.textContent,'Non confirmé');assert.ok(!get('Ancien objet'));
console.log('Miroir iCloud 16/20/3, identités exactes, ancien registre exclu, dates, consigne sans mouvement, absence/stale/duplication/invalide et source partielle vérifiés.');
