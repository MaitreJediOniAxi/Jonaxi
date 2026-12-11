import {passkey} from "./passkey-service.js";
const origin = "https://maitrejedioniaxi.github.io";
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = {"Cache-Control":"no-store","Vary":"Origin"};
    if (request.headers.get("Origin") === origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Headers"] = "Authorization";
      headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    }
    const reply = (data,status=200) => Response.json(data,{status,headers});
    if (url.pathname === "/auth" && request.method === "OPTIONS" && request.headers.get("Origin") === origin) return new Response(null,{status:204,headers});
    if (request.method==="GET" && (url.pathname==="/face" || url.pathname==="/face.js")) {
      return new Response(url.pathname==="/face"?"<!doctype html><html lang=\"fr\"><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>JONAXI Face ID</title><style>body{background:#07121e;color:#b4f1ff;font:18px system-ui;max-width:480px;margin:40px auto;padding:20px}button,input{box-sizing:border-box;width:100%;padding:15px;margin:8px 0;font:inherit;border:1px solid #52dcff;border-radius:12px;background:#102b40;color:white}h1{color:#52dcff;letter-spacing:5px}</style><h1>JONAXI</h1><h2>Accès Face ID</h2><input id=\"key\" type=\"password\" placeholder=\"Clé personnelle (première fois)\" autocomplete=\"current-password\"><button id=\"register\">Enregistrer ma clé d’accès</button><button id=\"login\">Connexion Face ID</button><p id=\"status\" role=\"status\"></p><script src=\"/face.js\" defer></script></html>":"const $=id=>document.getElementById(id);const dec=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));const enc=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');async function post(path,body,key){const r=await fetch('/passkeys/'+path,{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body:JSON.stringify(body)});if(!r.ok)throw Error('Erreur '+r.status);return r.json()}async function run(reg){$('register').disabled=$('login').disabled=true;try{if(!window.PublicKeyCredential)throw Error('Clés d’accès indisponibles');const key=reg?$('key').value:'';if(reg&&!key)throw Error('Saisis ta clé personnelle');$('key').value='';$('status').textContent='Vérification…';const path=reg?'register':'login';const {options,id}=await post(path+'/options',{},key);options.challenge=dec(options.challenge);if(reg){options.user.id=dec(options.user.id);for(const c of options.excludeCredentials||[])c.id=dec(c.id)}else for(const c of options.allowCredentials||[])c.id=dec(c.id);const c=await navigator.credentials[reg?'create':'get']({publicKey:options});const response=typeof c.toJSON==='function'?c.toJSON():{id:c.id,rawId:enc(c.rawId),type:c.type,clientExtensionResults:c.getClientExtensionResults(),response:reg?{clientDataJSON:enc(c.response.clientDataJSON),attestationObject:enc(c.response.attestationObject),transports:c.response.getTransports?.()||[]}:{clientDataJSON:enc(c.response.clientDataJSON),authenticatorData:enc(c.response.authenticatorData),signature:enc(c.response.signature),userHandle:c.response.userHandle?enc(c.response.userHandle):null}};const result=await post(path+'/verify',{id,response},key);$('status').textContent=reg&&result.registered?'Clé enregistrée. Appuie sur Connexion Face ID.':result.authenticated?'Connexion Face ID validée.':'Réponse inattendue'}catch(e){$('status').textContent=e.message}finally{$('register').disabled=$('login').disabled=false}}$('register').onclick=()=>run(true);$('login').onclick=()=>run(false);",{headers:{"Content-Type":url.pathname==="/face"?"text/html; charset=utf-8":"application/javascript; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}});
    }
    if (url.pathname.startsWith("/passkeys/")) {
      let authorized=false;
      const supplied=request.headers.get("Authorization")||"";
      if (typeof env.JONAXI_AUTH_KEY==="string" && env.JONAXI_AUTH_KEY.length>=32 && supplied.startsWith("Bearer ") && supplied.length<=1024) {
        const enc=new TextEncoder();
        const a=await crypto.subtle.digest("SHA-256",enc.encode(supplied.slice(7)));
        const b=await crypto.subtle.digest("SHA-256",enc.encode(env.JONAXI_AUTH_KEY));
        authorized=crypto.subtle.timingSafeEqual(a,b);
      }
      return passkey(request,env,authorized);
    }
    if (request.method !== "GET") return reply({error:"Not found"},404);
    if (url.pathname === "/health/db") {
      try {
        const result = await env.AUTH_DB.prepare("SELECT 1 AS ok").first();
        return reply({database: result?.ok === 1 ? "online" : "unavailable"}, result?.ok === 1 ? 200 : 503);
      } catch { return reply({database:"unavailable"},503); }
    }
    if (url.pathname === "/") return reply({service:"JONAXI",status:"online",version:"1.2",notion:"pending"});
    if (url.pathname !== "/auth") return reply({error:"Not found"},404);
    if (typeof env.JONAXI_AUTH_KEY !== "string" || env.JONAXI_AUTH_KEY.length < 32) return reply({error:"Authentication unavailable"},503);
    const supplied = request.headers.get("Authorization") || "";
    if (!supplied.startsWith("Bearer ") || supplied.length > 1024) return reply({error:"Unauthorized"},401);
    const enc = new TextEncoder();
    const a = await crypto.subtle.digest("SHA-256",enc.encode(supplied.slice(7)));
    const b = await crypto.subtle.digest("SHA-256",enc.encode(env.JONAXI_AUTH_KEY));
    if (!crypto.subtle.timingSafeEqual(a,b)) return reply({error:"Unauthorized"},401);
    return reply({authenticated:true,service:"JONAXI"});
  }
};