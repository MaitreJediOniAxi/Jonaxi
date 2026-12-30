import {hashBody,secureEqual,encoder} from './bridge-shared.mjs';
import {validateSubscription,vapidConfig,sendPush} from './webpush.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',HEX=/^[a-f0-9]{64}$/,NONCE=/^[a-f0-9]{32}$/;
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const deny=()=>reply({error:'indisponible'},404);
const routes=new Set(['/notifications','/jonaxi-push-sw.js','/api/notifications/config','/api/notifications/prepare','/api/notifications/subscription','/api/notifications/disable','/api/notifications/reply']);
export const notificationPath=p=>routes.has(p);
async function readBounded(req,max){const len=req.headers.get('Content-Length');if(len!==null&&(!/^\d+$/.test(len)||Number(len)>max))throw Error('body');if(!req.body)throw Error('body');const reader=req.body.getReader(),chunks=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw Error('body')}chunks.push(value)}}finally{reader.releaseLock()}const a=new Uint8Array(total);let offset=0;for(const c of chunks){a.set(c,offset);offset+=c.length}return a}
const asJSON=b=>JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
const json=req=>/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('Content-Type')??'');
const enabled=env=>env.JONAXI_TEST_MODE!=='true'&&env.JONAXI_WEBPUSH_ENABLED==='true'&&!!env.AUTH_DB&&env.COUNCIL_OWNER_DB_PINNED==='true';
// Exact, additive owner-initiated initialization; never called by GET or the Site hook.
const schemaStatements=[
 'CREATE TABLE IF NOT EXISTS jonaxi_webpush_subscription (slot INTEGER PRIMARY KEY CHECK(slot=1), endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, updated_at INTEGER NOT NULL)',
 "CREATE TABLE IF NOT EXISTS jonaxi_webpush_event (agent TEXT NOT NULL CHECK(agent IN ('axi','oni')), id TEXT NOT NULL, nonce TEXT NOT NULL, created_at INTEGER NOT NULL, outcome TEXT NOT NULL DEFAULT 'claimed', PRIMARY KEY(agent,id), UNIQUE(agent,nonce))",
 'CREATE TABLE IF NOT EXISTS jonaxi_webpush_key (slot INTEGER PRIMARY KEY CHECK(slot=1), private_jwk TEXT NOT NULL)'
];
async function schemaReady(db){
 const row=await db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name IN ('jonaxi_webpush_subscription','jonaxi_webpush_event','jonaxi_webpush_key')").first();
 return Number(row?.n)===3;
}
async function initializeSchema(db){await db.batch(schemaStatements.map(sql=>db.prepare(sql)));}
async function configFor(env){
 if(!enabled(env)||!await schemaReady(env.AUTH_DB))return null;
 if(env.JONAXI_WEBPUSH_PRIVATE_JWK)return vapidConfig(env); // explicit secret overrides DB, invalid secret fails closed
 const row=await env.AUTH_DB.prepare('SELECT private_jwk FROM jonaxi_webpush_key WHERE slot=1').first();
 return row?vapidConfig({JONAXI_WEBPUSH_PRIVATE_JWK:row.private_jwk}):null;
}
async function prepareKey(env){
 if(!enabled(env))return null;
 await initializeSchema(env.AUTH_DB);
 const existing=await configFor(env);if(existing||env.JONAXI_WEBPUSH_PRIVATE_JWK)return existing;
 // Owner's explicit prepare click; a single immutable slot wins concurrent generation.
 const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const j=await crypto.subtle.exportKey('jwk',pair.privateKey);
 const privateJwk=JSON.stringify({kty:j.kty,crv:j.crv,x:j.x,y:j.y,d:j.d});
 await env.AUTH_DB.prepare('INSERT OR IGNORE INTO jonaxi_webpush_key(slot,private_jwk) VALUES(1,?)').bind(privateJwk).run();
 return configFor(env);
}
export async function notificationMac(key,agent,stamp,nonce,body){
 const k=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const mac=await crypto.subtle.sign('HMAC',k,encoder.encode(JSON.stringify(['jonaxi-notification-v1',agent,stamp,nonce,await hashBody(body)])));
 return Array.from(new Uint8Array(mac),x=>x.toString(16).padStart(2,'0')).join('');
}
async function pinPresent(db){return !!await db.prepare('SELECT 1 FROM council_live_owner_credential p JOIN passkeys a ON a.id=p.credential_id WHERE p.slot=1').first()}
async function handleReply(req,env,fetcher,now){
 if(!enabled(env)||req.method!=='POST'||req.headers.has('Origin')||req.headers.has('Cookie')||req.headers.has('Authorization')||!json(req))return deny();
 const a=req.headers.get('X-Jonaxi-Notification-Agent'),t=req.headers.get('X-Jonaxi-Notification-Time'),n=req.headers.get('X-Jonaxi-Notification-Nonce'),m=req.headers.get('X-Jonaxi-Notification-Mac');
 if(!['axi','oni'].includes(a)||!/^\d{13}$/.test(t??'')||Math.abs(now-Number(t))>30000||!NONCE.test(n??'')||!HEX.test(m??''))return deny();
 const key=a==='axi'?env.JONAXI_PWA_DIALOGUE_KEY:env.JONAXI_PWA_ONI_KEY;if(!HEX.test(key??''))return deny();
 let body,parsed;try{body=await readBounded(req,128);parsed=asJSON(body)}catch{return deny()}
 if(!parsed||Array.isArray(parsed)||typeof parsed.id!=='string'||!HEX.test(parsed.id))return deny();
 const fields=Object.keys(parsed).sort().join(','),turn=fields==='id,turn'&&a==='axi'&&NONCE.test(parsed.turn??'')?parsed.turn:null;
 if(fields!=='id'&&!turn)return deny();
 // Header is String ms; canonical signed tuple contains the validated numeric time.
 if(!secureEqual(m,await notificationMac(key,a,Number(t),n,body)))return deny();
 const db=env.AUTH_DB;if(!await pinPresent(db))return deny();const config=await configFor(env);if(!config)return deny();
 const sub=await db.prepare('SELECT endpoint,p256dh,auth FROM jonaxi_webpush_subscription WHERE slot=1').first();if(!sub)return reply({accepted:false,reason:'not-subscribed'},409);
 // Atomically claim (agent,id) and nonce. Never retry a claim after an ambiguous failure.
 const claim=await db.prepare('INSERT OR IGNORE INTO jonaxi_webpush_event(agent,id,nonce,created_at,outcome) VALUES(?,?,?,?,?)').bind(a,parsed.id,n,now,'claimed').run();
 if(claim.meta?.changes!==1)return reply({accepted:false,duplicate:true});
 let status=0;try{const current=await db.prepare('SELECT endpoint,p256dh,auth FROM jonaxi_webpush_subscription WHERE slot=1').first();if(current&&current.endpoint===sub.endpoint&&current.p256dh===sub.p256dh&&current.auth===sub.auth)status=await sendPush(sub,a,config,fetcher,turn)}catch{}
 const accepted=status>=200&&status<300;
 if(status===404||status===410)await db.prepare('DELETE FROM jonaxi_webpush_subscription WHERE slot=1 AND endpoint=? AND p256dh=? AND auth=?').bind(sub.endpoint,sub.p256dh,sub.auth).run();
 await db.prepare('UPDATE jonaxi_webpush_event SET outcome=? WHERE agent=? AND id=?').bind(accepted?'accepted':'failed',a,parsed.id).run();
 return reply({accepted},accepted?200:502);
}
export const serviceWorkerScript=`'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('push',event=>{let agent,turn;try{const x=event.data.json();agent=x.agent;if(agent==='axi'&&/^[a-f0-9]{32}$/.test(x.turn??''))turn=x.turn}catch{}if(!['axi','oni'].includes(agent))agent='none';event.waitUntil(self.registration.showNotification('JONAXI',{body:agent==='axi'?'Axi a répondu':agent==='oni'?'Oni a répondu':'Une nouvelle réponse est disponible.',data:turn?{agent,turn}:{agent}}));});
self.addEventListener('notificationclick',event=>{event.notification.close();const agent=event.notification.data?.agent;const turn=event.notification.data?.turn,exact=agent==='axi'&&/^[a-f0-9]{32}$/.test(turn??'')?'#tour='+turn:'';const path=agent==='axi'?'/face?open=notification-axi'+exact:agent==='oni'?'/face?open=oni-pwa':'/face';event.waitUntil(clients.openWindow(new URL(path,self.location.origin).href));});`;
export const ownerPage=`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="theme-color" content="#071522"><title>Notifications JONAXI</title><style>body{background:#071522;color:#edf7ff;font:16px system-ui;max-width:480px;margin:auto;padding:20px}button,a{display:block;color:#edf7ff;background:#153749;border:1px solid #416678;border-radius:12px;padding:12px;margin:12px 0;font:inherit;min-height:44px;box-sizing:border-box;width:100%}button:disabled{opacity:.5}</style><h1>Notifications</h1><p>Une alerte neutre lorsqu'une réponse arrive. Aucun contenu de conversation n'est envoyé. À l’ouverture, les protections Face ID habituelles s’appliquent.</p><p id="status" role="status">Vérification…</p><button id="prepare" hidden>Préparer le service</button><button id="enable" disabled>Activer les notifications</button><button id="disable">Désactiver les notifications</button><a href="/retour">Accueil</a><script>
 const status=document.getElementById('status'),enable=document.getElementById('enable'),disable=document.getElementById('disable'),prepare=document.getElementById('prepare');
 const supported=()=>('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
 const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
 let reg,key;
 const decode=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
 const encode=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');
 async function post(url,body){const r=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw Error('indisponible');return r.json()}
 async function init(){try{const r=await fetch('/api/notifications/config',{cache:'no-store',credentials:'same-origin'}),x=await r.json();if(!r.ok)throw Error();if(!x.ready){if(x.canPrepare&&supported()&&standalone()){prepare.hidden=false;status.textContent='Préparation du service requise avant activation. Aucune notification envoyée.'}else status.textContent='Service non configuré. Aucune notification envoyée.';return}if(!supported()||!standalone()){status.textContent='Ouvre JONAXI depuis son icône sur l’écran d’accueil (iOS 16.4 ou version ultérieure).';return}if(Notification.permission==='denied'){status.textContent='Notifications refusées sur cet appareil.';return}key=decode(x.publicKey);reg=await navigator.serviceWorker.register('/jonaxi-push-sw.js',{scope:'/'});reg=await navigator.serviceWorker.ready;enable.disabled=false;const sub=await reg.pushManager.getSubscription();status.textContent=x.subscribed&&sub?'Un abonnement est enregistré et cet appareil dispose d’une subscription. Aucune livraison testée.':'Tu peux activer les notifications.'}catch{status.textContent='Service indisponible ou session à réauthentifier.'}}
 prepare.onclick=async()=>{prepare.disabled=true;try{await post('/api/notifications/prepare',{});prepare.hidden=true;await init()}catch{status.textContent='Préparation non confirmée.'}finally{prepare.disabled=false}};
 enable.onclick=async()=>{if(!reg||!key)return;enable.disabled=true;disable.disabled=true;let sub;try{sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});const p=sub.getKey('p256dh'),a=sub.getKey('auth');await post('/api/notifications/subscription',{endpoint:sub.endpoint,keys:{p256dh:encode(p),auth:encode(a)}});status.textContent='Notifications enregistrées sur cet appareil.'}catch{status.textContent=sub?'Autorisation locale conservée. Reconnecte-toi avec Face ID, puis appuie de nouveau sur Activer pour terminer l’enregistrement.':'Activation non confirmée. Aucune notification garantie.'}finally{enable.disabled=false;disable.disabled=false}};
 disable.onclick=async()=>{enable.disabled=true;disable.disabled=true;try{await post('/api/notifications/disable',{});try{const local=reg??await navigator.serviceWorker?.getRegistration('/');const sub=await local?.pushManager.getSubscription();await sub?.unsubscribe()}catch{}status.textContent='Désactivation confirmée sur le serveur.'}catch{status.textContent='Désactivation non confirmée ; reconnecte-toi.'}finally{disable.disabled=false;enable.disabled=!(reg&&key)}};
 let locked=false;function lock(){if(locked)return;locked=true;document.documentElement.style.visibility='hidden';fetch('/logout',{method:'POST',keepalive:true}).catch(()=>{})}document.addEventListener('visibilitychange',()=>{if(document.hidden)lock();else if(locked)location.replace('/face')});addEventListener('pagehide',lock);addEventListener('pageshow',e=>{if(e.persisted||locked)location.replace('/face')});
 init();</script></html>`;
export async function notificationRoute(req,env,{owner,fetcher=fetch,now=Date.now()}){
 const u=new URL(req.url);if(u.origin!==origin||u.search||env.JONAXI_TEST_MODE==='true')return deny();
 try{
  if(u.pathname==='/api/notifications/reply')return await handleReply(req,env,fetcher,now);
  // Service worker is public script, no cache authorization bypass or private data.
  if(u.pathname==='/jonaxi-push-sw.js')return req.method==='GET'?new Response(serviceWorkerScript,{headers:{'Content-Type':'application/javascript; charset=utf-8','Cache-Control':'no-store','Service-Worker-Allowed':'/','X-Content-Type-Options':'nosniff'}}):deny();
  if(req.headers.get('Sec-Fetch-Site')==='cross-site'||!await owner())return deny();
  if(u.pathname==='/notifications'&&req.method==='GET')return new Response(ownerPage,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private,no-store','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; worker-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",'X-Content-Type-Options':'nosniff'}});
  const config=u.pathname==='/api/notifications/disable'?null:await configFor(env);
  if(u.pathname==='/api/notifications/config'&&req.method==='GET'){
   if(!config)return reply({ready:false,canPrepare:enabled(env)&&(!env.JONAXI_WEBPUSH_PRIVATE_JWK||!await schemaReady(env.AUTH_DB)),subscribed:false});
   const sub=await env.AUTH_DB.prepare('SELECT 1 FROM jonaxi_webpush_subscription WHERE slot=1').first();return reply({ready:true,publicKey:config.publicKey,subscribed:!!sub});
  }
  if(req.method!=='POST'||req.headers.get('Origin')!==origin||!json(req))return deny();
  if(u.pathname==='/api/notifications/prepare'&&enabled(env)){
   const x=asJSON(await readBounded(req,16));if(!x||Array.isArray(x)||Object.keys(x).length!==0)return deny();
   const c=await prepareKey(env);return c?reply({ready:true,publicKey:c.publicKey}):deny();
  }
  if(u.pathname==='/api/notifications/disable'){
   const x=asJSON(await readBounded(req,16));if(!x||Array.isArray(x)||Object.keys(x).length!==0)return deny();
   const exists=await env.AUTH_DB.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='jonaxi_webpush_subscription'").first();if(exists)await env.AUTH_DB.prepare('DELETE FROM jonaxi_webpush_subscription WHERE slot=1').run();return reply({disabled:true});
  }
  if(u.pathname==='/api/notifications/subscription'&&config){
   const sub=await validateSubscription(asJSON(await readBounded(req,4096)));if(!sub)return deny();
   await env.AUTH_DB.prepare('INSERT INTO jonaxi_webpush_subscription(slot,endpoint,p256dh,auth,updated_at) VALUES(1,?,?,?,?) ON CONFLICT(slot) DO UPDATE SET endpoint=excluded.endpoint,p256dh=excluded.p256dh,auth=excluded.auth,updated_at=excluded.updated_at').bind(sub.endpoint,sub.p256dh,sub.auth,now).run();return reply({subscribed:true});
  }
  return deny();
 }catch{return reply({error:'indisponible'},503)}
}
