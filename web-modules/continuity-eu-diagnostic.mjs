import {preflight} from './continuity-eu-preflight.mjs';
export const contract='continuite-d1-eu-readonly-v1';
const origin='https://jonaxi-api.damiendethoor.workers.dev';
const response=(data,status)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(status)=>response({ok:false,error:'Diagnostic privé indisponible'},status);
export function continuityEuDiagnosticArmed(env,now=Date.now()){
 const s=env.JONAXI_CONTINUITY_EU_DIAGNOSTIC_UNTIL,ref=env.JONAXI_CONTINUITY_EU_DIAGNOSTIC_PROOF_REF;
 return env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_CONTINUITY_EU_DIAGNOSTIC_ENABLED==='true'&&typeof ref==='string'&&/^[A-Z0-9][A-Z0-9-]{7,119}$/.test(ref)&&typeof s==='string'&&/^\d{13}$/.test(s)&&Number(s)>now&&Number(s)-now<=1800000;
}
const selectBatchResult=r=>r?.success===true&&Array.isArray(r.results)&&r.results.length===1&&Number.isSafeInteger(r.meta?.rows_read)&&r.meta.rows_read>=0&&r.meta?.rows_written===0&&(r.meta?.changes===undefined||r.meta.changes===0);
export async function continuityEuDiagnostic(req,env,owner){
 const u=new URL(req.url);if(u.origin!==origin||u.pathname!=='/conseil/direct/status'||u.search!=='?diagnostic='+contract||req.method!=='GET'||req.body!==null||req.headers.has('Authorization')||req.headers.get('Sec-Fetch-Site')==='cross-site'||(req.headers.has('Origin')&&req.headers.get('Origin')!==origin)||!continuityEuDiagnosticArmed(env))return fail(404);
 if(!await owner())return fail(403);
 const db=env.CONTINUITY_QUALIFICATION_DB;
 if(!db?.prepare||!db?.batch||[env.AUTH_DB,env.COUNCIL_GITHUB33_D1,env.ACTION_FEEDBACK_DB,env.MAIL_STATE_V2_DB,env.CONTINUITY_DB,env.CONTINUITY_OPERATIONAL_DB,env.COUNCIL_LIVE_ROOMS].some(x=>x&&x===db))return fail(503);
 try{
  const proof=await preflight(db);if(!continuityEuDiagnosticArmed(env))return fail(503);
  const before=Date.now();const result=await db.batch([db.prepare('SELECT COUNT(*) AS n,SUM(value) AS total FROM json_each(?)').bind('[2,3,5]'),db.prepare("SELECT CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER) AS ms").bind()]);const after=Date.now();
  if(!Array.isArray(result)||result.length!==2||!result.every(selectBatchResult)||Object.keys(result[0].results[0]??{}).sort().join(',')!=='n,total'||Object.keys(result[1].results[0]??{}).join(',')!=='ms'||result[0].results[0]?.n!==3||result[0].results[0]?.total!==10||!Number.isSafeInteger(result[1].results[0]?.ms)||result[1].results[0].ms<before-2000||result[1].results[0].ms>after+2000||!continuityEuDiagnosticArmed(env))return fail(503);
  return response({ok:true,contract,counts:proof.counts,baselineFingerprint:proof.fingerprint,clockMs:proof.clockMs,selectBatchReadOnly:true},200);
 }catch{return fail(503);}
}
