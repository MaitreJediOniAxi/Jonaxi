import {commandKey} from './receipt.mjs';
export const schema=`CREATE TABLE IF NOT EXISTS council_command_github33(
 id TEXT PRIMARY KEY CHECK(id='github-public-issue-33'), arrived_ms INTEGER NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','complete','failed')), result TEXT,
 CHECK((status='complete' AND result IS NOT NULL) OR (status!='complete' AND result IS NULL))
 )`;
export function openReceiptD1(db){
 if(!db?.prepare)throw TypeError('Dedicated receipt database required');
 const dbKey=k=>{if(k!==commandKey)throw Error('Incorrect receipt key');return k;};
 return {
   async get(k){
    const row=await db.prepare("SELECT status,result FROM council_command_github33 WHERE id=?").bind(dbKey(k)).first();
    return row?{status:row.status,result:row.result===null?null:JSON.parse(row.result)}:null;
   },
   async reserve(k,at){
    const out=await db.prepare("INSERT INTO council_command_github33 VALUES (?,?,'pending',NULL) ON CONFLICT(id) DO NOTHING").bind(dbKey(k),at).run();
    return out.meta.changes===1;
   },
   async finish(k,status,result){
    if(status!=='complete'&&status!=='failed')throw Error('Incorrect final state');
    const out=await db.prepare("UPDATE council_command_github33 SET status=?,result=? WHERE id=? AND status='pending'")
      .bind(status,status==='complete'?JSON.stringify(result):null,dbKey(k)).run();
    if(out.meta.changes!==1)throw Error('Receipt is not pending');
   }
 };
}
