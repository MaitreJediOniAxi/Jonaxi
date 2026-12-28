import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';

const host='https://jonaxi-test.damiendethoor.workers.dev';
const session='__Host-jonaxi='+'a'.repeat(64);
const env={JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){
  assert.match(sql,/SELECT 1 FROM auth_sessions/);
  return {bind:()=>({first:async()=>({ok:1})})};
}}};
const paragraph=(...rich_text)=>({type:'paragraph',paragraph:{rich_text}});
const text=(plain_text,href)=>({plain_text,href});
const harley=paragraph(
  text('VEILLE-HARLEY-2026-12-13 | Axi'),
  text('cron | Veille | Deux annonces repérées. Compte rendu '),
  text('annonce','https://example.com/annonce'),
  text(' non cliquable','javascript:alert(1)')
);
let mode='ok',calls=[];
globalThis.fetch=async (target,init)=>{
  const url=new URL(target);
  calls.push(url.href);
  assert.equal(url.origin,'https://api.notion.com');
  assert.equal(url.pathname,'/v1/blocks/433c3da5-045b-81da-ab0c-f9ceebc55c30/children');
  assert.equal(init.headers.Authorization,'Bearer fixture');
  if(mode==='blocked')return new Response(null,{status:404});
  if(mode==='empty')return Response.json({results:[paragraph(text('Autre contenu'))],has_more:false});
  if(url.searchParams.has('start_cursor'))return Response.json({
    results:[harley,paragraph(text('VEILLE-HARLEY-2026-12-10 | Axicron | Veille | Rapport antérieur')),paragraph(text('VEILLE-SUIVI | HARLEY | Active | Harley NSG | Chaque jour')),paragraph(text('VEILLE-SUIVI | IONIQ | Active | IONIQ 5 HTRAC | Chaque lundi')),paragraph(text('VEILLE-SUIVI | XPENG | Pause | XPENG | Chaque semaine'))],
    has_more:false
  });
  return Response.json({results:[paragraph(text('Note interne')),harley],has_more:true,next_cursor:'page-2'});
};
const call=(path='/api/modules/veilles',withSession=true,method='GET',settings=env)=>
  worker.fetch(new Request(host+path,{method,headers:withSession?{cookie:session}:{}}),settings);
const old=documentPlaceholder();
const release=(await (await call('/health/version')).json());
assert.equal(release.build,'cockpit-accueil-versions-compactes-01');assert.equal(release.webModules,'seven-modules-plus-conseil-pilotage-archives');
assert.equal(release.claudeMcp,'owner-enrollment-01');
assert.equal((await call('/mcp/agents',false,'POST')).status,404);
assert.equal(release.dialoguePickupProof,'council-exact-01');
assert.equal(release.cockpitRecent,'verified-work-01');
assert.equal(release.dialogueMulti,'explicit-choice-01');
assert.equal(release.routinesProject,'compact-subprojects-01');
assert.equal((await call(undefined,false)).status,401);
assert.equal((await call(undefined,true,'POST')).status,405);
assert.equal((await call(undefined,true,'GET',{...env,NOTION_TOKEN:''})).status,503);
assert.equal(calls.length,0);
const route=await call();
assert.equal(route.status,200);
assert.equal(route.headers.get('Cache-Control'),'no-store');
const data=await route.json();
assert.equal(calls.length,2);
assert.deepEqual(data.items.map(x=>x.id),['VEILLE-HARLEY-2026-12-13','VEILLE-HARLEY-2026-12-10']);
assert.deepEqual(data.items[0].parts,[{text:'Deux annonces repérées. Compte rendu '},{text:'annonce',href:'https://example.com/annonce'},{text:' non cliquable'}]);
mode='empty';
assert.deepEqual((await (await call()).json()).items,[]);
mode='blocked';
assert.equal((await call()).status,502);

const lockedActions=await call('/cockpit?fresh=1&open=actions',false);
assert.equal(lockedActions.status,303);
assert.equal(new URL(lockedActions.headers.get('Location')).pathname,'/face');
assert.equal(new URL(lockedActions.headers.get('Location')).search,'?open=actions');
const ignoredRedirect=await call('/cockpit?fresh=1&open=https%3A%2F%2Fexample.invalid',false);
assert.equal(new URL(ignoredRedirect.headers.get('Location')).search,'');
const face=await call('/face.js',false);
assert.equal(face.status,200);new vm.Script(await face.text());
const cockpit=await call('/cockpit?fresh=1&open=actions');
assert.equal(cockpit.status,200);
const html=await cockpit.text();
assert.ok(html.includes('>'+release.version+'<small'));
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
assert.ok(scripts.length);
for(const script of scripts)new vm.Script(script);
const script=scripts.find(x=>x.includes('async function loadVeilles'));
assert.ok(script.includes("if(name.slice(split+1)==='Veilles'){loadVeilles();return}"));
const functionBody=script.slice(script.indexOf('async function loadVeilles'),script.indexOf('function openModule('));
function documentPlaceholder(){
  const make=(tag)=>({tag,children:[],textContent:'',isConnected:true,append(...children){for(const c of children){if(c.parent)c.parent.children=c.parent.children.filter(x=>x!==c);c.parent=this;this.children.push(c)}},setAttribute(k,v){this[k]=v},before(n){n.parent=this.parent;this.parent.children.splice(this.parent.children.indexOf(this),0,n)}});
  let status;
  const panel=make('detail');
  panel.querySelector=sel=>sel==='p'?status:null;
  return {make,panel,open(title,message){assert.equal(title,'Veilles');panel.children=[];status=make('p');status.textContent=message},status:()=>status};
}
let response=Response.json(data);
const sandbox={
  d:old.panel,openModule:old.open,
  document:{createElement:old.make,createTextNode:text=>({tag:'#text',text})},
  fetch:async(path,opts)=>{assert.equal(path,'/api/modules/veilles');assert.equal(opts.cache,'no-store');return response},
  URL,Error
};
vm.createContext(sandbox);
await vm.runInContext(functionBody+'\nloadVeilles()',sandbox);
const [intro,list,refresh]=old.panel.children;
assert.equal(old.status().hidden,true);
assert.equal(intro.children[1].children[1].textContent,'2 veilles actives');
assert.equal(list.children.length,3);
const [,harleyCard,ioniqCard]=list.children;
assert.equal(harleyCard.tag,'details');
assert.equal(Boolean(harleyCard.open),false);
const [harleySummary,harleyBody,history]=harleyCard.children;
assert.equal(harleySummary.children[0].children[0].textContent,'Harley NSG');
assert.match(harleySummary.children[0].children[1].textContent,/13\/12\/2026/);
assert.equal(harleySummary.children[1].textContent,'Surveillé');
assert.equal(harleyBody.children[0].children[0].dateTime,'2026-12-13');
assert.equal(harleyBody.children[1].children.find(x=>x.tag==='a').rel,'noopener noreferrer');
assert.equal(history.children[0].children[0].textContent,'10/12/2026');
assert.equal(history.children[1].children[0].text,'Rapport antérieur');
assert.equal(ioniqCard.children[0].children[0].children[0].textContent,'IONIQ 5 HTRAC');
assert.match(ioniqCard.children[0].children[0].children[1].textContent,/Aucun rapport/);
assert.equal(refresh.hidden,false);
response=new Response('not json',{status:404});
await vm.runInContext('loadVeilles()',sandbox);
assert.match(old.status().textContent,/HTTP 404/);
response=Response.json({error:'Session non autorisée'},{status:401});
await vm.runInContext('loadVeilles()',sandbox);
assert.match(old.status().textContent,/Session expirée/);
console.log('Veilles: lecture protégée, deux pages, tri, dédoublonnage, liens, état vide, erreurs et rendu testés.');

const {execFileSync}=await import("node:child_process");
for(const file of ["photo-picker.mjs","mail-enrollment.mjs","sav-photo.mjs","dialogue-proof-direct.mjs","dialogue-proof-pages.mjs"])execFileSync(process.execPath,[new URL(file,import.meta.url).pathname],{stdio:"inherit"});


// Projection of the actual private operational queue; no test writes or external calls.
execFileSync(process.execPath, [new URL('./pilotage-live.mjs',import.meta.url).pathname], {stdio:'inherit'});
execFileSync(process.execPath, [new URL('./dashboard-scope-live.mjs',import.meta.url).pathname], {stdio:'inherit'});

execFileSync(process.execPath, [new URL("./action-feedback-store.mjs",import.meta.url).pathname], {stdio:"inherit"});
execFileSync(process.execPath, [new URL("./actions-feedback-picker.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./draft-file-revision.mjs",import.meta.url).pathname], {stdio:"inherit"});
execFileSync(process.execPath, [new URL("./prod-mail-relay.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./mail-batch.mjs",import.meta.url).pathname], {stdio:"inherit"});
execFileSync(process.execPath, [new URL("./mail-batch-ui.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./agent-portraits.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./inner-cards.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./received-binding-plan.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath, [new URL("./mail-followup.mjs",import.meta.url).pathname], {stdio:"inherit"});

execFileSync(process.execPath,["--test",new URL("../council-live/partner-route.test.mjs",import.meta.url).pathname],{stdio:"inherit"});

execFileSync(process.execPath,[new URL('./prepared-action-attachment.mjs',import.meta.url).pathname],{stdio:'inherit'});

execFileSync(process.execPath,[new URL("./web-modules-readonly.mjs",import.meta.url).pathname],{stdio:"inherit"});

execFileSync(process.execPath,[new URL("./web-modules-direct.mjs",import.meta.url).pathname],{stdio:"inherit"});

execFileSync(process.execPath,[new URL("./web-modules-navigation.mjs",import.meta.url).pathname],{stdio:"inherit"});

execFileSync(process.execPath,[new URL("./v8-theme.mjs",import.meta.url).pathname],{stdio:"inherit"});
execFileSync(process.execPath,[new URL("./challenge.mjs",import.meta.url).pathname],{stdio:"inherit"});

execFileSync(process.execPath,["--test",new URL("./cockpit-action-navigation.mjs",import.meta.url).pathname],{stdio:"inherit"});
