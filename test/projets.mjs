import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {projectLink} from '../projects.js';
const origin='https://jonaxi-test.damiendethoor.workers.dev';
const session='__Host-jonaxi='+'a'.repeat(64);
const env={JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){
  assert.match(sql,/SELECT 1 FROM auth_sessions/);
  return {bind:()=>({first:async()=>({ok:true})})};
}}};
const id='789e1234-f123-4567-8412-123456789abc';
const other='9d9e1234-f123-4567-8412-123456789abc';
const blocks=[];let writes=0,reads=0,fail=false;
const row=(prefix,x)=>({created_time:'2026-12-13T10:00:00Z',type:'paragraph',paragraph:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
globalThis.fetch=async (target,init)=>{
  const u=new URL(target);
  assert.equal(u.pathname,'/v1/blocks/433c3da5-045b-81d4-987b-f6f24177101a/children');
  assert.equal(u.hostname,'api.notion.com'); assert.equal(init.headers.Authorization,'Bearer fixture');
  if(fail)return new Response(null,{status:403});
  if(init.method==='PATCH'){
    writes++;const input=JSON.parse(init.body).children;assert.equal(input.length,1);
    assert.ok(input[0].paragraph.rich_text.every(x=>x.text.content.length<=1800));
    blocks.push(...input);
    return Response.json({results:input});
  }
  reads++; if(u.searchParams.get('start_cursor')==='page-2')return Response.json({results:blocks.slice(1),has_more:false});
  return Response.json({results:blocks.slice(0,1),has_more:blocks.length>1,next_cursor:blocks.length>1?'page-2':null});
};
function call(path='/api/modules/projets',{method='GET',auth=true,from=origin,payload,type='application/json'}={}){
  return worker.fetch(new Request(origin+path,{method,headers:{...(auth?{Cookie:session}:{}),Origin:from,'Content-Type':type},...(payload?{body:JSON.stringify(payload)}:{})}),env);
}
const input={id,title:'Maison conteneurs',category:'Maison et plans',need:'Le patio doit rester à ciel ouvert.\nLivrable : plan validable.'};
const post=options=>call(undefined,{method:'POST',payload:input,...options});
assert.equal((await call(undefined,{auth:false})).status,401);
assert.equal((await post({auth:false})).status,401);
assert.equal((await post({from:'https://example.invalid'})).status,403);
assert.equal((await post({type:'text/plain'})).status,403);
assert.equal((await call(undefined,{method:'DELETE'})).status,405);
assert.equal(reads,0);assert.equal(writes,0);
assert.deepEqual((await (await call()).json()).projects,[]);
assert.equal((await post({payload:{...input,need:' '}})).status,400);
assert.equal((await post({payload:{...input,need:'é'.repeat(3001)}})).status,400);
fail=true;assert.equal((await post()).status,502);fail=false;
const created=await post();assert.equal(created.status,201);
const j=await created.json();assert.equal(j.project.need,input.need);assert.equal(j.project.status,'À prendre en charge');
assert.equal((await post()).status,200);
assert.equal((await post({payload:{...input,title:'Autre projet'}})).status,409);
assert.equal(writes,1);
const url='https://app.notion.com/p/433c3da5045b81d4987bf6f24177101a';
assert.equal(projectLink('https://app.notion.com.example.org/p/433c3da5045b81d4987bf6f24177101a'),null);
assert.equal(projectLink('https://evil@icloud.com/iclouddrive/test'),null);
assert.equal(projectLink('javascript:alert(1)'),null);
assert.equal(projectLink('https://chatgpt.com/s/public'),null);
blocks.push(row('PROJECT-UPDATE-V1',{projectId:id,status:'À vérifier',progress:'Plan V1 prêt.'}));
blocks.push(row('PROJECT-BRIEF-V1',{projectId:id,goal:'Conserver le patio',constraints:'Sans déplacer les conteneurs',deliverables:'Plan coté',acceptance:'Cotes lisibles'}));
blocks.push(row('PROJECT-STEP-V1',{projectId:id,stepId:'PLAN',title:'Plan coté',owner:'Axicron',status:'En cours',order:2}));
blocks.push(row('PROJECT-STEP-V1',{projectId:id,stepId:'PLAN',title:'Plan coté',owner:'Axicron',status:'Vérifié',order:2,proof:url}));
blocks.push(row('PROJECT-STEP-V1',{projectId:id,stepId:'CADRE',title:'Valider le besoin',owner:'Damien',status:'Vérifié',order:1}));
blocks.push(row('PROJECT-STEP-V1',{projectId:other,stepId:'HORS',title:'Autre fiche',owner:'Axicron',status:'Vérifié',order:1}));
blocks.push(row('PROJECT-DOCUMENT-V1',{projectId:id,title:'Plan V1',url,version:'V1'}));
blocks.push(row('PROJECT-DOCUMENT-V1',{projectId:other,title:'Hors projet',url,version:'V2'}));
blocks.push(row('PROJECT-DOCUMENT-V1',{projectId:id,title:'Lien non autorisé',url:'https://example.org/',version:'V3'}));
const list=await call();assert.equal(list.headers.get('Cache-Control'),'no-store');
const data=await list.json();assert.equal(data.projects.length,1);
assert.deepEqual(data.projects[0].documents.map(d=>[d.title,d.version]),[['Plan V1','V1']]);
assert.equal(data.projects[0].progress,'Plan V1 prêt.');
assert.equal(data.projects[0].need,input.need);
assert.equal(data.projects[0].brief.deliverables,'Plan coté');
assert.deepEqual(data.projects[0].steps.map(x=>[x.stepId,x.status]),[['CADRE','Vérifié'],['PLAN','Vérifié']]);
assert.equal(data.projects[0].steps[1].proof,url);
blocks.push(row('PROJECT-PRIORITY-V1',{projectId:input.id,level:'P1',reason:'Débloque le traitement'}));
blocks.push(row('PROJECT-PRIORITY-V1',{projectId:input.id,level:'P0',reason:'Niveau invalide ignoré'}));
blocks.push({...row('PROJECT-ACTIVITY-V1',{projectId:input.id,state:'active',owner:'Axicron',label:'Vérifie le lien',until:new Date(Date.now()+300000).toISOString()}),created_time:new Date().toISOString()});
let priorityData=await (await call('/api/modules/projets')).json();
assert.equal(priorityData.projects[0].priority.level,'P1');
// A project-level signal cannot override an explicit review or verified steps.
assert.equal(priorityData.projects[0].activity,null);
assert.equal(priorityData.projects[0].status,'À vérifier');
const time=Date.now();
const at=(t)=>new Date(t).toISOString();
blocks.push({...row('PROJECT-UPDATE-V1',{projectId:id,status:'En cours',progress:'Plan à relire'}),created_time:at(time-3000)});
blocks.push({...row('PROJECT-STEP-V1',{projectId:id,stepId:'VALIDATION',title:'Relire le plan',owner:'Axicron',status:'En cours',order:3}),created_time:at(time-2000)});
blocks.push({...row('PROJECT-ACTIVITY-V1',{projectId:id,stepId:'VALIDATION',state:'active',owner:'Axicron',label:'Relit le plan',until:at(time+300000)}),created_time:at(time-1500)});
priorityData=await (await call('/api/modules/projets')).json();
assert.equal(priorityData.projects[0].activity.owner,'Axicron');
blocks.push({...row('PROJECT-ACTIVITY-V1',{projectId:id,stepId:'VALIDATION',state:'active',owner:'Axicron',label:'Ancien signal',until:at(time-500)}),created_time:at(time-1000)});
priorityData=await (await call('/api/modules/projets')).json();
assert.equal(priorityData.projects[0].activity,null);


const html=await (await call('/cockpit?fresh=1')).text();
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.ok(scripts.length);for(const [,body] of scripts)new vm.Script(body);
for(const label of ['Nouveau projet','Relire ma demande','Enregistrer le projet','Écris ou dicte ton idée','Nom du projet (facultatif)','Fiche préparée','Suivi du développement','Voir le Conseil Jedi','Documents à vérifier','Mes actions liées','Retour au projet et aux documents','Demander une modification'])
assert.ok(html.includes(label),label);
assert.ok(html.includes("if(name.slice(split+1)==='Projets'){loadProjects();return}"));
const cockpitScript=scripts.map(x=>x[1]).find(x=>x.includes('function progressInfo'));
const start=cockpitScript.indexOf('function progressInfo'),end=cockpitScript.indexOf('function showProgress');
const progress=vm.runInNewContext(cockpitScript.slice(start,end)+';progressInfo');
assert.equal(progress({steps:[]}).total,0);
assert.equal(progress({steps:[{status:'Vérifié'},{status:'En cours'},{status:'À faire'},{status:'À vérifier'},{status:'Bloqué'}]}).label,'1 étape vérifiée sur 5');
assert.equal(progress({steps:[{status:'À vérifier'}]}).verified,0);
assert.ok(cockpitScript.includes("bar.setAttribute('aria-label'"));
const splitterStart=cockpitScript.indexOf('function splitProjects'),splitterEnd=cockpitScript.indexOf('function showList');
const split=vm.runInNewContext(cockpitScript.slice(cockpitScript.indexOf('const priorities='),cockpitScript.indexOf('function showProgress'))+cockpitScript.slice(splitterStart,splitterEnd)+';splitProjects');
const groups=split([{id:'one',status:'En cours',priority:{level:'P3'}},{id:'closed',status:'Terminé',priority:{level:'P1'}},{id:'two',status:'À vérifier',priority:{level:'P1'}},{id:'unevaluated',status:'À prendre en charge'}]);
assert.deepEqual(Array.from(groups.active, p=>p.id),['two','unevaluated','one']);
assert.equal(groups.closed.length,1);
assert.ok(cockpitScript.includes("make('details');closed.className"));
assert.ok(cockpitScript.includes("progressLine.className='proj-row-progress'"));


const count=await call('/api/modules/projets?view=count');
assert.deepEqual(await count.json(),{active:2,partial:false});
blocks.push(row('PROJECT-V1',{id:other,title:'Projet terminé',category:'Autre',need:'Test du compteur'}));
blocks.push(row('PROJECT-UPDATE-V1',{projectId:other,status:'Terminé',progress:'Test traité'}));
assert.deepEqual(await (await call('/api/modules/projets?view=count')).json(),{active:2,partial:false});

assert.equal((await call('/api/modules/projets?view=count',{auth:false})).status,401);
assert.ok(cockpitScript.includes("projectBadge.className='actioncount'"));
assert.ok(cockpitScript.includes('/api/modules/projets?view=count'));
console.log('Projets : session, confirmation avant enregistrement, validation serveur, retry, pagination, suivi, documents et cockpit validés sur données simulées.');
