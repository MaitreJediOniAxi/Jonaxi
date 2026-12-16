import {validSession} from './passkey-storage.js';
import {clock,sha256,freshIphoneAction} from './p0-inline-grants.js';

export const testSendPath='/api/actions/council/new-message-test';
export const freshIphonePath='/api/actions/council/iphone-send-test';
export const freshIphoneRoom='p0-council-iphone-first-send-20261216';
export const testSendAction='ACT-RECETTE-NOUVEL-ENVOI-CONSEIL-TEST-20261216';
export const testSendRoom='p0-jonaxi-one-new-message-synthetic-20261216';
const origin='https://jonaxi-test.damiendethoor.workers.dev';
const requestId='p0-jonaxi-message-001';
const responseId='p0-jonaxi-reply-001';
const fixedText='JONAXI TEST : réponds « PONG JONAXI » pour confirmer la réception de ce message fictif.';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'private, no-store'}});
async function hasNewGrant(env,token,action){
 if(!await validSession(env.AUTH_DB,token))return false;
 const now=clock(), digest=await sha256(token);
 const row=await env.P0_COUNCIL_GRANTS.prepare(`SELECT 1 AS allowed
  FROM council_test_grants g JOIN council_test_enrollments e
    ON e.credential_digest=g.credential_digest AND e.action_id=g.action_id AND e.member_id=g.member_id
  WHERE g.session_digest=? AND g.action_id=? AND g.member_id='maitre-jedi'
    AND g.revoked=0 AND e.revoked=0 AND g.expires_at>? AND e.expires_at>?`)
  .bind(digest,action,now,now).first();
 return row?.allowed===1;
}
// Optional synthetic network-qualification actor; never creates a login session.
async function hasSyntheticOperator(request,env){
 if(env.P0_COUNCIL_NEW_SEND_OPERATOR!=='true')return false;
 const raw=request.headers.get('X-Jonaxi-Test-Operator');
 if(!raw||!/^[a-f0-9]{64}$/.test(raw)||request.headers.has('Cookie'))return false;
 const now=clock(),digest=await sha256(raw);
 const row=await env.P0_COUNCIL_GRANTS.prepare(`SELECT 1 AS allowed
  FROM council_new_send_operator WHERE digest=? AND issued_at<=? AND expires_at>?
    AND expires_at<=issued_at+300`).bind(digest,now,now).first();
 return row?.allowed===1;
}
const isEvent=(e,seq,actor,id)=>e?.seq===seq&&e.actor===actor&&e.client_id===id&&typeof e.body==='string';
async function view(ledger,cursor){
 const res=await ledger.fetch(new Request('https://council.internal/history?after=0'));
 if(!res.ok)throw Error('history');
 const {events}=await res.json();
 if(!Array.isArray(events)||events.length>2||
   (events.length>0&&(!isEvent(events[0],1,'master',requestId)||events[0].body!==fixedText))||
   (events.length>1&&(!isEvent(events[1],2,'axi',responseId)||!events[1].body.trim()||events[1].body.length>400)))throw Error('scope');
 return {fixture:true,model:'Gemma',agentsConnected:false,phase:['ready','unconfirmed','answered'][events.length],
   items:events.filter(e=>e.seq>cursor).map(e=>({seq:e.seq,role:e.seq===1?'Envoi fictif (TEST)':'Gemma (TEST)',message:e.body}))};
}
function append(ledger,actor,clientId,body){
 return ledger.fetch(new Request('https://council.internal/append',{method:'POST',body:JSON.stringify({actor,clientId,body})}));
}
async function onlyFixedRequest(request){
 if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json'||!request.body)return false;
 const reader=request.body.getReader(), chunks=[];let total=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>120){await reader.cancel();return false;}chunks.push(value);}
  const bytes=new Uint8Array(total);let i=0;for(const c of chunks){bytes.set(c,i);i+=c.length;}
  const b=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  return b&&Object.keys(b).length===1&&b.clientId===requestId;
 }catch{return false;}
}
export async function newCouncilSendTest(request,env,token){
 const url=new URL(request.url);
 const iphone=url.pathname===freshIphonePath;
 if(url.origin!==origin||(!iphone&&url.pathname!==testSendPath)||env.JONAXI_TEST_MODE!=='true'||
    (iphone?env.P0_COUNCIL_FRESH_IPHONE!=='true':env.P0_COUNCIL_NEW_SEND_TEST!=='true')||!env.P0_COUNCIL_GRANTS||!env.P0_COUNCIL_IPHONE_LEDGER||typeof env.AI?.run!=='function'||
    !['GET','POST'].includes(request.method)||request.headers.get('Sec-Fetch-Site')==='cross-site')return hidden();
 try{
  const actor=request.headers.has('X-Jonaxi-Test-Operator')?'synthetic-operator':'app-session';
  if(iphone&&actor!=='app-session')return hidden();
  const verify=()=>actor==='synthetic-operator'?hasSyntheticOperator(request,env):hasNewGrant(env,token,iphone?freshIphoneAction:testSendAction);
  if(!await verify())return hidden();
  const ledger=env.P0_COUNCIL_IPHONE_LEDGER.get(env.P0_COUNCIL_IPHONE_LEDGER.idFromName(iphone?freshIphoneRoom:testSendRoom));
  if(request.method==='GET'){
   const raw=url.searchParams.get('after');
   if(!/^[012]$/.test(raw??'')||url.search!=='?after='+raw)return hidden();
   const v=await view(ledger,Number(raw));
   return await verify()?reply({...v,origin:actor}):hidden();
  }
  if(url.search||request.headers.get('Origin')!==origin||!await onlyFixedRequest(request)||!await verify())return hidden();
  // This durable event is both the displayed request and the one-way budget reservation.
  // Never run the model again after reservation, including if its outcome is uncertain.
  const fixed=await append(ledger,'master',requestId,fixedText);
  if(![200,201].includes(fixed.status))return hidden();
  const {event,replayed}=await fixed.json();
  if(!isEvent(event,1,'master',requestId)||event.body!==fixedText||replayed!==(fixed.status===200))return hidden();
  if(replayed){const v=await view(ledger,0);return await verify()?reply({...v,replayed:true,origin:actor},v.phase==='answered'?200:202):hidden();}
  if(!await verify())return hidden();
  let output;
  try{
   output=await env.AI.run('@cf/google/gemma-4-26b-a4b-it',{messages:[{role:'user',content:fixedText}],max_completion_tokens:128,chat_template_kwargs:{enable_thinking:false},temperature:0.2});
  }catch{return reply({fixture:true,phase:'unconfirmed',replayed:false},202);}
  const toText=x=>typeof x==='string'?x.trim():Array.isArray(x)?x.filter(y=>['text','output_text'].includes(y?.type)).map(y=>y.text??'').join('').trim():'';
  const finish=output?.choices?.[0]?.finish_reason??output?.finish_reason;
  if(finish==='length'||finish==='content_filter')return reply({fixture:true,phase:'unconfirmed',replayed:false},202);
  const answer=[toText(output?.response),toText(output?.choices?.[0]?.message?.content),toText(output?.output_text)].find(Boolean);
  if(typeof answer!=='string'||!answer.trim()||answer.trim().length>400)return reply({fixture:true,phase:'unconfirmed',replayed:false},202);
  if(!await verify())return hidden();
  const saved=await append(ledger,'axi',responseId,answer.trim());
  if(saved.status!==201)return hidden();
  const result=await view(ledger,0);
  return await verify()?reply({...result,replayed:false,origin:actor},201):hidden();
 }catch{return hidden();}
}
