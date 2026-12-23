import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const raw=await fs.readFile(new URL('../worker.js',import.meta.url),'utf8');
const start=raw.indexOf('let projectActionsScope=null;'),stop=raw.indexOf('function actionExecutor',start);
assert(start>=0&&stop>start);const actual=JSON.parse('"'+raw.slice(start,stop)+'"');
const proof='https://app.notion.com/p/'+'a'.repeat(32)+'#'+'b'.repeat(32);
const record=(id,title,at,state='recorded',module='dialogue')=>({id,title,status:'Vérifiée',module,owner:'Axicron',dialoguePickup:{state,at,proof,owner:'Axicron'}});
const data={projects:[],modules:[{id:'dialogue',title:'Dialogue',requests:[record('older','Une ancienne demande','2026-12-10T20:00:00Z'),record('exact','Dictée iPhone dans Dialogue','2026-12-13T20:00:00Z'),record('pending','Demande sans trace confirmée','2026-12-14T20:00:00Z','received')]},{id:'agenda',title:'Agenda',requests:[record('calendar','Rappel fictif','2026-12-13T22:00:00Z','recorded','agenda')]}]};
class N{constructor(tag){this.tagName=tag;this.textContent='';this.children=[];this.attrs={};this.className='';this.open=false;this.isConnected=true;} append(...a){this.children.push(...a)} replaceChildren(...a){this.children=a} setAttribute(k,v){this.attrs[k]=v} focus(){} querySelector(s){return walk(this).find(n=>n.tagName===s||s.startsWith('.')&&n.className.split(' ').includes(s.slice(1)))??null}}
function walk(n){return [n,...n.children.flatMap(walk)]}
const root=new N('main'), document={createElement:t=>new N(t)}, label=(n,s)=>n.attrs['aria-label']?.startsWith(s), named=(tag,s)=>walk(root).find(n=>n.tagName===tag&&n.textContent===s);
let reads=0;
const run=new Function('document','d','openModule','setProjectBadge','fetch','setTimeout',actual+'\nreturn loadProjects();');
await run(document,root,(title,body)=>{const h=new N('h2'),p=new N('p');h.textContent=title;p.textContent=body;root.replaceChildren(h,p)},()=>{},async (u,o)=>{assert.equal(u,'/api/modules/projets?view=fast');assert.equal(o.method,undefined);reads++;return Response.json(data)},()=>{});
walk(root).find(n=>n.tagName==='button'&&label(n,'JONAXI,')).onclick();
walk(root).find(n=>n.tagName==='button'&&label(n,'Dialogue,')).onclick();
const h=walk(root).find(n=>n.tagName==='details'&&n.className==='proj-closed');assert.equal(h.open,false);
let shortcut=named('button','Ouvrir la fiche : Dictée iPhone dans Dialogue');assert.ok(shortcut);shortcut.onclick();assert.ok(named('h3','Dictée iPhone dans Dialogue'));
assert.equal(named('a','Voir la trace dans le Conseil Jedi').href,proof);
named('button','‹ Dialogue').onclick();assert.equal(walk(root).find(n=>n.tagName==='details'&&n.className==='proj-closed').open,false);
named('button','‹ JONAXI').onclick();walk(root).find(n=>n.tagName==='button'&&label(n,'Agenda,')).onclick();assert.equal(walk(root).filter(n=>n.tagName==='button'&&n.textContent.startsWith('Ouvrir la fiche :')).length,0);assert.equal(reads,1);
console.log('Raccourci direct Dialogue : trace exacte, historique replié, autres modules inchangés, aucun envoi.');

// With the source unavailable on initial load, retain the exact candidate and
// resolve its link independently; a failure never hides the request.
const fast={projects:[],modules:[{id:'dialogue',title:'Dialogue',requests:[{...record('exact','Dictée iPhone dans Dialogue','2026-12-13T20:00:00Z'),dialoguePickup:{state:'received',candidate:true,candidateAt:'2026-12-13T20:00:00Z'}},record('newer','Demande sans trace confirmée','2026-12-14T20:00:00Z','received')]}]};
let release;const delayed=new Promise(r=>release=r);let fetches=0;
await run(document,root,(title,body)=>{const h=new N('h2'),p=new N('p');h.textContent=title;p.textContent=body;root.replaceChildren(h,p)},()=>{},async(u)=>{fetches++;return u.endsWith('?view=fast')?Response.json(fast):delayed},()=>{});
walk(root).find(n=>n.tagName==='button'&&label(n,'JONAXI,')).onclick();
walk(root).find(n=>n.tagName==='button'&&label(n,'Dialogue,')).onclick();
named('button','Ouvrir la fiche : Dictée iPhone dans Dialogue').onclick();
assert.ok(named('h3','Dictée iPhone dans Dialogue'));
assert.equal(fetches,2);assert.equal(named('a','Voir la trace dans le Conseil Jedi').hidden,true);
release(Response.json(data));await new Promise(r=>setTimeout(r,0));
assert.equal(named('a','Voir la trace dans le Conseil Jedi').href,proof);
assert.equal(named('a','Voir la trace dans le Conseil Jedi').hidden,false);
console.log('La fiche reste accessible immédiatement ; preuve chargée séparément et jamais inventée.');
