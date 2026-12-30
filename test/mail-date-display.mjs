import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../web-shell/cockpit.mjs',import.meta.url),'utf8');
const start=src.indexOf("document.getElementById('mailToday').onclick");
const end=src.indexOf("document.getElementById('nextToday').onclick",start);
const pa=src.indexOf('function parseMailFolderMirror'),pe=src.indexOf('async function refreshDaily',pa);const parser=JSON.parse('"'+src.slice(pa,pe)+'"');
const code=JSON.parse('"'+src.slice(start,end)+'"');
const row=(id,status,subject)=>({text:['MAIL-ACTION',id,status,subject,'Analyse','Proposition','Source'].join(' | ')});
const meta=(id,date)=>({text:'MAIL-CONTENT | '+id+' | '+JSON.stringify({kind:'meta',date,sender:'Expéditeur synthétique',rev:'test',count:0})});
const idx=(id,date)=>({text:'MAIL-INDEX | '+JSON.stringify({id,date})});
const marker=(id,date,extra={})=>({text:'MAIL-DATE-V1 | '+JSON.stringify({id,date,...extra})});
const data=[
 row('synthetic-mail-summer-000000','À traiter','Été fictif'),meta('synthetic-mail-summer-000000','2026-07-01T22:15:00Z'),
 row('synthetic-mail-winter-000000','À traiter','Hiver fictif'),meta('synthetic-mail-winter-000000','Wed, 30 Dec 2026 23:30:00 +0000'),
 row('synthetic-mail-fallback-000000','À traiter','Index seul'),idx('synthetic-mail-fallback-000000','2026-12-30T10:00:00+01:00'),
 row('synthetic-mail-missing-000000','À traiter','Sans date'),
 row('synthetic-mail-bad-000000','À traiter','Date invalide'),meta('synthetic-mail-bad-000000','2026-02-31T12:00:00Z'),idx('synthetic-mail-bad-other-000000','2026-12-30T10:00:00Z'),
 row('synthetic-mail-zone-000000','À traiter','Date sans zone'),meta('synthetic-mail-zone-000000','2026-12-30T12:00:00'),
 row('synthetic-mail-latest-000000','À traiter','Date révisée'),meta('synthetic-mail-latest-000000','2025-01-01T00:00:00Z'),meta('synthetic-mail-latest-000000','2026-12-30T12:00:00Z'),
 row('synthetic-mail-follow-000000','En attente','Mail suivi'),meta('synthetic-mail-follow-000000','2026-12-30T12:00:00Z'),
 row('synthetic-mail-marker-000000','À traiter','Marqueur seul'),marker('synthetic-mail-marker-000000','2026-12-30T22:00:00Z'),
 row('synthetic-mail-conflict-000000','À traiter','Marqueur conflit'),marker('synthetic-mail-conflict-000000','2026-12-30T21:00:00Z'),marker('synthetic-mail-conflict-000000','2026-12-30T22:00:00Z'),marker('synthetic-mail-conflict-000000','2026-12-30T21:00:00Z'),
 row('synthetic-mail-same-000000','À traiter','Marqueur même instant'),marker('synthetic-mail-same-000000','2026-12-30T22:00:00Z'),marker('synthetic-mail-same-000000','2026-12-30T23:00:00+01:00'),
 row('synthetic-mail-extra-000000','À traiter','Marqueur champ extra'),marker('synthetic-mail-extra-000000','2026-12-30T22:00:00Z',{other:'no'}),
 row('synthetic-mail-exact-000000','À traiter','Marqueur clé différente'),marker('synthetic-mail-exact-000000 ','2026-12-30T22:00:00Z'),marker('synthetic-mail-exact-other-000000','2026-12-30T22:00:00Z'),
 row('synthetic-mail-bad-marker-000000','À traiter','Marqueur date invalide'),marker('synthetic-mail-bad-marker-000000','2026-02-31T12:00:00Z'),
 row('synthetic-mail-duplicate-key-000000','À traiter','Marqueur clé dupliquée'),{text:'MAIL-DATE-V1 | {"id":"synthetic-mail-duplicate-key-000000","id":"synthetic-mail-duplicate-key-000000","date":"2026-12-30T22:00:00Z"}'},
 marker('synthetic-mail-summer-000000','2025-01-01T00:00:00Z'),marker('synthetic-mail-fallback-000000','2025-01-01T00:00:00Z'),
];
const actionRows=data.filter(x=>x.text.startsWith("MAIL-ACTION | ")).map(x=>x.text.split(" | "));const ms=f=>({id:f[1],date:null,subject:f[3],sender:"Fictif",unread:true});data.push({text:"MAIL-FOLDER-MIRROR-V1 | "+JSON.stringify({at:new Date().toISOString(),folders:[{folder:"À traiter",items:actionRows.filter(f=>f[2]!=="En attente").map(ms)},{folder:"À lire",items:[]},{folder:"En attente",items:actionRows.filter(f=>f[2]==="En attente").map(ms)}]})});
class E{
 constructor(tag){this.tagName=tag;this.children=[];this.style={};this.dataset={};this.textContent='';this.isConnected=true;}
 append(...nodes){for(const e of nodes){e.parent=this;this.children.push(e)}}
 replaceChildren(...nodes){this.children=[];this.append(...nodes)}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
 setAttribute(){}
 scrollIntoView(){}
 querySelector(){return this.children.find(x=>x.tagName==='p')}
}
const panel=new E('main'),cockpit=new E('button');const accepted=new Set();let calls=0;
const split=(items,receipts)=>{const a=[],f=[];for(const item of items){if(!item.text.startsWith('MAIL-ACTION | '))continue;const fields=item.text.split(' | ');(fields[2]==='En attente'||receipts.includes(fields[1])?f:a).push(fields)}return {attention:a,followup:f}};
const cx={document:{createElement:t=>new E(t),getElementById:()=>cockpit,querySelector:()=>null},openModule:()=>panel.replaceChildren(new E('p')),d:panel,loadMailQueues:async()=>({mail:{items:data},receipts:{ids:[...accepted]}}),showMailCount(){},mailCountRevision:0,splitMailFollowup:split,crypto:{randomUUID:()=> 'synthetic-request-id'},fetch:async(url,opt)=>{assert.equal(url,'/api/council');assert.equal(opt.method,'POST');calls++;const req=JSON.parse(opt.body);assert.equal(req.message,'MAIL-ACTION synthetic-mail-summer-000000 : exemple');accepted.add('synthetic-mail-summer-000000');return {ok:true,json:async()=>({ok:true})}}};
vm.runInNewContext(parser+code,cx);
const settle=()=>new Promise(r=>setImmediate(r));
const descend=(el,t)=>[el,...el.children.flatMap(x=>descend(x,t))].filter(t);
const get=t=>descend(panel,x=>x.textContent.includes(t))[0];
cockpit.onclick();await settle();
assert.ok(get('Été fictif').textContent.includes('02/07/2026'));
assert.ok(get('Été fictif').textContent.includes('00:15'));
assert.ok(get('Hiver fictif').textContent.includes('31/12/2026'));
assert.ok(get('Hiver fictif').textContent.includes('00:30'));
assert.ok(get('Index seul').textContent.includes('30/12/2026'));
assert.ok(get('Index seul').textContent.includes('10:00'));
for(const k of ['Sans date','Date invalide','Date sans zone'])assert.ok(get(k).textContent.includes('Date du mail : indisponible'));
assert.ok(get('Date révisée').textContent.includes('30/12/2026'));
assert.ok(!get('Date révisée').textContent.includes('2025'));
assert.ok(get('Marqueur seul').textContent.includes('23:00'));
assert.ok(get('Marqueur même instant').textContent.includes('23:00'));
for(const k of ['Marqueur conflit','Marqueur champ extra','Marqueur clé différente','Marqueur date invalide','Marqueur clé dupliquée'])assert.ok(get(k).textContent.includes('Date du mail : indisponible'),k);
get('Marqueur seul').onclick();assert.ok(get('Date du mail : 30/12/2026'));get('Retour aux mails').onclick();
get('Été fictif').onclick();
assert.ok(get('Date du mail : 02/07/2026'));
assert.ok(get('Consulter le mail'));
assert.ok(get('Analyse Axicron'));
assert.ok(get('Statut et suivi'));
assert.ok(get('Donner une consigne'));
const input=descend(panel,x=>x.tagName==='textarea')[0];input.value='exemple';
get('Préparer la consigne').onclick();assert.equal(calls,0);
await get('Confirmer la transmission').onclick();assert.equal(calls,1);
assert.ok(get('Été fictif'));get('En attente (1)').onclick();assert.ok(get('Mail suivi').textContent.includes('30/12/2026'));get('Mail suivi').onclick();assert.ok(!get('Donner une consigne'));
console.log('Date du mail : ISO/RFC, Paris hiver/été, index exact, dernière révision, marqueur strict/conflits/priorité, dates invalides/absentes, liste/détail et consigne vérifiés.');
