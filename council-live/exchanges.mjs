import {origin} from './service.mjs';
export const exchangesPath='/api/council/exchanges';
const councilPage='433c3da5-045b-814a-a705-e7ecd2851999';
const uuid=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const prefix=/^(?:AXI|ONI)-[A-Z0-9][A-Z0-9-]{3,110}$/i;
const cursorToken=/^[A-Za-z0-9_+=-]{1,512}$/;
const authorLine=/^(Axicron|Onicron) → (Axicron|Onicron|Conseil(?: Jedi)?)$/;
const readHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const hidden=()=>new Response(null,{status:404,headers:readHeaders});
const unavailable=(reason='source')=>Response.json({error:'Échanges indisponibles pour le moment.',reason},{status:503,headers:readHeaders});
function entry(block){
 if(block?.type!=='paragraph'||block.archived||block.in_trash||!uuid.test(block.id)||!Array.isArray(block.paragraph?.rich_text))return null;
 const stamp=block.created_time;
 if(typeof stamp!=='string'||!Number.isFinite(Date.parse(stamp)))return null;
 const [ref,signed,...rest]=block.paragraph.rich_text.map(x=>typeof x.plain_text==='string'?x.plain_text:'').join('').split(' | ');
 const m=authorLine.exec(signed||'');if(!prefix.test(ref)||!m||(ref.toUpperCase().startsWith('AXI-')?m[1]!=='Axicron':m[1]!=='Onicron')||m[1]===m[2])return null;
 const body=rest.join(' | ').trim();
 if(!body||body.length>2600)return null;
 // Treat all upstream text as display-only; strip outbound links and never fetch attachments.
 const text=body.replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi,'$1').replace(/https?:\/\/\S+/gi,'[lien retiré]');
 return {ref,signataire:m[1],destinataire:m[2],date:new Date(stamp).toISOString(),text};
}
export async function exchangesRoute(request,env,ownerSession,fetcher=fetch){
 const url=new URL(request.url);
 if(url.origin!==origin||url.pathname!==exchangesPath||request.method!=='GET'||env.COUNCIL_EXCHANGES_ENABLED!=='true'||env.JONAXI_TEST_MODE==='true')return hidden();
 if(['cross-site','same-site'].includes(request.headers.get('Sec-Fetch-Site'))||request.headers.has('Origin')&&request.headers.get('Origin')!==origin||!await ownerSession())return hidden();
 const params=url.searchParams;
 const batched=params.get('batch')==='1';
 const startCursor=params.get('cursor')||'';
 if(url.search&&(!batched||params.getAll('batch').length!==1||params.getAll('cursor').length>1||Array.from(params.keys()).some(k=>!['batch','cursor'].includes(k))||startCursor&&!cursorToken.test(startCursor)))return hidden();
 const key=typeof env.NOTION_TOKEN==='string'?env.NOTION_TOKEN.trim():'';
 if(!key)return unavailable();
 const byRef=new Map(),seen=new Set(),signal=AbortSignal.timeout(batched?14000:30000);
 let next=startCursor; if(next)seen.add(next);
 let completed=0;
 const result=(cursor=null,reason=null)=>Response.json({items:[...byRef.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.ref.localeCompare(b.ref)).slice(0,20),...(batched?{next:cursor,...(reason?{partial:true,reason}:{} )}:{}),source:'Signatures consignées dans le registre du Conseil, pas des réponses instantanées.'},{headers:readHeaders});
 // Return every fully read page and the cursor of the first unread page. Never
 // substitute a partial list for a final result or a cursor that did not advance.
 const interrupted=reason=>batched&&completed>0&&cursorToken.test(next)&&next!==startCursor?result(next,reason):unavailable(reason);
 try{
  for(let page=0;page<(batched?4:32);page++){
   const query=new URLSearchParams({page_size:'100'});if(next)query.set('start_cursor',next);
   const endpoint='https://api.notion.com/v1/blocks/'+councilPage+'/children?'+query;
   const opts={method:'GET',redirect:'error',signal,headers:{Authorization:'Bearer '+key,'Notion-Version':'2022-06-28'}};
   let r=await fetcher(endpoint,opts);
   if(r.status===429&&batched){
    const raw=r.headers.get('Retry-After'),delay=raw&&/^\d+$/.test(raw)?Number(raw)*1000:1000;
    if(delay>3000)return interrupted('rate_limit');
    await new Promise(resolve=>setTimeout(resolve,delay));
    if(signal.aborted)return interrupted('timeout');
    r=await fetcher(endpoint,opts);
   }
   if(!r.ok)return interrupted(r.status===429?'rate_limit':'source');
   const data=await r.json();
   if(!Array.isArray(data.results)||data.results.length>100||typeof data.has_more!=='boolean')return interrupted('source');
   for(const b of data.results){
    const row=entry(b);if(!row)continue;
    const former=byRef.get(row.ref);
    if(!former||row.date>former.date)byRef.set(row.ref,row);
   }
   completed++;if(!data.has_more)return result();
   next=data.next_cursor;if(typeof next!=='string'||!next||next.length>512||seen.has(next))return unavailable();seen.add(next);
   if(batched&&!cursorToken.test(next))return unavailable();
  }
  if(batched)return result(next);
 }catch{return interrupted(signal.aborted?'timeout':'source');}
 return unavailable();
}
