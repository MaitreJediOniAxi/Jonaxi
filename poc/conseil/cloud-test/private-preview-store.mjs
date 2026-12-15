import {makePreview} from "./preview.mjs";
const origin="https://jonaxi-council-p0-test.damiendethoor.workers.dev";
const names=["","wire.mjs","council-view.mjs","session-client.mjs","mobile-fixture-client.mjs"];
const upload="/p0/internal-preview-bundle";
const hex=/^[0-9a-f]{64}$/;
const fixed=(code)=>new Response(null,{status:code,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const hash=async b=>[...new Uint8Array(await crypto.subtle.digest("SHA-256",b))].map(x=>x.toString(16).padStart(2,"0")).join("");
const bytes=x=>new TextEncoder().encode(x);
function equal(a,b){if(!hex.test(a??"")||!hex.test(b??""))return false;let d=0;for(let i=0;i<64;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function capped(request) {
 if(!request.body)return null;
 const r=request.body.getReader(), chunks=[];let total=0;
 try{for(;;){const x=await r.read();if(x.done)break;total+=x.value.length;if(total>192*1024){void r.cancel().catch(()=>{});return null;}chunks.push(x.value);}}
 catch{return null;}
 const out=new Uint8Array(total);let off=0;for(const x of chunks){out.set(x,off);off+=x.length;}
 return out;
}
export class PrivatePreviewStore {
 constructor(state){
  this.store=state.storage;this.sql=state.storage.sql;
  this.sql.exec("CREATE TABLE IF NOT EXISTS preview_meta (id INTEGER PRIMARY KEY CHECK(id=1), sha TEXT NOT NULL, expires INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS preview_asset (name TEXT PRIMARY KEY, body TEXT NOT NULL)");
 }
 async alarm(){
  const m=this.sql.exec("SELECT expires FROM preview_meta WHERE id=1").toArray()[0];
  if(m&&m.expires>Date.now()){await this.store.setAlarm(m.expires);return;}
  this.store.transactionSync(()=>{this.sql.exec("DELETE FROM preview_asset");this.sql.exec("DELETE FROM preview_meta");});
 }
 async fetch(req){
  const u=new URL(req.url);
  if(u.pathname==="/bundle"&&req.method==="PUT"){
   const digest=req.headers.get("X-Preview-Sha"), expires=Number(req.headers.get("X-Preview-Expires"));
   if(!hex.test(digest??"")||!Number.isSafeInteger(expires)||expires<=Date.now()||expires-Date.now()>1800000)return fixed(403);
   const payload=await capped(req);
   if(!payload||!equal(await hash(payload),digest))return fixed(400);
   let pack;try{pack=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(payload));}catch{return fixed(400);}
   if(!pack||Array.isArray(pack.files)||!pack.files||Object.keys(pack.files).length!==names.length||names.some(n=>!Object.hasOwn(pack.files,n)||typeof pack.files[n]!=="string"))return fixed(400);
   // Schedule cleanup before any data is written. Fail closed if alarm creation fails.
   // Fixed session object and no expiry extension on replay.
   return this.store.transaction(async tx=>{
    const prior=this.sql.exec("SELECT sha,expires FROM preview_meta WHERE id=1").toArray()[0];
    if(prior)return fixed(prior.sha===digest&&prior.expires===expires?200:409);
    await tx.setAlarm(expires);
    for(const n of names)this.sql.exec("INSERT INTO preview_asset(name,body) VALUES (?,?)",n,pack.files[n]);
    this.sql.exec("INSERT INTO preview_meta(id,sha,expires) VALUES (1,?,?)",digest,expires);
    return fixed(201);
   });
  }
  if(u.pathname==="/asset"&&req.method==="GET"){
   const n=u.searchParams.get("name");
   if(!names.includes(n))return fixed(404);
   const m=this.sql.exec("SELECT expires FROM preview_meta WHERE id=1").toArray()[0];
   if(!m||m.expires<=Date.now())return fixed(404);
   const a=this.sql.exec("SELECT body FROM preview_asset WHERE name=?",n).toArray()[0];
   return a?new Response(a.body,{headers:{"Cache-Control":"private, no-store"}}):fixed(404);
  }
  return fixed(404);
 }
}
export async function routePrivatePreview(req, e){
 const u=new URL(req.url);
 if(!u.pathname.startsWith("/p0/preview/")&&u.pathname!==upload)return null;
 if(u.origin!==origin||e.AXI_P0_SYNTHETIC_TEST!=="yes"||e.P0_MOBILE_FIXTURE!=="yes"||e.P0_MOBILE_PREVIEW!=="yes"||!e.P0_PREVIEW_STORE||!/^[a-f0-9]{24}$/.test(e.P0_MOBILE_FIXTURE_ID??""))return fixed(404);
 const expires=Number(e.P0_MOBILE_FIXTURE_UNTIL);
 const live=()=>Number.isSafeInteger(expires)&&expires>Date.now()&&expires-Date.now()<=1800000;
 const store=()=>e.P0_PREVIEW_STORE.get(e.P0_PREVIEW_STORE.idFromName("preview-"+e.P0_MOBILE_FIXTURE_ID));
 if(u.pathname!==upload){
  return makePreview(async name=>{
   const r=await store().fetch("https://preview.internal/asset?name="+encodeURIComponent(name));
   return r.ok?await r.text():null;
  })(req,e);
 }
 if(req.method!=="PUT"||u.search)return fixed(404);
 const match=(req.headers.get("Authorization")??"").match(/^Bearer ([0-9a-f]{64})$/);
 const allowed=e.P0_PREVIEW_UPLOAD_HASH, expected=e.P0_PREVIEW_BUNDLE_SHA;
 if(!live()||!match||!hex.test(expected??"")||!hex.test(allowed??"")||
    equal(allowed,e.P0_MOBILE_FIXTURE_HASH)||!equal(await hash(bytes(match[1])),allowed))return fixed(403);
 const payload=await capped(req);
 if(!payload||!equal(await hash(payload),expected)||!live())return fixed(400);
 return store().fetch("https://preview.internal/bundle",{method:"PUT",body:payload,
   headers:{"X-Preview-Sha":expected,"X-Preview-Expires":String(expires)}});
}
