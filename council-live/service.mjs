import {attachmentDownload,attachmentFetchSameOrigin,attachmentQuery,multipartTurnType,readAttachmentTurn,forwardAttachmentTurn} from './attachments.mjs';
import {LiveCouncilJournal} from './journal.mjs';
import {councilWorkersAI} from './workers-ai.mjs';
import {NativeBroker} from './broker.mjs';
import {nativeConfigEnabled,nativeDispatchEnabled,nativeInternalPath,nativeInternalRoute} from './native-relay.mjs';

export const path='/api/council/live';
export const origin='https://jonaxi-api.damiendethoor.workers.dev';
const bindingURL='https://council-live.internal';
const room='jonaxi-owner-council-live-v1';
const reply=(body,status=200)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
}});
const hidden=()=>reply({error:'not-found'},404);
const maxBody=2048;
async function within(promise,deadline){
 let timer;
 try{
  return await Promise.race([promise,new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('inference-timeout')),Math.max(0,deadline-Date.now()));
  })]);
 }finally{clearTimeout(timer);}
}
async function bodyOf(request){
 const type=request.headers.get('Content-Type')??'';
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(type)||!request.body)return null;
 const rd=request.body.getReader(), buf=new Uint8Array(maxBody);
 try{
  let n=0;
  while(true){const {done,value}=await rd.read();if(done)break;if(n+value.byteLength>maxBody){void rd.cancel().catch(()=>{});return null;}buf.set(value,n);n+=value.byteLength;}
  const x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buf.subarray(0,n)));
  if(!x||Object.keys(x).sort().join()!=='id,text'||typeof x.id!=='string'||typeof x.text!=='string')return null;
  return x;
 }catch{return null;}finally{rd.releaseLock();}
}

export function productionGateway({enabled,testMode,ownerSession,rooms,waitUntil,attachmentsEnabled=false}){
 return async request=>{
  const u=new URL(request.url);
  if(!enabled||testMode||u.origin!==origin||u.pathname!==path||!rooms||
     request.headers.has('Authorization')||request.headers.get('Sec-Fetch-Site')==='cross-site'||
     !['GET','POST'].includes(request.method))return hidden();
  if(!await ownerSession(request))return hidden();
  if(request.method==='GET'){
   const piece=attachmentQuery(u.search);
   if(piece){
    if(attachmentsEnabled!==true||!attachmentFetchSameOrigin(request))return hidden();
    const r=await rooms.get(rooms.idFromName(room)).fetch(new Request(bindingURL+'/attachment'+u.search));
    return await ownerSession(request)?r:hidden();
   }
   if(!/^\?after=(0|[1-9][0-9]{0,8})$/.test(u.search))return hidden();
   const r=await rooms.get(rooms.idFromName(room)).fetch(new Request(bindingURL+'/history'+u.search+(attachmentsEnabled?'&media=1':'')));
   return await ownerSession(request)?r:hidden();
  }
  if(u.search||request.headers.get('Origin')!==origin)return hidden();
  const hasAttachment=multipartTurnType(request);
  if(hasAttachment&&(attachmentsEnabled!==true||!attachmentFetchSameOrigin(request)))return hidden();
  const x=hasAttachment?await readAttachmentTurn(request):await bodyOf(request);
  if(!x||hasAttachment&&x.status!==200)return reply({error:'invalid'},x?.status??400);
  if(!await ownerSession(request))return hidden();
  const stub=rooms.get(rooms.idFromName(room));
  const pending=await stub.fetch(new Request(bindingURL+'/turn',hasAttachment?
   {method:'POST',body:forwardAttachmentTurn(x)}:
   {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)}));
  let ready=pending.status===202;
  if(!ready&&waitUntil&&pending.status===200){
   const existing=await pending.clone().json().catch(()=>null);
   ready=existing?.state==='replayed'&&existing.phase==='pending';
  }
  if(ready&&x.text&&waitUntil)waitUntil(dispatchReserved(stub,{id:x.id,text:x.text}));
  return pending;
 };
}

// Retry transport once, never inference. The journal atomically claims each turn.
async function dispatchReserved(stub,x){
 const deadline=Date.now()+2000;
 for(let attempt=0;attempt<2;attempt++){
  if(attempt&&Date.now()>=deadline)return;
  try{
   const result=await stub.fetch(new Request(bindingURL+'/run',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)
   }));
   if(![502,503,504].includes(result.status))return;
  }catch{}
 }
}
export class LiveCouncilService {
 constructor(state,env){this.state=state;this.env=env;this.engine=env.COUNCIL_ENGINE??councilWorkersAI(env.AI);this.log=new LiveCouncilJournal(state.storage,env.COUNCIL_FREE_PLAN_VERIFIED==='true'&&env.COUNCIL_ATTACHMENTS_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true');this.native=nativeConfigEnabled(env)?new NativeBroker(state.storage,id=>this.log.ownerText(id)):null;}
 async fetch(request){
  const u=new URL(request.url),env=this.env;
  if(u.origin!==bindingURL||env.COUNCIL_LIVE_ENABLED!=='true'||env.JONAXI_TEST_MODE==='true')return hidden();
  if(this.state.id.toString()!==env.COUNCIL_LIVE_ROOMS?.idFromName(room).toString())return hidden();
  if(this.native&&nativeInternalPath(u.pathname))return nativeInternalRoute(request,env,this.native,this.log);
  const attachmentsEnabled=env.COUNCIL_FREE_PLAN_VERIFIED==='true'&&env.COUNCIL_ATTACHMENTS_ENABLED==='true';
  if(request.method==='GET'&&u.pathname==='/attachment'){
   const id=attachmentQuery(u.search);
   if(!attachmentsEnabled||!id)return hidden();
   try{return (await attachmentDownload(this.log.attachment(id)))??hidden();}catch{return hidden();}
  }
  if(request.method==='GET'&&u.pathname==='/history'&&/^\?after=(0|[1-9][0-9]{0,8})(?:&media=1)?$/.test(u.search)){
   const result=this.log.history(Number(u.searchParams.get('after')),attachmentsEnabled&&u.searchParams.get('media')==='1',true);
   if(nativeDispatchEnabled(env)&&this.native)result.nativeStatus=this.native.status(Date.now());
   return reply(result);
  }
  if(request.method!=='POST'||!['/turn','/run'].includes(u.pathname)||u.search||env.COUNCIL_FREE_PLAN_VERIFIED!=='true')return hidden();
  const hasAttachment=multipartTurnType(request);
  if(hasAttachment&&(!attachmentsEnabled||u.pathname!=='/turn'))return hidden();
  const x=hasAttachment?await readAttachmentTurn(request):await bodyOf(request);
  if(!x||hasAttachment&&x.status!==200)return reply({error:'invalid'},x?.status??400);
  if(x.text&&!this.engine&&!nativeDispatchEnabled(env))return hidden();
  const t=Date.now();
  if(u.pathname==='/run'){
   const work=this.log.claim(x.id,t,true);
   if(!work)return new Response(null,{status:204});
   if(work.provider==='native'){
    if(!this.native||!nativeDispatchEnabled(env)){this.log.stop(x.id);return new Response(null,{status:204});}
    const result=await this.native.dispatch(x.id,Date.now(),fetch);
    if(!['dispatch_result','already_reserved'].includes(result.state))this.log.stop(x.id);
    return new Response(null,{status:204});
   }
   await this.run({id:x.id,text:work.body},work.created);
   return new Response(null,{status:204});
  }
  if(x.text&&nativeDispatchEnabled(env)&&!this.log.turnExists(x.id)){const availability=this.native?.status(t);if(!availability?.canSend)return reply({error:'agents-native-unavailable',reason:availability?.reason??'agents_unavailable'},503);}
  let result;
  try{result=this.log.reserve(x.id,x.text,t,x.attachment??null,nativeDispatchEnabled(env)?'native':'gemma');}catch{return reply({error:'storage-unavailable'},503);}
  if(result.state!=='reserved')return reply(result,({replayed:200,conflict:409,'daily-limit':429,'storage-limit':503,'file-daily-limit':429,'file-storage-limit':503})[result.state]??400);
  return reply(result,202);
 }
 async run(x,started){
  try{
   const first=await within(this.engine.generate({role:'axi',input:x.text}),started+15000);
   if(Date.now()-started>15000||!this.log.appendReply(x.id,'axi',first,Date.now()))throw Error('first-unusable');
   const second=await within(this.engine.generate({role:'oni',input:x.text,prior:first}),started+15000);
   if(Date.now()-started>15000||!this.log.appendReply(x.id,'oni',second,Date.now()))throw Error('second-unusable');
  }catch{this.log.stop(x.id);}
 }
}
