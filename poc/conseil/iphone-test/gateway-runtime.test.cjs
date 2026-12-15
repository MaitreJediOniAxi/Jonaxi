// Run locally with Miniflare 4.20260730.0. No user secrets, production endpoints, or Cloudflare writes.
const assert=require("node:assert/strict");
const {createHash}=require("node:crypto");
const {Miniflare}=require("miniflare");
const {resolve}=require("node:path");
const {writeFile,mkdtemp,cp,rm}=require("node:fs/promises");
const {tmpdir}=require("node:os");
const sha256=x=>createHash("sha256").update(x).digest("hex");
const testOrigin="https://jonaxi-test.damiendethoor.workers.dev";
const route="/api/p0/council";
const fresh="a".repeat(64), expired="b".repeat(64);
const cookie=token=>"__Host-jonaxi="+token;
(async()=>{
 const temp=await mkdtemp(resolve(tmpdir(),"council-gateway-"));
 let mf;
 try{
  const originDir=resolve(__dirname,"..");
  for(const name of ["council-test-entry.mjs","council-transport.mjs","identity.mjs","security.mjs","cloud-test","iphone-test/jonaxi-test-gateway.mjs"]){
   await cp(resolve(originDir,name),resolve(temp,name),{recursive:true});
  }
  await writeFile(resolve(temp,"gateway.mjs"),'import {routeCouncilTest} from "./iphone-test/jonaxi-test-gateway.mjs"; export default {async fetch(r,e){return (await routeCouncilTest(r,e)) ?? new Response(null,{status:404})}};');
  const app=(name,mode)=>({name,modules:true,modulesRoot:temp,scriptPath:resolve(temp,"gateway.mjs"),compatibilityDate:"2026-08-06",
   bindings:{JONAXI_TEST_MODE:mode,COUNCIL_TEST_GATEWAY:"isolated-only"},
   d1Databases:{AUTH_DB:"council-local-d1-fixture"},
   durableObjects:{P0_TEST_LEDGER:{className:"CouncilLedger",scriptName:"ledger-fixture",useSQLite:true}}
  });
  mf=new Miniflare({workers:[app("gateway-fixture","true"),app("gateway-off","false"),
   {name:"ledger-fixture",modules:true,modulesRoot:temp,scriptPath:resolve(temp,"cloud-test","worker.mjs"),compatibilityDate:"2026-08-06",
    durableObjects:{P0_TEST_LEDGER:{className:"CouncilLedger",useSQLite:true}},bindings:{AXI_P0_SYNTHETIC_TEST:"yes"}}]});
  const db=await mf.getD1Database("AUTH_DB","gateway-fixture");
  await db.prepare("CREATE TABLE auth_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)").run();
  const insert=db.prepare("INSERT INTO auth_sessions VALUES (?,?)");
  const now=Math.floor(Date.now()/1000);
  await insert.bind(sha256(fresh),now+900).run();
  await insert.bind(sha256(expired),now-1).run();
  const worker={fetch:(...args)=>mf.dispatchFetch(...args)};
  const off=await mf.getWorker("gateway-off");
  const get=(token,origin=testOrigin,extra={})=>worker.fetch(origin+route,{headers:{...(token?{Cookie:cookie(token)}:{}),...extra}});
  const post=({token=fresh,text="fixture de recette",origin=testOrigin}={})=>worker.fetch(testOrigin+route,{method:"POST",
   headers:{Cookie:cookie(token),Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({clientId:"fixture-1",body:text})});
  assert.equal((await off.fetch(testOrigin+route)).status,404);
  assert.equal((await get(fresh,"https://jonaxi-api.damiendethoor.workers.dev")).status,404);
  for(const token of [null,expired,"c".repeat(64)])assert.equal((await get(token)).status,403);
  assert.equal((await get(null,testOrigin,{Authorization:"Bearer "+"z".repeat(64)})).status,403);
  assert.equal((await post({origin:"https://example.invalid"})).status,403);
  const a=await post();assert.equal(a.status,201,await a.clone().text());const first=(await a.json()).event;assert.equal(first.seq,1);
  const b=await post();assert.equal(b.status,200);assert.equal((await b.json()).event.seq,1);
  assert.equal((await post({text:"fixture différente"})).status,409);
  const stream=await get(fresh);assert.equal(stream.status,200);
  assert.equal(stream.headers.get("content-type"),"text/event-stream");
  const reader=stream.body.getReader(), dec=new TextDecoder();
  let sse="";
  try{while(!sse.includes("fixture de recette")){const x=await reader.read();if(x.done)break;sse+=dec.decode(x.value,{stream:true});}}
  finally{await reader.cancel();}
  assert.equal(sse.match(/^id: 1$/gm)?.length,1);
  const open=(await get(fresh,testOrigin,{"Last-Event-ID":"1"})).body.getReader();
  try{
   assert.match(dec.decode((await open.read()).value),/^: connected/);
   await db.prepare("DELETE FROM auth_sessions WHERE token_hash=?").bind(sha256(fresh)).run();
   assert.equal((await get(fresh)).status,403);
   assert.equal((await post()).status,403);
   const revocation=await Promise.race([open.read(),new Promise(resolve=>setTimeout(()=>resolve({done:false}),2000))]);
   assert.equal(revocation.done,true,"revocation closes an already-open stream");
  }finally{await open.cancel();}

  console.log("Miniflare : deux Workers reliés, vraie D1 locale, vrai SQLite DO local, session fictive expirée/révoquée refusées et SSE sans doublon.");
 }finally{if(mf)await mf.dispose();await rm(temp,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
