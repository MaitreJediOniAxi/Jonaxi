import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {assignmentFields,projectRecords,requestRegister} from '../projects.js';
import {pilotageProjection} from '../pilotage.mjs';
import {projectsView} from '../web-shell/views/projets.mjs';
const now=Date.now(),ref='AXI-ATTRIBUTION-SPECIALITES-20991231-2359',req='conseil-realtime-p0-jalon6',owner='Axicron';
const block=(prefix,x,i=0)=>({type:'code',created_time:new Date(now-60000+i).toISOString(),code:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
const parent={id:req,title:'Fixture',module:'conseil',status:'Planifiée',owner,sources:[{channel:'Axicron',ref:'FIXTURE'}],assignedAgent:'Orchicron',assignmentRef:ref};
const step={requestId:req,stepId:'AGENTS',title:'Fixture',owner,status:'À faire',detail:'Agent en charge : Technicron. Travail fictif',assignedAgent:'Technicron',assignmentRef:ref};
const model=(rows)=>{const projects=projectRecords(rows);const modules=requestRegister(rows,projects);return {projects,modules,partial:false}};
const demand=m=>m.modules.find(x=>x.id==='conseil').requests[0];
test('all seven canonical roles accepted only under accountable Axicron; reject arbitrary values, proofs, Oni and malformed references',()=>{
 for(const assignedAgent of ['Axicron','Hermicron','Chronocron','Orchicron','Technicron','Vigicron','Omnicron'])assert.deepEqual(assignmentFields({...parent,assignedAgent}),{assignedAgent,assignmentRef:ref});
 for(const x of [{...parent,owner:'Onicron'},{...parent,owner:'Damien'},{...parent,assignedAgent:'Onicron'},{...parent,assignedAgent:'<script>'},{...parent,assignmentRef:'AXI-FIXTURE'},{...parent,assignmentRef:'AXI-ATTRIBUTION-SPECIALITES-20991231-2359\n'},{...parent,assignmentRef:null},{...parent,assignmentRef:undefined}])assert.deepEqual(assignmentFields(x),{});
});
test('parent and exact step metadata survives register, never implies activity or closure',()=>{
 const m=model([block('PROJECT-REQUEST-V1',parent),block('PROJECT-REQUEST-STEP-V1',step,1)]),d=demand(m);
 assert.equal(d.owner,'Axicron');assert.equal(d.assignedAgent,'Orchicron');assert.equal(d.assignmentRef,ref);assert.equal(d.status,'Planifiée');assert.equal(d.activity,null);
 const x=d.steps[0];assert.equal(x.owner,'Axicron');assert.equal(x.assignedAgent,'Technicron');assert.equal(x.assignmentRef,ref);assert.equal(x.status,'À faire');assert.equal(x.activity,null);
 const p=pilotageProjection(m,now);let g=p.tasks.find(t=>t.id==='P1-02');assert.equal(g.agent,'Axi');assert.deepEqual(g.assignedAgents,['Technicron']);assert.equal(g.status,'planned');assert.equal(p.activities.length,0);
 assert.equal(p.pendingDetails.find(x=>x.id==='P1-02').pending[0].assignedAgent,'Technicron');assert.ok(!JSON.stringify(p).includes(ref));assert.ok(!JSON.stringify(p).includes('Travail fictif'));
});
test('later revision and duplicate-source identity cannot forge or carry an earlier assignment; test-stage excluded',()=>{
 const rows=[block('PROJECT-REQUEST-V1',parent),block('PROJECT-REQUEST-STEP-V1',step,1),block('PROJECT-REQUEST-STEP-V1',{...step,owner:'Onicron',assignedAgent:'Vigicron',status:'En attente'},2),block('PROJECT-REQUEST-V1',{...parent,id:'duplicate-other',assignedAgent:'Omnicron'},3),block('PROJECT-REQUEST-STEP-V1',{...step,stage:'test',assignedAgent:'Hermicron'},4)];
 const d=demand(model(rows));assert.equal(d.assignedAgent,'Orchicron');assert.equal(d.steps[0].owner,'Onicron');assert.equal(d.steps[0].assignedAgent,undefined);assert.equal(d.steps[0].status,'En attente');
});
test('PROJECT-STEP direct project metadata accepted, and assignment never substitutes proof or owner',()=>{
 const id='11111111-2222-4333-8444-555555555555';
 const p=projectRecords([block('PROJECT-V1',{id,title:'Fixture',category:'JONAXI',need:'Test'}),block('PROJECT-STEP-V1',{...step,projectId:id,stepId:'PASSATION',status:'Terminé'},1)])[0];
 assert.equal(p.steps[0].assignedAgent,'Technicron');assert.equal(p.steps[0].status,'À vérifier');assert.equal(p.steps[0].owner,'Axicron');
});
test('render separates assignment from owner and shows exact names with no activity implied',async()=>{
 const m=model([block('PROJECT-REQUEST-V1',parent),block('PROJECT-REQUEST-STEP-V1',step,1)]);
 const mk=tag=>({tag,children:[],textContent:'',isConnected:true,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},focus(){},contains(){return false},setAttribute(k,v){this[k]=v}});
 let status;const d=mk('detail');d.querySelector=()=>status;
 const ctx=vm.createContext({d,document:{createElement:mk,getElementById:()=>null},setTimeout(){},setProjectBadge(){},openModule(){status=mk('p');d.replaceChildren(status)},fetch:async()=>Response.json(m),actorBadge:(actor,label)=>{const x=mk('small');x.textContent=label;return x}});
 await vm.runInContext(projectsView+';loadProjects("request:'+req+'")',ctx);
 const strings=[];const walk=e=>{if(e?.textContent)strings.push(e.textContent);for(const n of e?.children||[])walk(n)};walk(d);
 assert.ok(strings.includes('Responsable : Axicron'));assert.ok(strings.includes('Agent en charge : Orchicron (attribué)'));assert.ok(strings.includes('Agent en charge : Technicron (attribué)'));assert.ok(strings.includes('Travail fictif'));assert.ok(!strings.includes('Agent en charge : Technicron. Travail fictif'));
});
test('calendar and time of assignment reference must represent real instants',()=>{
 for(const assignmentRef of ['AXI-ATTRIBUTION-SPECIALITES-20999999-9999','AXI-ATTRIBUTION-SPECIALITES-20990229-2359','AXI-ATTRIBUTION-SPECIALITES-20991231-2460','AXI-ATTRIBUTION-SPECIALITES-20991231-2360'])assert.deepEqual(assignmentFields({...parent,assignmentRef}),{});
 assert.equal(assignmentFields({...parent,assignmentRef:'AXI-ATTRIBUTION-SPECIALITES-20960229-2359'}).assignedAgent,'Orchicron');
});
test('same-time conflicting assignment fails closed in parents and both step kinds, order independent',()=>{
 const id='11111111-2222-4333-8444-555555555555',other='Hermicron',base={...step,status:'Vérifié',ref:'AXI-FIXTURE',proof:'https://github.com/MaitreJediOniAxi/Jonaxi/pull/62'};
 for(const reverse of [false,true]){
  const pair=(prefix,a,b,i)=>[block(prefix,reverse?b:a,i),block(prefix,reverse?a:b,i)];
  const rows=[...pair('PROJECT-REQUEST-V1',parent,{...parent,assignedAgent:other},0),...pair('PROJECT-REQUEST-STEP-V1',base,{...base,assignedAgent:other},1), block('PROJECT-V1',{id,title:'Fixture',category:'JONAXI',need:'Test'},0),...pair('PROJECT-STEP-V1',{...base,projectId:id},{...base,projectId:id,assignedAgent:other},1)];
  const m=model(rows),d=demand(m);
  assert.equal(d.assignedAgent,undefined);assert.equal(d.owner,'Axicron');assert.equal(d.status,'Planifiée');
  for(const x of [d.steps[0],m.projects[0].steps[0]]){assert.equal(x.assignedAgent,undefined);assert.equal(x.assignmentRef,undefined);assert.equal(x.owner,'Axicron');assert.equal(x.status,'Vérifié');assert.equal(x.proofRef,'AXI-FIXTURE');}
 }
});
test('old contradictory prefix cannot produce a second agent display; missing assignment marked unconfirmed',async()=>{
 const rows=[block('PROJECT-REQUEST-V1',{...parent,next:'Agent en charge : Hermicron. Prochaine étape fictive'}),block('PROJECT-REQUEST-STEP-V1',{...step,detail:'Agent en charge : Hermicron. Détail fictif'},1),block('PROJECT-REQUEST-STEP-V1',{...step,stepId:'AUTRE',assignedAgent:'Invalid',detail:'Agent en charge : Vigicron. Autre détail fictif'},2)];
 const m=model(rows),mk=tag=>({tag,children:[],textContent:'',isConnected:true,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},focus(){},contains(){return false},setAttribute(k,v){this[k]=v}});
 let status;const d=mk('detail');d.querySelector=()=>status;
 const ctx=vm.createContext({d,document:{createElement:mk,getElementById:()=>null},setTimeout(){},setProjectBadge(){},openModule(){status=mk('p');d.replaceChildren(status)},fetch:async()=>Response.json(m),actorBadge:(actor,label)=>{const x=mk('small');x.textContent=label;return x}});
 await vm.runInContext(projectsView+';loadProjects("request:'+req+'")',ctx);
 const strings=[];const walk=e=>{if(e?.textContent)strings.push(e.textContent);for(const n of e?.children||[])walk(n)};walk(d);
 assert.ok(strings.includes('Agent en charge : Orchicron (attribué)'));assert.ok(strings.includes('Agent en charge : Technicron (attribué)'));assert.ok(strings.includes('Attribution non confirmée'));assert.ok(strings.includes('Détail fictif'));assert.ok(strings.includes('Autre détail fictif'));assert.ok(strings.includes('Prochaine étape fictive'));assert.ok(!strings.some(s=>s.includes('Agent en charge : Hermicron')||s.includes('Agent en charge : Vigicron')));
});
test('same-time valid versus absent, invalid or different reference fails closed equally',()=>{
 for(const other of [{...step,assignedAgent:undefined,assignmentRef:undefined},{...step,assignedAgent:'Invalid'},{...step,assignmentRef:'AXI-ATTRIBUTION-SPECIALITES-20991230-2359'}]){
  for(const rows of [[step,other],[other,step]]){
   const d=demand(model([block('PROJECT-REQUEST-V1',parent),...rows.map(x=>block('PROJECT-REQUEST-STEP-V1',x,1))]));
   assert.equal(d.steps[0].assignedAgent,undefined);assert.equal(d.steps[0].owner,'Axicron');assert.equal(d.steps[0].status,'À faire');
  }
 }
});
