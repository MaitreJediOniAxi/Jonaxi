import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const localRuntime=process.env.JONAXI_MINIFLARE;
test('real local workerd: verified owner, SQLite object, one sequential pair and resume without duplicates',{skip:!localRuntime},async()=>{
 const {Miniflare}=await import(localRuntime);
 const token='b'.repeat(64),origin='https://jonaxi-api.damiendethoor.workers.dev',id='f'.repeat(32);
 const modules=await Promise.all(['service.mjs','journal.mjs','workers-ai.mjs','owner.mjs','attachments.mjs'].map(async path=>({
  type:'ESModule',path,contents:await readFile(new URL(path,import.meta.url),'utf8')
 })));
 const api=`import {productionGateway} from './service.mjs';
 import {enabled,verifiedOwner,registerVerifiedOwner} from './owner.mjs';
 export default {async fetch(request,env,ctx){
  const token=(request.headers.get('Cookie')??'').match(/^__Host-jonaxi=([a-f0-9]{64})$/)?.[1];
  const url=new URL(request.url);
  // Local fixture only, proves invalid credential cannot gain the Council sidecar.
  if(url.pathname==='/fixture-signed-passkey'&&request.method==='POST')return Response.json(await registerVerifiedOwner(env,await request.text(),token));
  return productionGateway({enabled:enabled(env),rooms:env.COUNCIL_LIVE_ROOMS,attachmentsEnabled:true,ownerSession:()=>verifiedOwner(env,token),waitUntil:promise=>ctx.waitUntil(promise)})(request);
 }};`;
 const store=`import {LiveCouncilService} from './service.mjs';
 export class FakeDeployedCouncil extends LiveCouncilService {
  constructor(state,env){super(state,{...env,COUNCIL_ENGINE:{async generate({role,prior}){
   if(role==='oni'&&prior!=='Avis Axi fictif')throw Error('wrong preceding result');
   return role==='axi'?'Avis Axi fictif':'Avis Oni fictif';
  }}});}
 }
 export default {fetch(){return new Response(null,{status:404});}};`;
 const common={compatibilityDate:'2026-08-06',bindings:{COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',COUNCIL_ATTACHMENTS_ENABLED:'true'}};
 const mf=new Miniflare({workers:[
  {...common,name:'api',modules:[{type:'ESModule',path:'api.mjs',contents:api},...modules],
    durableObjects:{COUNCIL_LIVE_ROOMS:{className:'FakeDeployedCouncil',scriptName:'private-store'}},
    d1Databases:{AUTH_DB:'jonaxi-local-council-auth'},
    bindings:{...common.bindings,COUNCIL_OWNER_DB_PINNED:'true',COUNCIL_OWNER_PROOF_ONLY:'true'}},
  {...common,name:'private-store',modules:[{type:'ESModule',path:'store.mjs',contents:store},...modules],
    durableObjects:{COUNCIL_LIVE_ROOMS:{className:'FakeDeployedCouncil',useSQLite:true}}}
 ]});
 const base=origin+'/api/council/live',cookie='__Host-jonaxi='+token;
 const read=(cursor=0,cookieValue=cookie)=>mf.dispatchFetch(base+'?after='+cursor,{headers:{Cookie:cookieValue}});
 const send=()=>mf.dispatchFetch(base,{method:'POST',headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({id,text:'Fictif local'})});
 try{
  const {createHash}=await import('node:crypto');
  const hash=createHash('sha256').update(token).digest('hex');
  const db=await mf.getD1Database('AUTH_DB','api');
  const privateStore=await mf.getWorker('private-store');
  assert.equal((await privateStore.fetch('https://council-live.internal/history?after=0')).status,404);
  await db.prepare('CREATE TABLE auth_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)').run();
  await db.prepare('CREATE TABLE council_live_owner_sessions(token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)').run();
  const expiry=Math.floor(Date.now()/1000)+600;
  await db.prepare('INSERT INTO auth_sessions VALUES (?,?)').bind(hash,expiry).run();
  assert.equal((await read()).status,404);
  await db.prepare('CREATE TABLE passkeys(id TEXT PRIMARY KEY)').run();
  const pin=await readFile(new URL('owner-pin.sql',import.meta.url),'utf8');
  const ops=pin.split(';').map(x=>x.replace(/^--.*$/gm,'').trim()).filter(Boolean);
  await db.prepare(ops[0]).run();
  for(const id of ['other-fixture','owner-fixture'])await db.prepare('INSERT INTO passkeys VALUES (?)').bind(id).run();
  await db.prepare(ops[1]).run();
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM council_live_owner_credential').first()).n,0);
  await db.prepare('DELETE FROM passkeys WHERE id=?').bind('other-fixture').run();
  await db.prepare(ops[1]).run();
  await db.prepare('INSERT INTO passkeys VALUES (?)').bind('other-fixture').run();
  await db.prepare(ops[1]).run();
  const qualify=async id=>await (await mf.dispatchFetch(origin+'/fixture-signed-passkey',{method:'POST',headers:{Cookie:cookie},body:id})).json();
  assert.equal(await qualify('other-fixture'),false);
  assert.equal((await read()).status,404);
  assert.equal(await qualify('owner-fixture'),true);
  assert.equal((await read(0,'wrong')).status,404);
  assert.deepEqual(await(await read()).json(),{items:[],cursor:0,more:false});
  assert.equal((await send()).status,202);
  let page;for(let i=0;i<20;i++){page=await(await read()).json();if(page.items.length===3)break;await new Promise(r=>setTimeout(r,25));}
  assert.deepEqual(page.items.map(x=>x.role),['maitre','axi','oni']);
  assert.equal((await send()).status,200);
  assert.deepEqual(await(await read()).json(),page);
  assert.deepEqual((await(await read(2)).json()).items.map(x=>x.role),['oni']);
  const attachmentId='a'.repeat(32);
  const bytes=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR5sAAAAASUVORK5CYII=','base64');
  const media=()=>{const f=new FormData();f.set('id',attachmentId);f.set('text','');f.set('file',new Blob([bytes],{type:'image/png'}),'fixture.png');return f;};
  const attach=async()=>{const r=new Request(base,{method:'POST',headers:{Cookie:cookie,Origin:origin},body:media()});
   return mf.dispatchFetch(base,{method:'POST',headers:Object.fromEntries(r.headers),body:await r.arrayBuffer()});};
  const posted=await attach();assert.equal(posted.status,202,await posted.clone().text());
  assert.equal((await attach()).status,200);
  const afterMedia=await(await read(3)).json();
  assert.equal(afterMedia.items.length,1);
  assert.equal(afterMedia.items[0].attachment.name,'fixture.png');
  const getMedia=token=>mf.dispatchFetch(base+'?attachment='+attachmentId,{headers:{Cookie:token}});
  const mediaReply=await getMedia(cookie);
  assert.equal(mediaReply.status,200);
  assert.deepEqual(Buffer.from(await mediaReply.arrayBuffer()),bytes);
  assert.equal((await getMedia('wrong')).status,404);
  await db.prepare('DELETE FROM passkeys WHERE id=?').bind('owner-fixture').run();
  assert.equal((await read()).status,404);
 }finally{await mf.dispose();}
});
