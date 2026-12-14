import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const moduleDir=fileURLToPath(new URL('.',import.meta.url));
const require=createRequire(join(process.env.P0_MINIFLARE_DIR||join(moduleDir,'p0-ci'),'package.json'));
const {Miniflare}=require('miniflare');
const dir=mkdtempSync(join(tmpdir(),'jonaxi-p0-runtime-'));
let mf, address;
const clients=['synthetic-master','synthetic-peer'], route='/api/p0/council';
async function start(){
 mf=new Miniflare({host:'127.0.0.1',port:0,modules:true,modulesRoot:moduleDir,
  scriptPath:join(moduleDir,'council-runtime-fixture.mjs'),compatibilityDate:'2025-04-01',
  durableObjects:{P0_TEST_LEDGER:{className:'CouncilLedger',useSQLite:true}},
  durableObjectsPersist:join(dir,'do'),
  r2Buckets:['P0_TEST_PRIVATE_FILES'],r2Persist:join(dir,'r2'),bindings:{AXI_LOCAL_FIXTURE:'yes'}});
 address=(await mf.ready).origin;
}
const call=(actor,path,{method='GET',body,headers={}}={})=>fetch(address+path,{method,headers:{...(actor?{'x-axi-fixture':actor}:{}),...headers},body,signal:AbortSignal.timeout(7000)});
const send=(a,id,text,origin=address)=>call(a,route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({clientId:id,body:text})});
async function stream(a,cursor){const r=await call(a,route,{headers:cursor===undefined?{}:{'Last-Event-ID':String(cursor)}});assert.equal(r.status,200);return r.body.getReader();}
function parser(reader){
 let buffer='';const dec=new TextDecoder();
 return async function read(){
  while(true){
   const end=buffer.indexOf('\n\n');
   if(end>=0){const block=buffer.slice(0,end);buffer=buffer.slice(end+2);const data=block.split('\n').find(l=>l.startsWith('data: '));if(data)return JSON.parse(data.slice(6));continue;}
   const q=await reader.read();if(q.done)return null;buffer+=dec.decode(q.value,{stream:true});
  }
 };
}
let asserts=0;
const eq=(a,b)=>{assert.equal(a,b);asserts++;};
try{
 await start();
 eq((await call(null,route)).status,403);
 eq((await send(clients[0],'bad','synthetic','http://example.invalid')).status,403);
 eq((await call(null,'/private-binding-smoke')).status,403);
 eq((await call(clients[1],'/private-binding-smoke',{method:'PUT',headers:{Origin:address}})).status,403);
 eq((await call(clients[0],'/private-binding-smoke',{method:'PUT',headers:{Origin:address}})).status,201);
 const both=await Promise.all(clients.map(a=>stream(a)));
 const next=both.map(parser), intervals=[];
 for(let i=1;i<=30;i++){
  const t=performance.now(), writer=i%2;
  const r=await send(clients[writer],'test-'+i,'fixture '+i);eq(r.status,201);const {event}=await r.json();eq(event.seq,i);
  for(const entry of await Promise.all(next.map(get=>get()))){eq(entry.seq,i);eq(entry.actor,writer?'axi':'master');}
  intervals.push(performance.now()-t);
 }
 eq((await send(clients[0],'test-30','fixture 30')).status,200);
 eq((await send(clients[0],'test-30','different fixture')).status,409);
 await Promise.all(both.map(rd=>rd.cancel()));
 await mf.dispose();mf=null;await start();
 const rd=await stream(clients[0],28), again=parser(rd);
 eq((await again()).seq,29);eq((await again()).seq,30);
 eq((await send(clients[1],'test-31','after restart')).status,201);
 eq((await again()).seq,31);await rd.cancel();
 const b=await call(clients[1],'/private-binding-smoke');eq(b.status,200);
 assert.deepEqual([...new Uint8Array(await b.arrayBuffer())],[0,5,7,9]);asserts++;
 intervals.sort((a,b)=>a-b);
 console.log(JSON.stringify({assertions:asserts,events:31,httpLoopbackP95Ms:intervals[Math.ceil(intervals.length*.95)-1],mode:'Miniflare/workerd, loopback HTTP+SSE, simulated DO SQLite and R2, no Cloudflare account or live agents'}));
}finally{if(mf)await mf.dispose();rmSync(dir,{recursive:true,force:true});}
