const enc=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('');
export const MAX=2*1024*1024+65536;
export const PREFIX='/pwa-bridge/oni';
export const allowed=(method,path)=>method==='GET'?path==='/'||path==='/health'||path==='/api/dialogue'||path==='/assets/jonaxi-hologram.webp'||path==='/assets/jonaxi-hologram-still.jpg'||/^\/api\/piece\/[a-f0-9]{32}$/.test(path):method==='POST'?['/api/dialogue','/api/issue','/api/revoke'].includes(path):false;
export const digest=async body=>hex(await crypto.subtle.digest('SHA-256',body));
export async function sign(key,method,path,stamp,nonce,mime,hash){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(JSON.stringify(['jonaxi-pwa-oni-owner-v1',method,path,stamp,nonce,mime,hash]))));}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
export async function bounded(req){const n=req.headers.get('Content-Length');if(n!==null&&(!/^\d+$/.test(n)||Number(n)>MAX))throw Error('size');if(!req.body)return new Uint8Array();const reader=req.body.getReader(), chunks=[];let total=0;try{for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX){await reader.cancel();throw Error('size')}chunks.push(value)}}finally{reader.releaseLock()}const out=new Uint8Array(total);let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.byteLength}return out;}
