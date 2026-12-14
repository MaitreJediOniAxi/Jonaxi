const types=new Set(['image/png','image/jpeg','application/pdf']);
const token=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const hash=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
const maxFile=1024*1024,maxBytes=16*1024*1024,maxRows=1024;

// Internal TEST contract; intentionally no fetch method, public route, scan override or deletion.
export class PrivateAttachmentLedger {
 constructor(state){
  this.store=state.storage;
  this.sql=this.store.sql;
  this.sql.exec(`CREATE TABLE IF NOT EXISTS private_files (
    council TEXT NOT NULL, message TEXT NOT NULL, file TEXT NOT NULL, actor TEXT NOT NULL,
    type TEXT NOT NULL, size INTEGER NOT NULL, sha TEXT NOT NULL, scan TEXT NOT NULL CHECK(scan='pending'),
    bytes BLOB NOT NULL, PRIMARY KEY(council,message,file))`);
 }
 async putPending(record, input) {
  const {council,message,file,actor,type,sha}=record??{};
  if(![council,message,file,actor].every(token)||!council.startsWith('synthetic-')||
     !types.has(type)||!hex(sha)||!(input instanceof Uint8Array)||!input.length||input.length>maxFile)
    return {state:'refused'};
  const bytes=new Uint8Array(input);
  if(await hash(bytes)!==sha)return {state:'refused'};
  return this.store.transactionSync(()=>{
   const prior=this.sql.exec("SELECT actor,type,size,sha FROM private_files WHERE council=? AND message=? AND file=?",council,message,file).toArray()[0];
   if(prior)return {state:prior.actor===actor&&prior.type===type&&prior.size===bytes.length&&prior.sha===sha?'already-pending':'conflict'};
   const usage=this.sql.exec("SELECT count(*) AS rows,coalesce(sum(size),0) AS size FROM private_files").one();
   if(usage.rows>=maxRows||usage.size+bytes.length>maxBytes)return {state:'full'};
   this.sql.exec("INSERT INTO private_files(council,message,file,actor,type,size,sha,scan,bytes) VALUES(?,?,?,?,?,?,?,'pending',?)",
      council,message,file,actor,type,bytes.length,sha,bytes.buffer);
   return {state:'pending'};
  });
 }
 // Verify private stored originals without returning bytes or making quarantine downloadable.
 async verifyPending({council,message,file,sha}={}){
  if(![council,message,file].every(token)||!council.startsWith('synthetic-')||!hex(sha))return false;
  const row=this.sql.exec("SELECT bytes,size,sha FROM private_files WHERE council=? AND message=? AND file=? AND scan='pending'",council,message,file).toArray()[0];
  return !!row&&row.sha===sha&&row.bytes.byteLength===row.size&&await hash(row.bytes)===sha;
 }
}
