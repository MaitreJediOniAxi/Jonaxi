const enc=new TextEncoder();const hex=x=>Array.from(new Uint8Array(x),b=>b.toString(16).padStart(2,'0')).join('');
async function hmac(secret,text){return hex(await crypto.subtle.sign('HMAC',await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']),enc.encode(text)));}
export function gatewayBridge({origin,credential,key,fetcher=fetch,clock=()=>Date.now(),expectedOrigin}){
 if(origin!==expectedOrigin||new URL(origin).origin!==origin||new URL(origin).protocol!=='https:'||!credential||typeof key!=='string'||key.length<32)throw Error('Bridge configuration invalid');
 const dest=origin+'/api/external-partner-mcp';
 return async envelope=>{const body=JSON.stringify(envelope),stamp=String(clock()),signature=await hmac(key,stamp+'.'+body);let r;try{r=await fetcher(dest,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','OAI-Sites-Authorization':'Bearer '+credential,'X-Jonaxi-Bridge-Time':stamp,'X-Jonaxi-Bridge-Signature':signature},body})}catch{throw Object.assign(Error('Bridge unavailable'),{reason:'transport'})}if(!r.ok)throw Object.assign(Error('Bridge unavailable'),{reason:'upstream_http',upstreamStatus:r.status});try{return await r.json()}catch{throw Object.assign(Error('Bridge unavailable'),{reason:'invalid_response'})}};
}
export async function hashPartnerToken(auth){const match=typeof auth==='string'&&/^Bearer (jxa_[a-f0-9]{64})$/.exec(auth);return match?hex(await crypto.subtle.digest('SHA-256',enc.encode(match[1]))):null;}
