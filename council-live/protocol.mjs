/** Native Council connection protocol candidate. No real callbacks or private keys.
 * Authentication belongs to signed owner-only relay requests, never to the public content.
 */
const ORIGIN='https://jonaxi-api.damiendethoor.workers.dev';
const PREFIX='/api/council/native/relay/';
const OPERATIONS=new Set(['register','revoke','read','reply']);
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const MAX_BODY=8192, WINDOW_MS=90_000, MAX_SUBSCRIPTION_MS=4*60*60*1000;
const ID=/^[a-f0-9]{32}$/, TOKEN=/^[a-f0-9]{64}$/, SUB=/^sub_[a-f0-9]{40}$/;
const agent=a=>a==='axi'||a==='oni';
const exact=(obj,keys)=>obj!==null&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).sort().join(',')===keys.slice().sort().join(',');
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export const hash=async b=>hex(await crypto.subtle.digest('SHA-256',typeof b==='string'?encoder.encode(b):b));
const randomHex=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const base64url=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
function unbase64url(s){
 if(typeof s!=='string'||!(/^[A-Za-z0-9_-]{86}$/).test(s))return null;
 try{const b=Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')+'=='),x=>x.charCodeAt(0));return b.length===64&&base64url(b)===s?b:null}catch{return null}
}
function validSecret(s){
 if(typeof s!=='string'||!/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(s)||s.length>100)return false;
 try{const b=atob(s.slice(6));return b.length>=24&&b.length<=64}catch{return false}
}
export function allowedCallback(v){
 try{const u=new URL(v);return typeof v==='string'&&u.protocol==='https:'&&u.hostname==='connectors.api.openai.com'&&!u.port&&!u.username&&!u.password&&!u.search&&!u.hash&&u.pathname.length<900&&/^\/webhook\/mcp-events\/[A-Za-z0-9._~-]+$/.test(u.pathname)&&!u.pathname.includes('..')}catch{return false}
}
function operationFor(u){
 if(u.origin!==ORIGIN||u.search||u.hash||!u.pathname.startsWith(PREFIX))return null;
 const op=u.pathname.slice(PREFIX.length);return OPERATIONS.has(op)?op:null;
}
async function canonical(op,stamp,nonce,body){
 return encoder.encode(JSON.stringify(['jonaxi-native-1',op,stamp,nonce,await hash(body)]));
}
function validBody(op,x,now){
 if(op==='register'){
  return exact(x,['agent','subscription_id','url','secret','expires_at'])&&agent(x.agent)&&SUB.test(x.subscription_id)&&allowedCallback(x.url)&&validSecret(x.secret)&&Number.isSafeInteger(x.expires_at)&&x.expires_at>now&&x.expires_at<=now+MAX_SUBSCRIPTION_MS;
 }
 if(op==='revoke')return exact(x,['agent','subscription_id'])&&agent(x.agent)&&SUB.test(x.subscription_id);
 if(op==='read'||op==='reply'){
  if(!exact(x,op==='read'?['agent','turn','token']:['agent','turn','token','response'])||!agent(x.agent)||!ID.test(x.turn)||!TOKEN.test(x.token))return false;
  return op==='read'||(typeof x.response==='string'&&x.response.trim()===x.response&&x.response.length>0&&encoder.encode(x.response).length<=1200);
 }
 return false;
}
async function readBounded(req){
 if(!/^application\/json(?:;\s*charset=utf-8)?$/i.test(req.headers.get('Content-Type')??'')||!req.body)return null;
 const declared=req.headers.get('Content-Length');if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>MAX_BODY))return null;
 const r=req.body.getReader(),buffer=new Uint8Array(MAX_BODY);let n=0;
 try{for(;;){const {done,value}=await r.read();if(done)break;if(n+value.byteLength>MAX_BODY){void r.cancel().catch(()=>{});return null}buffer.set(value,n);n+=value.byteLength;}return buffer.slice(0,n)}catch{return null}finally{r.releaseLock()}
}
/** Site only: private key must come from the deployment secret manager. */
export async function signedRelayRequest(privateKey,operation,body,now=Date.now(),nonce=randomHex(16)){
 if(!OPERATIONS.has(operation)||!Number.isSafeInteger(now)||!ID.test(nonce)||!validBody(operation,body,now))throw Error('invalid-operation');
 const bytes=encoder.encode(JSON.stringify(body));if(bytes.length>MAX_BODY)throw Error('request-too-large');
 const stamp=String(now);const signature=base64url(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},privateKey,await canonical(operation,stamp,nonce,bytes)));
 return new Request(ORIGIN+PREFIX+operation,{method:'POST',headers:{'Content-Type':'application/json','X-Jonaxi-Native-Timestamp':stamp,'X-Jonaxi-Native-Nonce':nonce,'X-Jonaxi-Native-Signature':signature},body:bytes});
}
/** Worker only: caller must supply a durable atomic reserveNonce callback (true once per nonce). */
export async function verifyRelayRequest(request,publicKey,reserveNonce,now=Date.now()){
 try{
  const op=operationFor(new URL(request.url));
  if(!publicKey||typeof reserveNonce!=='function'||!op||request.method!=='POST'||!Number.isSafeInteger(now))return null;
  const stamp=request.headers.get('X-Jonaxi-Native-Timestamp'),nonce=request.headers.get('X-Jonaxi-Native-Nonce'),signature=unbase64url(request.headers.get('X-Jonaxi-Native-Signature'));
  if(!/^\d{13}$/.test(stamp??'')||!ID.test(nonce??'')||!signature||Math.abs(now-Number(stamp))>WINDOW_MS)return null;
  const bytes=await readBounded(request);if(!bytes)return null;
  if(!await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},publicKey,signature,await canonical(op,stamp,nonce,bytes)))return null;
  const payload=JSON.parse(decoder.decode(bytes));
  if(!validBody(op,payload,now))return null;
  if(!await reserveNonce(nonce,now+2*WINDOW_MS,now))return null;
  return {operation:op,payload};
 }catch{return null}
}
/** Store only the hash and bind it to one agent and turn. No token in history. */
export async function createCapability(role,turn,now=Date.now()){
 if(!agent(role)||!ID.test(turn)||!Number.isSafeInteger(now))throw Error('invalid-capability');
 const token=randomHex(32);
 return {token,record:{agent:role,turn,token_hash:await hash(token),expires_at:now+5*60*1000}};
}
export async function verifyCapability(record,role,turn,token,now=Date.now()){
 if(!record||record.agent!==role||record.turn!==turn||!TOKEN.test(token??'')||!TOKEN.test(record.token_hash??'')||!Number.isSafeInteger(now)||!Number.isSafeInteger(record.expires_at)||record.expires_at<=now)return false;
 const v=await hash(token);let mismatch=0;for(let i=0;i<64;i++)mismatch|=v.charCodeAt(i)^record.token_hash.charCodeAt(i);return mismatch===0;
}
