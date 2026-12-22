/** Private, single-room production candidate; import only from the authenticated service. */
import {MAX_COUNCIL_FILE_BYTES} from './attachments.mjs';
const FILE_DAY_LIMIT=4*1024*1024,FILE_TOTAL_LIMIT=16*1024*1024;
const ROW_LIMIT=3000;
const TURN_LIMIT=8; // reserves up to 16 model attempts UTC/day; not a billing guarantee
const utf8=new TextEncoder();
const bounded=(x,n)=>typeof x==='string'&&x.trim()===x&&x.length>0&&utf8.encode(x).length<=n;
export class LiveCouncilJournal {
 constructor(storage,withAttachments=false){
  this.storage=storage;
  this.withAttachments=withAttachments;
  this.sql=storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_messages(seq INTEGER PRIMARY KEY AUTOINCREMENT, turn TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('maitre','axi','oni')), body TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(turn,role))");
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_turns(id TEXT PRIMARY KEY, day TEXT NOT NULL, phase TEXT NOT NULL CHECK(phase IN ('pending','done','stopped')), created INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_claims(turn TEXT PRIMARY KEY NOT NULL)");
  if(withAttachments){
   this.sql.exec("CREATE TABLE IF NOT EXISTS council_live_attachments(turn TEXT PRIMARY KEY NOT NULL, day TEXT NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL, size INTEGER NOT NULL, sha256 TEXT NOT NULL, data BLOB NOT NULL)");
   this.sql.exec("CREATE INDEX IF NOT EXISTS council_live_attachments_day ON council_live_attachments(day)");
  }
 }
 select(q,...args){return this.sql.exec(q,...args).toArray();}
 reserve(id,body,now,attachment=null){
  if(typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id)||(!bounded(body,1200)&&!(attachment&&body===''))||!Number.isSafeInteger(now)||now<0)return {state:'invalid'};
  if(attachment&&!this.withAttachments)return {state:'invalid'};
  const day=new Date(now).toISOString().slice(0,10);
  return this.storage.transactionSync(()=>{
   const [prior]=this.select("SELECT t.phase,m.body FROM council_live_turns t JOIN council_live_messages m ON m.turn=t.id AND m.role='maitre' WHERE t.id=?",id);
   if(prior){
    const [existing]=this.withAttachments?this.select("SELECT name,type,size,sha256 FROM council_live_attachments WHERE turn=?",id):[];
    const sameFile=(!existing&&!attachment)||Boolean(existing&&attachment&&['name','type','size','sha256'].every(k=>existing[k]===attachment[k]));
    return prior.body===body&&sameFile?{state:'replayed',phase:prior.phase}:{state:'conflict'};
   }
   if(this.select("SELECT count(*) AS n FROM council_live_turns WHERE day=?",day)[0].n>=TURN_LIMIT)return {state:'daily-limit'};
   if(this.select("SELECT count(*) AS n FROM council_live_turns")[0].n*3+3>ROW_LIMIT)return {state:'storage-limit'};
   if(attachment){
    const {size,data,name,type,sha256}=attachment;
    if(!Number.isSafeInteger(size)||size<=0||size>MAX_COUNCIL_FILE_BYTES||!(data instanceof ArrayBuffer)||data.byteLength!==size||
       typeof name!=='string'||!/^[a-zA-Z0-9 _-]{1,60}\.(?:png|jpg|pdf)$/.test(name)||
       !['image/png','image/jpeg','application/pdf'].includes(type)||!(/^[a-f0-9]{64}$/).test(sha256))return {state:'invalid'};
    if(this.select("SELECT COALESCE(SUM(size),0) AS n FROM council_live_attachments WHERE day=?",day)[0].n+size>FILE_DAY_LIMIT)return {state:'file-daily-limit'};
    if(this.select("SELECT COALESCE(SUM(size),0) AS n FROM council_live_attachments")[0].n+size>FILE_TOTAL_LIMIT)return {state:'file-storage-limit'};
    this.select("INSERT INTO council_live_attachments(turn,day,name,type,size,sha256,data) VALUES (?,?,?,?,?,?,?)",id,day,name,type,size,sha256,data);
   }
   this.select("INSERT INTO council_live_turns VALUES (?,?,?,?)",id,day,body===''?'done':'pending',now);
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
 attachment(id){
  if(!this.withAttachments||typeof id!=='string'||!/^[a-f0-9]{32}$/.test(id))return null;
  return this.select("SELECT name,type,size,sha256,data FROM council_live_attachments WHERE turn=?",id)[0]??null;
 }
 history(after=0,withAttachments=false){
  if(!Number.isSafeInteger(after)||after<0)return null;
  const rows=this.select("SELECT seq,turn,role,body,created FROM council_live_messages WHERE seq>? ORDER BY seq LIMIT 51",after);
  const items=rows.slice(0,50).map(row=>{
   if(!this.withAttachments||!withAttachments||row.role!=='maitre')return row;
   const [attachment]=this.select("SELECT name,type,size,sha256 FROM council_live_attachments WHERE turn=?",row.turn);
   return attachment?{...row,attachment}:row;
  });
  return {items,cursor:items.at(-1)?.seq??after,more:rows.length>50};
 }
}
