const hex=/^[a-f0-9]{64}$/;
export function enabled(env){
 return env.JONAXI_TEST_MODE!=='true'&&env.COUNCIL_LIVE_ENABLED==='true'&&
  env.COUNCIL_FREE_PLAN_VERIFIED==='true'&&(env.COUNCIL_OWNER_DB_PINNED==='true'||hex.test(env.COUNCIL_OWNER_CREDENTIAL_SHA256??''))&&
  !!env.AUTH_DB&&!!env.COUNCIL_LIVE_ROOMS;
}
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(data))), x=>x.toString(16).padStart(2,'0')).join('');
export async function registerVerifiedOwner(env,credentialId,token,now=Math.floor(Date.now()/1000)){
 const proveOnly=env.JONAXI_TEST_MODE!=='true'&&env.COUNCIL_OWNER_PROOF_ONLY==='true'&&env.COUNCIL_OWNER_DB_PINNED==='true'&&!!env.AUTH_DB&&!!env.COUNCIL_LIVE_ROOMS;
 if((!enabled(env)&&!proveOnly)||typeof credentialId!=='string'||!credentialId||credentialId.length>1024||!hex.test(token??''))return false;
 const db=env.AUTH_DB;
 if(env.COUNCIL_OWNER_DB_PINNED==='true'){
  const pin=await db.prepare(`SELECT 1 FROM council_live_owner_credential p JOIN passkeys a ON a.id=p.credential_id WHERE p.slot=1 AND p.credential_id=?`).bind(credentialId).first();
  if(!pin)return false;
 }else if(await sha(credentialId)!==env.COUNCIL_OWNER_CREDENTIAL_SHA256)return false;
 const digest=await sha(token);
 // Called only after the existing verified WebAuthn flow created this session.
 const result=await db.prepare(`INSERT OR IGNORE INTO council_live_owner_sessions(token_hash,expires_at)
  SELECT token_hash,min(expires_at,?) FROM auth_sessions WHERE token_hash=? AND expires_at>?`)
 .bind(now+3600,digest,now).run();
 return result.meta.changes===1;
}
export async function verifiedOwner(env,token,now=Math.floor(Date.now()/1000)){
 if(!enabled(env)||!hex.test(token??''))return false;
 try{
  return Boolean(await env.AUTH_DB.prepare(`SELECT 1 FROM council_live_owner_sessions o
   JOIN auth_sessions a ON a.token_hash=o.token_hash WHERE o.token_hash=? AND min(o.expires_at,a.expires_at)>?
   ${env.COUNCIL_OWNER_DB_PINNED==='true'? ' AND EXISTS (SELECT 1 FROM council_live_owner_credential p JOIN passkeys k ON k.id=p.credential_id WHERE p.slot=1)' : ''}`)
  .bind(await sha(token),now).first());
 }catch{return false;}
}
