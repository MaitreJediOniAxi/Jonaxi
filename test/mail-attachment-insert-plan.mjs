import assert from 'node:assert/strict';
import {planExactReceivedAttachment as plan} from '../mail-attachment-insert-plan.js';
const pageId='433c3da5-045b-8104-99a5-cec249b32ddd';
const fileId='35ce628a-0765-4efe-acfc-64a8a206dd18',other='66ce628a-0765-4efe-acfc-64a8a206dd18';
let seq=10;
const p=(s)=>({id:'3a913ddd-1111-4ddd-8ddd-'+String(seq++).padStart(12,'0'),type:'paragraph',paragraph:{rich_text:[{plain_text:s}]}});
const f=(id=fileId,where=pageId,kind='file')=>({id,parent:{page_id:where},type:'pdf',pdf:{type:kind,file:{url:'https://synthetic.example.test/no-export'}}});
const mail={messageId:'synthetic-message',attachmentId:'synthetic-attachment',name:'Facture.pdf',bytes:896,mime:'application/pdf',inline:false};
const proof={...mail,verified:true,status:'uploaded',blockId:fileId};
const snap=(...blocks)=>({pageId,complete:true,blocks});
const prior=p('Résumé'),file=f(), newer=f(other);
const canonical='MAIL-ATTACHMENT | synthetic-message | Facture.pdf | '+fileId;
const legacy='MAIL-ATTACHMENT | synthetic-message | Facture.pdf';
assert.deepEqual(plan(mail,proof,snap(prior,file)),{state:'ready',pageId,beforeBlockId:fileId,afterBlockId:prior.id,marker:canonical});
assert.equal(plan(mail,proof,snap(file)).afterBlockId,null);
assert.equal(plan(mail,proof,snap(prior,p(canonical),file)).state,'already-linked');
assert.equal(plan(mail,proof,snap(prior,p(legacy),p('file-upload://synthetic'),file)).state,'legacy-preserved');
for(const rows of [
 [p(legacy),newer,file],[p(canonical),newer,file],[p(canonical),p(canonical),file],
 [p('MAIL-ATTACHMENT | other-message | Facture.pdf | '+fileId),file],
 [p('MAIL-ATTACHMENT | other-message | Facture.pdf'),file],
 [p('file-upload://synthetic'),file],
 [p(legacy),newer,p(canonical),file]
])assert.equal(plan(mail,proof,snap(...rows)).state,'existing-conflict');
assert.equal(plan(mail,proof,snap(p('MAIL-ATTACHMENT | other-message | Facture.pdf'),newer,file)).state,'ready');
assert.equal(plan(mail,{...proof,attachmentId:'other'},snap(file)).state,'unverified');
assert.equal(plan(mail,proof,{...snap(file),complete:false}).state,'snapshot-incomplete');
assert.equal(plan(mail,proof,{...snap(file),pageId:'wrong'}).state,'snapshot-incomplete');
assert.equal(plan(mail,proof,snap(f(fileId,'different'))).state,'block-ambiguous');
assert.equal(plan(mail,proof,snap(f(fileId,pageId,'external'))).state,'block-ambiguous');
assert.equal(plan(mail,proof,snap(file,file)).state,'block-ambiguous');
assert.equal(plan(mail,proof,snap(newer)).state,'block-not-found');
assert.equal(plan(mail,proof,snap({type:'callout',id:'invalid'},file)).state,'no-safe-position');
assert.ok(!JSON.stringify(plan(mail,proof,snap(file))).includes('https://'));
console.log('21 assertions : rattachement exact, source et page privées, réessai, anciens liens conservés, cas ambigus bloqués, aucune écriture.');
