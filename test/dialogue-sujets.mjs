import assert from "node:assert/strict";
import { dialogueSubjectPreview, projectsRoute } from "../projects.js";
const msg = "1. Surveille la Road Glide CVO\r\n2. Planifie un rendez-vous vendredi";
const transverse = "Relier Dialogue et Actions dans JONAXI";
const uncertain = "- Vérifie le devis\n- Planifie un rendez-vous vendredi";
const sameModule = "- Surveille la Road Glide\n- Surveille la Street Glide";
const substeps = "JONAXI : préparer l’interface\n- Afficher les Projets\n- Afficher les Actions";
assert.equal(dialogueSubjectPreview(transverse,[]).mode,"single");
assert.equal(dialogueSubjectPreview("Relier Projets et Actions.",[]).mode,"single");
assert.equal(dialogueSubjectPreview(uncertain,[]).mode,"review");
assert.equal(dialogueSubjectPreview(sameModule,[]).mode,"review");
assert.equal(dialogueSubjectPreview(substeps,[]).mode,"review");
const plan=dialogueSubjectPreview(msg,[]);
assert.equal(plan.mode,"split-proposed");
assert.deepEqual(plan.proposed.map(p=>[p.text,p.destination.module]),[
  ["Surveille la Road Glide CVO","veilles"],["Planifie un rendez-vous vendredi","agenda"]
]);
let requests=0;
globalThis.fetch=async (url,options={})=>{
  requests++;
  assert.match(String(url),/^https:\/\/api\.notion\.com\/v1\/blocks\//);
  assert.notEqual(options.method,"PATCH","Un aperçu n’écrit pas");
  return Response.json({results:[],has_more:false});
};
const origin="https://test.example";
const req=(from=origin,previewSubjects=true)=>new Request(origin+"/api/modules/projets?view=dialogue-route",{
  method:"POST", headers:{Origin:from,"Content-Type":"application/json"}, body:JSON.stringify({message:msg,previewSubjects})
});
const reply=(body,status=200)=>Response.json(body,{status});
const test={NOTION_TOKEN:"mock",JONAXI_TEST_MODE:"true"};
const preview=await projectsRoute(req(),test,reply);
assert.equal(preview.status,200);
assert.deepEqual(await preview.json(),{destination:plan.destination,subjects:{mode:plan.mode,proposed:plan.proposed},saved:false});
const repeat=await projectsRoute(req(),test,reply);
assert.deepEqual((await repeat.json()).subjects,{mode:plan.mode,proposed:plan.proposed});
assert.equal((await projectsRoute(req("https://other.example"),test,reply)).status,403);
assert.equal(requests,2);
assert.equal((await (await projectsRoute(req(),{NOTION_TOKEN:"mock"},reply)).json()).subjects,undefined);
assert.equal((await (await projectsRoute(req(origin,false),test,reply)).json()).subjects,undefined);
console.log("Dialogue sujets : liste explicite, demande transverse, ambiguïté, reprise identique, aperçu sans écriture.");
