import {LiveCouncilJournal} from './journal.mjs';
import {councilWorkersAI} from './workers-ai.mjs';

export const path='/api/council/live';
export const origin='https://jonaxi-api.damiendethoor.workers.dev';
const bindingURL='https://council-live.internal';
const room='jonaxi-owner-council-live-v1';
const reply=(body,status=200)=>Response.json(body,{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'
}});
const hidden=()=>reply({error:'not-found'},404);
const maxBody=2048;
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

export function productionGateway({enabled,testMode,ownerSession,rooms}){
 return async request=>{
  const u=new URL(request.url);
  if(!enabled||testMode||u.origin!==origin||u.pathname!==path||!rooms||
     request.headers.has('Authorization')||request.headers.get('Sec-Fetch-Site')==='cross-site'||
     !['GET','POST'].includes(request.method))return hidden();
  if(!await ownerSession(request))return hidden();
  if(request.method==='GET'){
   if(!/^\?after=(0|[1-9][0-9]{0,8})$/.test(u.search))return hidden();
   const r=await rooms.get(rooms.idFromName(room)).fetch(new Request(bindingURL+'/history'+u.search));
   return await ownerSession(request)?r:hidden();
  }
  if(u.search||request.headers.get('Origin')!==origin)return hidden();
  const x=await bodyOf(request);
  if(!x)return reply({error:'invalid'},400);
  if(!await ownerSession(request))return hidden();
  return rooms.get(rooms.idFromName(room)).fetch(new Request(bindingURL+'/turn',{
   method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(x)
  }));
 };
}

export class LiveCouncilService {
 constructor(state,env){this.state=state;this.env=env;this.engine=env.COUNCIL_ENGINE??councilWorkersAI(env.AI);this.log=new LiveCouncilJournal(state.storage);}
 async fetch(request){
  const u=new URL(request.url),env=this.env;
  if(u.origin!==bindingURL||env.COUNCIL_LIVE_ENABLED!=='true'||env.JONAXI_TEST_MODE==='true')return hidden();
  if(this.state.id.toString()!==env.COUNCIL_LIVE_ROOMS?.idFromName(room).toString())return hidden();
  if(request.method==='GET'&&u.pathname==='/history'&&/^\?after=(0|[1-9][0-9]{0,8})$/.test(u.search))
   return reply(this.log.history(Number(u.searchParams.get('after'))));
  if(request.method!=='POST'||u.pathname!=='/turn'||u.search||env.COUNCIL_FREE_PLAN_VERIFIED!=='true'||!this.engine)return hidden();
  const x=await bodyOf(request);
  if(!x)return reply({error:'invalid'},400);
  const t=Date.now(),result=this.log.reserve(x.id,x.text,t);
  if(result.state!=='reserved')return reply(result,({replayed:200,conflict:409,'daily-limit':429,'storage-limit':503})[result.state]??400);
  this.state.waitUntil(this.run(x,t));
  return reply(result,202);
 }
 async run(x,started){
  try{
   const first=await this.engine.generate({role:'axi',input:x.text});
   if(Date.now()-started>15000||!this.log.appendReply(x.id,'axi',first,Date.now()))throw Error('first-unusable');
   const second=await this.engine.generate({role:'oni',input:x.text,prior:first});
   if(Date.now()-started>15000||!this.log.appendReply(x.id,'oni',second,Date.now()))throw Error('second-unusable');
  }catch{this.log.stop(x.id);}
 }
}
