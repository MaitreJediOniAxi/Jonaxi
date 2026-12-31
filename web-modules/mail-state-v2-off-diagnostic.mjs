// Preparation locale. No HTTP entrypoint/deployment or production binding here.
import {schemaContract} from './schema-contract.mjs';
const diagnostic='mail-state-v2-off-v1';
const origins={worker:'https://jonaxi-api.damiendethoor.workers.dev',site:'https://jonaxi-mail-state-v2.scentedivy65.chatgpt.site'};
const paths={worker:'/api/mail/state-v2/status',site:'/'};
const SQL_NOW="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))),x=>x.toString(16).padStart(2,'0')).join('');
const off=e=>e===undefined||e==='false';
function configOff(role,e){
 if(role==='worker')return e.JONAXI_ENABLE_MAIL_STATE_V2==='false'&&e.JONAXI_MAIL_STATE_V2_READ_MODE==='off'&&e.JONAXI_MAIL_STATE_V2_UNREAD_MODE==='off'&&e.JONAXI_MAIL_STATE_V2_UNREAD_AUTHORIZED==='false'&&e.JONAXI_TEST_MODE!=='true';
 return e.JONAXI_TEST_MODE!=='true'&&['MAIL_STATE_V2_CATALOG_ENABLED','MAIL_STATE_V2_EVENT_READ_ENABLED','MAIL_STATE_V2_EVENT_UNREAD_ENABLED','MAIL_STATE_V2_SUBSCRIPTION_READ_ENABLED','MAIL_STATE_V2_SUBSCRIPTION_UNREAD_ENABLED','MAIL_STATE_V2_UNREAD_AUTHORIZED','MAIL_STATE_V2_V1_FROZEN'].every(k=>off(e[k]));
}
function response(data,status=200){return Response.json(data,{status,headers:{'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer'}})}
const fail=()=>response({ok:false,error:'Qualification non confirmée'},503);
function result(r,n){
 if(r?.success!==true||!Array.isArray(r.results)||(n!==undefined&&r.results.length!==n))throw Error('SQL response');
 if(r.meta?.changes!==0||r.meta?.rows_written!==0||!Number.isSafeInteger(r.meta?.rows_read)||r.meta.rows_read<0)throw Error('SQL reads unconfirmed');
 return r.results;
}
const finiteClock=x=>Number.isSafeInteger(x)&&x>0;
const clockOK=(t,start,end)=>finiteClock(t)&&t>=start-2000&&t<=end+2000;
function normalizeSchema(rows){return rows.map(r=>{
 if(!r||Object.keys(r).sort().join(',')!=='name,sql,tbl_name,type'||typeof r.name!=='string'||typeof r.tbl_name!=='string'||!['table','index'].includes(r.type)||typeof r.sql!=='string'||r.sql.length>8192)throw Error('schema');
 return {name:r.name,type:r.type,tbl_name:r.tbl_name,sql:r.sql.replace(/\s+/g,' ').trim()};
});}
// Called only within an independently identity-verified and explicitly authorized
// existing owner-authenticated surface. Caller must provide server-side owner proof,
// never a client header/boolean from the request. This module has no default route.
export async function inspectD1(req,e,{role,owner=async()=>false,now=()=>Date.now(),sourceRelease=role==='worker'?'V1.49.150':'catalogue-v2-off'}={}){
 if(!Object.hasOwn(origins,role)||!e)return response({ok:false},404);
 const url=new URL(req.url);
 if(url.origin!==origins[role]||url.pathname!==paths[role]||url.search!=='?diagnostic='+diagnostic||url.hash||req.method!=='GET'||req.body||req.headers.has('Authorization')||req.headers.has('OAI-Sites-Authorization')||req.headers.get('Sec-Fetch-Site')==='cross-site'||(req.headers.has('Origin')&&req.headers.get('Origin')!==origins[role])||['X-Mail-State-V2-Time','X-Mail-State-V2-Nonce','X-Mail-State-V2-Mac'].some(h=>req.headers.has(h)))return response({ok:false},404);
 try{
  if(!configOff(role,e)||await owner()!==true)return response({ok:false},403);
  const db=role==='worker'?e.MAIL_STATE_V2_DB:e.DB;
  if(!db?.prepare||!db?.batch||role==='worker'&&[e.AUTH_DB,e.ACTION_FEEDBACK_DB,e.COUNCIL_GITHUB33_D1,e.COUNCIL_LIVE_ROOMS,e.CONTINUITY_QUALIFICATION_DB,e.CONTINUITY_DB,e.CONTINUITY_OPERATIONAL_DB].some(x=>x&&x===db))return fail();
  const {names,definitionHash,objects}=schemaContract[role], placeholders=names.map(()=>'?').join(',');
  const start=now();
  // Four or fewer known business-table existence tests and two pure synthetic SELECTs.
  // Never read data columns, V1 tables, subscription values, receipt details or secrets.
  const schema=normalizeSchema(result(await db.prepare('SELECT name,type,tbl_name,sql FROM sqlite_schema WHERE tbl_name IN ('+placeholders+') AND sql IS NOT NULL ORDER BY name LIMIT 16').bind(...names).all(),objects));
  if(await sha(JSON.stringify(schema))!==definitionHash)return fail();
  const stmts=names.map(name=>db.prepare('SELECT CASE WHEN EXISTS(SELECT 1 FROM '+name+' LIMIT 1) THEN 1 ELSE 0 END AS nonempty').bind());
  stmts.push(db.prepare('SELECT '+SQL_NOW+' AS ms,COUNT(*) AS n,SUM(value) AS sum FROM json_each(?)').bind('[2,3,5]'));
  stmts.push(db.prepare('SELECT '+SQL_NOW+' AS ms,(SELECT value FROM json_each(?) WHERE key=1) AS v').bind('[7,11,13]'));
  const r=await db.batch(stmts),end=now();
  if(!Array.isArray(r)||r.length!==stmts.length)return fail();
  for(let i=0;i<names.length;i++){const [x]=result(r[i],1);if(!x||Object.keys(x).join()!=='nonempty'||x.nonempty!==0)return fail();}
  const [a]=result(r[names.length],1),[b]=result(r[names.length+1],1);
  if(!a||!b||Object.keys(a).sort().join()!=='ms,n,sum'||Object.keys(b).sort().join()!=='ms,v'||a.n!==3||a.sum!==10||b.v!==11||!clockOK(a.ms,start,end)||!clockOK(b.ms,start,end)||b.ms<a.ms)return fail();
  return response({ok:true,contract:diagnostic,role,sourceRelease,schemaHash:definitionHash,emptyTables:names.length,readsOnly:true,syntheticSelectBatch:true,sqlClockMs:b.ms});
 }catch{return fail()}
}
