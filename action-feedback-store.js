import {updateActionRich} from './web-modules/action-rich-update.mjs';
import {isOniActivationCard} from './web-modules/oni-activation-links.mjs';
const API='https://api.notion.com/v1';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ACTIONS='433c3da5-045b-8141-9889-cc9b4aa87084';
const SIZE=5*1024*1024, REQUEST_MAX=SIZE+32768;
const rich=v=>({type:'text',text:{content:v}});
const from=b=>(b?.paragraph?.rich_text??[]).map(v=>v.plain_text??v.text?.content??'').join('');
const actionLink=(page,id)=>'https://app.notion.com/p/'+page.replaceAll('-','')+'#'+id.replaceAll('-','');
async function sha(text){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),v=>v.toString(16).padStart(2,'0')).join('');
}
export const PROD_ORIGIN='https://jonaxi-api.damiendethoor.workers.dev';
export const FEEDBACK_PATH='/api/action-feedback';
export function feedbackEnabled(env,url){
 return url?.origin===PROD_ORIGIN&&env.JONAXI_TEST_MODE!=='true'&&env.ACTION_FEEDBACK_ENABLED==='true'&&env.ACTION_FEEDBACK_PRIVATE_PAGE===ACTIONS&&!!env.ACTION_FEEDBACK_DB&&env.ACTION_FEEDBACK_DB!==env.AUTH_DB&&env.ACTION_FEEDBACK_DB!==env.COUNCIL_GITHUB33_D1&&env.ACTION_FEEDBACK_DB!==env.MAIL_RELAY_DB&&!!env.NOTION_TOKEN?.trim();
}
export function feedbackCard(part){return Array.isArray(part)&&/^ACT-[A-Z0-9-]+$/.test(part[0])&&!part[0].startsWith('ACT-DRAFT-')&&['Axicron','Onicron'].includes(part[1])&&['À valider','À revoir'].includes(part[3])&&part.filter(p=>p==='Exécutant : Damien').length===1;}
export async function acquireFeedbackLock(env,id,expected){
 const revision=await sha(id.toLowerCase()+'\n'+expected),db=env.ACTION_FEEDBACK_DB;
 const result=await db.prepare("INSERT OR IGNORE INTO action_feedback_locks (revision,action_id,state) VALUES (?,?,'busy')").bind(revision,id).run();
 if(result.meta?.changes!==1)return null;
 return {revision,state:(state,receipt=null)=>db.prepare('UPDATE action_feedback_locks SET state=?, receipt_id=? WHERE revision=?').bind(state,receipt,revision).run()};
}
async function boundedForm(request){
 const reader=request.body?.getReader();if(!reader)throw new Error('missing');
 const buffers=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>REQUEST_MAX){await reader.cancel();throw RangeError('oversize');}buffers.push(r.value);}}
 finally{reader.releaseLock();}
 return new Response(new Blob(buffers),{headers:{'Content-Type':request.headers.get('Content-Type')}}).formData();
}
const extract=(body,k)=>{const a=body.getAll(k);return a.length===1&&typeof a[0]==='string'?a[0]:'';};
async function format(file){
 if(!file?.size||file.size>SIZE||typeof file.slice!=='function')return null;
 const h=new Uint8Array(await file.slice(0,32).arrayBuffer()), s=String.fromCharCode(...h);
 if(h.length>=24&&[137,80,78,71,13,10,26,10].every((n,i)=>h[i]===n)&&s.slice(12,16)==='IHDR')return ['png','image/png'];
 if(h.length>=4&&h[0]===255&&h[1]===216&&h[2]===255)return ['jpg','image/jpeg'];
 if(s.startsWith('%PDF-'))return ['pdf','application/pdf'];
 if(s.slice(4,8)==='ftyp'&&/^(heic|heix|heim|heis)$/.test(s.slice(8,12)))return ['heic','image/heic'];
 return null;
}
export async function actionFeedbackRoute(request,env,reply,{authenticated,upstream=fetch}={}){
 const fail=(error,status)=>reply({error},status);
 const url=new URL(request.url);
 if(url.pathname!==FEEDBACK_PATH||url.search||!feedbackEnabled(env,url))return fail('Pièces de retour non activées.',404);
 const page=ACTIONS;
 if(!authenticated)return fail('Session non autorisée.',401);
 if(request.method!=='POST')return fail('Méthode interdite.',405);
 if(request.headers.get('Origin')!==new URL(request.url).origin)return fail('Requête interdite.',403);
 if(!/^multipart\/form-data;\s*boundary=/i.test(request.headers.get('Content-Type')??''))return fail('Format de retour invalide.',415);
 const bytes=Number(request.headers.get('Content-Length'));if(bytes>REQUEST_MAX)return fail('Pièce trop volumineuse.',413);
 let body;try{body=await boundedForm(request);}catch(e){return fail('Pièce trop volumineuse ou formulaire illisible.',e instanceof RangeError?413:400);}
 const id=extract(body,'id'),expected=extract(body,'expected'),notes=body.getAll('proposal'),proposal=notes.length===1&&typeof notes[0]==='string'?notes[0].trim():null,files=body.getAll('file'),file=files[0];
 if(!UUID.test(id)||!expected||expected.length>9000||proposal===null||proposal.length>3000||proposal.includes(' | ')||files.length!==1)return fail('Retour incomplet ou invalide.',400);
 const type=await format(file);if(!type)return fail('Joins une capture PNG, JPEG, HEIC ou un PDF de 5 Mio maximum.',415);
 const [ext,mime]=type, filename='piece-retour.'+ext;
 const part=expected.split(' | ');
 if(!feedbackCard(part))return fail('Cette fiche n’accepte pas les pièces de retour.',403);
 const estimated=part.join(' | ').length+proposal.length+160;
 if(estimated>9000)return fail('Le retour dépasse la taille maximale de la fiche. Aucun dépôt.',413);
 const base='/blocks/'+id;
 const auth={Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2026-03-11'};
 const call=async(path,method='GET',payload)=>{
  const opts={method,headers:{...auth},redirect:'error',signal:AbortSignal.timeout(8000)};
  if(payload instanceof FormData)opts.body=payload;
  else if(payload!==undefined){opts.headers['Content-Type']='application/json';opts.body=JSON.stringify(payload);}
  const r=await upstream(API+path,opts);if(!r.ok)throw Error('notion');return r.json();
 };
 const matching=b=>b?.id===id&&!b.archived&&!b.in_trash&&b.parent?.page_id===page&&b.type==='paragraph'&&from(b)===expected;
 let b,lock=null,receipt=null,attachmentAttempted=false;
 const updateState=(state,id=null)=>lock.state(state,id);
 try{
  b=await call(base);
  if(!matching(b))return fail('La fiche a changé. Recharge-la avant de continuer.',409);
  const preserveLinks=isOniActivationCard(expected)||(b.paragraph?.rich_text||[]).some(v=>v.href||v.text?.link);const priorStatus=part[3];const baseChanged=part.map((v,i)=>i===3?'À revoir':v).join(' | ');if(preserveLinks&&!updateActionRich(b,expected,baseChanged+' | Vérification locale',priorStatus,'À revoir'))return fail('Le format de cette fiche requiert une reprise par Axi. Aucun dépôt.',409);
  lock=await acquireFeedbackLock(env,id,expected);
  if(!lock)return fail('Retour déjà en cours ou résultat à vérifier. Aucun second dépôt.',409);
  if(!matching(await call(base))){await updateState('stale');return fail('La fiche a changé. Aucun dépôt.',409);}
  const version=lock.revision;
  const up=await call('/file_uploads','POST',{mode:'single_part',filename,content_type:mime});
  if(!UUID.test(up.id??'')||up.status!=='pending')throw Error('upload-init');
  const mp=new FormData();mp.append('file',new Blob([file],{type:mime}),filename);
  const sent=await call('/file_uploads/'+up.id+'/send','POST',mp);
  if(sent.id!==up.id||sent.status!=='uploaded'||sent.filename!==filename||sent.content_type!==mime||sent.content_length!==file.size)throw Error('upload-proof');
  if(!matching(await call(base))){await updateState('stale');return fail('La fiche a changé. Le retour n’a pas été rattaché.',409);}
  attachmentAttempted=true;
  const tag='Retour JONAXI : '+version;
  const item=await call(base+'/children','PATCH',{children:[{type:'file',file:{type:'file_upload',file_upload:{id:up.id},caption:[rich(tag)]}}]});
  const child=item.results?.length===1?item.results[0]:null;
  if(!UUID.test(child?.id??'')||child.type!=='file'||child.parent?.block_id!==id)throw Error('child-receipt');
  receipt=child.id;
  const verified=await call('/blocks/'+receipt);
  if(verified.id!==receipt||verified.parent?.block_id!==id||verified.type!=='file'||verified.file?.type!=='file'||(verified.file?.caption??[]).map(v=>v.plain_text??v.text?.content??'').join('')!==tag)throw Error('child-proof');
  if(!matching(await call(base))){await updateState('attached',receipt);return fail('Pièce rattachée, mais la fiche a changé. Le statut n’a pas été modifié.',409);}
  part[3]='À revoir';part.push('Décision Maître Jedi '+new Date().toISOString());if(proposal)part.push('Contre-proposition : '+proposal);part.push('Pièce de retour : '+receipt);
  const actionText=part.join(' | '),segments=preserveLinks?updateActionRich(b,expected,actionText,priorStatus,'À revoir'):Array.from(actionText.matchAll(/[\s\S]{1,950}/gu),m=>rich(m[0]));if(!segments)throw Error('rich-format');
  const done=await call(base,'PATCH',{paragraph:{rich_text:segments}});
  if(done.id!==id||from(done)!==actionText||(await call(base).then(from))!==actionText)throw Error('decision-proof');
  await updateState('done',receipt);
  return reply({ok:true,actionText,attachmentUrl:actionLink(page,receipt),sent:false},200);
 }catch{
  if(lock)await updateState(attachmentAttempted?'verify':'blocked',receipt).catch(()=>{});
  return fail(attachmentAttempted?'Vérification nécessaire avant tout nouvel essai. Aucun mail envoyé.':'Pièce non rattachée. Aucun mail envoyé.',502);
 }
}
