import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {routeMobileFixture} from "./mobile-fixture.mjs";
import worker from "./worker.mjs";
const origin="https://jonaxi-council-p0-test.damiendethoor.workers.dev";
const path="/api/p0/mobile-thread";
const token="a".repeat(64), sampleRoom="f".repeat(24);
let now=Date.now(), writes=[],rooms=[];
const e={P0_MOBILE_FIXTURE:"yes",AXI_P0_SYNTHETIC_TEST:"yes",
 P0_MOBILE_FIXTURE_HASH:createHash("sha256").update(token).digest("hex"),
 P0_MOBILE_FIXTURE_ID:sampleRoom,P0_MOBILE_FIXTURE_UNTIL:String(now+15000),
 P0_TEST_LEDGER:{idFromName(name){rooms.push(name);return name},get(){return{async fetch(url,init){
  if(new URL(url).pathname==="/append"){writes.push(JSON.parse(init.body));return Response.json({state:"fixture"}, {status:201});}
  return Response.json({events:[]});
 }}}}};
const authCookie="__Host-jonaxi-p0-mobile="+token;
const req=(opts={})=>new Request((opts.origin??origin)+(opts.path??path)+"?step=1",{method:opts.method??"POST",
 headers:{Origin:opts.sendOrigin??origin,...(opts.cookie!==null?{Cookie:opts.cookie??authCookie}:{}),...opts.headers},
 body:opts.body});
const run=(opts={},env=e)=>routeMobileFixture(req(opts),env,()=>now);
assert.equal(await run({path:"/health/version"}),null);
assert.equal((await run({origin:"https://jonaxi-test.damiendethoor.workers.dev"})).status,404);
assert.equal((await run({}, {...e,P0_MOBILE_FIXTURE:"no"})).status,404);
assert.equal((await run({}, {...e,P0_MOBILE_FIXTURE_HASH:undefined})).status,503);
assert.equal((await run({cookie:null})).status,403);
assert.equal((await run({cookie:"__Host-jonaxi="+token})).status,403);
assert.equal((await run({cookie:authCookie+"; "+authCookie})).status,403);
assert.equal((await run({headers:{Authorization:"Bearer unrelated"}})).status,403);
assert.equal((await run({sendOrigin:"https://example.invalid"})).status,403);
assert.equal((await run({body:"texte utilisateur"})).status,400);
assert.deepEqual(writes,[]);
assert.equal((await run()).status,201);
assert.deepEqual(rooms,["mobile-fixture-"+sampleRoom]);
assert.deepEqual(writes,[{actor:"master",clientId:"mobile-1",body:"Message fictif de recette 1"}]);
const stream=await run({method:"GET"});
assert.equal(stream.status,200);
const reader=stream.body.getReader();
assert.match(new TextDecoder().decode((await reader.read()).value),/^: connected/);
now+=20000;
assert.equal((await run()).status,403);
assert.equal(new TextDecoder().decode((await reader.read()).value),"retry: 400\n\n");
assert.equal((await reader.read()).done,true);
assert.equal(writes.length,1);
const offEnv={...e,P0_MOBILE_FIXTURE:undefined};
assert.equal((await worker.fetch(req(),offEnv)).status,404);
assert.equal((await worker.fetch(req({path:"/health/version",method:"GET"}),offEnv)).status,200);
assert.equal((await worker.fetch(req({path:"/api/p0/council",method:"GET"}),offEnv)).status,503);
console.log("Mobile TEST isolé : cookie distinct, aucun texte libre, chambre fictive et expiration du flux vérifiés.");
