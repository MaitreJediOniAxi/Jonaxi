const model='@cf/google/gemma-4-26b-a4b-it';
const rex='REX 1 : retour, actualisation, même fiche Actions, même onglet. REX 2 : essai local distinct de la recette iPhone, qu’il ne valide pas.';
const missingRules = new Set(['rex-format','rex-same-card','rex-back','rex-refresh','rex-tab','rex-iphone']);
function missingRule(answer){
 const normalized=answer.normalize('NFD').replace(/\p{Mark}/gu,'').toLowerCase().replace(/[’‘]/g,"'");
 const rows=normalized.match(/^1[.)] +([^\n]+)\r?\n2[.)] +([^\n]+)$/u);
 if(!rows)return 'rex-format';
 const [,first,second]=rows;
 if(!/(?:meme|identique).{0,14}fiche actions|fiche actions.{0,14}identique/.test(first))return 'rex-same-card';
 if(!/retour|revenant|revenir|revenu/.test(first))return 'rex-back';
 if(/\b(?:ne pas|ne jamais|pas la|pas de|exclure|eviter)\b.{0,32}\b(?:reprendre|retrouver|revenir|meme fiche actions)\b/.test(first))return 'rex-same-card';
 if(!/actualis|recharg/.test(first))return 'rex-refresh';
 if(!/sans (?:(?:ouvrir|lancer) )?(?:(?:un|de) )?(?:(?:nouvel|nouveau) onglet|onglet (?:separe|supplementaire))|dans (?:le )?meme onglet/.test(first))return 'rex-tab';
 if(!/(?:essai|test|controle) local.{0,12}(?:ne |n').{0,22}(?:pas|jamais).{0,30}iphone/.test(second))return 'rex-iphone';
 return null;
}
function inferenceFailure(reason,ms){
 return Object.assign(Error(reason),{diagnosticMs:ms});
}
const toText=x=>typeof x==='string'?x.trim():Array.isArray(x)?x.filter(y=>['text','output_text'].includes(y?.type)).map(y=>y.text??'').join('').trim():'';
function normalizedError(e){
 const s=String(e?.message??'');
 if(missingRules.has(s))return s;
 if(['empty-output','completion-length','completion-filtered','oversize-output','rex-incomplete'].includes(s))return s;
 if(/quota|neuron|rate.limit|429/i.test(s))return 'provider-limit';
 if(/permission|access.denied|unauthori[sz]ed|403/i.test(s))return 'provider-access';
 if(/timeout|deadline/i.test(s))return 'provider-timeout';
 return 'provider-rejected';
}
async function generate(ai,role,input){
 const start=Date.now();
 const action=role==='axi'?'Reformule le REX complet.':'Contrôle la réponse d’Axi ; énonce les deux règles vérifiées.';
 const x=await ai.run(model,{messages:[{role:'system',content:'Tu es '+role+'. '+action+' Deux seules lignes françaises numérotées 1) et 2), 36 mots au total maximum. '+rex},{role:'user',content:'Contrôle REX fictif : '+input}],max_completion_tokens:88,temperature:0.2,chat_template_kwargs:{enable_thinking:false}});
 const ms=Date.now()-start;
 const finish=x?.choices?.[0]?.finish_reason??x?.finish_reason;
 if(finish==='length')throw inferenceFailure('completion-length',ms);
 if(finish==='content_filter')throw inferenceFailure('completion-filtered',ms);
 const answer=[toText(x?.response),toText(x?.choices?.[0]?.message?.content),toText(x?.output_text)].find(Boolean);
 if(!answer)throw inferenceFailure('empty-output',ms);
 if(size(answer)>1400)throw inferenceFailure('oversize-output',ms);
 const missing=missingRule(answer);
 // This one-shot private synthetic transcript is evidence, not semantic approval.
 // A lexical hint must not prevent the second service from reviewing the first response.
 const i=x?.usage?.prompt_tokens??x?.usage?.input_tokens, o=x?.usage?.completion_tokens??x?.usage?.output_tokens;
 return {answer,ms,review:'pending-human',lexicalHint:missing,input:Number.isSafeInteger(i)?i:null,output:Number.isSafeInteger(o)?o:null};
}
const roleNames=Object.freeze({axi:'synthetic-rex-axi-service-v8',oni:'synthetic-rex-oni-service-v8'});
export const roleBase='https://council.internal/rex-agent/';
const roleURL=role=>roleBase+role;
const maxBytes=4096;
const hidden=()=>new Response(null,{status:404,headers:{'Cache-Control':'no-store'}});
const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const isRole=role=>Object.hasOwn(roleNames,role);
const size=s=>new TextEncoder().encode(s).length;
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
 sql.exec('CREATE TABLE IF NOT EXISTS rex_role_one_shot (id INTEGER PRIMARY KEY CHECK(id=1), phase TEXT NOT NULL, digest TEXT NOT NULL, result TEXT, failure TEXT, diagnostic_ms INTEGER)');
 const get=()=>sql.exec('SELECT phase,digest,result,failure FROM rex_role_one_shot WHERE id=1').toArray()[0];
 const previous=get();
 if(previous?.digest&&previous.digest!==digest)return reply({state:'conflict'},409);
 if(previous?.phase==='done')return reply(JSON.parse(previous.result));
 if(previous)return reply({state:previous.phase,...(previous.failure?{reason:previous.failure}:{})},409);
 sql.exec("INSERT INTO rex_role_one_shot (id,phase,digest) VALUES (1,'reserved',?) ON CONFLICT(id) DO NOTHING",digest).toArray();
 try{
  const result=await generate(env.AI,role,input);
  const envelope={...result,role,service:state.id.toString()};
  sql.exec("UPDATE rex_role_one_shot SET phase='done',result=? WHERE id=1 AND phase='reserved'",JSON.stringify(envelope)).toArray();
  return reply(envelope);
 }catch(error){
  const reason=normalizedError(error);
  sql.exec("UPDATE rex_role_one_shot SET phase='stopped',failure=?,diagnostic_ms=? WHERE id=1 AND phase='reserved'",reason,Number.isSafeInteger(error?.diagnosticMs)?error.diagnosticMs:null).toArray();
  return reply({state:'stopped',reason},503);
 }
}
