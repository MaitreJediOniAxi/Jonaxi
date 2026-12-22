import {allowedCallback,verifyCapability} from './protocol.mjs';
import {makeDispatch,postEvent} from './dispatch.mjs';
const roles=['axi','oni'],id=/^[a-f0-9]{32}$/,utf8=new TextEncoder();
/** Private store candidate. A single existing Durable Object owns journal and broker.
 * No external routing except exact signed official webhook. No message content is
 * duplicated here until the actual agent returns its answer.
 */
export class NativeBroker {
 constructor(storage,getOwnerText){
  this.storage=storage;this.sql=storage.sql;this.getOwnerText=getOwnerText;
  this.sql.exec("CREATE TABLE IF NOT EXISTS native_nonce(nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS native_subscription(agent TEXT PRIMARY KEY CHECK(agent IN ('axi','oni')), sub TEXT NOT NULL, url TEXT NOT NULL, secret TEXT NOT NULL, expires INTEGER NOT NULL)");
  this.sql.exec("CREATE TABLE IF NOT EXISTS native_dispatch(turn TEXT NOT NULL, agent TEXT NOT NULL CHECK(agent IN ('axi','oni')), sub TEXT NOT NULL, token_hash TEXT NOT NULL, expires INTEGER NOT NULL, created INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('reserved','accepted','unconfirmed','answered')), response TEXT, responded INTEGER, PRIMARY KEY(turn,agent))");
 }
 all(q,...args){return this.sql.exec(q,...args).toArray()}
 one(q,...args){return this.all(q,...args)[0]??null}
 async reserveNonce(nonce,expires,now){
  if(!id.test(nonce)||expires<=now)return false;
  return this.storage.transactionSync(()=>{
   this.all('DELETE FROM native_nonce WHERE expires<=?',now);
   if(this.one('SELECT nonce FROM native_nonce WHERE nonce=?',nonce))return false;
   this.all('INSERT INTO native_nonce VALUES (?,?)',nonce,expires);return true;
  });
 }
 // Only call after signature and schema verification via verifyRelayRequest.
 register(p,now){
  return this.storage.transactionSync(()=>{
   const old=this.one('SELECT sub,expires FROM native_subscription WHERE agent=?',p.agent);
   if(old&&old.sub!==p.subscription_id&&old.expires>now)return false;
   if(!roles.includes(p.agent)||!allowedCallback(p.url)||p.expires_at<=now)return false;
   this.all('INSERT INTO native_subscription(agent,sub,url,secret,expires) VALUES (?,?,?,?,?) ON CONFLICT(agent) DO UPDATE SET sub=excluded.sub,url=excluded.url,secret=excluded.secret,expires=excluded.expires',p.agent,p.subscription_id,p.url,p.secret,p.expires_at);
   return true;
  });
 }
 revoke(p,now=Date.now()){
  return this.storage.transactionSync(()=>{
   this.all('UPDATE native_dispatch SET expires=min(expires,?) WHERE agent=? AND sub=?',now,p.agent,p.subscription_id);
   this.all('DELETE FROM native_subscription WHERE agent=? AND sub=?',p.agent,p.subscription_id);return true;
  });
 }
 active(now){
  return this.all('SELECT agent,sub AS subscription_id,url,secret,expires AS expires_at FROM native_subscription WHERE expires>? ORDER BY agent',now);
 }
 status(now){
  const active=this.active(now+10_000),axi=active.some(x=>x.agent==='axi'),oni=active.some(x=>x.agent==='oni');
  const pending=!!this.one("SELECT turn FROM native_dispatch WHERE expires>? AND state!='answered' LIMIT 1",now);
  const recent=this.one('SELECT count(DISTINCT turn) AS n FROM native_dispatch WHERE created>?',now-3600000).n;
  const reason=!axi||!oni?'agents_unavailable':pending?'previous_pending':recent>=2?'rate_limit':'ready';
  return {axi,oni,canSend:reason==='ready',reason,limit:'deux_commandes_par_heure_plafond_conservatoire'};
 }
 /** Only invoked when the owner gateway has reserved the exact real turn. */
 async dispatch(turn,now,fetcher){
  if(!id.test(turn)||typeof this.getOwnerText(turn)!=='string')return {state:'not_sent'};
  const d=await Promise.all(roles.map(role=>makeDispatch(turn,role,now)));
  const selected=this.storage.transactionSync(()=>{
   const prev=this.one('SELECT turn FROM native_dispatch WHERE turn=?',turn);if(prev)return {state:'already_reserved'};
   const subs=this.active(now+10_000);if(subs.length!==2)return {state:'agents_unavailable'};
   if(this.one("SELECT turn FROM native_dispatch WHERE expires>? AND state!='answered' LIMIT 1",now))return {state:'previous_pending'};
   if(this.one('SELECT count(DISTINCT turn) AS n FROM native_dispatch WHERE created>?',now-3600000).n>=2)return {state:'rate_limit'};
   for(const x of d){const s=subs.find(y=>y.agent===x.record.agent);if(!s)return {state:'agents_unavailable'};
    this.all('INSERT INTO native_dispatch(turn,agent,sub,token_hash,expires,created,state) VALUES (?,?,?,?,?,?,?)',turn,x.record.agent,s.subscription_id,x.record.token_hash,x.record.expires_at,now,'reserved')}
   return {state:'reserved',subs};
  });
  if(selected.state!=='reserved')return selected;
  const results=await Promise.all(d.map(async x=>{
   const s=selected.subs.find(y=>y.agent===x.record.agent);
   const still=this.one('SELECT sub FROM native_subscription WHERE agent=? AND sub=? AND expires>?',x.record.agent,s.subscription_id,now);
   const result=still?await postEvent(s,x,fetcher,now):{state:'not_sent'};
   const state=result.state==='accepted'?'accepted':'unconfirmed';
   this.all("UPDATE native_dispatch SET state=? WHERE turn=? AND agent=? AND state='reserved'",state,turn,x.record.agent);
   return {agent:x.record.agent,state};
  }));
  return {state:'dispatch_result',results};
 }
 record(p,now){
  return this.one('SELECT d.turn,d.agent,d.token_hash,d.expires AS expires_at,d.state,d.response,d.responded FROM native_dispatch d JOIN native_subscription s ON s.agent=d.agent AND s.sub=d.sub WHERE d.turn=? AND d.agent=? AND s.expires>?',p.turn,p.agent,now);
 }
 async read(p,now){
  const r=this.record(p,now);if(!r||!await verifyCapability(r,p.agent,p.turn,p.token,now))return null;
  const fresh=this.record(p,now);if(!fresh||fresh.token_hash!==r.token_hash||fresh.expires_at<=now)return null;
  const text=this.getOwnerText(p.turn);return typeof text==='string'?{turn:p.turn,agent:p.agent,text}:null;
 }
 async reply(p,now){
  if(typeof p.response!=='string'||p.response.trim()!==p.response||!p.response||utf8.encode(p.response).length>1200)return {state:'invalid'};
  const r=this.record(p,now);if(!r||!await verifyCapability(r,p.agent,p.turn,p.token,now))return {state:'denied'};
  return this.storage.transactionSync(()=>{
   const fresh=this.record(p,now);if(!fresh||fresh.token_hash!==r.token_hash||fresh.expires_at<=now)return {state:'denied'};
   if(fresh.state==='answered')return {state:fresh.response===p.response?'duplicate':'conflict'};
   this.all("UPDATE native_dispatch SET response=?,responded=?,state='answered' WHERE turn=? AND agent=? AND state!='answered'",p.response,now,p.turn,p.agent);
   return {state:'answered'};
  });
 }
 /** Ordered, idempotent materialization into the real journal is a separate transaction.
  * Do not fabricate a response when either is missing. This provides only authenticated
  * replies, never service credentials or one-time capabilities.
  */
 orderedReplies(turn){
  const rows=this.all("SELECT agent,response,responded FROM native_dispatch WHERE turn=? AND state='answered' ORDER BY CASE agent WHEN 'axi' THEN 0 ELSE 1 END",turn);
  return rows[0]?.agent==='axi'?rows:[];
 }
}
