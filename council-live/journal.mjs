/** Private, single-room production candidate; import only from the authenticated service. */
const ROW_LIMIT=3000;
const TURN_LIMIT=8; // reserves up to 16 model attempts UTC/day; not a billing guarantee
const utf8=new TextEncoder();
const bounded=(x,n)=>typeof x==='string'&&x.trim()===x&&x.length>0&&utf8.encode(x).length<=n;
export class LiveCouncilJournal {
 constructor(storage){
  this.storage=storage;
  this.sql=storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_messages(seq INTEGER PRIMARY KEY AUTOINCREMENT, turn TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('maitre','axi','oni')), body TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(turn,role))");
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_turns(id TEXT PRIMARY KEY, day TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('pending','done','stopped')), created INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_claims(turn TEXT PRIMARY KEY NOT NULL)");
 }
 select(q,...args){return this.sql.exec(q,...args).toArray();}
 reserve(id,body,now){
  if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||!bounded(body,1200)||!Number.isSafeInteger(now)||now<0)return {state:'invalid'};
  const day=new Date(now).toISOString().slice(0,10);
  return this.storage.transactionSync(()=>{
   const [prior]=this.select("SELECT t.phase,m.body FROM council_live_turns t JOIN council_live_messages m ON m.turn=t.id AND m.role='maitre' WHERE t.id=?",id);
   if(prior)return prior.body===body?{state:'replayed',phase:prior.phase}:{state:'conflict'};
   if(this.select("SELECT count(*) AS n FROM council_live_turns WHERE day=?",day)[0].n>=TURN_LIMIT)return {state:'daily-limit'};
   if(this.select("SELECT count(*) AS n FROM council_live_turns")[0].n*3+3>ROW_LIMIT)return {state:'storage-limit'};
   this.select("INSERT INTO council_live_turns VALUES (?,?,'pending',?)",id,day,now);
   this.select("INSERT INTO council_live_messages(turn,role,body,created) VALUES (?,'maitre',?,?)",id,body,now);
   return {state:'reserved'};
  });
 }
 claim(id,now){
  return this.storage.transactionSync(()=>{
   const [r]=this.select("SELECT t.created,m.body FROM council_live_turns t JOIN council_live_messages m ON m.turn=t.id AND m.role='maitre' WHERE t.id=? AND t.phase='pending' AND NOT EXISTS (SELECT 1 FROM council_live_claims c WHERE c.turn=t.id)",id);
   if(!r)return null;
   if(now-r.created>=15000){this.stop(id);return null;}
   this.select("INSERT INTO council_live_claims VALUES (?)",id);
   return r;
  });
 }
 appendReply(id,role,body,now){
  if(!['axi','oni'].includes(role)||!bounded(body,1200)||!Number.isSafeInteger(now)||now<0)return false;
  return this.storage.transactionSync(()=>{
   const [turn]=this.select("SELECT phase,created FROM council_live_turns WHERE id=?",id);
   if(turn?.phase!=='pending'||now<turn.created)return false;
   const rows=this.select("SELECT role,created FROM council_live_messages WHERE turn=? ORDER BY seq",id);
   if(rows.map(x=>x.role).join(',')!==(role==='axi'?'maitre':'maitre,axi')||now<rows.at(-1).created)return false;
   this.select("INSERT INTO council_live_messages(turn,role,body,created) VALUES (?,?,?,?)",id,role,body,now);
   if(role==='oni')this.select("UPDATE council_live_turns SET phase='done' WHERE id=? AND phase='pending'",id);
   return true;
  });
 }
 stop(id){this.select("UPDATE council_live_turns SET phase='stopped' WHERE id=? AND phase='pending'",id);}
 history(after=0){
  if(!Number.isSafeInteger(after)||after<0)return null;
  const rows=this.select("SELECT seq,turn,role,body,created FROM council_live_messages WHERE seq>? ORDER BY seq LIMIT 51",after);
  const items=rows.slice(0,50);
  return {items,cursor:items.at(-1)?.seq??after,more:rows.length>50};
 }
}
