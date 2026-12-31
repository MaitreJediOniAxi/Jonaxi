import {validSession} from '../passkey-storage.js';
import {projectChallenge} from './challenge-season.mjs';

// The existing private Challenge register is the only source; no inferred points.
const PAGE='433c3da5-045b-81f2-954d-c26a978bae72';
const types=new Set(['paragraph','heading_1','heading_2','heading_3','bulleted_list_item','numbered_list_item','quote','callout']);
export async function challengeRoute(request,env,token,reply){
  if(!await validSession(env.AUTH_DB,token))return reply({error:'Session non autorisée'},401);
  if(request.method!=='GET')return reply({error:'Méthode interdite'},405);
  if(!env.NOTION_TOKEN)return reply({error:'Connexion Notion absente'},503);
  try{
    let cursor='',pages=0,partial=false;const items=[],seenBlocks=new Set(),seenCursors=new Set();
    do{
      const url='https://api.notion.com/v1/blocks/'+PAGE+'/children?page_size=100'+(cursor?'&start_cursor='+encodeURIComponent(cursor):'');
      const r=await fetch(url,{headers:{Authorization:'Bearer '+env.NOTION_TOKEN.trim(),'Notion-Version':'2022-06-28'}});
      if(!r.ok)return reply({error:'Lecture Challenge indisponible'},502);
      const x=await r.json();if(!Array.isArray(x.results))return reply({error:'Réponse Challenge incomplète'},502);
      for(const block of x.results){
        if(!block||typeof block.id!=='string'||!/^[a-f0-9-]{36}$/i.test(block.id)||seenBlocks.has(block.id)){partial=true;continue;}
        seenBlocks.add(block.id);
        if(!types.has(block.type)&&block.type!=='code'){if(block.type!=='divider')partial=true;continue;}
        const value=block[block.type]?.rich_text;
        if(!Array.isArray(value)||value.some(v=>!v||typeof v.plain_text!=='string')){partial=true;continue;}
        const text=value.map(v=>typeof v.plain_text==='string'?v.plain_text:'').join('');
        if(block.type==='code'&&!text.startsWith('CHALLENGE-JEDI-')){partial=true;continue;}
        if(text.trim())items.push({type:block.type,text});
        if(block.has_children)partial=true;
      }
      if(typeof x.has_more!=='boolean'||!Object.hasOwn(x,'next_cursor')){partial=true;cursor='';break;}
      if(x.has_more===false&&x.next_cursor!==null){partial=true;cursor='';break;}
      if(x.has_more===true&&(typeof x.next_cursor!=='string'||!x.next_cursor||x.next_cursor.length>512||x.next_cursor.trim()!==x.next_cursor||/[\x00-\x1f\x7f]/.test(x.next_cursor)||seenCursors.has(x.next_cursor))){partial=true;cursor='';break;}
      cursor=x.has_more?x.next_cursor:'';if(cursor)seenCursors.add(cursor);pages++;
    }while(cursor&&pages<5);
    partial=partial||!!cursor;
    return reply({items,partial,season:projectChallenge(items,{partial}),source:'Notion — Challenge et amélioration continue'});
  }catch{return reply({error:'Lecture Challenge indisponible'},502);}
}
