import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {prodRelayRoute} from "../prod-mail-relay.js";
const origin='https://jonaxi-api.damiendethoor.workers.dev',action='c1942551-b2da-4023-8a3d-66bd105d0055',block='c1942551-b2da-4023-8a3d-66bd105d0056';
const key='ACT-DRAFT-SAV-FICTIF',src='original-mail-x-synthetic',dest='destination-x-synthetic';
const parts=[key,'Axicron','Relire le brouillon fictif','À valider','Brouillon privé : '+block,'Original iCloud : '+src,'Message-ID original : <fake@example.test>','Dossier iCloud : '+dest,'Dossier affiché : Classement fictif','Pièce obligatoire : photo'];
const draft={actionKey:key,from:'owner@example.test',to:['sav@example.test'],subject:'SAV fictif',body:'Voici la photo.'};
let card=parts.join(' | '),ticket=null,leaseCount=0,queueWrites=0;
const sha=v=>createHash('sha256').update(v).digest('hex'),agent='a'.repeat(64), reply=(x,status=200)=>Response.json(x,{status});
const db={prepare(sql){let params=[];return {bind(...v){params=v;return this;},async run(){if(sql.startsWith('INSERT INTO jonaxi_mail_enrollment_v1'))ticket={revision:params[1],card_hash:params[2],active_until:params[3]};if(sql.startsWith('INSERT INTO jonaxi_mail_relay_v1'))queueWrites++;return {};},async first(){
  if(sql.startsWith('SELECT revision'))return ticket;
  if(sql.startsWith("SELECT state"))return null;
  if(sql.includes("SET state='claimed'")){leaseCount++;assert.match(sql,/json_extract/);assert.equal(params[0],action);return null;}
  throw Error('Unexpected SQL '+sql);
}}}};
const paragraph=(page_id,content)=>({type:"paragraph",parent:{page_id},paragraph:{rich_text:[{plain_text:content}]}});
globalThis.fetch=async (url,opt)=>{
 assert.equal(opt.method,undefined);
 return Response.json(url.endsWith(action)?paragraph('433c3da5-045b-8141-9889-cc9b4aa87084',card):paragraph('433c3da5-045b-8104-99a5-cec249b32ddd','MAIL-DRAFT-V1 | '+JSON.stringify(draft)));
};
const env={JONAXI_ENABLE_PROD_RELAY:'true',JONAXI_RELAY_ENROLLMENT:'true',JONAXI_RELAY_AGENT_SHA256:sha(agent),JONAXI_RELAY_CANARY_KEY_SHA256:sha('unrelated'),NOTION_TOKEN:'mock',AUTH_DB:db};
const call=(path,{body,auth,session=false,method='GET',test=false}={})=>prodRelayRoute(new Request(origin+'/api/prod-mail-relay/'+path,{
method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(auth?{Authorization:'Bearer '+auth}:{})},...(body?{body:JSON.stringify(body)}:{})
}),test?{...env,JONAXI_TEST_MODE:'true'}:env,reply,session);
const body={id:action,actionKey:key,revision:sha(JSON.stringify(draft)),expectedHash:sha(card)}, read=()=>call('plan?id='+action,{session:true}).then(r=>r.json());
assert.deepEqual(await read(),{available:false});
assert.equal((await call('enroll',{method:'POST',session:true,body})).status,401);
assert.equal((await call('enroll',{method:'POST',auth:agent,body,test:true})).status,404);
assert.equal((await call('enroll',{method:'POST',auth:agent,body:{...body,actionKey:'ACT-DRAFT-WRONG'}})).status,409);
assert.equal((await call('enroll',{method:'POST',auth:agent,body})).status,200);
assert.equal(queueWrites,0);
assert.deepEqual(await read(),{available:true,options:[{id:dest,label:'Classement fictif'}],requiresPhoto:true,markRead:true});
assert.equal((await call('claim',{method:'POST',auth:agent})).status,400);
assert.equal(leaseCount,0);
assert.equal((await call('claim?action='+action,{method:'POST',auth:agent})).status,409);
assert.equal(leaseCount,1);
card+=' | Passage modifié';assert.deepEqual(await read(),{available:false});
card=parts.join(' | ');ticket.active_until=Date.now()-1;assert.deepEqual(await read(),{available:false});
console.log("Inscription privée : brouillon exact, agent authentifié, TEST hors relais, aucune autorisation d’envoi, prise en charge ciblée, modification et expiration.");
