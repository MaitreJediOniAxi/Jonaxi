import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {enabled,registerVerifiedOwner,verifiedOwner} from './owner.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE auth_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);');
 db.exec(readFileSync(new URL('./owner-schema.sql',import.meta.url),'utf8'));
 const AUTH_DB={prepare(sql){const stmt=db.prepare(sql);return {bind(...v){return {first:()=>stmt.get(...v),run:()=>({meta:{changes:stmt.run(...v).changes}})};}};}};
 return {db,env:{COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_OWNER_CREDENTIAL_SHA256:hash('fictif-owner'),AUTH_DB,COUNCIL_LIVE_ROOMS:{}}};
}
test('an existing live generic session is insufficient; requires verified scoped owner login',async()=>{
 const {db,env}=setup();const token='9'.repeat(64);
 db.prepare('INSERT INTO auth_sessions VALUES (?,?)').run(hash(token),1140);
 assert.equal(await verifiedOwner(env,token,1000),false);
 assert.equal(await registerVerifiedOwner(env,'different-fictitious-device',token,1000),false);
 assert.equal(await registerVerifiedOwner(env,'fictif-owner',token,1000),true);
 assert.equal(await verifiedOwner(env,token,1000),true);
 assert.equal(await verifiedOwner(env,token,1140),false);
 db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(hash(token));
 assert.equal(await verifiedOwner(env,token,1000),false);
});
test('off in TEST, without owner binding, or when zero-cost configuration is unverified',async()=>{
 const {env}=setup();
 assert.equal(enabled(env),true);
 for(const patch of [{JONAXI_TEST_MODE:'true'},{COUNCIL_OWNER_CREDENTIAL_SHA256:''},{COUNCIL_FREE_PLAN_VERIFIED:'false'},{COUNCIL_LIVE_ROOMS:null},{COUNCIL_LIVE_ENABLED:'false'}])assert.equal(enabled({...env,...patch}),false);
});
