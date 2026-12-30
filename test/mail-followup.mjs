import {workerSource} from './worker-source.mjs';
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {confirmedMailReceipts,splitMailFollowup} from "../mail-followup.js";
const id="known-mail-id-synthetic-123456", wait="waiting-mail-id-synthetic-12345", last="last-mail-id-synthetic-1234567";
const ref="80ce22e2-0011-4333-8444-455555555555", stamp="2026-12-13T15:00:00.001Z";
const row=(key,status,title)=>({text:["MAIL-ACTION",key,status,title,"Analyse","Proposition","Source"].join(" | ")});
const data=[row(id,"À valider","Consigne I"),row(wait,"En attente","Dossier témoin"),row(last,"À traiter","Décision II"),row("closed","Clos","Archive")];
const mail=(id,subject)=>({id,date:null,subject,sender:"Fictif",unread:true});
data.push({text:"MAIL-FOLDER-MIRROR-V1 | "+JSON.stringify({at:new Date().toISOString(),folders:[{folder:"À traiter",items:[mail(id,"Consigne I"),mail(last,"Décision II")]},{folder:"À lire",items:[]},{folder:"En attente",items:[mail(wait,"Dossier témoin")]}]})});
const council={type:"paragraph",text:"Maître Jedi → Axicron | "+stamp+" | À traiter | MAIL-ACTION "+id+" : exemple fictif [ref:"+ref+"]"};
const database=(record)=>({prepare(sql){assert.equal(sql,"SELECT created_at FROM council_instruction_locks WHERE id = ?");return {bind(key){assert.equal(key,ref);return key}}}, async batch(rows){assert.equal(rows.length,1);return [{success:true,results:record?[record]:[]}]}});
assert.deepEqual((await confirmedMailReceipts([council],database({created_at:Date.parse(stamp)-1}))).ids,[id]);
assert.deepEqual((await confirmedMailReceipts([council],database(null))).ids,[]);
assert.deepEqual((await confirmedMailReceipts([council],database({created_at:Date.parse(stamp)+1}))).ids,[]);
assert.deepEqual((await confirmedMailReceipts([council,council],{})).ids,[]);
assert.deepEqual((await confirmedMailReceipts([{...council,text:council.text.replace("Maître Jedi","Autre")}],{})).ids,[]);
assert.deepEqual(splitMailFollowup(data,[id]).attention.map(x=>x[3]),["Décision II"]);
assert.deepEqual(splitMailFollowup(data,[id]).followup.map(x=>x[2]),["Consigne transmise","En attente"]);
const src=workerSource();
const extract=(start,finish)=>JSON.parse('"'+src.slice(src.indexOf(start),src.indexOf(finish,src.indexOf(start)))+'"');
const code=extract("document.getElementById('mailToday').onclick","document.getElementById('nextToday').onclick");
const daily=extract("function splitMailFollowup(","async function loadVeilles()");
assert.equal(daily.slice(0,daily.indexOf("let mailQueuesInFlight=null;")).trim(),splitMailFollowup.toString(),"copie navigateur et module identiques");
class E {
  constructor(tag){this.tagName=tag;this.children=[];this.style={};this.dataset={};this.textContent="";this.isConnected=true;}
  append(...x){for(const e of x){e.parent=this;this.children.push(e)}}
  replaceChildren(...x){this.children=[];this.append(...x)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this)}
  setAttribute(){}
  scrollIntoView(){}
  querySelector(){return this.children.find(x=>x.tagName==="p")}
}
const panel=new E("main"), cockpit=new E("button"), counter=new E("small");
let succeed=false,calls=0,uuidIndex=0;
const savedIds=new Set(),requests=[],refs=[ref,"80ce22e2-0011-4333-8444-455555555556","80ce22e2-0011-4333-8444-455555555557"];
const cx={AbortController,setTimeout,clearTimeout,document:{createElement:t=>new E(t),getElementById:()=>cockpit,querySelector:()=>counter},openModule:()=>panel.replaceChildren(new E("p")),d:panel,crypto:{randomUUID:()=>refs[uuidIndex++]},splitMailFollowup,fetch:async(url,opt)=>{
 assert.ok(["/api/modules/messagerie","/api/council?view=mail-receipts","/api/council"].includes(url));
 if(url==="/api/council"){assert.equal(opt.method,"POST");calls++;const data=JSON.parse(opt.body);requests.push(data);if(succeed)savedIds.add(data.message.split(" ")[1]);return {ok:succeed,json:async()=>succeed?{ok:true}:{error:"Refus de test"}};}
 return {ok:true,json:async()=>url.includes("messagerie")?{items:data,partial:false}:{ids:[...savedIds],partial:false}};
}};
vm.runInNewContext(daily+code,cx);
const settle=()=>new Promise(r=>setImmediate(r));
const descend=(el,t)=>[el,...el.children.flatMap(x=>descend(x,t))].filter(x=>t(x));
const get=t=>descend(panel,x=>x.textContent.includes(t))[0];
cockpit.onclick();await settle();
assert.ok(get("À traiter (2)"));assert.ok(get("En attente (1)"));assert.ok(!get("Dossier témoin"));
get("Consigne I").onclick();
const input=descend(panel,x=>x.tagName==="textarea")[0];input.value="Essai fictif";
get("Préparer la consigne").onclick();
assert.equal(calls,0);assert.ok(get("Consigne à confirmer : Essai fictif"));assert.ok(!get(id));
await get("Confirmer la transmission").onclick();assert.ok(get("Refus de test"));assert.equal(counter.textContent,"2");
succeed=true;await get("Confirmer la transmission").onclick();
assert.equal(calls,2);assert.equal(counter.textContent,"2");assert.ok(get("À traiter (2)"));assert.ok(get("Consigne I"));
get("Consigne I").onclick();
const followInput=descend(panel,x=>x.tagName==="textarea")[0];
assert.ok(followInput);assert.ok(get("À classer"));assert.ok(get("À relancer"));
get("À relancer").onclick();assert.equal(followInput.value,"À relancer");
get("Préparer la consigne").onclick();assert.equal(calls,2);assert.ok(get("Consigne à confirmer : À relancer"));
await get("Confirmer la transmission").onclick();assert.equal(calls,3);assert.equal(requests[2].message,"MAIL-ACTION "+id+" : À relancer");assert.notEqual(requests[2].requestId,requests[1].requestId);assert.ok(get("Consigne transmise. Le mail reste dans son dossier iCloud"));
assert.ok(get("À traiter (2)"));assert.equal(counter.textContent,"2");
get("En attente (1)").onclick();get("Dossier témoin").onclick();assert.ok(!get("Donner une consigne"));assert.ok(!get("Analyse Axicron"));
assert.equal(calls,3);
cockpit.onclick();await settle();assert.ok(get("Consigne I"));assert.equal(counter.textContent,"2");assert.ok(get("En attente (1)"));
console.log("Mails à traiter/Suivi : états, confirmation, refus, compteur, relecture et provenance vérifiés.");
