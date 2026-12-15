const historyURL='https://council.internal/history?after=0';
const fixtureURL='https://council-fixture.internal/iphone-resume';
const sample=[
 {actor:'master',client_id:'iphone-resume-fixture-hello',body:'Essai fictif du Conseil'},
 {actor:'axi',client_id:'iphone-resume-fixture-reply',body:'Accusé de réception fictif'}
];
const missing=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
export function createIphoneResumeFixture(namespace){
 return {async fetch(request){
  if(request.method!=='GET'||request.url!==fixtureURL||!namespace) return missing();
  try{
   const ledger=namespace.get(namespace.idFromName('p0-iphone-inline-synthetic-v1'));
   const r=await ledger.fetch(new Request(historyURL));
   if(!r.ok||!r.headers.get('content-type')?.startsWith('application/json'))return missing();
   const data=await r.json();
   if(!Array.isArray(data?.events)||data.events.length!==sample.length)return missing();
   const ok=sample.every((x,i)=>{
    const event=data.events[i];
    return event?.seq===i+1&&event.actor===x.actor&&event.client_id===x.client_id&&event.body===x.body;
   });
   if(!ok)return missing();
   return Response.json({fixture:true,message:sample.map(e=>e.body).join(' · ')},{headers:{'Cache-Control':'private, no-store'}});
  }catch{return missing();}
 }};
}
