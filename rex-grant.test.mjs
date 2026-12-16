import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {renewP0Grant,sha256} from './p0-inline-grants.js';
import {rexAction} from './rex-app-adapter.mjs';
const origin='https://jonaxi-test.damiendethoor.workers.dev', token='8'.repeat(64), now=1800;
async function setup({ttl=1200,revoked=0,member='maitre-jedi',action=rexAction}={}){
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE council_test_enrollments(credential_digest TEXT,member_id TEXT,action_id TEXT,expires_at INT,revoked INT); CREATE TABLE council_test_grants(session_digest TEXT,action_id TEXT,credential_digest TEXT,member_id TEXT,expires_at INT,revoked INT, UNIQUE(session_digest,action_id));');
 db.prepare('INSERT INTO council_test_enrollments VALUES(?,?,?,?,?)').run(await sha256('fake'),member,action,now+ttl,revoked);
 const env={P0_COUNCIL_REX_APP:'true',JONAXI_TEST_MODE:'true',P0_COUNCIL_INLINE_FIXTURE:'true',P0_COUNCIL_GRANTS:{prepare(sql){
  return {bind(...args){return {run(){return {meta:db.prepare(sql).run(...args)};}};}};
 }}};
 return {env, rows:()=>db.prepare('SELECT * FROM council_test_grants').all()};
}
test('existing exact enrollment renews once, gives ten minutes max and keeps only digests',async()=>{
 const x=await setup();
 assert.equal(await renewP0Grant(origin,x.env,'fake',token,now,rexAction),true);
 assert.equal(await renewP0Grant(origin,x.env,'fake',token,now,rexAction),false);
 const [row]=x.rows();assert.equal(row.expires_at,now+600);assert.equal(row.session_digest,await sha256(token));assert.equal(row.credential_digest,await sha256('fake'));
});
test('grant cannot outlive an enrollment',async()=>{
 const x=await setup({ttl:90});await renewP0Grant(origin,x.env,'fake',token,now,rexAction);assert.equal(x.rows()[0].expires_at,now+90);
});
test('expiry, revocation, credential, wrong scope, member, or environment produce no grant',async()=>{
 for(const [options,overrides,site,cred] of [[{ttl:0}],[{revoked:1}],[{member:'oni'}],[{action:'other'}],[{}, {}, origin,'other'],[{}, {P0_COUNCIL_REX_APP:'false'}],[{}, {JONAXI_TEST_MODE:'false'}],[{}, {},'https://jonaxi-api.damiendethoor.workers.dev']]){
  const x=await setup(options);
  assert.equal(await renewP0Grant(site??origin,{...x.env,...overrides},cred??'fake',token,now,rexAction),false);
  assert.equal(x.rows().length,0);
 }
});
