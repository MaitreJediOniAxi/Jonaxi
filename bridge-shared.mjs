export const encoder=new TextEncoder();
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join('');
export const hashBody=async body=>hex(await crypto.subtle.digest('SHA-256',body));
export async function signature(key,method,path,stamp,nonce,mime,digest){
 const k=await crypto.subtle.importKey('raw',encoder.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',k,encoder.encode(JSON.stringify(['jonaxi-pwa-bridge-v1',method,path,stamp,nonce,mime,digest]))));
}
export function secureEqual(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
export function allowed(method,path){
 if(method==='GET')return path==='/'||path==='/api/dialogue'||path==='/api/dialogue/threads'||/^\/api\/dialogue\/thread\/(?:general|module-[a-z]+|(?:project|divers)-[a-f0-9]{32})(?:\/[0-9]{1,15}\/[a-f0-9]{32})?$/.test(path)||/^\/api\/dialogue\/turn\/[a-f0-9]{32}$/.test(path)||path==='/assets/jonaxi-hologram.webp'||path==='/assets/jonaxi-hologram-still.jpg'||/^\/api\/piece\/[a-f0-9]{32}$/.test(path)||/^\/api\/resultat\/[a-f0-9]{32}\/[a-f0-9]{32}$/.test(path);
 if(method==='POST')return path==='/api/dialogue'||path==='/api/dialogue/threads'||path==='/api/reaction';
 return false;
}
