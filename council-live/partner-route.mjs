import {gateway} from './gateway.mjs';
export const partnerPath='/mcp/agents';
const canonicalCouncilOrigin='https://jonaxi-conseil-test.scentedivy65.chatgpt.site';
// Closed by default. Secret values are configured through the existing Worker runtime, never the source.
export async function partnerRoute(request,env,{fetcher=fetch,clock=()=>Date.now()}={}){
 const cfg=env.JONAXI_CLAUDE_MCP_ENABLED==='true'&&env.JONAXI_TEST_MODE!=='true';
 if(!cfg)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 const owner=env.JONAXI_CLAUDE_SITE_OWNER_ID,tokenHash=env.JONAXI_CLAUDE_TOKEN_HASH,expiresAt=Number(env.JONAXI_CLAUDE_ACCESS_UNTIL),bridgeKey=env.JONAXI_CLAUDE_BRIDGE_KEY,siteCredential=env.JONAXI_COUNCIL_SITE_SERVICE_TOKEN,siteOrigin=env.JONAXI_COUNCIL_SITE_ORIGIN;
 if(typeof owner!=='string'||!owner||typeof tokenHash!=='string'||!(/^[a-f0-9]{64}$/.test(tokenHash))||!Number.isSafeInteger(expiresAt)||expiresAt<=clock()||typeof bridgeKey!=='string'||bridgeKey.length<32||!siteCredential||!siteOrigin)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 try{
  const u=new URL(siteOrigin);if(u.origin!==siteOrigin||siteOrigin!==canonicalCouncilOrigin)throw Error('Invalid configured source');
  const scopes=env.JONAXI_CLAUDE_REPLY_ENABLED==='true'?['assigned:read','assigned:reply']:['assigned:read'];
  return await gateway({getEnrollment:async()=>({active:true,agent:'claude',owner,audience:'jonaxi-conseil-agent',expiresAt,tokenHash,scopes}),siteOrigin,siteCredential,bridgeKey,fetcher,clock})(request);
 }catch{return new Response('Relay unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
}
