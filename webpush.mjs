// RFC 8291 aes128gcm, RFC 8188 record format and RFC 8292 VAPID.
// Only WebCrypto primitives. No service credentials or subscriptions are logged.
const te=new TextEncoder();
const concat=(...xs)=>{const a=new Uint8Array(xs.reduce((n,x)=>n+x.length,0));let o=0;for(const x of xs){a.set(x,o);o+=x.length}return a};
export function b64u(x){return btoa(String.fromCharCode(...new Uint8Array(x))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')}
export function unb64u(x,n){if(typeof x!=='string'||x.length>256||!/^[A-Za-z0-9_-]+$/.test(x))throw Error('encoding');const a=Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(x.length/4)*4,'=')),c=>c.charCodeAt(0));if(b64u(a)!==x||(n!=null&&a.length!==n))throw Error('encoding');return a}
export function appleEndpoint(value){
 if(typeof value!=='string'||value.length>2048||!/^https:\/\/[a-z0-9.-]+\//.test(value)||/[\s\\]/.test(value))return null;
 try{const u=new URL(value),host=u.hostname;if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.search||u.pathname==='/'||u.href!==value)return null;
  if(host!=='web.push.apple.com'&&!(host.endsWith('.push.apple.com')&&/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+push\.apple\.com$/.test(host)))return null;return u;
 }catch{return null}
}
export function parseSubscription(x){
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).sort().join(',')!=='endpoint,keys'||!x.keys||Object.keys(x.keys).sort().join(',')!=='auth,p256dh'||!appleEndpoint(x.endpoint))return null;
 try{const p=unb64u(x.keys.p256dh,65);unb64u(x.keys.auth,16);if(p[0]!==4)return null;return{endpoint:x.endpoint,p256dh:x.keys.p256dh,auth:x.keys.auth}}catch{return null}
}
export async function validateSubscription(x){const s=parseSubscription(x);if(!s)return null;try{await crypto.subtle.importKey('raw',unb64u(s.p256dh,65),{name:'ECDH',namedCurve:'P-256'},false,[]);return s}catch{return null}}
export function vapidConfig(env){
 try{const j=JSON.parse(env.JONAXI_WEBPUSH_PRIVATE_JWK??'null');if(!j||j.kty!=='EC'||j.crv!=='P-256')return null;const x=unb64u(j.x,32),y=unb64u(j.y,32);unb64u(j.d,32);
  return{jwk:{kty:'EC',crv:'P-256',x:j.x,y:j.y,d:j.d,ext:false,key_ops:['sign']},publicKey:b64u(concat(Uint8Array.of(4),x,y))}
 }catch{return null}
}
async function hkdf(ikm,salt,info,n){const key=await crypto.subtle.importKey('raw',ikm,'HKDF',false,['deriveBits']);return new Uint8Array(await crypto.subtle.deriveBits({name:'HKDF',hash:'SHA-256',salt,info},key,n*8))}
export async function encryptPush(sub,payload,{salt=crypto.getRandomValues(new Uint8Array(16)),ephemeral}={}){
 const ua=unb64u(sub.p256dh,65),auth=unb64u(sub.auth,16);if(salt.length!==16)throw Error('salt');
 const message=te.encode(payload);if(message.length>1024)throw Error('payload');
 const pair=ephemeral??await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
 const as=new Uint8Array(await crypto.subtle.exportKey('raw',pair.publicKey));
 const recipient=await crypto.subtle.importKey('raw',ua,{name:'ECDH',namedCurve:'P-256'},false,[]);
 const shared=await crypto.subtle.deriveBits({name:'ECDH',public:recipient},pair.privateKey,256);
 const ikm=await hkdf(shared,auth,concat(te.encode('WebPush: info\x00'),ua,as),32);
 const cek=await hkdf(ikm,salt,te.encode('Content-Encoding: aes128gcm\x00'),16);
 const nonce=await hkdf(ikm,salt,te.encode('Content-Encoding: nonce\x00'),12);
 const key=await crypto.subtle.importKey('raw',cek,'AES-GCM',false,['encrypt']);
 const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,tagLength:128},key,concat(message,Uint8Array.of(2))));
 const h=new Uint8Array(5);new DataView(h.buffer).setUint32(0,4096);h[4]=as.length;
 return concat(salt,h,as,ciphertext);
}
export async function vapidAuthorization(config,endpoint,now=Date.now()){
 const origin=appleEndpoint(endpoint)?.origin;if(!origin)throw Error('endpoint');
 const body=b64u(te.encode(JSON.stringify({typ:'JWT',alg:'ES256'})))+'.'+b64u(te.encode(JSON.stringify({aud:origin,exp:Math.floor(now/1000)+3600,sub:'https://jonaxi-api.damiendethoor.workers.dev'})));
 const key=await crypto.subtle.importKey('jwk',config.jwk,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
 const signature=new Uint8Array(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,te.encode(body)));if(signature.length!==64)throw Error('signature');
 return 'vapid t='+body+'.'+b64u(signature)+', k='+config.publicKey;
}
export async function sendPush(sub,agent,config,fetcher=fetch,turn=null){
 if(!['axi','oni'].includes(agent)||!parseSubscription({endpoint:sub.endpoint,keys:{auth:sub.auth,p256dh:sub.p256dh}}))throw Error('subscription');
 const body=await encryptPush(sub,JSON.stringify(agent==='axi'&&/^[a-f0-9]{32}$/.test(turn??'')?{agent,turn}:{agent}));
 const authorization=await vapidAuthorization(config,sub.endpoint);
 const r=await fetcher(sub.endpoint,{method:'POST',headers:{Authorization:authorization,'Content-Encoding':'aes128gcm','Content-Type':'application/octet-stream',TTL:'300',Urgency:'normal'},body,redirect:'manual',signal:AbortSignal.timeout(8000)});
 const status=r.status;try{await r.body?.cancel()}catch{}return status;
}
