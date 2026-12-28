import {workerSource} from './worker-source.mjs';
import assert from "node:assert/strict";
import { projectRecords, requestRegister } from "../projects.js";
import fs from "node:fs";
import vm from "node:vm";
const now=Date.now(), stamp=(delta)=>new Date(now+delta).toISOString();
const block=(tag,value,delta=-60000)=>({type:"paragraph",created_time:stamp(delta),paragraph:{rich_text:[{plain_text:tag+" | "+JSON.stringify(value)}]}});
const request=(id,module,status="Planifiée",opt={})=>block("PROJECT-REQUEST-V1",{id,module,title:id,status,owner:"Axicron",sources:[{channel:"Axicron",ref:id}],...opt});
const receipt=(owner,delta=240000)=>({state:"active",owner,label:"Travail réel",until:stamp(delta)});
const step=(requestId,stepId,status,owner="Axicron",activity=null,delta=-50000)=>block("PROJECT-REQUEST-STEP-V1",{requestId,stepId,status,title:stepId,owner,activity},delta);
const id="9745912a-6558-47ff-b8a2-ff7cb5f16161";
const rows=[
 request("sav","messagerie"),step("sav","PHOTO","En cours"),
 request("route","dialogue"),step("route","TEST","En test"),
 request("travail-reel-2","messagerie"),step("travail-reel-2","UI","En cours","Onicron",receipt("Onicron")),
 request("travail-reel","projets"),step("travail-reel","CODE","En cours","Axicron",receipt("Axicron")),
 request("expire","agenda"),step("expire","CODE","En cours","Axicron",receipt("Axicron",-1000)),
 request("faux-agent","veilles"),step("faux-agent","CODE","En cours","Axicron",receipt("Onicron")),
 request("pause","resume","En attente"),step("pause","A","En cours","Axicron",receipt("Axicron")),
 request("ferme","actions","Clôturée"),step("ferme","A","En cours","Axicron",receipt("Axicron")),
 request("etapes-finies","architecture"),step("etapes-finies","A","Vérifié"),
 request("retour","challenge"),step("retour","B","À vérifier"),
 request("ancien","conseil","En cours",{activity:{...receipt("Axicron"),stepId:"A"}}),step("ancien","A","En cours"),step("ancien","A","À faire","Axicron",null,-30000),
 request("rattache",undefined,"Planifiée",{projectId:id}),step("rattache","A","En cours","Axicron",receipt("Axicron")),
 block("PROJECT-V1",{id,title:"Autre projet",category:"Autre",need:"Exemple sans données réelles"})
];
const projects=projectRecords(rows);const modules=requestRegister(rows,projects);
const at=(id)=>[...modules.flatMap(m=>m.requests),...projects.flatMap(p=>p.requests)].find(d=>d.id===id);
assert.equal(at("sav").status,"En cours");assert.equal(at("sav").recordedStatus,"Planifiée");assert.equal(at("sav").activity,null);
assert.equal(at("route").status,"En test");
assert.equal(at("travail-reel").activity.owner,"Axicron");
assert.equal(at("expire").activity,null);
assert.equal(at("faux-agent").activity,null);
assert.equal(at("pause").activity,null);assert.equal(at("pause").status,"En attente");
assert.equal(at("ferme").activity,null);assert.equal(at("ferme").status,"Clôturée");
assert.equal(at("etapes-finies").status,"Planifiée");
assert.equal(at("retour").status,"À vérifier");
assert.equal(at("ancien").activity,null);
assert.equal(projects[0].status,"En cours");assert.equal(projects[0].activity.owner,"Axicron");
const w=workerSource();
const get=(from,to)=>JSON.parse('"'+w.slice(w.indexOf(from),w.indexOf(to,w.indexOf(from)))+'"');
const ctx={entries:[],activityReliable:true,partial:false,performance,doneRequest:r=>["Vérifiée","Clôturée"].includes(r.status)};vm.createContext(ctx);
vm.runInContext(get('function workState(entry)','const parisDay')+get('function moduleInfo(module)','function showModuleProject')+";this.state=moduleInfo;",ctx);
assert.equal(ctx.state({id:"messagerie",requests:[at("sav")]}).state,"queued");
assert.equal(ctx.state({id:"projets",requests:[at("travail-reel")]}).state,"active");
assert.equal(ctx.state({id:"dialogue",requests:[at("route")]}).state,"testing");
assert.equal(ctx.state({id:"agenda",requests:[at("expire")]}).state,"queued");
const simultaneous=["projets","messagerie"].map(id=>modules.find(m=>m.id===id)).map(m=>ctx.state(m).state);
assert.deepEqual(simultaneous,["active","active"]);
console.log("Statuts : remontée par étape, propriétaire, expiration, en test, pause et statut de clôture explicite.");
