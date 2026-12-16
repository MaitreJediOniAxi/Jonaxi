/** TEST candidate only. No transport, model or tool calls. Keep the legacy Council bridge separate. */
const enc=new TextEncoder();
const exact=/^[a-f0-9]{32}$/;
const recipients=new Set(['axi','oni']);
const kinds=new Set(['message','consigne']);
const lifetime=24*60*60*1000;
const bounded=(s,max)=>typeof s==='string' && s.trim()===s && s.length>0 && enc.encode(s).length<=max;
export function nativeDraft(value) {
 if(!value||typeof value!=='object'||Object.keys(value).sort().join()!=='body,id,kind,recipient')return null;
 const {id,recipient,kind,body}=value;
 if(typeof id!=='string'||!exact.test(id)||!recipients.has(recipient)||!kinds.has(kind)||!bounded(body,1200))return null;
 return {id,recipient,kind,body};
}
export function explicitNativeDraft(value,id) {
 const m=typeof value==='string'?value.match(/^@(Axi|Oni)(?:\s*[:,]\s*|\s+)([\s\S]+)$/i):null;
 if(!m)return null;
 return nativeDraft({id,recipient:m[1].toLowerCase(),kind:'message',body:m[2].trim()});
}
export class NativeRelayJournal {
 constructor(storage){
  this.storage=storage;this.sql=storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS council_native_relay(id TEXT PRIMARY KEY, recipient TEXT NOT NULL, kind TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, seen INTEGER, answer TEXT, answered INTEGER)");
 }
 rows(q,...args){return this.sql.exec(q,...args).toArray();}
 row(id){return typeof id==='string'&&exact.test(id)?this.rows('SELECT * FROM council_native_relay WHERE id=?',id)[0]:null;}
 reserve(draft,now,ownerVerified){
  const x=nativeDraft(draft);
  if(ownerVerified!==true||!x||!Number.isSafeInteger(now)||now<0||now>Number.MAX_SAFE_INTEGER-lifetime)return {status:'refused'};
  return this.storage.transactionSync(()=>{
   const row=this.row(x.id);
   if(row)return ['recipient','kind','body'].every(k=>row[k]===x[k])?this.status(x.id,now,true):{status:'conflict'};
   if(this.rows('SELECT count(*) AS n FROM council_native_relay WHERE created>?',now-lifetime)[0].n>=8)return {status:'limit'};
   if(this.rows('SELECT count(*) AS n FROM council_native_relay')[0].n>=2000)return {status:'limit'};
   this.rows('INSERT INTO council_native_relay(id,recipient,kind,body,created,expires) VALUES (?,?,?,?,?,?)',x.id,x.recipient,x.kind,x.body,now,now+lifetime);
   return this.status(x.id,now,true);
  });
 }
 // authenticatedPrincipal must be derived by the adapter, never from a request field.
 offer(id,now,authenticatedPrincipal){
  if(!recipients.has(authenticatedPrincipal)||!Number.isSafeInteger(now))return null;
  const row=this.row(id);
  if(!row||row.recipient!==authenticatedPrincipal||now<row.created||now>=row.expires||row.answer!==null)return null;
  return {id,recipient:row.recipient,kind:row.kind,body:row.body,executionAuthorized:false};
 }
 acknowledge(id,now,authenticatedPrincipal){
  if(!recipients.has(authenticatedPrincipal)||!Number.isSafeInteger(now))return {status:'refused'};
  return this.storage.transactionSync(()=>{
   const row=this.row(id);
   if(!row||row.recipient!==authenticatedPrincipal||now<row.created||now>=row.expires)return {status:'refused'};
   if(row.seen===null)this.rows('UPDATE council_native_relay SET seen=? WHERE id=? AND seen IS NULL',now,id);
   return this.status(id,now,true);
  });
 }
 answer(id,now,authenticatedPrincipal,body){
  if(!recipients.has(authenticatedPrincipal)||!Number.isSafeInteger(now)||!bounded(body,1200))return {status:'refused'};
  return this.storage.transactionSync(()=>{
   const row=this.row(id);
   if(!row||row.recipient!==authenticatedPrincipal||row.seen===null||now<row.seen||now>=row.expires)return {status:'refused'};
   if(row.answer!==null)return row.answer===body?this.status(id,now,true):{status:'conflict'};
   this.rows('UPDATE council_native_relay SET answer=?, answered=? WHERE id=? AND answer IS NULL',body,now,id);
   return this.status(id,now,true);
  });
 }
 status(id,now,ownerVerified){
  if(ownerVerified!==true||!Number.isSafeInteger(now))return {status:'refused'};
  const row=this.row(id);
  if(!row||now<row.created)return {status:'refused'};
  if(row.answer!==null)return {id,recipient:row.recipient,status:'answered',receivedAt:row.seen,answeredAt:row.answered,answer:row.answer};
  if(now>=row.expires)return {id,recipient:row.recipient,status:'expired'};
  return row.seen===null?{id,recipient:row.recipient,status:'queued'}:{id,recipient:row.recipient,status:'received',receivedAt:row.seen};
 }
}
