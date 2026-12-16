const assert = require('node:assert/strict');
const {mkdtemp, rm} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {resolve, join} = require('node:path');
const {Miniflare} = require('miniflare');

const fixture = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ8M4BAAFOANCnzLmZAAAAAElFTkSuQmCC', 'base64'));
const storeURL = 'https://council-media-test.internal';
const room = 'synthetic-pr49-media-v1', id = '1'.repeat(32);
let checks = 0;
const eq = (a,b) => {assert.deepEqual(a,b); checks++;};

async function run(){
 const path = await mkdtemp(join(tmpdir(),'jonaxi-media-recipe-'));
 const options = {modules:true, scriptPath:resolve(process.env.JONAXI_STORE_BUNDLE||'.local-build/store/council-media-test-store.js'),
  compatibilityDate:'2026-12-01', durableObjectsPersist:path,
  durableObjects:{P0_COUNCIL_MEDIA_STORE:{className:'CouncilMediaTest',useSQLite:true}},
  bindings:{JONAXI_TEST_MODE:'true',P0_COUNCIL_MEDIA_FIXTURE:'true'}};
 let runtime;
 try{
  runtime=new Miniflare(options);
  const ns=await runtime.getDurableObjectNamespace('P0_COUNCIL_MEDIA_STORE');
  let ledger=ns.get(ns.idFromName(room));
  const send=async(turn=id, bytes=fixture)=>{
   const form=new FormData();
   form.append('id',turn); form.append('text',''); form.append('file',new Blob([bytes],{type:'image/png'}),'fixture.png');
   const request=new Request(storeURL+'/turn',{method:'POST',body:form});
   return ledger.fetch(storeURL+'/turn',{method:'POST',headers:{'Content-Type':request.headers.get('Content-Type')},body:await request.arrayBuffer()});
  };
  eq((await runtime.dispatchFetch(storeURL+'/history?after=0')).status,404);
  eq((await ns.get(ns.idFromName('other-fictional-room')).fetch(storeURL+'/history?after=0')).status,404);
  eq((await ledger.fetch(storeURL+'/history?after=0')).status,200);
  const modified=Uint8Array.from(fixture); modified[30]^=1;
  eq((await send(id,modified)).status,422);
  eq((await send()).status,202);
  eq((await send()).status,200);
  eq((await send('2'.repeat(32))).status,409);
  await runtime.dispose();
  runtime=new Miniflare(options);
  const resumed=await runtime.getDurableObjectNamespace('P0_COUNCIL_MEDIA_STORE');
  ledger=resumed.get(resumed.idFromName(room));
  const reply=await ledger.fetch(storeURL+'/history?after=0');
  eq(reply.status,200);
  const data=await reply.json();
  eq(data.items.length,1); eq(data.items[0].turn,id);
  eq(data.items[0].attachment.name,'recette-conseil.png');
  eq((await ledger.fetch(storeURL+'/history?after=1').then(x=>x.json())).items.length,0);
  const attachment=await ledger.fetch(storeURL+'/attachment?attachment='+id);
  eq(attachment.status,200);
  eq(attachment.headers.get('Cache-Control'),'private, no-store');
  eq(new Uint8Array(await attachment.arrayBuffer()),fixture);
  console.log(checks+' checks: compiled private Worker, native SQLite, unchanged fixture after restart, replay without duplicate.');
 }finally{try{await runtime?.dispose();}finally{await rm(path,{recursive:true,force:true});}}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
