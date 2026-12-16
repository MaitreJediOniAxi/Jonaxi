const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {resolve}=require('node:path');
const {Miniflare}=require('miniflare');
const testOrigin='https://jonaxi-test.damiendethoor.workers.dev',shell='/conseil/recette-medias', api='/api/council/recette-medias';
const action='ACT-RECETTE-IPHONE-CONSEIL-MEDIAS-20261216';
const secret='b'.repeat(64), token=createHash('sha256').update(secret).digest('hex');
const cookie={Cookie:'__Host-jonaxi='+secret,'Sec-Fetch-Site':'same-origin'};
const flags={P0_COUNCIL_MEDIA_FIXTURE:'true',JONAXI_TEST_MODE:'true'};
const mf=new Miniflare({workers:[
 {name:'app',modules:true,scriptPath:resolve('.local-build/app/worker.js'),compatibilityDate:'2026-12-01',bindings:flags,
  d1Databases:{AUTH_DB:'fictitious-app-auth',P0_COUNCIL_GRANTS:'fictitious-app-grants'},
  durableObjects:{P0_COUNCIL_MEDIA_STORE:{className:'CouncilMediaTest',scriptName:'media'}}},
 {name:'media',modules:true,scriptPath:resolve('.local-build/store/council-media-test-store.js'),compatibilityDate:'2026-12-01',bindings:flags,
  durableObjects:{P0_COUNCIL_MEDIA_STORE:{className:'CouncilMediaTest',useSQLite:true}}}
]});
const get=(p,h=cookie,origin=testOrigin)=>mf.dispatchFetch(origin+p,{headers:h});
async function run(){
 const auth=await mf.getD1Database('AUTH_DB','app'), grants=await mf.getD1Database('P0_COUNCIL_GRANTS','app');
 await auth.exec('CREATE TABLE auth_sessions (token_hash TEXT, expires_at INTEGER)');
 await grants.exec('CREATE TABLE council_test_grants (session_digest TEXT, action_id TEXT, member_id TEXT, credential_digest TEXT, revoked INTEGER, expires_at INTEGER)');
 await grants.exec('CREATE TABLE council_test_enrollments (credential_digest TEXT, action_id TEXT, member_id TEXT, revoked INTEGER, expires_at INTEGER)');
 const now=Math.floor(Date.now()/1000), ttl=now+120;
 await auth.prepare('INSERT INTO auth_sessions VALUES (?, ?)').bind(token,ttl).run();
 assert.equal((await get(shell)).status,404);
 await grants.prepare('INSERT INTO council_test_enrollments VALUES (?, ?, ?, ?, ?)').bind('fixture-credential',action,'maitre-jedi',0,ttl).run();
 await grants.prepare('INSERT INTO council_test_grants VALUES (?, ?, ?, ?, ?, ?)').bind(token,action,'maitre-jedi','fixture-credential',0,ttl).run();
 assert.equal((await get(shell,{})).status,404);
 assert.equal((await get(shell,cookie,'https://jonaxi-api.damiendethoor.workers.dev')).status,404);
 const page=await get(shell);assert.equal(page.status,200);assert.match(await page.text(),/data-council-dictation="on"/);
 const fixtureResponse=await get(api+'?fixture=1');assert.equal(fixtureResponse.status,200);
 const fixture=new Uint8Array(await fixtureResponse.arrayBuffer());
 const id='1'.repeat(32);
 const form=new FormData();form.append('id',id);form.append('text','');form.append('file',new Blob([fixture],{type:'image/png'}),'fixture.png');
 const req=new Request(testOrigin+api,{method:'POST',body:form}), body=Buffer.from(await req.arrayBuffer());
 const send=()=>mf.dispatchFetch(testOrigin+api,{method:'POST',headers:{...cookie,Origin:testOrigin,'Content-Type':req.headers.get('Content-Type')},body});
 assert.equal((await send()).status,202);
 assert.equal((await send()).status,200);
 assert.equal((await get(api+'?after=0').then(r=>r.json())).items.length,1);
 const file=await get(api+'?attachment='+id);assert.equal(file.status,200);assert.deepEqual(new Uint8Array(await file.arrayBuffer()),fixture);
 await grants.exec('UPDATE council_test_grants SET revoked=1');
 assert.equal((await get(api+'?attachment='+id)).status,404);
 assert.equal((await get(shell)).status,404);
 console.log('PASS compiled TEST app -> compiled private media Worker, real local D1 and SQLite: no grant / valid grant / retry / byte match / revoked grant.');
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>mf.dispose());
