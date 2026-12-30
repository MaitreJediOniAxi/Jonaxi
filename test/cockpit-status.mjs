import {workerSource} from './worker-source.mjs';
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const w=workerSource();
const get=(from,to)=>{let a=w.indexOf(from),b=w.indexOf(to,a);assert.ok(a>=0&&b>a);return JSON.parse('"'+w.slice(a,b)+'"')};
const actor=get('function actionExecutor(parts){','function actionWho(');
const code=get('const cockpitRoutineProject=','let projectActionsScope=null;');
const utc=Date.parse('2026-12-13T16:20:00Z'), active={state:'active',owner:'Axicron',label:'Vérifie le relais',until:'2026-12-13T16:26:00Z'};
const id='c1942551-b2da-4023-8a3d-66bd105d0055',id2='c1942551-b2da-4023-8a3d-66bd105d0056';
const decision={id,text:'ACT-EXEMPLE | Axicron | Vérifier le résultat | À valider | Action de recette | Exécutant : Damien'};
const agent={id:id2,text:'ACT-ONI | Onicron | Demande interne | À valider | Action de recette | Exécutant : Onicron'};
const data={projects:[],modules:[{requests:[
{id:'mails',title:'Messagerie',status:'En cours',activity:active},
{id:'projs',title:'Projets',status:'En cours',activity:{...active,owner:'Onicron',label:'Relit le résultat'}},
{id:'dialogue',title:'Dialogue',status:'À vérifier',displayStatus:'À contrôler'},
{id:'agenda',title:'Agenda',status:'En attente'},
{id:'clos',title:'Ancien',status:'Clôturée',activity:active}
]}]};
const ctx={data,decision,agent,utc};vm.createContext(ctx);
vm.runInContext(actor+code+';this.result=cockpitStatusRows(data,{items:[decision,agent]},utc);this.after=cockpitStatusRows(data,{items:[decision]},utc+10*60*1000);',ctx);
assert.equal(ctx.result.active.length,2);
assert.equal(ctx.result.testing[0].key,'request:dialogue');
assert.equal(ctx.result.waiting[0].key,'request:agenda');
assert.equal(ctx.result.owner.length,1);assert.equal(ctx.result.owner[0].key,'action:'+id);
assert.equal(ctx.after.active.length,0);
assert.ok(w.includes("if(exact)return item.id===scope.id.slice(7)&&(cols[3]==='À valider'||cols[3]==='À revoir'&&(actionFeedbackEligible(item,cols,x)||/^ACT-DRAFT-[A-Z0-9-]+$/.test(cols[0])))"));
console.log("Accueil : deux chantiers verts, état expiré, attente, test et décision adressée au Maître ; bouton vers l’action exacte.");

assert.ok(w.includes('</footer></div><section class=\\"cockpit-status\\"'));
assert.ok(!w.includes('class=\\"essentials cockpit-status\\"'));
console.log("Accueil : le récapitulatif est hors de la grille positionnée et ne couvre pas le cockpit mobile.");
