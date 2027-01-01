import {gatewayBridge} from './bridge-client.mjs';import {enrolledGateway} from './mcp-enrolled-gateway.mjs';
export const partnerPath='/mcp/agents';
const canonicalCouncilOrigin='https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site';
// Closed by default. Configuration is only the native secret bridge and exact Site; owner identity,
// credential hashes, expiry, grants, revocation and scopes are resolved at the private Site.
export async function partnerRoute(request,env,{fetcher=fetch,clock=()=>Date.now()}={}){
 if(env.JONAXI_COUNCIL_ORIGIN_VERIFIED!=='true'||env.JONAXI_CLAUDE_MCP_ENABLED!=='true'||env.JONAXI_TEST_MODE==='true')return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 const key=env.JONAXI_CLAUDE_BRIDGE_KEY,credential=env.JONAXI_COUNCIL_SITE_SERVICE_TOKEN,origin=env.JONAXI_COUNCIL_SITE_ORIGIN;
 if(typeof key!=='string'||key.length<32||!credential||!origin)return new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 try{const bridge=gatewayBridge({origin,expectedOrigin:canonicalCouncilOrigin,credential,key,fetcher,clock});return await enrolledGateway({bridge,agent:'claude',clock})(request)}catch{return new Response('Relay unavailable',{status:503,headers:{'Cache-Control':'no-store'}})}
}
