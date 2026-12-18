import { productionGateway, origin, path, LiveCouncilService } from './service.mjs';
const room='jonaxi-owner-council-live-v1';
const fixture='Essai fictif. Réponds simplement que la reprise ne doit pas créer un doublon.';
const id='22170000000000000000000000000001';
const inOrigin='https://council-live.internal';
const isRun=r=>new URL(r.url).pathname==='/run';
const sha=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const json=(val,status=200)=>Response.json(val,{status,headers:{'Cache-Control':'no-store'}});
const deny=()=>json({error:'not-found'},404);
class FixtureRegistry extends LiveCouncilService {
 async fetch(r){
  if(isRun(r)){
   const t=await r.clone().json();
   if(t.id!==id)return deny();
   const k='smoke-only-drop';
   const first=this.state.storage.transactionSync(()=>{
    const sql=this.state.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS smoke_once(k TEXT PRIMARY KEY)');
    if(sql.exec('SELECT k FROM smoke_once WHERE k=?',k).toArray().length)return false;
    sql.exec('INSERT INTO smoke_once VALUES (?)',k);
    return true;
   });
   if(first)return new Response(null,{status:503});
  }
  return super.fetch(r);
 }
}
export {FixtureRegistry};
export default {async fetch(r,e,ctx){
 const u=new URL(r.url);
 if(u.pathname==='/health'&&r.method==='GET'&&!u.search)return json({mode:'isolated-fiction-only',candidate:'0b6c656',ai:typeof e.AI?.run==='function'});
 if(u.pathname!=='/recette' || !/^[a-f0-9]{64}$/.test(e.SMOKE_HASH??'') || Date.now()>Date.parse(e.SMOKE_EXPIRES??'') || !Number.isFinite(Date.parse(e.SMOKE_EXPIRES??'')) || !['POST','GET'].includes(r.method)) return deny();
 const key=r.headers.get('x-jonaxi-smoke')??'';
 if(!/^[a-f0-9]{64}$/.test(key)||await sha(key)!==e.SMOKE_HASH)return deny();
 const gateway=productionGateway({enabled:true,ownerSession:async()=>true,rooms:e.COUNCIL_LIVE_ROOMS,waitUntil:p=>ctx.waitUntil(p)});
 if(r.method==='POST'&&!u.search)return gateway(new Request(origin+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id,text:fixture})}));
 if(r.method!=='GET'||!/^(|\?after=(0|[1-9][0-9]{0,8}))$/.test(u.search))return deny();
 const res=await gateway(new Request(origin+path+(u.search||'?after=0')));
 const x=await res.json();
 return json({items:x.items?.map(i=>({seq:i.seq,role:i.role,created:i.created,nonempty:!!i.body})),cursor:x.cursor,more:x.more},res.status);
}};
