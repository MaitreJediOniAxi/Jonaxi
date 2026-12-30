import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createECDH,hkdfSync,createDecipheriv,createPublicKey,verify} from 'node:crypto';
import {b64u,unb64u,appleEndpoint,validateSubscription,encryptPush,vapidConfig,vapidAuthorization} from '../webpush.mjs';
import {notificationRoute,notificationMac,serviceWorkerScript,ownerPage} from '../notifications.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',now=1798560000000;
const key='a'.repeat(64),oniKey='b'.repeat(64);
const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const jwk=await crypto.subtle.exportKey('jwk',kp.privateKey);
const ua=createECDH('prime256v1');ua.generateKeys();
const auth=Buffer.alloc(16,7),endpoint='https://web.push.apple.com/local-fixture';
const sub={endpoint,keys:{auth:b64u(auth),p256dh:b64u(ua.getPublicKey())}};
const env={JONAXI_WEBPUSH_ENABLED:'true',COUNCIL_OWNER_DB_PINNED:'true',JONAXI_WEBPUSH_PRIVATE_JWK:JSON.stringify(jwk),JONAXI_PWA_DIALOGUE_KEY:key,JONAXI_PWA_ONI_KEY:oniKey};
function dbFixture({schema=true}={}){
 const sqlite=new DatabaseSync(':memory:');sqlite.exec('CREATE TABLE passkeys(id TEXT PRIMARY KEY);CREATE TABLE council_live_owner_credential(slot INTEGER,credential_id TEXT);INSERT INTO passkeys VALUES (\'local-fixture\');INSERT INTO council_live_owner_credential VALUES(1,\'local-fixture\');'+ (schema?readFileSync(new URL('../webpush-schema.sql',import.meta.url),'utf8'):''));
 return {sqlite,async batch(stmts){sqlite.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sqlite.exec('COMMIT');return results}catch(e){sqlite.exec('ROLLBACK');throw e}},prepare(sql){return{bind(...params){return {first:async()=>sqlite.prepare(sql).get(...params)??null,run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...params).changes)}})}},first:async()=>sqlite.prepare(sql).get()??null,run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run().changes)}})}}};
}
const owner=async()=>true,notOwner=async()=>false;
const ownerReq=(path,body,over={})=>new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined?{}:{Origin:origin,'Content-Type':'application/json'}),...over},...(body===undefined?{}:{body:JSON.stringify(body)})});
const signed=async({agent='axi',id='1'.repeat(64),nonce='2'.repeat(32),stamp=now,keyOverride,extra={},bodyOverride,query=''}={})=>{
 const bytes=JSON.stringify(bodyOverride??{id}),mac=await notificationMac(keyOverride??(agent==='oni'?oniKey:key),agent,stamp,nonce,new TextEncoder().encode(bytes));
 return new Request(origin+'/api/notifications/reply'+query,{method:'POST',headers:{'Content-Type':'application/json','X-Jonaxi-Notification-Agent':agent,'X-Jonaxi-Notification-Time':String(stamp),'X-Jonaxi-Notification-Nonce':nonce,'X-Jonaxi-Notification-Mac':mac,...extra},body:bytes});
};
test('Apple endpoints strict; malformed capability/key rejected',async()=>{
 for(const bad of ['https://push.apple.com/x','https://web.push.apple.com.evil.com/x','https://evil.com/x','https://web.push.apple.com:443/x','https://web.push.apple.com:444/x','https://user@web.push.apple.com/x','http://web.push.apple.com/x','https://web.push.apple.com/x?url=evil','https://web.push.apple.com/x#hash','https://web.push.apple.com./x','https://web.push.apple.com/x/../y','https://bad-.push.apple.com/x'])assert.equal(appleEndpoint(bad),null,bad);
 assert(appleEndpoint('https://foo.push.apple.com/x'));assert(await validateSubscription(sub));
 assert.equal(await validateSubscription({...sub,extra:'no'}),null);
 assert.equal(await validateSubscription({...sub,keys:{...sub.keys,p256dh:b64u(Buffer.alloc(65,4))}}),null);
});
test('RFC8291 ciphertext independently decrypted using Node ECDH/HKDF/AES-GCM; VAPID JWT verified',async()=>{
 const salt=Buffer.alloc(16,9),payload=JSON.stringify({agent:'axi'}),sealed=Buffer.from(await encryptPush({p256dh:sub.keys.p256dh,auth:sub.keys.auth},payload,{salt}));
 assert.equal(sealed.subarray(0,16).equals(salt),true);assert.equal(sealed.readUInt32BE(16),4096);assert.equal(sealed[20],65);
 const as=sealed.subarray(21,86),encrypted=sealed.subarray(86);const shared=ua.computeSecret(as);
 const ikm=hkdfSync('sha256',shared,auth,Buffer.concat([Buffer.from('WebPush: info\x00'),ua.getPublicKey(),as]),32);
 const cek=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\x00'),16),nonce=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\x00'),12);
 const dec=createDecipheriv('aes-128-gcm',cek,nonce);dec.setAuthTag(encrypted.subarray(-16));const plaintext=Buffer.concat([dec.update(encrypted.subarray(0,-16)),dec.final()]);
 assert.equal(plaintext.toString(),payload+'\x02');
 const config=vapidConfig(env),header=await vapidAuthorization(config,endpoint,now);const [,token,pub]=header.match(/^vapid t=(.+), k=(.+)$/);assert.equal(pub,config.publicKey);const [h,p,s]=token.split('.');
 const msg=JSON.parse(Buffer.from(unb64u(p)).toString());assert.equal(msg.aud,'https://web.push.apple.com');assert.equal(msg.exp,Math.floor(now/1000)+3600);
 assert(verify('sha256',Buffer.from(h+'.'+p),{key:createPublicKey({key:jwk,format:'jwk'}),dsaEncoding:'ieee-p1363'},Buffer.from(unb64u(s,64))));
});
test('owner authorization, feature OFF, exact origin, opt-in and disable',async()=>{
 const AUTH_DB=dbFixture(),e={...env,AUTH_DB};
 assert.equal((await notificationRoute(ownerReq('/notifications'),e,{owner:notOwner})).status,404);
 assert.equal((await notificationRoute(ownerReq('/api/notifications/subscription',sub),{...e,JONAXI_WEBPUSH_ENABLED:'false'},{owner})).status,404);
 assert.equal((await notificationRoute(ownerReq('/api/notifications/subscription',sub,{Origin:'https://evil.example'}),e,{owner})).status,404);
 assert.equal((await notificationRoute(ownerReq('/api/notifications/subscription',sub),e,{owner})).status,200);
 const cfg=await(await notificationRoute(ownerReq('/api/notifications/config'),e,{owner})).json();assert.deepEqual(Object.keys(cfg).sort(),['publicKey','ready','subscribed']);assert(cfg.subscribed);
 assert.equal((await notificationRoute(ownerReq('/api/notifications/disable',{}),e,{owner})).status,200);
 assert.equal(AUTH_DB.sqlite.prepare('SELECT count(*) n FROM jonaxi_webpush_subscription').get().n,0);
});
test('owner-generated VAPID immutable, no real secret/endpoint in responses',async()=>{
 const AUTH_DB=dbFixture(),e={...env,AUTH_DB,JONAXI_WEBPUSH_PRIVATE_JWK:undefined};
 const before=await(await notificationRoute(ownerReq('/api/notifications/config'),e,{owner})).json();assert.deepEqual(before,{ready:false,canPrepare:true,subscribed:false});
 assert.equal((await notificationRoute(ownerReq('/api/notifications/prepare',{}),e,{owner:notOwner})).status,404);
 const a=await(await notificationRoute(ownerReq('/api/notifications/prepare',{}),e,{owner})).json();
 const b=await(await notificationRoute(ownerReq('/api/notifications/prepare',{}),e,{owner})).json();assert.equal(a.publicKey,b.publicKey);assert.equal(AUTH_DB.sqlite.prepare('SELECT count(*) n FROM jonaxi_webpush_key').get().n,1);
 assert.deepEqual(Object.keys(a).sort(),['publicKey','ready']);
});
test('valid signed Axi/Oni events only, dedup id/nonce, no authenticated owner = no delivery, fail closed',async()=>{
 const AUTH_DB=dbFixture(),e={...env,AUTH_DB};let deliveries=0;
 const fetcher=async(url,init)=>{deliveries++;assert.equal(url,endpoint);assert.equal(init.redirect,'manual');assert.equal(init.method,'POST');assert.equal(init.headers['Content-Encoding'],'aes128gcm');assert.equal(init.headers.TTL,'300');return new Response(null,{status:201})};
 assert.equal((await notificationRoute(await signed(),e,{owner:notOwner,fetcher,now})).status,409);
 await notificationRoute(ownerReq('/api/notifications/subscription',sub),e,{owner});
 for(const x of [{stamp:now-30001},{keyOverride:oniKey},{agent:'bad'},{extra:{Cookie:'bad'}},{extra:{Origin:origin}},{extra:{Authorization:'Bearer x'}},{bodyOverride:{id:'1'.repeat(64),text:'PRIVATE'}},{query:'?x=1'}]){
  assert.equal((await notificationRoute(await signed(x),e,{owner:notOwner,fetcher,now})).status,404);
 }
 assert.equal(deliveries,0);
 assert.equal((await notificationRoute(await signed(),e,{owner:notOwner,fetcher,now})).status,200);
 assert.deepEqual(await(await notificationRoute(await signed({nonce:'3'.repeat(32)}),e,{owner:notOwner,fetcher,now})).json(),{accepted:false,duplicate:true});
 assert.deepEqual(await(await notificationRoute(await signed({id:'3'.repeat(64)}),e,{owner:notOwner,fetcher,now})).json(),{accepted:false,duplicate:true});
 assert.equal((await notificationRoute(await signed({agent:'oni'}),e,{owner:notOwner,fetcher,now})).status,200);assert.equal(deliveries,2);
 AUTH_DB.sqlite.exec('DELETE FROM council_live_owner_credential');
 assert.equal((await notificationRoute(await signed({id:'4'.repeat(64),nonce:'4'.repeat(32)}),e,{owner:notOwner,fetcher,now})).status,404);
 assert.equal(deliveries,2);
});
test('expired subscription cleanup and ambiguous send never retried; Service Worker neutral only',async()=>{
 const AUTH_DB=dbFixture(),e={...env,AUTH_DB};let deliveries=0;
 await notificationRoute(ownerReq('/api/notifications/subscription',sub),e,{owner});
 const fail=async()=>{deliveries++;throw Error('fixture ambiguous')};
 assert.equal((await notificationRoute(await signed(),e,{owner,fetcher:fail,now})).status,502);
 assert.equal((await notificationRoute(await signed({nonce:'3'.repeat(32)}),e,{owner,fetcher:fail,now})).status,200);assert.equal(deliveries,1);
 const expired=async()=>new Response(null,{status:410});
 assert.equal((await notificationRoute(await signed({id:'8'.repeat(64),nonce:'8'.repeat(32)}),e,{owner,fetcher:expired,now})).status,502);assert.equal(AUTH_DB.sqlite.prepare('SELECT count(*) n FROM jonaxi_webpush_subscription').get().n,0);
 assert.match(serviceWorkerScript,/Une nouvelle réponse est disponible/);assert.doesNotMatch(serviceWorkerScript,/addEventListener\('fetch'|cache\.put|https?:\/\//);assert.match(serviceWorkerScript,/\/face\?open=notification-axi/);assert.match(serviceWorkerScript,/\/face\?open=oni-pwa/);
 assert.match(ownerPage,/standalone/);assert.match(ownerPage,/pushManager\.subscribe/);assert.match(ownerPage,/visibilitychange/);
});

test('blank DB GET and signed hook never create schema; owner explicit prepare initializes only three prefixed tables',async()=>{
 const AUTH_DB=dbFixture({schema:false}),e={...env,AUTH_DB,JONAXI_WEBPUSH_PRIVATE_JWK:undefined};
 const count=()=>AUTH_DB.sqlite.prepare("SELECT count(*) n FROM sqlite_master WHERE name LIKE 'jonaxi_webpush_%' AND type='table'").get().n;
 assert.equal(count(),0);const cfg=await(await notificationRoute(ownerReq('/api/notifications/config'),e,{owner})).json();assert.deepEqual(cfg,{ready:false,canPrepare:true,subscribed:false});assert.equal(count(),0);
 assert.equal((await notificationRoute(await signed(),e,{owner,fetcher:async()=>{throw Error('must not fetch')},now})).status,404);assert.equal(count(),0);
 assert.equal((await notificationRoute(ownerReq('/api/notifications/prepare',{}),e,{owner:notOwner})).status,404);assert.equal(count(),0);
 const prepared=await(await notificationRoute(ownerReq('/api/notifications/prepare',{}),e,{owner})).json();assert(prepared.ready);assert.equal(count(),3);
 assert.equal(AUTH_DB.sqlite.prepare('SELECT count(*) n FROM jonaxi_webpush_subscription').get().n,0);
 assert.equal(AUTH_DB.sqlite.prepare('SELECT count(*) n FROM passkeys').get().n,1);
 assert.match(ownerPage,/Autorisation locale conservée/);assert.match(serviceWorkerScript,/Axi a répondu/);assert.match(serviceWorkerScript,/Oni a répondu/);
});

// Execute the actual click handler and the Face ID success destination script in isolation.
test('notification click carries a fixed target through mandatory Face ID; legacy standalone resumes directly',async()=>{
 const events={},opened=[];let closed=0,skipped=0,settled;const self={location:{origin},addEventListener:(k,fn)=>events[k]=fn,skipWaiting:async()=>{skipped++}};
 vm.runInNewContext(serviceWorkerScript,{self,URL,clients:{openWindow:async url=>opened.push(url)}});
 events.install({waitUntil:p=>settled=p});await settled;assert.equal(skipped,1);
 const env={JONAXI_PWA_ROUTING_ACTIVE:'true',JONAXI_PWA_EMBED_ENABLED:'false'};
 const source=await(await worker.fetch(new Request(origin+'/face.js'),env)).text();
 const a=source.indexOf('location.replace(new URLSearchParams(location.search)'),b=source.indexOf(",'Connexion Face ID validée.')",a);assert.ok(a>0&&b>a);const expr=source.slice(a,b);
 for(const [agent,target,after] of [['axi','/face?open=notification-axi','/app/dialogue/'],['oni','/face?open=oni-pwa','/app/oni/'],['https://evil.invalid','/face','/cockpit?fresh=1']]){
  events.notificationclick({notification:{close:()=>closed++,data:{agent}},waitUntil:p=>settled=p});await settled;assert.equal(opened.at(-1),origin+target);
  let destination;vm.runInNewContext(expr,{URLSearchParams,location:{origin,search:new URL(target,origin).search,replace:x=>destination=x}});assert.equal(destination,after);
 }
 assert.equal(closed,3);
 for(const [search,expected] of [['?open=dialogue-private','/app/dialogue/'],['?open=notification-axi&next=https://evil.invalid','/app/dialogue/'],['?open=https://evil.invalid','/cockpit?fresh=1']]){let to;vm.runInNewContext(expr,{URLSearchParams,location:{origin,search,replace:x=>to=x}});assert.equal(to,expected)}
 const home=await worker.fetch(new Request(origin+'/app/dialogue/'),env);assert.equal(home.status,303);assert.match(home.headers.get('Location'),/face\?open=dialogue-private/);
 const oni=await worker.fetch(new Request(origin+'/app/oni/'),env);assert.equal(oni.status,303);assert.match(oni.headers.get('Location'),/face\?open=oni-pwa/);
 const forbidden=await worker.fetch(new Request(origin+'/app/dialogue/api/dialogue'),env);assert.equal(forbidden.status,401);
});

test('Signed exact Axi turn only; encrypted body decrypted and no thread title or message; Oni legacy unchanged',async()=>{
 const AUTH_DB=dbFixture(),e={...env,AUTH_DB},turn='a'.repeat(32),seen=[];
 await notificationRoute(ownerReq('/api/notifications/subscription',sub),e,{owner});
 const fetcher=async(url,o)=>{const sealed=Buffer.from(o.body),salt=sealed.subarray(0,16),as=sealed.subarray(21,86),encrypted=sealed.subarray(86),shared=ua.computeSecret(as);const ikm=hkdfSync('sha256',shared,auth,Buffer.concat([Buffer.from('WebPush: info\x00'),ua.getPublicKey(),as]),32);const cek=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: aes128gcm\x00'),16),nonce=hkdfSync('sha256',ikm,salt,Buffer.from('Content-Encoding: nonce\x00'),12);const dec=createDecipheriv('aes-128-gcm',cek,nonce);dec.setAuthTag(encrypted.subarray(-16));const plaintext=Buffer.concat([dec.update(encrypted.subarray(0,-16)),dec.final()]);assert.equal(plaintext.at(-1),2);seen.push(JSON.parse(plaintext.subarray(0,-1).toString()));return new Response(null,{status:201})};
 for(const bodyOverride of [{id:'1'.repeat(64),turn:'evil'},{id:'1'.repeat(64),turn,text:'fixture private'}])assert.equal((await notificationRoute(await signed({bodyOverride}),e,{owner,fetcher,now})).status,404);
 assert.equal((await notificationRoute(await signed({agent:'oni',bodyOverride:{id:'1'.repeat(64),turn}}),e,{owner,fetcher,now})).status,404);
 assert.equal((await notificationRoute(await signed({bodyOverride:{id:'1'.repeat(64),turn}}),e,{owner,fetcher,now})).status,200);
 assert.equal((await notificationRoute(await signed({agent:'oni'}),e,{owner,fetcher,now})).status,200);
 assert.deepEqual(seen,[{agent:'axi',turn},{agent:'oni'}]);
});

