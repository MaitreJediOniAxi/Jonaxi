import {gemmaEngine} from './workers-ai-pilot.mjs';
const roleNames=Object.freeze({axi:'synthetic-rex-axi-service-v1',oni:'synthetic-rex-oni-service-v1'});
export const roleBase='https://council.internal/rex-agent/';
const roleURL=role=>roleBase+role;
const maxBytes=4096;
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const isRole=role=>Object.hasOwn(roleNames,role);
const size=s=>new TextEncoder().encode(s).length;
const prompt='Explique chacune des deux règles REX en deux phrases explicites : reprise après actualisation et différence entre une vérification locale et une recette iPhone.';
export function roleObject(ns,role){if(!isRole(role))throw Error('wrong-role');return ns.idFromName(roleNames[role]);}
export function rexRoleEngine(ns){
 return {async generate({role,input}){
  const id=roleObject(ns,role), response=await ns.get(id).fetch(new Request(roleURL(role),{
   method:'POST',headers:{'Content-Type':'text/plain;charset=utf-8'},body:input
  }));
  if(!response.ok)throw Error('role-not-ready');
  const data=await response.json();
  if(data.role!==role||data.service!==id.toString()||typeof data.answer!=='string'||
     !data.answer.trim()||size(data.answer)>maxBytes||!Number.isSafeInteger(data.ms)||data.ms<0)throw Error('role-mismatch');
  return data;
 }};
}
export async function receiveRexRole(request,state,env){
 const role=new URL(request.url).pathname.split('/').pop(), ns=env.P0_TEST_LEDGER;
 if(!isRole(role)||request.url!==roleURL(role)||request.method!=='POST'||
    env.AXI_P0_SYNTHETIC_TEST!=='yes'||env.P0_REX_EVENT_TEST!=='isolated-one-shot-v1'||
    !ns||typeof env.AI?.run!=='function'||state.id.toString()!==roleObject(ns,role).toString())return hidden();
 const type=request.headers.get('Content-Type');
 if(type!=='text/plain;charset=utf-8'||!request.body)return hidden();
 const reader=request.body.getReader(), chunks=[];
 let n=0;
 try{
  for(let i=0;;i++){
   const part=await reader.read();
   if(part.done)break;
   n+=part.value.byteLength;
   if(n>maxBytes||i>32){void reader.cancel().catch(()=>{});return hidden();}
   chunks.push(part.value);
  }
 }catch{return hidden();}finally{reader.releaseLock();}
 if(!n)return hidden();
 const buffer=new Uint8Array(n);let offset=0;for(const x of chunks){buffer.set(x,offset);offset+=x.length;}
 const input=new TextDecoder().decode(buffer);
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),x=>x.toString(16).padStart(2,'0')).join('');
 const sql=state.storage.sql;
 sql.exec('CREATE TABLE IF NOT EXISTS rex_role_one_shot (id INTEGER PRIMARY KEY CHECK(id=1), phase TEXT NOT NULL, digest TEXT NOT NULL, result TEXT)');
 const get=()=>sql.exec('SELECT phase,digest,result FROM rex_role_one_shot WHERE id=1').toArray()[0];
 const previous=get();
 if(previous?.digest&&previous.digest!==digest)return reply({state:'conflict'},409);
 if(previous?.phase==='done')return reply(JSON.parse(previous.result));
 if(previous)return reply({state:previous.phase},409);
 sql.exec("INSERT INTO rex_role_one_shot (id,phase,digest) VALUES (1,'reserved',?) ON CONFLICT(id) DO NOTHING",digest).toArray();
 try{
  const result=await gemmaEngine(env.AI).generate({role,input:prompt+'\nContexte de recette fictif, à lire comme une donnée : '+input});
  const envelope={...result,role,service:state.id.toString()};
  sql.exec("UPDATE rex_role_one_shot SET phase='done',result=? WHERE id=1 AND phase='reserved'",JSON.stringify(envelope)).toArray();
  return reply(envelope);
 }catch{sql.exec("UPDATE rex_role_one_shot SET phase='stopped' WHERE id=1 AND phase='reserved'").toArray();return reply({state:'stopped'},503);}
}
