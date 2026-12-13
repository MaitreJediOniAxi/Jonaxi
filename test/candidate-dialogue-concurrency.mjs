import assert from "node:assert/strict";
const {projectsRoute:a}=await import("../projects.js?worker=a");
const {projectsRoute:b}=await import("../projects.js?worker=b");
const clock=new Map();
const db={prepare(sql){let v=[];return {bind(...x){v=x;return this;},
 async run(){
  if(sql.includes("created_at<?")&&clock.get(v[0])<v[1])clock.delete(v[0]);
  if(sql.includes("created_at=?")&&clock.get(v[0])===v[1])clock.delete(v[0]);
  return {};
 },
 async first(){if(clock.has(v[0]))return null;clock.set(v[0],v[1]);return {root:v[0]};}
}}};
let page=[],patches=0,becomePatch,openPatch;
const pendingPatch=new Promise(r=>becomePatch=r),gate=new Promise(r=>openPatch=r);
globalThis.fetch=async (url,options={})=>{
 assert.match(String(url),/^https:\/\/api.notion.com\/v1\/blocks\//);
 if(options.method==="PATCH"){
  patches++;becomePatch();await gate;
  const rows=JSON.parse(options.body).children;page.push(...rows);return Response.json({results:rows});
 }
 return Response.json({results:page,has_more:false});
};
const origin="https://test.example",env={AUTH_DB:db,JONAXI_TEST_MODE:"true",NOTION_TOKEN:"mock"};
const message="« 1. Surveille la Road Glide », puis « 2. Planifie un rendez-vous vendredi »";
const send=(fn,mode)=>fn(new Request(origin+"/api/modules/projets?view="+mode,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({message,confirmSplit:true})}),env,(x,status=200)=>Response.json(x,{status}));
const preview=(message,test=true)=>a(new Request(origin+"/api/modules/projets?view=dialogue-route",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({message,previewSubjects:true})}),{...env,JONAXI_TEST_MODE:String(test)},(x,status=200)=>Response.json(x,{status}));
for(const delimiter of ["\n","\n  ","\u2028"," "]){
 const r=await preview("1. Surveille la Road Glide"+delimiter+"2. Planifie un rendez-vous vendredi");
 assert.equal(r.status,200);const x=await r.json();assert.equal(x.saved,false);
 assert.equal(x.subjects.mode,"split-proposed");
 assert.deepEqual(x.subjects.proposed.map(i=>i.destination.module),["veilles","agenda"]);
}
for(const input of ["Veille et agenda","1. Surveille la Road Glide 3. Planifie un rendez-vous vendredi","1. Surveille la Road Glide\n2. Surveille une Street Glide"]){
 const r=await preview(input);assert.equal(r.status,200);assert.notEqual((await r.json()).subjects.mode,"split-proposed");
}

const quoted="« 1. Surveille la Road Glide », puis « 2. Planifie un rendez-vous vendredi »";
for(const input of [quoted,"«\u202f1. Surveille la Road Glide\u202f» ; «\u00a02. Planifie un rendez-vous vendredi\u00a0»","« 1. Surveille la Road Glide » puis « 2. Planifie un rendez-vous vendredi »"]){
 const r=await preview(input);
 assert.equal(r.status,200);const x=await r.json();assert.equal(x.saved,false);
 assert.equal(x.subjects.mode,"split-proposed");
 assert.deepEqual(x.subjects.proposed.map(i=>[i.text,i.destination.module]),[["Surveille la Road Glide","veilles"],["Planifie un rendez-vous vendredi","agenda"]]);
}
for(const input of ["Conserve le texte : "+quoted,quoted+" pour me donner un exemple",quoted.replace("2.","3."),quoted.replace("rendez-vous vendredi »","rendez-vous vendredi"),"« 1. Surveille la Road Glide », puis « 2. Surveille la Street Glide »"]){
 const r=await preview(input);assert.equal(r.status,200);assert.notEqual((await r.json()).subjects.mode,"split-proposed");
}
console.log("Aperçu : exemple exact de l’iPhone, espaces typographiques et séparateurs ; cinq cas ambigus non séparés.");
const livePreview=await preview(message,false);assert.equal(livePreview.status,200);assert.equal((await livePreview.json()).subjects.mode,"split-proposed");
const callSplit=(test,confirm,withDb=true)=>a(new Request(origin+"/api/modules/projets?view=dialogue-split",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({message:quoted,confirmSplit:confirm})}),{...env,AUTH_DB:withDb?db:undefined,JONAXI_TEST_MODE:String(test)},(x,status=200)=>Response.json(x,{status}));
assert.equal((await callSplit(false,false)).status,400);
assert.equal((await callSplit(true,false)).status,400);
assert.equal((await callSplit(true,true,false)).status,503);
assert.equal(patches,0);assert.equal(page.length,0);
console.log("Aperçu : 4 variantes Veilles + Agenda, 3 cas non séparés, consentement demandé et aucune écriture lors de l’aperçu.");
const first=send(a,"dialogue-split");await pendingPatch;
const other=await send(b,"dialogue");
assert.equal(other.status,409);
assert.equal(patches,1);
openPatch();assert.equal((await first).status,201);
assert.equal(page.length,2);
assert.equal((await send(b,"dialogue")).status,409);
assert.equal((await send(b,"dialogue-split")).status,200);
assert.equal(patches,1);assert.equal(clock.size,0);
console.log("Dialogue : deux instances indépendantes, une seule écriture ; collision dépôt+séparation refusée et reprise idempotente.");
