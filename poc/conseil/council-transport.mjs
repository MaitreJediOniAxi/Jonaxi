const actors=new Set(['master','axi','oni','claude','hermes']);
const clientId=/^[a-zA-Z0-9_-]{1,128}$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export class CouncilLog {
 constructor(state) {
  this.store=state.storage;
  this.sql=this.store.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_events (seq INTEGER PRIMARY KEY AUTOINCREMENT, actor TEXT NOT NULL, client_id TEXT NOT NULL, body TEXT NOT NULL, created_at INTEGER NOT NULL, UNIQUE(actor,client_id))");
 }
 append(actor,id,body){
  if(!actors.has(actor)||typeof id!=='string'||!clientId.test(id)||typeof body!=='string'||!body.trim()||new TextEncoder().encode(body).length>65536)return reply({error:'invalid-event'},400);
  const x=this.store.transactionSync(()=>{
   const prior=this.sql.exec("SELECT seq,actor,client_id,body,created_at FROM council_events WHERE actor=? AND client_id=?",actor,id).toArray()[0];
   if(prior)return prior.body===body?{event:prior,replayed:true}:null;
   const event=this.sql.exec("INSERT INTO council_events(actor,client_id,body,created_at) VALUES(?,?,?,?) RETURNING seq,actor,client_id,body,created_at",actor,id,body,Date.now()).toArray()[0];
   return {event,replayed:false};
  });
  return x?reply(x,x.replayed?200:201):reply({error:'event-id-conflict'},409);
 }
 history(after){
  if(!Number.isSafeInteger(after)||after<0)return reply({error:'invalid-cursor'},400);
  return reply({events:this.sql.exec("SELECT seq,actor,client_id,body,created_at FROM council_events WHERE seq>? ORDER BY seq LIMIT 100",after).toArray()});
 }
}
async function boundedJSON(request,limit=70000) {
 if(!request.body)return null;
 const rd=request.body.getReader(), chunks=[];
 let n=0;
 try {
  for(;;){const {value,done}=await rd.read();if(done)break;n+=value.length;if(n>limit){void rd.cancel().catch(()=>{});return null;}chunks.push(value);}
  const bytes=new Uint8Array(n);let off=0;for(const x of chunks){bytes.set(x,off);off+=x.length;}
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 }catch{return null;}
}
export class CouncilLedger {
 constructor(state){this.log=new CouncilLog(state);}
 async fetch(request){
  const u=new URL(request.url);
  // This entry point exists only on the private DO binding, not on the public worker.
  if(u.pathname==='/append'&&request.method==='POST'){
   const v=await boundedJSON(request,410000);
   return v?this.log.append(v.actor,v.clientId,v.body):reply({error:'invalid-json'},400);
  }
  if(u.pathname==='/history'&&request.method==='GET'){
   const raw=u.searchParams.get('after')??'0';
   return this.log.history(/^\d{1,16}$/.test(raw)?Number(raw):NaN);
  }
  return reply({error:'not-found'},404);
 }
}
export function makeCouncilEndpoint({authenticate,authorize,ledgerFor,origin,councilId,pollMs=250,idlePollMs=pollMs,streamMs=20000,heartbeatMs=0,retryMs=0}) {
 const enc=new TextEncoder();
 return async function endpoint(request) {
  const u=new URL(request.url);
  if(u.origin!==origin||u.pathname!=='/api/p0/council')return reply({error:'not-found'},404);
  if(!['GET','POST'].includes(request.method))return reply({error:'method'},405);
  const action=request.method==='POST'?'message':'read';
  const identity=async()=>{
   try{const p=await authenticate(request);return authorize(p,{councilId},action)?p:null;}catch{return null;}
  };
  const principal=await identity();
  if(!principal)return reply({error:'not-authorized'},403);
  const ledger=ledgerFor(councilId);
  if(action==='message'){
   if(request.headers.get('Origin')!==origin)return reply({error:'origin'},403);
   if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return reply({error:'type'},415);
   const v=await boundedJSON(request,410000);
   if(!v)return reply({error:'invalid-event'},400);
   const fresh=await identity();
   if(!fresh||fresh.actor!==principal.actor)return reply({error:'not-authorized'},403);
   return ledger.fetch('https://council.internal/append',{method:'POST',body:JSON.stringify({actor:principal.actor,clientId:v.clientId,body:v.body})});
  }
  const raw=request.headers.get('Last-Event-ID')??u.searchParams.get('after')??'0';
  if(!/^\d{1,16}$/.test(raw)||!Number.isSafeInteger(Number(raw)))return reply({error:'invalid-cursor'},400);
  let cursor=Number(raw), timer, canceled=false;
  const deadline=Date.now()+streamMs;
  let lastWrite=Date.now();
  const stream=new ReadableStream({
   start(controller){
    controller.enqueue(enc.encode(': connected\n\n'));
    if(Number.isSafeInteger(retryMs)&&retryMs>0)controller.enqueue(enc.encode('retry: '+retryMs+'\n\n'));
    const tick=async()=>{
      try{
       if(canceled)return;
       const current=await identity();
       if(canceled)return;
       if(Date.now()>=deadline||!current||current.actor!==principal.actor){controller.close();return;}
       const page=await ledger.fetch('https://council.internal/history?after='+cursor);
       if(!page.ok)throw Error('history');
       const {events}=await page.json();
       const again=await identity();
       if(canceled)return;
       if(Date.now()>=deadline||!again||again.actor!==principal.actor){controller.close();return;}
       let emitted=false;
       for(const event of events){
        if(event.seq<=cursor)continue;
        controller.enqueue(enc.encode('id: '+event.seq+'\ndata: '+JSON.stringify(event)+'\n\n'));
        cursor=event.seq;emitted=true;lastWrite=Date.now();
       }
       if(!emitted&&heartbeatMs>0&&Date.now()-lastWrite>=heartbeatMs){
        // A comment keeps the response flowing without advancing Last-Event-ID.
        controller.enqueue(enc.encode(': heartbeat\n\n'));lastWrite=Date.now();
       }
       const remaining=deadline-Date.now();
       if(remaining<=0){controller.close();return;}
       const interval=events.length>=100?0:(emitted?pollMs:idlePollMs);
       timer=setTimeout(tick,Math.min(interval,remaining));
      }catch{if(!canceled)controller.close();}
    };
    void tick();
   },
   cancel(){canceled=true;clearTimeout(timer);}
  });
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store, no-transform','X-Content-Type-Options':'nosniff'}});
 };
}
