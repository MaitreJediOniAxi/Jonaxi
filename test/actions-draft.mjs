import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {draftFixtureAction} from '../action-drafts.js';
const origin='https://jonaxi-test.damiendethoor.workers.dev',token='__Host-jonaxi='+'a'.repeat(64);
const env={JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind:()=>({first:async()=>({ok:true})})}}}};
let calls=[];
globalThis.fetch=async()=>{calls.push('unexpected');throw Error('Network forbidden in simulation')};
function call(path,{post,auth=true,from=origin,settings=env}={}){
  return worker.fetch(new Request(origin+path,{method:post?'POST':'GET',headers:{...(auth?{Cookie:token}:{}),Origin:from,'Content-Type':'application/json'},...(post?{body:JSON.stringify(post)}:{})}),settings);
}
const preview='/api/action-drafts?id=simulation-draft';
assert.equal((await call(preview,{auth:false})).status,401);
assert.equal((await call('/api/action-drafts?id=12345678-1234-1234-1234-123456789abc')).status,403);
const r=await call(preview);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');
const data=await r.json();assert.equal(data.simulation,true);assert.match(data.draft.revision,/^[0-9a-f]{64}$/);assert.match(data.draft.to[0],/@example\.test$/);
const approve={id:'simulation-draft',expected:draftFixtureAction,status:'Approuvé',draftRevision:data.draft.revision};
const decide=(post,extra)=>call('/api/modules/actions',{post,...extra});
assert.equal((await decide(approve,{from:'https://example.test'})).status,403);
assert.equal((await decide({...approve,draftRevision:''})).status,409);
assert.equal((await decide({...approve,status:'À revoir',proposal:''})).status,400);
for(const [status,proposal] of [['Approuvé',''],['Refusé',''],['À revoir','Reformuler']]){
  const v=await decide({...approve,status,proposal});assert.equal(v.status,200);assert.deepEqual(await v.json(),{ok:true,simulation:true,sent:false});
}
assert.equal(calls.length,0);
const actId='12345678-1234-1234-1234-123456789abc',draftId='12345678-1234-1234-1234-123456789abd';
const actPage='433c3da5-045b-8141-9889-cc9b4aa87084',mailPage='433c3da5-045b-8104-99a5-cec249b32ddd';
const real={...env,JONAXI_TEST_MODE:'false'};
let row='ACT-DRAFT-TEST | Axicron | Relire | À valider | Brouillon privé : '+draftId,body='Texte de référence.',parent=mailPage;
globalThis.fetch=async(url,init)=>{
  const u=new URL(url);
  assert.equal(u.hostname,'api.notion.com');assert.equal(init.headers.Authorization,'Bearer fixture');
  const id=u.pathname.split('/').at(-1);assert.ok([actId,draftId].includes(id));calls.push(init.method||'GET');
  if(init.method==='PATCH'){
    assert.equal(id,actId);row=JSON.parse(init.body).paragraph.rich_text[0].text.content;
    assert.ok(row.includes('Révision de brouillon relue : '));
    return Response.json({ok:true});
  }
  const text=id===actId?row:'MAIL-DRAFT-V1 | '+JSON.stringify({actionKey:'ACT-DRAFT-TEST',from:'f@example.test',to:['t@example.test'],subject:'Objet test',body});
  return Response.json({parent:{page_id:id===actId?actPage:parent},type:'paragraph',paragraph:{rich_text:[{plain_text:text}]}});
};
let realUrl='/api/action-drafts?id='+actId;
parent=actPage;assert.equal((await call(realUrl,{settings:real})).status,404);parent=mailPage;
const proof=await (await call(realUrl,{settings:real})).json();
assert.equal(proof.draft.body,'Texte de référence.');
const req={id:actId,expected:row,status:'Approuvé',draftRevision:proof.draft.revision};
body='Modification après lecture.';
assert.equal((await decide(req,{settings:real})).status,409);
assert.equal(calls.filter(x=>x==='PATCH').length,0);
body='Texte de référence.';
assert.equal((await decide(req,{settings:real})).status,200);
assert.equal(calls.filter(x=>x==='PATCH').length,1);
assert.equal((await decide(req,{settings:real})).status,409);
const html=await (await call('/cockpit?fresh=1')).text();
for(const [,body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(body);
const dashboard=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function actionExecutor'));
const first=dashboard.indexOf('function actionExecutor'),last=dashboard.indexOf('function actionWho',first);
const executor=vm.runInNewContext(dashboard.slice(first,last)+';actionExecutor');
const parts=['ACT-EXEMPLE','Axicron','Sujet','À valider'];
assert.equal(executor(parts).name,'À attribuer');
assert.equal(executor([...parts,'Exécutant : Damien']).group,'damien');
assert.equal(executor([...parts,'Exécutant : Oni']).name,'Onicron');
assert.equal(executor([...parts,'Exécutant : Agent : Nova']).group,'other');
assert.equal(executor([...parts,'Exécutant : Axi','Exécutant : Oni']).group,'unassigned');
assert.ok(dashboard.includes('Décision attendue : Damien'));
assert.ok(dashboard.includes('Filtrer par responsable'));

for(const label of ['Relire le brouillon fictif','Envoyer et classer','Demander une modification','Aucun mail envoyé.'])assert.ok(html.includes(label));
console.log('Actions brouillon : lecture protégée, simulation sans écriture ni envoi, révision exacte et décision séparée validées.');
