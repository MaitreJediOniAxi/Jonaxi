import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {renewP0Grant,councilGitHubAction} from './p0-inline-grants.js';
import {councilGitHubPilot,councilGitHubPage,councilGitHubAPI} from './council-github-pilot.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('./p0-council-github-pilot.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('./p0-inline-grants.synthetic.sql',import.meta.url),'utf8'));
db.exec('CREATE TABLE auth_sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)');
const d1={prepare(sql){
 return {bind(...args){const s=db.prepare(sql);return {first:async()=>s.get(...args),run:async()=>({meta:s.run(...args)})};}};
}};
const env={AUTH_DB:d1,P0_COUNCIL_GRANTS:d1,JONAXI_TEST_MODE:'true',P0_COUNCIL_INLINE_FIXTURE:'true',P0_COUNCIL_GITHUB_READ:'true'};
const origin='https://jonaxi-test.damiendethoor.workers.dev';
const wait=[],ctx={waitUntil:p=>wait.push(p)};
const token='f'.repeat(64), credential='fixture-owner', epoch=Math.floor(Date.now()/1000);
const digest=value=>createHash('sha256').update(value).digest('hex');
db.prepare('INSERT INTO auth_sessions VALUES (?,?)').run(digest(token),epoch+600);
assert.equal(await renewP0Grant(origin,env,credential,token,epoch,councilGitHubAction),false);
db.prepare('INSERT INTO council_test_enrollments VALUES (?,?,?,?,?)').run(digest(credential),councilGitHubAction,'maitre-jedi',epoch+60,0);
assert.equal(await renewP0Grant(origin,{...env,P0_COUNCIL_GITHUB_READ:'false'},credential,token,epoch,councilGitHubAction),false);
assert.equal(await renewP0Grant(origin,env,credential,token,epoch,councilGitHubAction),true);
const command={'Origin':origin,'X-Jonaxi-Command':'read-public-issue-33'};
const fixture={number:33,url:'https://github.com/MaitreJediOniAxi/Jonaxi/issues/33',state:'open',title:'Test local',updated_at:'2026-12-19T13:00:00Z'};
let calls=0;
const fetcher=async(url,opt)=>{
 calls++;
 assert.equal(url,'https://api.github.com/repos/MaitreJediOniAxi/Jonaxi/issues/33');
 assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(Object.keys(opt.headers).length,2);
 if(process.argv.includes('--live'))return fetch(url,opt);
 return Response.json({number:fixture.number,html_url:fixture.url,state:fixture.state,title:fixture.title,updated_at:fixture.updated_at,body:'EXCLUDED'});
};
const service=createServer(async(req,res)=>{
 const target=new URL(req.url,req.headers['x-test-origin']=== 'production'?'https://jonaxi-api.damiendethoor.workers.dev':origin);
 const own={...env,...(req.headers['x-test-off']==='true'?{P0_COUNCIL_GITHUB_READ:'false'}:{})};
 const reply=await councilGitHubPilot(new Request(target,{method:req.method,headers:req.headers,
   ...(req.headers['content-type']?{body:Buffer.concat(await Array.fromAsync(req))}:{})}),own,ctx,req.headers['x-test-actor'],{fetcher});
 res.writeHead(reply.status,Object.fromEntries(reply.headers)); res.end(Buffer.from(await reply.arrayBuffer()));
});
await new Promise(resolve=>service.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+service.address().port;
const owner={'X-Test-Actor':token};
const post=(h={})=>fetch(base+councilGitHubAPI,{method:'POST',headers:{...owner,...command,...h}});
try{
 for(const headers of [{},{...owner,'X-Test-Origin':'production'},{...owner,'X-Test-Off':'true'},{...owner,'Sec-Fetch-Site':'cross-site'}])
  assert.equal((await fetch(base+councilGitHubAPI,{headers})).status,404);
 assert.equal((await post({Origin:'https://unrelated.invalid'})).status,404);
 assert.equal((await post({'X-Jonaxi-Command':'anything-else'})).status,404);
 assert.equal((await fetch(base+councilGitHubAPI,{method:'POST',headers:{...command,...owner,'Content-Type':'text/plain'},body:'not allowed'})).status,404);
 const page=await fetch(base+councilGitHubPage,{headers:owner});
 assert.match(await page.text(),/Lire le ticket GitHub #33/);
 assert.equal(calls,0);
 const start=performance.now();
 const posts=await Promise.all([post(),post()]);
 const ack=Math.round(performance.now()-start);
 assert.ok(posts.every(x=>[200,202].includes(x.status)));
 assert.ok(posts.some(x=>x.status===202));assert.ok(ack<=15000);
 await Promise.all(wait);
 const response=await fetch(base+councilGitHubAPI,{headers:owner});
 const result=await response.json();
 assert.equal(result.state,'complete');assert.equal(result.result.number,33);
 assert.deepEqual(Object.keys(result.result).sort(),['number','state','title','updatedAt','url']);
 assert.ok(result.result.state==='open'||result.result.state==='closed');
 assert.deepEqual(await (await fetch(base+councilGitHubAPI,{headers:owner})).json(),result);
 assert.deepEqual(await (await post()).json(),result);
 assert.equal(calls,1);
 db.prepare('UPDATE council_test_grants SET revoked=1').run();
 assert.equal((await fetch(base+councilGitHubAPI,{headers:owner})).status,404);
 assert.equal(calls,1);
 console.log(JSON.stringify({mode:process.argv.includes('--live')?'live-github':'fixture',ackMs:ack,resultMs:Math.round(performance.now()-start),externalReads:calls,actualIssue:result.result.number,issueState:result.result.state,duplicate:false}));
} finally {service.closeAllConnections();service.close();}
