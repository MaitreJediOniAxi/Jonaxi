import assert from 'node:assert/strict';
import worker from '../worker.js';
import {planExactReceivedAttachment as plan} from '../mail-attachment-insert-plan.js';
const pageId='433c3da5-045b-8104-99a5-cec249b32ddd';
const src={messageId:'synthetic-mail-a',attachmentId:'synthetic-part-a',name:'Example.pdf',mime:'application/pdf',bytes:800,inline:false};
const fileId='17a65f4b-efc7-49bf-8585-01d5713ba155';
const otherId='27a65f4b-efc7-49bf-8585-01d5713ba155';
const anchorId='37a65f4b-efc7-49bf-8585-01d5713ba155';
const legacyId='47a65f4b-efc7-49bf-8585-01d5713ba155';
const mockInsertId='57a65f4b-efc7-49bf-8585-01d5713ba155';
const text=(id,line)=>({id,type:'paragraph',paragraph:{rich_text:[{plain_text:line}]}});
const file=id=>({id,parent:{page_id:pageId},type:'pdf',pdf:{type:'file'}});
const witness={...src,blockId:fileId,status:'uploaded',verified:true};
const original=[text(legacyId,'MAIL-ATTACHMENT | synthetic-mail-b | Example.pdf'),file(otherId),text(anchorId,'Section'),file(fileId)];
const snap=blocks=>({complete:true,pageId,blocks});
const start=plan(src,witness,snap(original));
assert.equal(start.state,'ready');
assert.equal(start.afterBlockId,anchorId);
assert.equal(start.beforeBlockId,fileId);
assert.equal(plan(src,witness,snap([...original,text(mockInsertId,start.marker)])).state,'existing-conflict');
// Simulate insertion at the planned position, with a different lease blocked
// before bringing the result back through the same reader deployed by JONAXI.
function fixtureInsert(rows){
  const at=rows.findIndex(b=>b.id===start.beforeBlockId);
  if(at<0||rows[at-1]?.id!==start.afterBlockId||plan(src,witness,snap(rows)).state!=='ready')
    return null;
  return [...rows.slice(0,at),text(mockInsertId,start.marker),...rows.slice(at)];
}
assert.equal(fixtureInsert([...original.slice(0,3),text(mockInsertId,'Updated'),original[3]]),null);
const placed=fixtureInsert(original);
assert.ok(placed);
assert.equal(fixtureInsert(placed),null);
assert.equal(plan(src,witness,snap(placed)).state,'already-linked');
const authDB={prepare(){return {bind(){return {first:async()=>({ok:true})}}}}};
const read=(auth,stage)=>worker.fetch(new Request('https://fixture.invalid/api/modules/messagerie',{headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),{AUTH_DB:authDB,NOTION_TOKEN:'mock',JONAXI_TEST_MODE:String(stage)});
let requests=0;
globalThis.fetch=async (u,o={})=>{
  const at=new URL(u);
  assert.equal(at.hostname,'api.notion.com'); assert.equal(o.method??'GET','GET');
  assert.equal(at.pathname,'/v1/blocks/'+pageId+'/children');
  requests++;
  return at.searchParams.has('start_cursor')?Response.json({results:placed.slice(-1),has_more:false}):
    Response.json({results:placed.slice(0,-1),has_more:true,next_cursor:'continuation'});
};
assert.equal((await read(false,true)).status,401); assert.equal(requests,0);
for(const stage of [true,false]){
  const r=await read(true,stage);assert.equal(r.status,200);
  const x=await r.json();assert.equal(x.partial,false);
  assert.deepEqual(x.items.filter(i=>i.type==='attachment').map(i=>[i.text,i.blockId]),[
    ['MAIL-FILE | synthetic-mail-b | Example.pdf', otherId],
    ['MAIL-FILE | synthetic-mail-a | Example.pdf', fileId]
  ]);
}
assert.equal(requests,4);
console.log('Insertion simulée → lecteur JONAXI : deux PDF homonymes sur leurs bons mails, pagination, réessai sans doublon et aucun accès hors session.');
