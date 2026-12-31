// V2 is a separate protocol, not an extension of a legacy read grant.
export const V2=2;
// SQLite clock is evaluated at the statement that admits or mutates a row.
// strftime is used instead of newer unixepoch('subsec') for D1 compatibility.
export const SQL_NOW_MS="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
export async function engineNow(db){
 const row=await db.prepare("SELECT "+SQL_NOW_MS+" AS at").first();
 if(!Number.isSafeInteger(row?.at)||row.at<=0)throw Error('SQL clock unavailable');
 return row.at;
}

export const HEX=/^[0-9a-f]{64}$/;
export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const PATH='/api/mail/state-v2/';
export const BRIDGE='/mail-state-v2/bridge/';
export const EVENTS=Object.freeze({read:'jonaxi.mail.state.v2.read-requested',unread:'jonaxi.mail.state.v2.unread-requested'});
export const TOOLS=Object.freeze({claim:'mail_state_v2_claim',finish:'mail_state_v2_finish'});
export const keys=(x,fields)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===fields.slice().sort().join(',');
export const opaque=v=>typeof v==='string'&&v.length>0&&v.length<=512&&v===v.trim()&&!/[\x00-\x1f\x7f]/.test(v);
export const uuid=x=>typeof x==='string'&&UUID.test(x);
export const keyOk=x=>typeof x==='string'&&HEX.test(x);
export const dir=x=>typeof x==='string'&&Object.hasOwn(EVENTS,x);
export const direction=x=>x?.version===V2&&dir(x.direction)&&typeof x.expectedRead==='boolean'&&typeof x.desiredRead==='boolean'&&x.expectedRead!==x.desiredRead&&x.desiredRead===(x.direction==='read');
const dfields=['version','direction','expectedRead','desiredRead'];
export const directionOf=x=>({version:V2,direction:x.direction,expectedRead:x.expectedRead,desiredRead:x.desiredRead});
export const validDirection=x=>keys(x,dfields)&&direction(x);
export const validOwnerRequest=x=>keys(x,[...dfields,'folder','epoch','id','offset','requestId'])&&direction(x)&&opaque(x.folder)&&opaque(x.id)&&uuid(x.epoch)&&uuid(x.requestId)&&Number.isSafeInteger(x.offset)&&x.offset>=0&&x.offset<=30000;
export const eventFields=[...dfields,'requestId','expires'];
export const validEvent=(x,now)=>keys(x,eventFields)&&direction(x)&&uuid(x.requestId)&&Number.isSafeInteger(x.expires)&&x.expires>now&&x.expires-now<=300000;
export const eventOf=x=>({...directionOf(x),requestId:x.requestId,expires:x.expires});
export const eventMatches=(a,b)=>a?.requestId===b?.requestId&&a?.expires===b?.expires&&a?.version===V2&&b?.version===V2&&a?.direction===b?.direction&&a?.expectedRead===b?.expectedRead&&a?.desiredRead===b?.desiredRead;
export const validGrant=(x,now)=>keys(x,[...eventFields,'grant'])&&validEvent(eventOf(x),now)&&keyOk(x.grant);
const enc=new TextEncoder(),hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
export const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
export async function hmac(key,s){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(s)));}
export const equal=(a,b)=>{if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;};
export const bridgeCanon=(path,at,nonce,bodyHash)=>JSON.stringify(['jonaxi-mail-state-v2-bridge',path,at,nonce,bodyHash]);
export const grantFor=(key,owner,event)=>hmac(key,JSON.stringify(['jonaxi-mail-state-v2-grant',owner,EVENTS[event.direction],event.requestId,event.expires,event.expectedRead,event.desiredRead]));
export const pairingFor=(key,d)=>hmac(key,JSON.stringify(['jonaxi-mail-state-v2-subscribe',EVENTS[d],d]));
export const grantMatches=async(key,owner,g,now)=>validGrant(g,now)&&equal(g.grant,await grantFor(key,owner,g));
const evidenceFields=['beforeRead','afterRead','mutationAttempted','affectedExact','targetVerified'];
export function validEvidence(x,state,d){
 if(!keys(x,evidenceFields)||![null,true,false].includes(x.beforeRead)||![null,true,false].includes(x.afterRead)||typeof x.mutationAttempted!=='boolean'||typeof x.affectedExact!=='boolean'||typeof x.targetVerified!=='boolean')return false;
 if(state==='confirmed')return x.mutationAttempted&&x.affectedExact&&x.targetVerified&&x.beforeRead===d.expectedRead&&x.afterRead===d.desiredRead;
 if(state==='failed')return !x.mutationAttempted&&!x.affectedExact&&x.afterRead===null;
 return state==='uncertain';
}
export const validFinish=(x,now)=>keys(x,[...eventFields,'claimToken','state','evidence'])&&validEvent(eventOf(x),now)&&keyOk(x.claimToken)&&validEvidence(x.evidence,x.state,x);
export const validGrantFinish=(x,now)=>keys(x,[...eventFields,'grant','claimToken','state','evidence'])&&validGrant({...eventOf(x),grant:x.grant},now)&&validFinish({...eventOf(x),claimToken:x.claimToken,state:x.state,evidence:x.evidence},now);
// Agent adapter: only the exact opaque id in the exact scoped-folder result.
// A caller must produce summaries through read-only search of that folder,
// never sender/subject heuristics or a body read, and honor the claim deadline.
export function exactObservation(job,observation){
 if(!job||!direction(job)||!keys(observation,['folder','observedAt','items','complete'])||observation.folder!==job.folder||observation.complete!==true||!Number.isSafeInteger(observation.observedAt)||!Array.isArray(observation.items))return null;
 const matches=observation.items.filter(m=>m?.id===job.id);
 return matches.length===1&&typeof matches[0].is_read==='boolean'?matches[0].is_read:null;
}
export function planAgentMutation(job,observation,now){
 if(!job||!direction(job)||!opaque(job.id)||!opaque(job.folder)||!Number.isSafeInteger(job.claimUntil)||now>=job.claimUntil||!Number.isSafeInteger(observation?.observedAt)||observation.observedAt>now||now-observation.observedAt>30000)return null;
 return exactObservation(job,observation)===job.expectedRead?{message_ids:[job.id],is_read:job.desiredRead}:null;
}
export function exactAffected(job,result){
 return Array.isArray(result?.affected_ids)&&result.affected_ids.length===1&&result.affected_ids[0]===job.id&&(result.destination_ids==null||Array.isArray(result.destination_ids)&&(result.destination_ids.length===0||result.destination_ids.length===1&&result.destination_ids[0]===job.id));
}

// Exhaustive current Worker/Site secret namespace, including dynamic PWA
// CONSEIL/PILOTAGE aliases, legacy Site/agent aliases and hashed scopes.
// Names only; never return, log or persist values/fingerprints.
const EXISTING_CREDENTIALS=Object.freeze([
 'ANTHROPIC_API_KEY','OPENAI_API_KEY','NOTION_TOKEN','AXI_PRIVATE_KEY',
 'COUNCIL_OWNER_CREDENTIAL_SHA256','PILOTAGE_READ_KEY_SHA256',
 'JONAXI_AUTH_KEY','JONAXI_CLAUDE_BRIDGE_KEY','JONAXI_COUNCIL_SITE_SERVICE_TOKEN',
 'JONAXI_MAIL_READ_AGENT_SHA256','JONAXI_MAIL_READ_BRIDGE_KEY','JONAXI_MAIL_READ_SITE_SERVICE',
 'JONAXI_RELAY_AGENT_SHA256','JONAXI_RELAY_CANARY_KEY_SHA256','JONAXI_RELAY_EXTRA_DRAFTS_SHA256','JONAXI_RELAY_AGENT_TOKEN',
 'JONAXI_PWA_BRIDGE_KEY','JONAXI_PWA_CONSEIL_KEY','JONAXI_PWA_CONSEIL_SERVICE','JONAXI_PWA_COUNCIL_SERVICE',
 'JONAXI_PWA_DIALOGUE_KEY','JONAXI_PWA_DIALOGUE_SERVICE','JONAXI_PWA_ONI_KEY','JONAXI_PWA_ONI_SERVICE',
 'JONAXI_PWA_PILOTAGE_KEY','JONAXI_PWA_PILOTAGE_SERVICE',
 'MAIL_READ_AGENT_TOKEN','MAIL_READ_BRIDGE_KEY','MAIL_READ_PAIRING_KEY'
]);
const WORKER_V2_CREDENTIALS=['JONAXI_MAIL_STATE_V2_SITE_SERVICE','JONAXI_MAIL_STATE_V2_BRIDGE_KEY','JONAXI_MAIL_STATE_V2_GRANT_KEY','JONAXI_MAIL_STATE_V2_AGENT_SHA256'];
const SITE_V2_CREDENTIALS=['MAIL_STATE_V2_BRIDGE_KEY','MAIL_STATE_V2_PAIRING_KEY','MAIL_STATE_V2_GRANT_KEY','MAIL_STATE_V2_AGENT_TOKEN'];
const V2_NAMES=new Set([...WORKER_V2_CREDENTIALS,...SITE_V2_CREDENTIALS]);
// Fail closed against newly added credential bindings too, while excluding
// non-credential runtime flags, IDs, origin/config strings and D1 bindings.
const credentialName=k=>/^[A-Z][A-Z0-9_]*$/.test(k)&&/(?:_KEY|_TOKEN|_SECRET|_SERVICE|_SHA256|_CREDENTIAL|_PAIRING|_BEARER|_PASSWORD)(?:_|$)/.test(k);
const fingerprintValue=async(value,isDigest)=>{
 if(typeof value!=='string'||value.length<1||value.length>4096||isDigest&&!keyOk(value))throw Error('credential format');
 const trimmed=value.trim();if(!trimmed)throw Error('credential format');
 return trimmed!==value?[value,await hash(value),trimmed,await hash(trimmed)]:[value,await hash(value)];
};
const overlaps=(a,b)=>a.some(x=>b.some(y=>equal(x,y)));
async function legacyFingerprints(e){
 const names=new Set([...EXISTING_CREDENTIALS,...Object.keys(e).filter(k=>credentialName(k)&&!V2_NAMES.has(k))]);
 const out=[];
 for(const n of names){
  if(V2_NAMES.has(n))continue;
  const v=e[n];if(v===undefined||v===null||v==='')continue;
  out.push(await fingerprintValue(v,n.endsWith('_SHA256')));
 }
 return out;
}
// Raw credentials and SHA-256 representations are in the same separation
// boundary. E.g. SHA(agent bearer) == SHA(PWA service), raw bridge == old
// digest, SHA(grant) == old digest, or bearer == old digest all fail closed.
export async function v2CredentialsSeparated(e,scope){
 try{
  const names=scope==='worker'?WORKER_V2_CREDENTIALS:scope==='site'?SITE_V2_CREDENTIALS:null;
  if(!names||!e)return false;
  const foreign=scope==='worker'?SITE_V2_CREDENTIALS:WORKER_V2_CREDENTIALS;
  if(foreign.some(n=>e[n]!==undefined&&e[n]!==null&&e[n]!==''))return false;
  const current=[];
  for(const name of names){const v=e[name];if(name==='JONAXI_MAIL_STATE_V2_SITE_SERVICE'?!(typeof v==='string'&&v.length>=16&&v.length<=512&&/^[A-Za-z0-9._~+\/-]+=*$/.test(v)):!keyOk(v))return false;current.push(await fingerprintValue(v,name.endsWith('_SHA256')));}
  for(let i=0;i<current.length;i++)for(let j=i+1;j<current.length;j++)if(overlaps(current[i],current[j]))return false;
  const legacy=await legacyFingerprints(e);
  return current.every(a=>legacy.every(b=>!overlaps(a,b)));
 }catch{return false;}
}
// Defense in depth: authenticate the actual incoming V2 bearer against
// every existing raw and digest credential even if config was checked earlier.
export async function v2AgentCredentialAllowed(e,bearer){
 try{
  if(!keyOk(bearer)||!await v2CredentialsSeparated(e,'worker')||!equal(await hash(bearer),e.JONAXI_MAIL_STATE_V2_AGENT_SHA256))return false;
  const fp=await fingerprintValue(bearer,false),legacy=await legacyFingerprints(e);
  const own=await Promise.all(['JONAXI_MAIL_STATE_V2_SITE_SERVICE','JONAXI_MAIL_STATE_V2_BRIDGE_KEY','JONAXI_MAIL_STATE_V2_GRANT_KEY'].map(n=>fingerprintValue(e[n],false)));
  return legacy.every(a=>!overlaps(fp,a))&&own.every(a=>!overlaps(fp,a));
 }catch{return false;}
}

// Offline provision audit only: complete inventory externally attested; returns boolean only.
export async function v2CrossScopeSeparated(worker,site,{complete=false}={}){
 try{
  if(complete!==true||!opaque(worker.JONAXI_MAIL_STATE_V2_OWNER_SCOPE)||worker.JONAXI_MAIL_STATE_V2_OWNER_SCOPE!==site.MAIL_STATE_V2_OWNER_SITE_ID||[worker.MAIL_READ_OWNER_SITE_ID,site.MAIL_READ_OWNER_SITE_ID].filter(Boolean).includes(site.MAIL_STATE_V2_OWNER_SITE_ID)||!await v2CredentialsSeparated(worker,'worker')||!await v2CredentialsSeparated(site,'site'))return false;
  const linked=new Map([['JONAXI_MAIL_STATE_V2_BRIDGE_KEY','MAIL_STATE_V2_BRIDGE_KEY'],['JONAXI_MAIL_STATE_V2_GRANT_KEY','MAIL_STATE_V2_GRANT_KEY'],['JONAXI_MAIL_STATE_V2_AGENT_SHA256','MAIL_STATE_V2_AGENT_TOKEN']]);
  if(!equal(worker.JONAXI_MAIL_STATE_V2_BRIDGE_KEY,site.MAIL_STATE_V2_BRIDGE_KEY)||!equal(worker.JONAXI_MAIL_STATE_V2_GRANT_KEY,site.MAIL_STATE_V2_GRANT_KEY)||!equal(worker.JONAXI_MAIL_STATE_V2_AGENT_SHA256,await hash(site.MAIL_STATE_V2_AGENT_TOKEN)))return false;
  const wl=await legacyFingerprints(worker),sl=await legacyFingerprints(site);
  for(const n of WORKER_V2_CREDENTIALS){
   const f=await fingerprintValue(worker[n],n.endsWith('_SHA256'));
   if(sl.some(x=>overlaps(f,x)))return false;
   for(const m of SITE_V2_CREDENTIALS)if(linked.get(n)!==m&&overlaps(f,await fingerprintValue(site[m],false)))return false;
  }
  for(const m of SITE_V2_CREDENTIALS){const f=await fingerprintValue(site[m],false);if(wl.some(x=>overlaps(x,f)))return false;}
  return true;
 }catch{return false;}
}
