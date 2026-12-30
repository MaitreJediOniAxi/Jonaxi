import test from 'node:test';
import assert from 'node:assert/strict';
import {statusFields,statusCounts} from '../work-status.mjs';
import {workPlanProjection} from '../work-plan.mjs';
import {projectRegistryProjection,pilotageBriefingProjection} from '../pilotage.mjs';
import {projectsView} from '../web-shell/views/projets.mjs';
import {resumeLoadView} from '../web-shell/views/resume.mjs';
const a=(status,workCause)=>({status,workCause});
test('six states do not infer eligibility or legacy control',()=>{
 for(const [row,label,reason] of [[a('À faire'),'À faire'],[a('À vérifier'),'En attente','Vérification à qualifier'],[a('À vérifier','technical-control'),'À contrôler'],[a('À vérifier','natural-use'),'En attente','Usage réel'],[a('Bloqué'),'Bloqué'],[a('En cours'),'En cours'],[a('Vérifié'),'Terminé'],[a('À valider'),'En attente','Décision du Maître']]){
  assert.deepEqual(statusFields({...row,workEligible:true,reason:'secret'}),{displayStatus:label,...(reason?{waitReason:reason}:{}),workEligible:false});
 }
 assert.equal(statusFields({status:'À faire',owner:'Damien'}).displayStatus,'En attente');
});
const steps=[{stepId:'A',title:'A',status:'À vérifier',owner:'Axicron',workCause:'technical-control'},{stepId:'B',title:'B',status:'À vérifier',owner:'Axicron',workCause:'natural-use'},{stepId:'C',title:'C',status:'Vérifié',owner:'Axicron'}];
const data={partial:false,modules:[{title:'Architecture',requests:[{id:'p',title:'P',status:'À vérifier',steps}]}],projects:[{id:'c2dd4d52-0b57-4d2a-9df5-baf3ef451d44',title:'Routines',category:'JONAXI',requests:[{id:'r',title:'R',status:'En attente',steps:[{stepId:'D',title:'D',status:'À vérifier',workCause:'routine'}]}]}]};
test('same canonical six-state counts and explicit routine boundary',()=>{
 const p=workPlanProjection(data),r=projectRegistryProjection(data),b=pilotageBriefingProjection(data);
 assert.equal(p.projects[0].scope,'JONAXI');assert.equal(p.projects[1].scope,'routines');
 assert.deepEqual(r.stepStatusCounts,{'À faire':0,'En cours':0,'À contrôler':1,'En attente':1,'Bloqué':0,'Terminé':1});
 assert.deepEqual(r.stepStatusCounts,b.stepStatusCounts);
 assert.deepEqual(r.requestStatusCounts,b.requestStatusCounts);
 assert.equal(b.routineStepCount,1);assert.equal(r.routineStepStatusCounts['En attente'],1);
 assert.deepEqual(p.projects[0].requests[0].steps.map(x=>x.displayStatus),['À contrôler','En attente','Terminé']);
 assert.equal(p.projects[0].requests[0].steps[0].status,'À vérifier');
 assert.equal(p.projects[0].requests[0].steps[0].workEligible,false);
});
test('client code renders six statuses and remains syntactically valid',()=>{
 assert.match(projectsView,/phaseLabel/);
 assert.match(resumeLoadView,/requestStatusCounts/);
 // The source is assembled as part of the cockpit script: parse the isolated function text.
 new Function(projectsView);new Function(resumeLoadView);
});
import {readReadyFile,qualifyReadyFile} from '../work-status.mjs';
test('exact marker is fresh, unique, bounded, and display-only',()=>{
 const now=Date.now(),at=new Date(now).toISOString(),line=x=>({type:'code',code:{rich_text:[{plain_text:'PILOTAGE-READY-V1 | '+JSON.stringify(x)}]}}),marker=line({at,keys:['p/A']});
 assert.ok(readReadyFile([marker],now));assert.equal(readReadyFile([marker,marker],now),null);
 assert.equal(readReadyFile([line({at,keys:['p/A','p/A']})],now),null);
 assert.equal(readReadyFile([line({at:new Date(now-1800000).toISOString(),keys:['p/A']})],now),null);
 assert.equal(readReadyFile([line({at:new Date(now+1).toISOString(),keys:['p/A']})],now),null);
 const d=structuredClone(data);const p=d.modules[0].requests[0];p.owner='Axicron';p.recordedStatus='En cours';p.steps[0].assignedAgent='Vigicron';
 d.readyFile=qualifyReadyFile(d,readReadyFile([marker],now));assert.equal(d.readyFile.confirmed,true);
 assert.equal(workPlanProjection(d,now).projects[0].requests[0].steps[0].workEligible,true);
 assert.equal(workPlanProjection(d,now+1800000).projects[0].requests[0].steps[0].workEligible,false);
 const fail=structuredClone(data);assert.equal(qualifyReadyFile(fail,readReadyFile([marker],now)).confirmed,false);
});
