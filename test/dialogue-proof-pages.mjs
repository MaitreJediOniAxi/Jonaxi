import assert from 'node:assert/strict';
import {projectsRoute as candidate} from '../projects.js';
const requestId='dlg-'+'a'.repeat(40), proofRef='AXI-DIALOGUE-PRISE-FICTIVE-01';
const p=(text,i,stamp)=>({type:'paragraph',id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),created_time:stamp,paragraph:{rich_text:[{plain_text:text}]}});
const json=(prefix,body,i,t)=>p(prefix+' | '+JSON.stringify(body),i,t);
const req=json('PROJECT-REQUEST-V1',{id:requestId,module:'dialogue',title:'Demande fictive',status:'En cours',owner:'Axicron',sources:[{channel:'JONAXI',ref:requestId}]},1,'2026-12-21T11:00:00Z');
const step=json('PROJECT-REQUEST-STEP-V1',{requestId,stepId:'PRISE-EN-CHARGE',title:'Prise en charge',status:'Vérifié',owner:'Axicron',proofRef},2,'2026-12-21T11:02:00Z');
const proof=i=>json('DIALOGUE-PICKUP-V1',{ref:proofRef,requestId,owner:'Axicron'},i,'2026-12-21T11:01:00Z');
const env={NOTION_TOKEN:'fixture'};
async function run(route,{size=1150,duplicate=false,mode='',failure=false,proofAt=1105,duplicateAt=1149}={}){
 let count=0;
 globalThis.fetch=async (url,options)=>{
  const u=new URL(url);
  if(u.pathname.includes('433c3da5-045b-81d4-987b-f6f24177101a'))return Response.json({results:[req,step],has_more:false});
  assert.ok(u.pathname.includes('433c3da5-045b-814a-a705-e7ecd2851999'));
  assert.ok(options.signal);const start=count++*100;
  const expected=start?'opaque-'+start:null;
  assert.equal(u.searchParams.get('start_cursor'),expected);
  if(failure&&count===11)return new Response(null,{status:429});
  const end=Math.min(start+100,size);
  const items=Array.from({length:end-start},(_,x)=>{
   const i=start+x;
   return i===proofAt||duplicate&&i===duplicateAt?proof(i):p('Autre entrée fictive',i,'2026-12-21T11:00:00Z');
  });
  return Response.json({results:items,has_more:end<size,next_cursor:end<size?'opaque-'+end:null});
 };
 const r=await route(new Request('https://fixture.invalid/api/modules/projects'+mode),env,(data,status)=>Response.json(data,{status}));
 const data=await r.json();return {state:data.modules?.find(m=>m.id==='dialogue')?.requests[0].dialoguePickup.state,count,link:data.modules?.find(m=>m.id==='dialogue')?.requests[0].dialoguePickup.proof};
}
const fixed=await run(candidate);assert.equal(fixed.count,12);assert.equal(fixed.state,'recorded');assert.match(fixed.link,/#00000000000040008000000000001105$/);
assert.deepEqual(await run(candidate,{duplicate:true}),{state:'received',count:12,link:undefined});
const long=await run(candidate,{size:2601,proofAt:2305});assert.equal(long.count,27);assert.equal(long.state,'recorded');assert.match(long.link,/#00000000000040008000000000002305$/);
assert.deepEqual(await run(candidate,{size:2601,duplicate:true,duplicateAt:2599}),{state:'received',count:27,link:undefined});
assert.deepEqual(await run(candidate,{size:3201}),{state:'received',count:32,link:undefined});
assert.deepEqual(await run(candidate,{failure:true}),{state:'received',count:11,link:undefined});
assert.equal((await run(candidate,{mode:'?view=count'})).count,0);
assert.deepEqual(await run(candidate,{mode:'?view=fast'}),{state:'received',count:0,link:undefined});
console.log('Cinq contrôles : preuve au-delà de 1 000 blocs lue, doublon tardif refusé, source incomplète et échec fermé, compteur intact.');
const pinnedId='00000000-0000-4000-8000-000000000022';
const councilPage='433c3da5-045b-814a-a705-e7ecd2851999';
async function pinnedRun(kind,mode=''){
 let direct=0,search=0;
 const pin=json('PROJECT-REQUEST-STEP-V1',{requestId,stepId:'PRISE-EN-CHARGE',title:'Prise en charge',status:'Vérifié',owner:'Axicron',proofRef,proofBlockId:kind==='malformed'?'invalid':pinnedId},2,'2026-12-21T11:02:00Z');
 globalThis.fetch=async (url,options)=>{
  const u=new URL(url);
  if(u.pathname.includes('433c3da5-045b-81d4-987b-f6f24177101a'))return Response.json({results:[req,pin],has_more:false});
  if(u.pathname.endsWith('/'+pinnedId)){
   direct++;assert.ok(options.signal);if(kind==='gone')return new Response(null,{status:404});
   return Response.json({...proof(22),id:pinnedId,parent:{page_id:kind==='outside'?'bad':councilPage},archived:kind==='archived',...(kind==='wrongref'?{paragraph:{rich_text:[{plain_text:'DIALOGUE-PICKUP-V1 | '+JSON.stringify({ref:'AXI-DIALOGUE-PRISE-AUTRE',requestId,owner:'Axicron'})}]}}:{})});
  }
  search++;throw Error('Scanning the Council is not permitted for a pinned proof');
 };
 const r=await candidate(new Request('https://fixture.invalid/api/modules/projects'+mode),env,(data,status)=>Response.json(data,{status}));
 const data=await r.json(),pickup=data.modules?.find(m=>m.id==='dialogue')?.requests[0].dialoguePickup;
 return {pickup,direct,search};
}
const pinnedOk=await pinnedRun('valid');assert.equal(pinnedOk.direct,1);assert.equal(pinnedOk.search,0);assert.equal(pinnedOk.pickup.state,'recorded');assert.match(pinnedOk.pickup.proof,/#00000000000040008000000000000022$/);
for(const kind of ['gone','outside','archived','wrongref','malformed']){const result=await pinnedRun(kind);assert.equal(result.pickup.state,'received');assert.equal(result.search,0);assert.equal(result.pickup.proof,undefined);}
const pinnedFast=await pinnedRun('valid','?view=fast');assert.equal(pinnedFast.direct,0);assert.equal(pinnedFast.search,0);assert.equal(pinnedFast.pickup.candidate,true);
console.log('Pointeur exact : une lecture, parent/identité confirmés ; preuve absente ou invalide refusée sans scan de secours.');
