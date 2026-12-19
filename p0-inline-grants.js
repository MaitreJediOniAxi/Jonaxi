import {rexAction} from './rex-app-adapter.mjs';
import {actionId} from './inapp-contract/resume.mjs';
export const freshIphoneAction='ACT-RECETTE-IPHONE-ENVOI-P0-20261216';
export const councilGitHubAction='ACT-RECETTE-CONSEIL-GITHUB-33';
export const owner='maitre-jedi';
export const clock=()=>Math.floor(Date.now()/1000);
export const sha256=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');

// Called only after WebAuthn has verified the credential and created a new session.
// This can renew an existing approved TEST enrollment, never create one.
export async function renewP0Grant(origin,env,credentialId,sessionToken,now=clock(),boundedActionId=actionId){
 if((boundedActionId!==actionId&&(env.P0_COUNCIL_NEW_SEND_TEST!=='true'||boundedActionId!=='ACT-RECETTE-NOUVEL-ENVOI-CONSEIL-TEST-20261216')&&(env.P0_COUNCIL_FRESH_IPHONE!=='true'||boundedActionId!==freshIphoneAction)&&(env.P0_COUNCIL_REX_APP!=='true'||boundedActionId!==rexAction)&&(env.P0_COUNCIL_GITHUB_READ!=='true'||boundedActionId!==councilGitHubAction))||
    origin!=='https://jonaxi-test.damiendethoor.workers.dev'||env.JONAXI_TEST_MODE!=='true'||
    env.P0_COUNCIL_INLINE_FIXTURE!=='true'||!env.P0_COUNCIL_GRANTS||
    typeof credentialId!=='string'||!credentialId||credentialId.length>1024||!(/^[a-f0-9]{64}$/).test(sessionToken??''))return false;
 const [credentialDigest,sessionDigest]=await Promise.all([sha256(credentialId),sha256(sessionToken)]);
 const r=await env.P0_COUNCIL_GRANTS.prepare(`INSERT INTO council_test_grants(session_digest,action_id,credential_digest,member_id,expires_at,revoked)
 SELECT ?,action_id,credential_digest,member_id,min(expires_at,?),0 FROM council_test_enrollments
 WHERE credential_digest=? AND member_id=? AND action_id=? AND revoked=0 AND expires_at>?
 ON CONFLICT(session_digest,action_id) DO NOTHING`).bind(sessionDigest,now+600,credentialDigest,owner,boundedActionId,now).run();
 return r.meta.changes===1;
}

export async function readP0Grant(db,digest,now=clock()){
 return db.prepare(`SELECT g.member_id,g.session_digest,g.action_id,min(g.expires_at,e.expires_at) AS expires_at,g.revoked
 FROM council_test_grants g JOIN council_test_enrollments e ON e.credential_digest=g.credential_digest AND e.action_id=g.action_id AND e.member_id=g.member_id
 WHERE g.session_digest=? AND g.action_id=? AND e.revoked=0 AND e.expires_at>?`).bind(digest,actionId,now).first();
}
