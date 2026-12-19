import {validSession} from './passkey-storage.js';
import {sha256,clock,councilGitHubAction} from './p0-inline-grants.js';

const testOrigin='https://jonaxi-test.damiendethoor.workers.dev';
const repo='MaitreJediOniAxi/Jonaxi';
export const councilGitHubPage='/actions/council/github-pilot';
export const councilGitHubAPI='/api/actions/council/github-pilot';
export {councilGitHubAction};
const task='read-public-issue-33';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const hidden=()=>new Response(null,{status:404,headers});
const json=(body,status=200)=>Response.json(body,{status,headers});
const limit=128*1024;

export async function readPublicIssue(fetcher=fetch){
 const response=await fetcher('https://api.github.com/repos/'+repo+'/issues/33',{
  method:'GET',redirect:'error',headers:{Accept:'application/vnd.github+json','User-Agent':'JONAXI-council-test'},
  signal:AbortSignal.timeout(8000)
 });
 if(!response.ok||!response.body)throw Error('GitHub indisponible');
 const reader=response.body.getReader(), chunks=[];
 let n=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   n+=value.length;
   if(n>limit){await reader.cancel();throw Error('GitHub : réponse trop grande');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let i=0;
 for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}
 const issue=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const expected='https://github.com/'+repo+'/issues/33';
 if(issue.number!==33||issue.html_url!==expected||!['open','closed'].includes(issue.state)||typeof issue.title!=='string'||
  !issue.title.trim()||issue.title.length>180||typeof issue.updated_at!=='string'||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(issue.updated_at)||!Number.isFinite(Date.parse(issue.updated_at)))throw Error('GitHub : résultat hors périmètre');
 return {number:33,url:expected,state:issue.state,title:issue.title,updatedAt:issue.updated_at};
}

async function authorized(env,token){
 if(!token||!await validSession(env.AUTH_DB,token))return false;
 const now=clock();
 const row=await env.P0_COUNCIL_GRANTS.prepare(`SELECT 1 AS allowed
  FROM council_test_grants g JOIN council_test_enrollments e
  ON e.credential_digest=g.credential_digest AND e.action_id=g.action_id AND e.member_id=g.member_id
  WHERE g.session_digest=? AND g.action_id=? AND g.member_id='maitre-jedi'
  AND g.revoked=0 AND e.revoked=0 AND g.expires_at>? AND e.expires_at>?`)
  .bind(await sha256(token),councilGitHubAction,now,now).first();
 return row?.allowed===1;
}

const view=`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Conseil Jedi TEST · commande GitHub</title><style>body{font:18px system-ui;max-width:36em;padding:1em;margin:auto;background:#061626;color:#e5f4ff}button,a{font:inherit}button{padding:.7em}a{color:#a5eaff}li{margin:.65em 0;overflow-wrap:anywhere}</style><h1>Conseil Jedi · TEST</h1><p>Une seule commande réelle, en lecture seule. Aucun changement dans GitHub.</p><button id="submit" disabled>Lire le ticket GitHub #33</button> <a href="/cockpit">Retour à JONAXI</a><ol id="thread" aria-live="polite"></ol><p id="status" role="status">Vérification de la session…</p><script>
 const submit=document.getElementById('submit'),thread=document.getElementById('thread'),status=document.getElementById('status');
 let timer;
 function paint(r){
  thread.replaceChildren();
  if(r.state==='ready'){submit.disabled=false;status.textContent='Prêt.';return;}
  submit.disabled=true;
  const item=s=>{const el=document.createElement('li');el.textContent=s;thread.append(el);};
  item('Maître : Lire le ticket GitHub #33');
  item('JONAXI a enregistré la commande à '+new Date(r.receivedAt).toLocaleTimeString('fr-FR')+'.');
  if(r.state==='complete'){
   const v=r.result; item('GitHub : #'+v.number+' · '+v.title+' · '+(v.state==='open'?'ouvert':'fermé')+'.');
   const a=document.createElement('a');a.textContent='Voir le ticket GitHub';a.href=v.url;thread.lastElementChild.append(' ',a);status.textContent='Résultat réel reçu.';
  }else if(r.state==='failed'){status.textContent='GitHub n’a pas renvoyé un résultat vérifiable. Aucun nouvel appel automatique.';}
  else{status.textContent='Lecture GitHub en cours…';if(Date.now()-r.receivedAt<20000)timer=setTimeout(refresh,1000);else status.textContent='Résultat non confirmé. Aucune relance automatique.';}
 }
 async function refresh(){try{const r=await fetch('${councilGitHubAPI}',{cache:'no-store'});if(!r.ok)throw Error();paint(await r.json());}catch{status.textContent='Session TEST expirée ou accès non activé.';}}
 submit.onclick=async()=>{clearTimeout(timer);submit.disabled=true;status.textContent='Envoi de la commande…';try{
 const r=await fetch('${councilGitHubAPI}',{method:'POST',headers:{'X-Jonaxi-Command':'${task}'},cache:'no-store'});if(!r.ok)throw Error();paint(await r.json());
 }catch{await refresh();}};refresh();
 </script></html>`;

export async function councilGitHubPilot(request,env,ctx,token,{authorize=authorized,fetcher,now=Date.now}={}){
 const u=new URL(request.url);
 if(u.origin!==testOrigin||u.search||env.JONAXI_TEST_MODE!=='true'||env.P0_COUNCIL_GITHUB_READ!=='true'||
  !env.P0_COUNCIL_GRANTS||!env.AUTH_DB||request.headers.get('Sec-Fetch-Site')==='cross-site'||
  ![councilGitHubPage,councilGitHubAPI].includes(u.pathname)||!['GET','POST'].includes(request.method))return hidden();
 if(u.pathname===councilGitHubPage&&request.method!=='GET')return hidden();
 if(request.method==='POST'&&(request.headers.get('Origin')!==testOrigin||request.headers.get('X-Jonaxi-Command')!==task||
  request.body!==null||typeof ctx?.waitUntil!=='function'))return hidden();
 try{
  if(!await authorize(env,token))return hidden();
  if(u.pathname===councilGitHubPage)return new Response(view,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'"}});
  const db=env.P0_COUNCIL_GRANTS;
  const read=()=>db.prepare('SELECT phase, received_at, result FROM council_github_read_pilot WHERE id=?').bind(task).first();
  const snapshot=row=>!row?{state:'ready'}:{state:row.phase,receivedAt:row.received_at,...(row.phase==='complete'?{result:JSON.parse(row.result)}:{})};
  if(request.method==='GET'){
   const row=await read();
   return await authorize(env,token)?json(snapshot(row)):hidden();
  }
  const time=now();
  const inserted=await db.prepare("INSERT OR IGNORE INTO council_github_read_pilot (id,phase,received_at) VALUES (?,'received',?)").bind(task,time).run();
  if(inserted.meta?.changes!==1){
   const row=await read();
   return row&&await authorize(env,token)?json(snapshot(row),row.phase==='received'?202:200):hidden();
  }
  // Durable reservation owns the sole outbound operation, including after reload.
  ctx.waitUntil((async()=>{
   let phase='failed',value=null;
   try{value=JSON.stringify(await readPublicIssue(fetcher));phase='complete';}catch{}
   await db.prepare("UPDATE council_github_read_pilot SET phase=?, result=? WHERE id=? AND phase='received'").bind(phase,value,task).run();
  })().catch(()=>{}));
  return await authorize(env,token)?json({state:'received',receivedAt:time},202):hidden();
 }catch{return hidden();}
}
