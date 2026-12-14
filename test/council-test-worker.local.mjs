import assert from "node:assert/strict";
import worker from "../worker.js";
import fs from "node:fs";
const origin="https://jonaxi-test.damiendethoor.workers.dev";
const req=(headers={},host=origin,route="/api/p0/council")=>new Request(host+route,{headers});
const noCalls=()=>{throw Error("protected source must not be read");};
const conf=JSON.parse(fs.readFileSync(new URL("../wrangler.test.jsonc",import.meta.url)));
assert.equal(conf.name,"jonaxi-test");
assert.equal(conf.vars.COUNCIL_TEST_GATEWAY,undefined);
assert.deepEqual(conf.durable_objects.bindings,[{name:"P0_TEST_LEDGER",class_name:"CouncilLedger",script_name:"jonaxi-council-p0-test"}]);
const isolated={JONAXI_TEST_MODE:"true",COUNCIL_TEST_GATEWAY:"isolated-only",AUTH_DB:{prepare:noCalls},P0_TEST_LEDGER:{idFromName:noCalls}};
assert.equal((await worker.fetch(req(),{...isolated,COUNCIL_TEST_GATEWAY:undefined})).status,404);
assert.equal((await worker.fetch(req(),{...isolated,JONAXI_TEST_MODE:undefined})).status,404);
assert.equal((await worker.fetch(req({},"https://jonaxi-api.damiendethoor.workers.dev"),isolated)).status,404);
assert.equal((await worker.fetch(req(),{...isolated,P0_TEST_LEDGER:undefined})).status,404);
assert.equal((await worker.fetch(req(),isolated)).status,403);
let sessionReads=0, ledgerReads=0;
const cookie="__Host-jonaxi="+"a".repeat(64);
const synthetic={
 ...isolated,
 AUTH_DB:{prepare:(sql)=>{
  sessionReads++;
  assert.match(sql,/^SELECT expires_at FROM auth_sessions/);
  return {bind:(digest,now)=>{assert.match(digest,/^[a-f0-9]{64}$/);return {first:async()=>({expires_at:now+60})}}};
 }},
 P0_TEST_LEDGER:{
  idFromName:id=>{assert.equal(id,"p0-synthetic-council");return id;},
  get:()=>{ledgerReads++;return {fetch:async(url)=>{assert.equal(new URL(url).pathname,"/history");return Response.json({events:[{seq:1,body:"test"}]});}};}
 },
};
const ok=await worker.fetch(req({cookie}),synthetic);
assert.equal(ok.status,200);
assert.match(ok.headers.get("content-type"),/text\/event-stream/);
const reader=ok.body.getReader();
await reader.read();
assert.match(new TextDecoder().decode((await reader.read()).value), /id: 1/);
await reader.cancel();
assert.ok(sessionReads>=1);
assert.ok(ledgerReads>=1);
assert.equal((await worker.fetch(req({},origin,"/health/version"),{})).status,200);
console.log("OK JONAXI worker: OFF default, PROD & anonymous denied, TEST session SSE, baseline health");
