import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import {confirmedMailReceipts,splitMailFollowup} from "../mail-followup.js";
const id="known-mail-id-synthetic-123456", wait="waiting-mail-id-synthetic-12345", last="last-mail-id-synthetic-1234567";
const ref="80ce22e2-0011-4333-8444-455555555555", stamp="2026-12-13T15:00:00.001Z";
const row=(key,status,title)=>({text:["MAIL-ACTION",key,status,title,"Analyse","Proposition","Source"].join(" | ")});
const data=[row(id,"À valider","Consigne I"),row(wait,"En attente","Dossier témoin"),row(last,"À traiter","Décision II"),row("closed","Clos","Archive")];
const council={type:"paragraph",text:"Maître Jedi → Axicron | "+stamp+" | À traiter | MAIL-ACTION "+id+" : exemple fictif [ref:"+ref+"]"};
const database=(record)=>({prepare(sql){assert.equal(sql,"SELECT created_at FROM council_instruction_locks WHERE id = ?");return {bind(key){assert.equal(key,ref);return key}}}, async batch(rows){assert.equal(rows.length,1);return [{success:true,results:record?[record]:[]}]}});
assert.deepEqual((await confirmedMailReceipts([council],database({created_at:Date.parse(stamp)-1}))).ids,[id]);
assert.deepEqual((await confirmedMailReceipts([council],database(null))).ids,[]);
assert.deepEqual((await confirmedMailReceipts([council],database({created_at:Date.parse(stamp)+1}))).ids,[]);
assert.deepEqual((await confirmedMailReceipts([council,council],{})).ids,[]);
assert.deepEqual((await confirmedMailReceipts([{...council,text:council.text.replace("Maître Jedi","Autre")}],{})).ids,[]);
assert.deepEqual(splitMailFollowup(data,[id]).attention.map(x=>x[3]),["Décision II"]);
assert.deepEqual(splitMailFollowup(data,[id]).followup.map(x=>x[2]),["Consigne transmise","En attente"]);
const src=fs.readFileSync(new URL("../worker.js",import.meta.url),"utf8");
const extract=(start,finish)=>JSON.parse('"'+src.slice(src.indexOf(start),src.indexOf(finish,src.indexOf(start)))+'"');
const code=extract("document.getElementById('mailToday').onclick","document.getElementById('nextToday').onclick");
const daily=extract("function splitMailFollowup(","async function loadVeilles()");
assert.equal(daily.slice(0,daily.indexOf("async function loadMailQueues(){")).trim(),splitMailFollowup.toString(),"copie navigateur et module identiques");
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
let succeed=false,saved=false,calls=0;
const cx={document:{createElement:t=>new E(t),getElementById:()=>cockpit,querySelector:()=>counter},openModule:()=>panel.replaceChildren(new E("p")),d:panel,crypto:{randomUUID:()=>ref},splitMailFollowup,fetch:async(url,opt)=>{
 assert.ok(["/api/modules/messagerie","/api/council?view=mail-receipts","/api/council"].includes(url));
 if(url==="/api/council"){assert.equal(opt.method,"POST");calls++;if(succeed)saved=true;return {ok:succeed,json:async()=>succeed?{ok:true}:{error:"Refus de test"}};}
 return {ok:true,json:async()=>url.includes("messagerie")?{items:data}:{ids:saved?[id]:[]}};
}};
vm.runInNewContext(daily+code,cx);
const settle=()=>new Promise(r=>setImmediate(r));
const descend=(el,t)=>[el,...el.children.flatMap(x=>descend(x,t))].filter(x=>t(x));
const get=t=>descend(panel,x=>x.textContent.includes(t))[0];
cockpit.onclick();await settle();
assert.ok(get("À traiter (2)"));assert.ok(get("Suivi (1)"));assert.ok(!get("Dossier témoin"));
get("Consigne I").onclick();
const input=descend(panel,x=>x.tagName==="textarea")[0];input.value="Essai fictif";
get("Préparer la consigne").onclick();
assert.equal(calls,0);assert.ok(get("Consigne à confirmer : Essai fictif"));assert.ok(!get(id));
await get("Confirmer la transmission").onclick();assert.ok(get("Refus de test"));assert.equal(counter.textContent,"2");
succeed=true;await get("Confirmer la transmission").onclick();
assert.equal(calls,2);assert.equal(counter.textContent,"1");assert.ok(get("À traiter (1)"));assert.ok(!get("Consigne I"));
get("Suivi (2)").onclick();assert.ok(get("Consigne I"));assert.ok(get("Dossier témoin"));
cockpit.onclick();await settle();assert.ok(!get("Consigne I"));assert.equal(counter.textContent,"1");assert.ok(get("Suivi (2)"));
console.log("Mails à traiter/Suivi : états, confirmation, refus, compteur, relecture et provenance vérifiés.");
