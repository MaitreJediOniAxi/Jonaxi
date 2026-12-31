const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
const G='jonaxi_continuity_grants_v4',R='jonaxi_continuity_receipts_v4',E='jc_axi_key_epoch_v1',N='jc_axi_nonce_v1';
const now=()=>Date.now();
const req=(ok,msg)=>{if(!ok)throw Error(msg)};
const countsEq=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const counts=s=>s.map(x=>x.length);
async function snapshotWith(all){
  // Bounded neutral refs only; no payload/text retrieval.
  const grants=await all('SELECT event_ref,proof_ref,digest,revision,revoked,expires_ms FROM '+G+' ORDER BY event_ref LIMIT 20');
  const receipts=await all('SELECT event_ref,proof_ref,digest,grant_revision FROM '+R+' ORDER BY event_ref LIMIT 20');
  const epochs=await all('SELECT epoch,active FROM '+E+' ORDER BY epoch LIMIT 20');
  const nonces=await all('SELECT nonce_hash,epoch,completed,event_ref FROM '+N+' ORDER BY nonce_hash LIMIT 20');
  req([grants,receipts,epochs,nonces].every(x=>x.length<20),'unexpected-size');
  return [grants,receipts,epochs,nonces];
 }
async function validateBaseline(all){
 const baseline=await snapshotWith(all);
 req(countsEq(counts(baseline),[4,1,1,1]),'phase-a-counts-mismatch');
 const expected=[];for(const label of ['POSITIVE','EXPIRE','REVOKE','BAD']){
  const event_ref='RUN-V4-'+(await hash('SYNTHETIC-QUAL-EVENT-'+label)).toUpperCase(),proof_ref='PROOF-V4-AXI-ROUTINE-'+(await hash('SYNTHETIC-QUAL-PROOF-'+label)).toUpperCase();
  const payload=JSON.stringify({stream:'mail',eventRef:event_ref,scheduledAt:null,observedAt:'2026-01-01T00:00:00.000Z',nextAt:null,trigger:'manual',state:'verified',reason:'none',metrics:{folders:0},proofRef:proof_ref});
  expected.push({event_ref,proof_ref,digest:await hash(payload),revision:label==='REVOKE'?2:1,revoked:label==='REVOKE'?1:0});
 }
 req(baseline[0].every(x=>expected.some(e=>Object.keys(e).every(k=>e[k]===x[k]))&&Number.isSafeInteger(x.expires_ms)&&x.expires_ms>0)
 &&baseline[1][0].event_ref===expected[0].event_ref&&baseline[1][0].proof_ref===expected[0].proof_ref&&baseline[1][0].digest===expected[0].digest&&baseline[1][0].grant_revision===1
 &&baseline[2][0].epoch===9001&&baseline[2][0].active===0&&baseline[3][0].epoch===9001&&baseline[3][0].completed===1&&baseline[3][0].event_ref===expected[0].event_ref&&baseline[3][0].nonce_hash==='3ad3db9913ba87dfd4607466406b6e400caad8be607f92e3da739e8cb39a818c','phase-a-identity-mismatch');

 const time0=now(),clock=(await all("SELECT CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER) AS ms"))[0]?.ms;
 req(Number.isSafeInteger(clock)&&clock>=time0-2000&&clock<=now()+2000,'sql-clock-outside-window');

 return {counts:counts(baseline),fingerprint:await hash(JSON.stringify(baseline)),clockMs:clock};
}
// Read-only API, no prepare/run/batch mutations. A baseline is NOT remote identity proof.
export async function preflight(db){
 req(db?.prepare,'missing-binding');
 return validateBaseline(async(q,...params)=>{
  req(/^SELECT /i.test(q),'read-only-query-required');
  const r=await db.prepare(q).bind(...params).all();
  req(r?.success===true&&Array.isArray(r.results)&&Number.isSafeInteger(r.meta?.rows_read)&&r.meta.rows_read>=0&&r.meta?.rows_written===0,'preflight-read-unconfirmed');
  return r.results;
 });
}
