import {validSession} from '../passkey-storage.js';

// Read-only projection. Direct social access is deliberately not implemented.
export const platforms=['linkedin','facebook','instagram','snapchat'];
const prefix='SOCIAL-NOTIFICATION-V1 | ';
const keys=['actionRef','at','id','kind','platform','source','suggestion','title'];
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const actionKey=/^ACT-SOCIAL-[A-Z0-9-]{1,80}$/;
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString()===(s.length===20?s.replace('Z','.000Z'):s);
const safe=(x,max,empty=false)=>typeof x==='string'&&x===x.trim()&&x.length<=max&&(empty||x.length>0)&&!/[\u0000-\u001f\u007f]/.test(x);
function paragraphText(b){const parts=b.paragraph?.rich_text;if(!Array.isArray(parts)||parts.some(r=>!r||typeof r.plain_text!=='string'))throw Error('invalid paragraph');return parts.map(r=>r.plain_text).join('');}
export function readNotifications(blocks,now=Date.now(),page=null){
 const result=new Map(),refs=new Set();
 for(const b of blocks){
  if(b.type!=='paragraph')continue;
  const line=paragraphText(b);
  if(!line.startsWith('SOCIAL-NOTIFICATION-V1'))continue;
  if(b.archived===true||b.in_trash===true||(page&&(b.archived!==false||b.parent?.type!=='page_id'||b.parent.page_id!==page))||!line.startsWith(prefix)||line.length>1800)throw Error('invalid register');
  const x=JSON.parse(line.slice(prefix.length));
  if(!x||Object.keys(x).sort().join()!==keys.join()||typeof x.id!=='string'||!/^([a-f0-9]{64})$/.test(x.id)||!platforms.includes(x.platform)||x.source!=='icloud-mail'||!['notification','message','anniversaire','autre'].includes(x.kind)||!date(x.at)||Date.parse(x.at)>now||!safe(x.title,180)||!safe(x.suggestion,800,true)||(x.actionRef!==null&&(typeof x.actionRef!=='string'||!actionKey.test(x.actionRef)))||result.has(x.id))throw Error('invalid register');
  if(x.actionRef!==null){if(refs.has(x.actionRef))throw Error('duplicate action');refs.add(x.actionRef);}
  result.set(x.id,x);
 }
 return [...result.values()].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at)||a.id.localeCompare(b.id));
}
export function boundedNotionReader(read,budget=12000){
 const expiry=performance.now()+budget;
 return async (url,options)=>{const remaining=expiry-performance.now();if(remaining<=0)throw Error('deadline');const controller=new AbortController();let timer;
  try{return await Promise.race([(async()=>{const r=await read(url,{...options,signal:controller.signal});if(!r.ok){if(r.body)void r.body.cancel().catch(()=>{});return {ok:false};}const data=await r.json();if(performance.now()>expiry)throw Error('deadline');return {ok:true,json:async()=>data};})(),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('deadline'));},remaining);})]);}finally{clearTimeout(timer);}
 };
}
async function readPage(id,token,read){
 const all=[],seen=new Set();let cursor='';
 for(let page=0;page<10;page++){
  const endpoint=new URL('https://api.notion.com/v1/blocks/'+id+'/children');endpoint.searchParams.set('page_size','100');if(cursor)endpoint.searchParams.set('start_cursor',cursor);
  const res=await read(endpoint,{redirect:'manual',headers:{Authorization:'Bearer '+token,'Notion-Version':'2022-06-28'}});
  if(!res.ok)throw Error('unavailable');
  const x=await res.json();if(!Array.isArray(x.results)||x.results.length>100||typeof x.has_more!=='boolean')throw Error('invalid page');all.push(...x.results);
  if(!x.has_more)return all;
  if(typeof x.next_cursor!=='string'||!x.next_cursor||seen.has(x.next_cursor))throw Error('invalid cursor');seen.add(x.next_cursor);cursor=x.next_cursor;
 }
 throw Error('partial');
}
const VEILLE_PAGE='433c3da5-045b-81da-ab0c-f9ceebc55c30';
const ROOT_TITLE='JONAXI — Centre de commandement Jedi',SOCIAL_TITLE='11 — Réseaux sociaux';
function pageTitle(x){const titles=Object.values(x?.properties||{}).filter(p=>p?.type==='title');return titles.length===1&&Array.isArray(titles[0].title)?titles[0].title.map(t=>t.plain_text||'').join(''):null;}
async function pageMeta(id,token,read){
 const r=await read(new URL('https://api.notion.com/v1/pages/'+id),{redirect:'manual',headers:{Authorization:'Bearer '+token,'Notion-Version':'2022-06-28'}});
 if(!r.ok)throw Error('metadata unavailable');const x=await r.json();if(x.object!=='page'||x.id!==id||x.archived!==false||x.in_trash===true)throw Error('invalid page');return x;
}
export async function discoverSocialPage(token,read,expected){
 const seed=await pageMeta(VEILLE_PAGE,token,read),root=seed.parent?.page_id;
 if(seed.parent?.type!=='page_id'||typeof root!=='string'||!uuid.test(root)||root===VEILLE_PAGE)throw Error('invalid parent');
 const parent=await pageMeta(root,token,read);if(pageTitle(parent)!==ROOT_TITLE)throw Error('wrong parent');
 const children=await readPage(root,token,read),matches=children.filter(b=>b.type==='child_page'&&b.child_page?.title===SOCIAL_TITLE);
 if(matches.length!==1||matches[0].archived!==false||matches[0].in_trash===true||matches[0].parent?.type!=='page_id'||matches[0].parent.page_id!==root||typeof matches[0].id!=='string'||!uuid.test(matches[0].id)||[root,VEILLE_PAGE].includes(matches[0].id))throw Error('ambiguous child');
 if(expected!==undefined&&expected!==matches[0].id)throw Error('wrong configured page');
 const child=await pageMeta(matches[0].id,token,read);if(child.parent?.type!=='page_id'||child.parent.page_id!==root||pageTitle(child)!==SOCIAL_TITLE)throw Error('wrong child');return child.id;
}
export async function socialRoute(request,env,token,reply,read=fetch){
 if(!await validSession(env.AUTH_DB,token))return reply({error:'Session non autorisée'},401);
 if(request.method!=='GET')return reply({error:'Méthode interdite'},405);
 if(new URL(request.url).search||request.headers.get('Sec-Fetch-Site')==='cross-site'||(request.headers.has('Origin')&&request.headers.get('Origin')!==new URL(request.url).origin))return reply({error:'Requête interdite'},403);
 const empty={platforms:platforms.map(platform=>({platform,direct:'non-raccorde',mail:'non-qualifie'})),items:[]};
 let page=env.JONAXI_SOCIAL_REGISTER_PAGE_ID;
 if(env.JONAXI_TEST_MODE==='true'||!env.NOTION_TOKEN)return reply({...empty,source:'non-raccordee'});
 const notionToken=env.NOTION_TOKEN.trim();
 if(!notionToken)return reply({...empty,source:'non-raccordee'});
 if(page!==undefined&&(typeof page!=='string'||!uuid.test(page)))return reply({...empty,source:'non-raccordee'});
 read=boundedNotionReader(read);
 try{page=await discoverSocialPage(notionToken,read,page)}catch{return reply({...empty,source:'non-raccordee'});}
 try{
  const rows=readNotifications(await readPage(page,notionToken,read),Date.now(),page);
  // The only permitted decision comes from the existing Actions register, not a notification record.
  const wanted=new Map(rows.filter(r=>r.actionRef).map(r=>[r.actionRef,r])),actions=new Map(),seen=new Set();
  const actionsPage='433c3da5-045b-8141-9889-cc9b4aa87084';
  if(wanted.size){
   for(const b of await readPage(actionsPage,notionToken,read)){
    if(b.type!=='paragraph')continue;
    const p=paragraphText(b).split(' | ');
    if(!wanted.has(p[0]))continue;
    if(seen.has(p[0]))throw Error('duplicate action');seen.add(p[0]);
    if(b.archived!==false||b.in_trash===true||b.parent?.type!=='page_id'||b.parent.page_id!==actionsPage||p.length<5||p[4]!=='Réseaux sociaux'||!['Axicron','Onicron'].includes(p[1])||!['À valider','Approuvé','Refusé','À revoir','Clôturé'].includes(p[3]))continue;
    const marks=p.slice(5).filter(v=>v.startsWith('Décision Maître Jedi'));
    if(p[3]==='À valider'){if(!marks.length)actions.set(p[0],p[3]);continue;}
    if(p[3]==='Clôturé'){
     // Prior decisions remain in the record. Only a strictly ordered, authentic-format history
     // with the final marker after the notification can display closure, never approval.
     const stamps=marks.map(v=>v.startsWith('Décision Maître Jedi ')?v.slice('Décision Maître Jedi '.length):null);
     if(stamps.length&&stamps.every((stamp,i)=>date(stamp)&&stamp.length===24&&Date.parse(stamp)>=Date.parse(wanted.get(p[0]).at)&&Date.parse(stamp)<=Date.now()&&(!i||Date.parse(stamp)>Date.parse(stamps[i-1]))))actions.set(p[0],p[3]);
     continue;
    }
    const stamp=marks.length===1&&marks[0].startsWith('Décision Maître Jedi ')?marks[0].slice('Décision Maître Jedi '.length):null;
    if(!date(stamp)||stamp.length!==24||Date.parse(stamp)<Date.parse(wanted.get(p[0]).at)||Date.parse(stamp)>Date.now())continue;
    actions.set(p[0],p[3]);
   }
  }
  return reply({source:'registre-mail',platforms:platforms.map(platform=>({platform,direct:'non-raccorde',mail:rows.some(r=>r.platform===platform)?'notification-attestee':'non-qualifie'})),items:rows.map(r=>({...r,actionState:actions.get(r.actionRef)||null}))});
 }catch{return reply({...empty,source:'indisponible',error:'Registre incomplet ou indisponible. Aucune notification présentée.'},503);}
}

