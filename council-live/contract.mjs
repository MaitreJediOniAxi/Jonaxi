// Pure domain boundary. The adapter must supply a verified, non-client-controlled principal.
// This file is not an authentication implementation or public MCP server.
const idRe=/^[a-f0-9]{32}$/;
const agents=new Set(['claude','hermes']);
const maxBytes=1200;
const utf8=new TextEncoder();
const validText=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&utf8.encode(x).length<=maxBytes;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
export const contract=[
 {name:'jonaxi_lire_attributions',description:'Lire les seules demandes confiées à cet agent par le propriétaire.',inputSchema:{type:'object',properties:{},additionalProperties:false},annotations:{readOnlyHint:true,destructiveHint:false}},
 {name:'jonaxi_repondre',description:'Consigner sa réponse unique à une attribution ouverte. Aucun envoi externe ni action métier.',inputSchema:{type:'object',properties:{turn:{type:'string',pattern:'^[a-f0-9]{32}$'},text:{type:'string',minLength:1,maxLength:1200}},required:['turn','text'],additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true}}
];
const fail=(code)=>({ok:false,code});
function principalOk(p,now){return p&&p.kind==='verified-partner'&&agents.has(p.agent)&&typeof p.owner==='string'&&p.owner.length>0&&p.audience==='jonaxi-conseil-agent'&&Number.isFinite(p.expiresAt)&&p.expiresAt>now&&Array.isArray(p.scopes);}
// All lookups are owner+agent+turn scoped; repo must atomically recheck grant in write.
export async function execute({principal,operation,args,repo,now=Date.now()}){
 if(!principalOk(principal,now))return fail('AUTH_REQUIRED');
 const {owner,agent,scopes}=principal;
 if(operation==='jonaxi_lire_attributions'){
  if(!scopes.includes('assigned:read'))return fail('SCOPE_REQUIRED');
  if(!exact(args,[]))return fail('INVALID_ARGUMENTS');
  const rows=await repo.listGranted({owner,agent,now,limit:20});
  return {ok:true,agent,attributions:rows.map(r=>({turn:r.turn,text:r.text,createdAt:r.createdAt,answered:!!r.answered}))};
 }
 if(operation==='jonaxi_repondre'){
  if(!scopes.includes('assigned:reply'))return fail('SCOPE_REQUIRED');
  if(!exact(args,['turn','text'])||!idRe.test(args.turn??'')||!validText(args.text))return fail('INVALID_ARGUMENTS');
  const out=await repo.replyOnce({owner,agent,turn:args.turn,text:args.text,now});
  if(!out.ok)return fail(out.code);
  return {ok:true,agent,turn:args.turn,createdAt:out.createdAt,duplicate:!!out.duplicate};
 }
 return fail('UNKNOWN_OPERATION');
}
