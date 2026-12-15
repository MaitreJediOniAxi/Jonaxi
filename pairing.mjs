// Call only behind verified same-origin WebAuthn login, not from a public handler.
// An operator must first approve the fingerprint delivered by the intended tester
// in the existing trusted Actions channel. Never log the browser-held secret.
export async function redeemVerifiedPairing({origin,env,credentialId,deviceProof,now}){
 if(origin!=='https://jonaxi-test.damiendethoor.workers.dev'||
   env.JONAXI_TEST_MODE!=='true'||env.P0_COUNCIL_INLINE_FIXTURE!=='true'||
   env.P0_COUNCIL_PAIRING!=='true'||!env.P0_COUNCIL_GRANTS||
   typeof credentialId!=='string'||!/^[A-Za-z0-9_-]{1,1024}$/.test(credentialId)||
   typeof deviceProof!=='string'||!/^[a-f0-9]{64}$/.test(deviceProof)||
   !Number.isSafeInteger(now))return false;
 const encoder=new TextEncoder();
 const sha256=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(v))),x=>x.toString(16).padStart(2,'0')).join('');
 const [fingerprint,digest]=await Promise.all([sha256(deviceProof),sha256(credentialId)]);
 try{
  const result=await env.P0_COUNCIL_GRANTS.prepare(
   'UPDATE council_test_pair_approvals SET consumed_at=?, verified_credential_digest=? WHERE fingerprint=? AND consumed_at IS NULL AND approved_at<=? AND pending_until>?'
  ).bind(now,digest,fingerprint,now,now).run();
  return result.meta.changes===1;
 }catch{return false;}
}
