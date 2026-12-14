import {CouncilLedger,makeCouncilEndpoint} from './council-transport.mjs';
export {CouncilLedger};
// This file is used only by the local runtime harness; never deploy it.
export default {async fetch(request, env){
 const u=new URL(request.url);
 if(env.AXI_LOCAL_FIXTURE!=='yes'||u.hostname!=='127.0.0.1')return new Response(null,{status:404});
 const fixture=request.headers.get('x-axi-fixture');
 if(fixture!=='synthetic-master'&&fixture!=='synthetic-peer')return new Response(null,{status:403});
 if(u.pathname==='/private-binding-smoke'){
   const key='fixture/original';
   if(request.method==='PUT'){
     if(request.headers.get('Origin')!==u.origin||fixture!=='synthetic-master')return new Response(null,{status:403});
     await env.P0_TEST_PRIVATE_FILES.put(key,new Uint8Array([0,5,7,9]));
     return new Response(null,{status:201});
   }
   if(request.method==='GET'){
     const object=await env.P0_TEST_PRIVATE_FILES.get(key);
     return object?new Response(object.body,{headers:{'Cache-Control':'no-store'}}):new Response(null,{status:404});
   }
 }
 const endpoint=makeCouncilEndpoint({
  origin:u.origin,councilId:'synthetic-runtime-test',pollMs:25,streamMs:6000,
  authenticate:async()=>({actor:fixture==='synthetic-master'?'master':'axi'}),
  authorize:()=>true,
  ledgerFor:id=>env.P0_TEST_LEDGER.get(env.P0_TEST_LEDGER.idFromName(id)),
 });
 return endpoint(request);
}};
