const testOrigin="https://jonaxi-test.damiendethoor.workers.dev";
const route="/api/p0/council";
const clientIdPattern=/^[A-Za-z0-9_-]{1,128}$/;
const roles=new Set(["master","axi","oni","claude","hermes"]);

export function openCouncilClient({
 origin=globalThis.location?.origin, EventStream=globalThis.EventSource, fetchImpl=globalThis.fetch,
 makeId=()=>globalThis.crypto.randomUUID(), onStatus=()=>{}, onMessage=()=>{}, initialCursor=0,
 scheduleRetry=(run,ms)=>setTimeout(run,ms), cancelRetry=handle=>clearTimeout(handle)
}={}){
 if(origin!==testOrigin)throw new Error("test-origin-required");
 if(!Number.isSafeInteger(initialCursor)||initialCursor<0)throw new Error("invalid-cursor");
 let cursor=initialCursor,stream=null,closed=false,inflight=false,retry=null,recoveries=0;
 function recover(){
  const previous=stream;
  stream=null;
  previous?.close();
  if(++recoveries>3){onStatus("unavailable");return;}
  onStatus("reconnecting");
  retry=scheduleRetry(()=>{retry=null;connect();},400*recoveries);
 }
 function connect(){
  if(closed||stream||retry!==null||recoveries>3)return;
  onStatus("connecting");
  // Native same-origin EventSource reuses the app session and sends Last-Event-ID on retry.
  const source=new EventStream(new URL(route+"?after="+cursor,origin));
  stream=source;
  source.onopen=()=>{if(!closed&&stream===source)onStatus("connected");};
  source.onerror=()=>{if(!closed&&stream===source)onStatus(source.readyState===2?"unavailable":"reconnecting");};
  source.onmessage=event=>{
   if(closed||stream!==source||!/^\d{1,16}$/.test(event.lastEventId??""))return;
   const seq=Number(event.lastEventId);
   if(!Number.isSafeInteger(seq)||seq<=cursor)return;
   if(seq!==cursor+1){recover();return;}
   let m;try{m=JSON.parse(event.data);}catch{recover();return;}
   if(m?.seq!==seq||!roles.has(m.actor)||typeof m.body!=="string"||
       new TextEncoder().encode(m.body).length>65536){recover();return;}
   // Cursor advances only once a validated event is ready for the app. No localStorage of private text.
   try{onMessage(Object.freeze({seq,actor:m.actor,body:m.body,createdAt:m.created_at}));}catch{recover();return;}
   cursor=seq;
   recoveries=0;
  };
 }
 async function send(text,clientId=makeId()){
  if(closed||inflight||typeof text!=="string"||!text.trim()||
     new TextEncoder().encode(text).length>65536||typeof clientId!=="string"||!clientIdPattern.test(clientId))throw new Error("invalid-or-busy-send");
  inflight=true;
  try{
   const r=await fetchImpl(new URL(route,origin),{method:"POST",credentials:"same-origin",redirect:"error",
      cache:"no-store",headers:{"Content-Type":"application/json"},body:JSON.stringify({body:text,clientId})});
   if(r.status===401||r.status===403)return {state:"session-required",clientId};
   if(r.status===409)return {state:"conflict",clientId};
   if(!r.ok)return {state:"unconfirmed",clientId};
   const result=await r.json();
   if(result?.event?.client_id!==clientId||result.event.body!==text||
      !Number.isSafeInteger(result.event.seq)||result.event.seq<=0)return {state:"unconfirmed",clientId};
   // ACK is not appended optimistically: the single visible copy comes through the ordered stream.
   return {state:"committed",clientId,seq:result.event.seq,replayed:result.replayed===true};
  }catch{return {state:"unconfirmed",clientId};}
  finally{inflight=false;}
 }
 function close(){closed=true;if(retry!==null){cancelRetry(retry);retry=null;}const source=stream;stream=null;if(source)source.close();onStatus("closed");}
 return Object.freeze({connect,send,close,cursor:()=>cursor});
}
