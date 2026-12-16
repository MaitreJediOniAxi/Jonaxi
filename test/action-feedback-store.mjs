import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
import {actionFeedbackRoute,feedbackEnabled,actionFeedbackTestState} from '../action-feedback-store.js';
const page='433c3da5-045b-8141-9889-cc9b4aa87084';
const id='22222222-0123-4567-89ab-bbbbbbbbbbbb',up='33333333-0123-4567-89ab-bbbbbbbbbbbb',child='44444444-0123-4567-89ab-bbbbbbbbbbbb';
const origin='https://lab.invalid';
const expected='ACT-FEEDBACK-FIXTURE | Axicron | Demande fictive | À valider | Détail synthétique | Exécutant : Damien';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=','base64');
const schema=await readFile(new URL('../action-feedback-schema.sql',import.meta.url),'utf8');
const testOrigin='https://jonaxi-test.damiendethoor.workers.dev';
const testPage='aaaaaaaa-2222-4444-8888-cccccccccccc';
const testExpected=expected.replace('ACT-FEEDBACK-FIXTURE','ACT-CAPTURE-RETOUR-RECETTE');
const hash=Buffer.from(await crypto.subtle.digest('SHA-256',PNG)).toString('hex');
function fixture(mode='ok',test=false){
 const sql=new DatabaseSync(':memory:');sql.exec(schema);
 const db={prepare(q){return {bind(...v){return {async run(){return {meta:sql.prepare(q).run(...v)};}}}}}};
 const env={ACTION_FEEDBACK_PRIVATE_PAGE:page,JONAXI_TEST_MODE:'false',ACTION_FEEDBACK_DB:db,NOTION_TOKEN:'fixture'};
 if(test)Object.assign(env,{JONAXI_TEST_MODE:'true',ACTION_FEEDBACK_TEST_ENABLED:'true',ACTION_FEEDBACK_TEST_PAGE:testPage,ACTION_FEEDBACK_TEST_BLOCK:id,ACTION_FEEDBACK_TEST_SHA256:hash,ACTION_FEEDBACK_TEST_DB:db,ACTION_FEEDBACK_DB:undefined,ACTION_FEEDBACK_TEST_TOKEN:'fixture',NOTION_TOKEN:'other-fixture'});
 const host=test?testOrigin:origin, expectedRow=test?testExpected:expected, fileParent=test?testPage:page;
 let value=expectedRow,caption='',attach=0,uploaded=0,patches=0;
 const trace=[];
 const rt=text=>[{type:'text',plain_text:text}];
 const row=()=>({id,type:'paragraph',parent:{page_id:mode==='other'?'wrong':fileParent},paragraph:{rich_text:rt(value)}});
 const file=()=>({id:child,type:'file',parent:{block_id:mode==='wrong-child'?'wrong':id},file:{type:'file',caption:rt(caption)}});
 const json=(x,s=200)=>Response.json(x,{status:s});
 const upstream=async(url,o)=>{
  const u=new URL(url);assert.equal(u.origin,'https://api.notion.com');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer fixture');
  const p=u.pathname.replace('/v1','');trace.push(o.method+' '+p);
  if(p==='/blocks/'+id&&o.method==='GET'){
   if(mode==='stale'&&uploaded)value='autre version';
   return json(row());
  }
  if(p==='/file_uploads'){
   assert.deepEqual(JSON.parse(o.body),{mode:'single_part',filename:'piece-retour.png',content_type:'image/png'});return json({id:up,status:'pending'});
  }
  if(p==='/file_uploads/'+up+'/send'){
   uploaded++;
   const f=o.body.get('file');assert.equal(f.name,'piece-retour.png');assert.deepEqual(Buffer.from(await f.arrayBuffer()),PNG);
   return json({id:up,status:'uploaded',content_type:'image/png',filename:f.name,content_length:mode==='bad-size'?f.size+1:f.size});
  }
  if(p==='/blocks/'+id+'/children'){
   attach++;const [f]=JSON.parse(o.body).children;assert.deepEqual(f.file.file_upload,{id:up});caption=f.file.caption[0].text.content;
   if(mode==='uncertain')throw new Error('test network');
   return json({results:[file()]});
  }
  if(p==='/blocks/'+child)return json(file());
  if(p==='/blocks/'+id&&o.method==='PATCH'){
   patches++;value=JSON.parse(o.body).paragraph.rich_text.map(v=>v.text.content).join('');return json(row());
  }
  assert.fail('Unexpected upstream '+p);
 };
 const send=async({auth=true,source=host,valid=true,fileCount=1,change={},overrides={},requestOrigin=host,fileBytes=PNG}={})=>{
  const form=new FormData();for(const [k,v] of Object.entries({id,expected:expectedRow,proposal:'Retour fictif sur la capture',...change}))form.append(k,v);
  for(let i=0;i<fileCount;i++)form.append('file',new Blob([valid?fileBytes:'texte imposteur'],{type:'image/png'}),'portrait.png');
  const req=new Request(requestOrigin+(test?'/api/test/action-feedback':'/api/action-feedback'),{method:'POST',headers:{Origin:source},body:form});
  return actionFeedbackRoute(req,{...env,...overrides},(body,status)=>({body,status}),{authenticated:auth,upstream});
 };
 const read=async(authenticated=true)=>actionFeedbackTestState(new Request(host+'/api/test/action-feedback'),env,(body,status)=>({body,status}),{authenticated,upstream});
 return {send,read,trace,stats:()=>({patches,attach,uploaded}),sql};
}
let f=fixture();
assert.equal((await f.send({auth:false})).status,401);
assert.equal((await f.send({source:'https://else.invalid'})).status,403);
assert.equal((await f.send({overrides:{JONAXI_TEST_MODE:'true'}})).status,404);
assert.equal((await f.send({overrides:{ACTION_FEEDBACK_PRIVATE_PAGE:'different'}})).status,404);
assert.equal((await f.send({valid:false})).status,415);
assert.equal((await f.send({fileCount:2})).status,400);
assert.deepEqual(f.trace,[]);
const result=await f.send();
assert.equal(result.status,200);assert.equal(result.body.sent,false);assert.match(result.body.attachmentUrl,new RegExp('#'+child.replaceAll('-','')+'$'));
assert.match(result.body.actionText,/À revoir.+Retour fictif sur la capture.+Pièce de retour :/);
assert.deepEqual(f.stats(),{patches:1,attach:1,uploaded:1});
assert.equal((await f.send()).status,409);
assert.deepEqual(f.stats(),{patches:1,attach:1,uploaded:1});
for(const [kind,status,uploads,attachments] of [['other',409,0,0],['bad-size',502,1,0],['stale',409,1,0],['wrong-child',502,1,1],['uncertain',502,1,1]]){
 f=fixture(kind);assert.equal((await f.send()).status,status,kind);assert.deepEqual(f.stats(),{patches:0,attach:attachments,uploaded:uploads});
 if(kind==='uncertain'){assert.equal((await f.send()).status,409);assert.equal(f.stats().attach,1);}
}
f=fixture();const simultaneous=await Promise.all([f.send(),f.send()]);assert.deepEqual(simultaneous.map(x=>x.status).sort(),[200,409]);assert.deepEqual(f.stats(),{patches:1,attach:1,uploaded:1});
assert.equal(feedbackEnabled({}),false);
console.log('Retours Actions : octets PNG relus, parent exact, verrou SQLite, doublon/course/rejeu refusés, pas de changement de statut sur échec, aucune couche mail.');

let t=fixture('ok',true);
assert.equal((await t.send({auth:false})).status,401);
assert.equal((await t.send({requestOrigin:'https://jonaxi-api.damiendethoor.workers.dev'})).status,404);
assert.equal((await t.send({overrides:{ACTION_FEEDBACK_TEST_ENABLED:'false'}})).status,404);
assert.equal((await t.send({overrides:{ACTION_FEEDBACK_TEST_PAGE:page}})).status,404);
assert.equal((await t.send({overrides:{NOTION_TOKEN:'fixture'}})).status,404);
assert.equal((await t.send({change:{expected},fileBytes:PNG})).status,403);
assert.equal((await t.send({change:{proposal:'Autre texte'}})).status,403);
assert.equal((await t.send({fileBytes:Buffer.concat([PNG,Buffer.from([1])])})).status,403);
assert.deepEqual(t.trace,[]);
const ok=await t.send();
assert.equal(ok.status,200);
assert.equal(ok.body.sent,false);
assert.ok(ok.body.attachmentUrl.includes(testPage.replaceAll('-','')));
assert.equal((await t.send()).status,409);
assert.deepEqual(t.stats(),{patches:1,attach:1,uploaded:1});
console.log('Route privée TEST : 10 vérifications, une capture fictive, refus hors périmètre, pas de rejeu.');

let review=fixture('ok',true);
assert.equal((await review.read(false)).status,401);
assert.equal((await review.read()).body.state,'ready');
assert.equal((await review.send()).status,200);
const seen=await review.read();
assert.equal(seen.body.state,'recorded');
assert.equal(seen.body.sent,false);
assert.ok(seen.body.attachmentUrl.includes(testPage.replaceAll('-','')));
assert.deepEqual(review.stats(),{patches:1,attach:1,uploaded:1});
