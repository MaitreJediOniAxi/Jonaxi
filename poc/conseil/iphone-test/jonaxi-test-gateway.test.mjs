import assert from "node:assert/strict";
import {routeCouncilTest} from "./jonaxi-test-gateway.mjs";

const test="https://jonaxi-test.damiendethoor.workers.dev/api/p0/council";
const demo="a".repeat(64), headers={Cookie:"__Host-jonaxi="+demo,Origin:new URL(test).origin,"Content-Type":"application/json"};
const call=(url=test,init)=>new Request(url,init);
let dbChecks=0,ledgerCalls=0,active=true;
const env={JONAXI_TEST_MODE:"true",COUNCIL_TEST_GATEWAY:"isolated-only",
 AUTH_DB:{prepare(sql){
  assert.match(sql,/^SELECT expires_at/);
  return {bind(hash){assert.equal(hash.length,64); return {first:async()=>{dbChecks++;return active?{expires_at:Math.floor(Date.now()/1000)+60}:null;}}}};
 }},
 P0_TEST_LEDGER:{idFromName:s=>s,get(s){
  assert.equal(s,"p0-synthetic-council");return {fetch:async(url,init)=>{ledgerCalls++;assert.equal(new URL(url).pathname,"/append");const x=JSON.parse(init.body);assert.equal(x.actor,"master");return Response.json({event:{seq:1,body:x.body,client_id:x.clientId}},{status:201});}};
 }}
};
assert.equal(await routeCouncilTest(call("https://jonaxi-test.damiendethoor.workers.dev/face"),env),null);
assert.equal((await routeCouncilTest(call(test.replace("jonaxi-test","jonaxi-api")),env)).status,404);
assert.equal((await routeCouncilTest(call(),{...env,COUNCIL_TEST_GATEWAY:"no"})).status,404);
assert.equal((await routeCouncilTest(call(),{...env,JONAXI_TEST_MODE:"false"})).status,404);
assert.equal((await routeCouncilTest(call(),env)).status,403);
assert.equal(dbChecks,0); assert.equal(ledgerCalls,0);
const write=()=>call(test,{method:"POST",headers,body:JSON.stringify({clientId:"p0-fixture",body:"Texte fictif TEST"})});
assert.equal((await routeCouncilTest(write(),env)).status,201);
assert.equal(dbChecks,2); assert.equal(ledgerCalls,1);
active=false; assert.equal((await routeCouncilTest(write(),env)).status,403);
assert.equal(ledgerCalls,1);
console.log("Gateway checks passed: strict TEST host/flag, read-only session, identity and revocation.");
