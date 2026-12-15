import {makeCouncilEndpoint} from "../council-transport.mjs";
const origin="https://jonaxi-council-p0-test.damiendethoor.workers.dev";
const route="/api/p0/mobile-thread";
const hex=/^[a-f0-9]{64}$/;
const roomPattern=/^[a-f0-9]{24}$/;
const empty=status=>new Response(null,{status,headers:{"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
async function equalHash(token,expected){
 const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
 const bytes=Uint8Array.from(expected.match(/../g),p=>parseInt(p,16));
 let delta=0;
 for(let i=0;i<32;i++)delta|=digest[i]^bytes[i];
 return delta===0;
}
// Unwired until release review. No AUTH_DB, no regular JONAXI sessions and no real messages.
export async function routeMobileFixture(request,env,now=()=>Date.now()){
 const u=new URL(request.url);
 if(u.pathname!==route)return null;
 if(u.origin!==origin||env.P0_MOBILE_FIXTURE!=="yes"||env.AXI_P0_SYNTHETIC_TEST!=="yes"||!env.P0_TEST_LEDGER)return empty(404);
 const vars=[env.P0_MOBILE_FIXTURE_HASH,env.P0_MOBILE_FIXTURE_ID,env.P0_MOBILE_FIXTURE_UNTIL];
 if(!hex.test(vars[0]??"")||!roomPattern.test(vars[1]??"")||!/^\d{13}$/.test(vars[2]??""))return empty(503);
 const until=Number(vars[2]);
 const authorizedTime=()=>until>now()&&until-now()<=30*60*1000;
 if(!authorizedTime())return empty(403);
 if(request.headers.has("Authorization"))return empty(403);
 const cookies=[...(request.headers.get("Cookie")??"").matchAll(/(?:^|;\s*)__Host-jonaxi-p0-mobile=([^;]*)(?=;|$)/g)];
 if(cookies.length!==1||!hex.test(cookies[0][1])||!await equalHash(cookies[0][1],vars[0]))return empty(403);
 const councilId="mobile-fixture-"+vars[1];
 const ledgerFor=id=>env.P0_TEST_LEDGER.get(env.P0_TEST_LEDGER.idFromName(id));
 const endpoint=makeCouncilEndpoint({origin,councilId,ledgerFor,streamMs:15000,retryMs:400,
  authenticate:async()=>authorizedTime()?{actor:"master",expiresAt:until}:null,
  authorize:principal=>!!principal
 });
 u.pathname="/api/p0/council";
 if(request.method!=="GET"&&request.method!=="POST")return empty(405);
 if(request.method==="GET"){
  return endpoint(new Request(u,{headers:request.headers}));
 }
 if(request.headers.get("Origin")!==origin)return empty(403);
 const step=u.searchParams.get("step");
 if(!/^[1-9]$/.test(step??""))return empty(400);
 if(request.body){
  const reader=request.body.getReader();
  try{if(!(await reader.read()).done){void reader.cancel().catch(()=>{});return empty(400);}}
  catch{return empty(400);}
 }
 return endpoint(new Request(u,{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},
  body:JSON.stringify({clientId:"mobile-"+step,body:"Message fictif de recette "+step})}));
}
