import {PrivateAttachmentLedger} from "./private-attachment-ledger.mjs";

const stamp = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGOQ8M4BAAFOANCnzLmZAAAAAElFTkSuQmCC";
const bytes = Uint8Array.from(atob(stamp), x=>x.charCodeAt(0));
const sha = async () => [...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(x=>x.toString(16).padStart(2,"0")).join("");
const headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const opaque=status=>new Response(null,{status,headers});

// The namespace has no public hostname. Its backing object is independent of CouncilLedger.
export class PrivateAttachmentProbe {
 constructor(state){this.ledger=new PrivateAttachmentLedger(state);}
 async fetch(request){
  const u=new URL(request.url), fixture=u.searchParams.get("fixture");
  if(u.origin!=="https://attachments.internal"||u.pathname!=="/fixture"||! /^[a-f0-9]{24}$/.test(fixture??""))return opaque(404);
  const record={council:"synthetic-"+fixture,message:"m-fixture",file:"p0-one-pixel",actor:"synthetic-master",type:"image/png",sha:await sha()};
  if(request.method==="POST"){
   const x=await this.ledger.putPending(record,bytes);
   if(x.state==="conflict")return opaque(409);
   if(x.state==="full")return opaque(507);
   if(x.state!=="pending"&&x.state!=="already-pending")return opaque(422);
   return Response.json({state:"quarantined",sha256:record.sha,size:bytes.length,replayed:x.state==="already-pending"},{status:x.state==="pending"?201:200,headers});
  }
  if(request.method!=="GET")return opaque(405);
  if(!await this.ledger.verifyPending(record))return opaque(404);
  return Response.json({state:"quarantined",sha256:record.sha,size:bytes.length,integrity:true,download:false},{headers});
 }
}
