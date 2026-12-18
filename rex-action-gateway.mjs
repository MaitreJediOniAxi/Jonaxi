export const routePath='/api/actions/council/rex-event-test';
const testOrigin='https://jonaxi-test.damiendethoor.workers.dev';
const publish='https://council.internal/rex-event-test';
const scope='synthetic-rex-event-20261218-v9';
const reply=(data,status=200)=>Response.json(data,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
}});
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
const tracked=new Map([['master:rex-event-fixture-20261218-v9','publication'],
 ['axi:workers-ai-pilot-axi','axi'],['oni:workers-ai-pilot-oni','oni']]);
function validBodyless(req){
 if(req.body===null)return true;
 return req.body.getReader().read().then(({done})=>done,()=>false);
}
export function makeRexActionRoute({enabled,authorize,ledgerFor,waitUntil}){
 return async request=>{
  const u=new URL(request.url);
  if(!enabled||u.origin!==testOrigin||u.pathname!==routePath||
   !['GET','POST'].includes(request.method)||request.headers.get('Sec-Fetch-Site')==='cross-site')return hidden();
  try{
   if(!await authorize(request))return hidden();
   const ledger=ledgerFor(scope);
   if(request.method==='POST'){
    if(u.search||request.headers.get('Origin')!==testOrigin||!await validBodyless(request)||
     !await authorize(request))return hidden();
    waitUntil(ledger.fetch(new Request(publish,{method:'POST'})).then(()=>undefined,()=>undefined));
    return reply({fixture:true,status:'submitted'},202);
   }
   const raw=u.searchParams.get('after');
   if(!/^[0-9]{1,8}$/.test(raw??'')||u.search!=='?after='+raw)return hidden();
   // Only the dedicated TEST register is read. Seek from zero to verify complete attribution.
   const response=await ledger.fetch(new Request('https://council.internal/history?after=0'));
   if(!response.ok||!await authorize(request))return hidden();
   const {events}=await response.json();
   if(!Array.isArray(events)||events.length>3)return hidden();
   const roles=['publication','axi','oni'];
   const rows=events.map(e=>({sequence:e.seq,role:tracked.get(e.actor+':'+e.client_id),text:e.body,recordedAt:e.created_at}));
   if(rows.some((e,i)=>e.role!==roles[i]||!Number.isSafeInteger(e.sequence)||e.sequence<1||
      (i&&e.sequence<=rows[i-1].sequence)||!Number.isSafeInteger(e.recordedAt)||
      (i&&e.recordedAt<rows[i-1].recordedAt)||typeof e.text!=='string'||e.text.length>1400))return hidden();
   const publication=rows[0]?.recordedAt??null;
   return reply({fixture:true,status:rows.length===3?'recorded':rows.length?'pending':'ready',
    items:rows.filter(e=>e.sequence>Number(raw)).map(e=>({...e,afterPublicationMs:e.recordedAt-publication}))});
  }catch{return hidden();}
 };
}
