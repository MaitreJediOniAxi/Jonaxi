import {routeMobileFixture} from "./mobile-fixture.mjs";
import {CouncilLedger, makeCouncilEndpoint} from "../council-transport.mjs";
export {CouncilLedger};
export {PrivateAttachmentProbe} from './private-attachment-probe.mjs';

const origin = "https://jonaxi-council-p0-test.damiendethoor.workers.dev";
const header = {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"};
const opaque = status => new Response(null,{status,headers:header});
const digest = value => crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));

async function validKey(candidate,expected){
 if(!/^[a-f0-9]{64}$/.test(candidate??"")||! /^[a-f0-9]{64}$/.test(expected??""))return false;
 const [a,b]=await Promise.all([digest(candidate),digest(expected)]);
 return crypto.subtle.timingSafeEqual(a,b);
}
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(url.origin!==origin||env.AXI_P0_SYNTHETIC_TEST!=="yes"||!env.P0_TEST_LEDGER)return opaque(404);
 if(url.pathname==="/health/version"&&request.method==="GET")
  return Response.json({stage:"TEST",mode:"synthetic-only",storage:"sqlite-do",files:false,privateFixture:!!env.P0_PRIVATE_ATTACHMENT_TEST,agents:false},{headers:header});
 const mobile=await routeMobileFixture(request,env);
 if(mobile!==null)return mobile;
 const isFiles=url.pathname==="/api/p0/files-probe";
 if(url.pathname!=="/api/p0/council"&&!isFiles)return opaque(404);
 if(!env.P0_SYNTHETIC_MASTER_KEY||!env.P0_SYNTHETIC_PEER_KEY||env.P0_SYNTHETIC_MASTER_KEY===env.P0_SYNTHETIC_PEER_KEY)return opaque(503);
 const token=request.headers.get("Authorization")?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
 const isMaster=await validKey(token,env.P0_SYNTHETIC_MASTER_KEY);
 const isPeer=!isMaster&&await validKey(token,env.P0_SYNTHETIC_PEER_KEY);
 if(!isMaster&&!isPeer)return opaque(403);
 const actor=isMaster?"master":"axi";
 const fixture=url.searchParams.get("fixture");
 if(!/^[a-f0-9]{24}$/.test(fixture??""))return opaque(400);
 if(isFiles){
  if(!env.P0_PRIVATE_ATTACHMENT_TEST)return opaque(404);
  if(request.method==="POST"&&(!isMaster||request.headers.get("Origin")!==origin))return opaque(403);
  if(request.method!=="POST"&&request.method!=="GET")return opaque(405);
  if(request.method==="POST"&&request.body){
   const reader=request.body.getReader();
   try{if(!(await reader.read()).done){void reader.cancel().catch(()=>{});return opaque(400);}}catch{return opaque(400);}
  }
  const ns=env.P0_PRIVATE_ATTACHMENT_TEST;
  const obj=ns.get(ns.idFromName("synthetic-files-"+fixture));
  return obj.fetch("https://attachments.internal/fixture?fixture="+fixture,{method:request.method});
 }
 const councilId="synthetic-"+fixture;
 const endpoint=makeCouncilEndpoint({origin,councilId,pollMs:250,idlePollMs:500,streamMs:25000,heartbeatMs:4000,retryMs:400,
  authenticate:async()=>({actor}),authorize:()=>true,
  ledgerFor:id=>env.P0_TEST_LEDGER.get(env.P0_TEST_LEDGER.idFromName(id)),
 });
 if(request.method!=="POST")return endpoint(request);
 // No caller-supplied content can be persisted by this test entry.
 if(request.headers.get("Origin")!==origin)return opaque(403);
 if(request.body){
  const reader=request.body.getReader();
  try{
   const first=await reader.read();
   if(!first.done){
    void reader.cancel().catch(()=>{});
    return opaque(400);
   }
  }catch{return opaque(400);}
 }
 const step=url.searchParams.get("step");
 if(!/^[1-9]$/.test(step??""))return opaque(400);
 const kind=url.searchParams.get("kind")??"original";
 if(kind!=="original"&&kind!=="conflict")return opaque(400);
 return endpoint(new Request(url,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
  body:JSON.stringify({clientId:"fixture-"+step,body:"Synthetic fixture "+step+" "+kind})}));
}};
