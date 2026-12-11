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