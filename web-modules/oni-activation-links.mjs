// Fixed digest allowlist: never publish private Sites addresses in this repository.
const markers=[['Conseil privé','1d3d69621499f6bb967ca5936d6fca6386a7ea718b1b0082e03c26be86ff9e06'],['connecteur privé','97975a3b78133b815935a14e9e193af283f8b593c7a613632b7babe9441e11ba']];
const actionPage='433c3da5-045b-8141-9889-cc9b4aa87084';
const exactAction=(parts)=>parts[0]==='ACT-ONI-LIAISON-ACTIVATION-20261228'&&parts[1]==='Axicron';
export function isOniActivationCard(text){return typeof text==='string'&&exactAction(text.split(' | '));}
export function createOniPaginationProof(){
 const seen=new Set();let valid=true,complete=false;
 return {record(page){if(complete||!Array.isArray(page?.results)){valid=false;return}if(page.has_more===false){if(page.next_cursor!==null&&page.next_cursor!==undefined&&page.next_cursor!=='')valid=false;complete=valid;return}const cursor=page.next_cursor;if(page.has_more!==true||typeof cursor!=='string'||!cursor||cursor.length>256||cursor.trim()!==cursor||seen.has(cursor))valid=false;else seen.add(cursor);},isComplete(){return valid&&complete}};
}
export async function resolveOniActivationLinks(block,text){
 try{
  if(!isOniActivationCard(text)||text.length>9000||typeof block?.id!=='string'||block.type!=='paragraph'||block.archived||block.in_trash||block.parent?.page_id!==actionPage)return null;
  const parts=text.split(' | '),description=parts[4];if(typeof description!=='string')return null;
  const rich=block.paragraph?.rich_text;if(!Array.isArray(rich)||rich.length>128||rich.map(r=>r.plain_text||'').join('')!==text)return null;
  const descriptionStart=parts.slice(0,4).join(' | ').length+3,descriptionEnd=descriptionStart+description.length;
  const native=new Map(markers.map(([label])=>[label,[]]));let offset=0;
  for(const entry of rich){const plain=entry.plain_text||'',end=offset+plain.length;const label=native.has(plain)?plain:null,href=entry.href,textLink=entry.text?.link?.url;if(label&&offset>=descriptionStart&&end<=descriptionEnd&&(href||textLink)){if(entry.type!=='text'||href&&textLink&&href!==textLink)return null;native.get(label).push(href||textLink);}offset=end;}
  const values=[];
  for(const [label,hash] of markers){const links=native.get(label);const prefix='['+label+'](';const start=description.indexOf(prefix);if(start>=0){if(description.indexOf(prefix,start+prefix.length)>=0)return null;const end=description.indexOf(')',start+prefix.length);if(end<0||end-start>300)return null;links.push(description.slice(start+prefix.length,end));}
   if(links.length!==1||typeof links[0]!=='string'||links[0].length>256)return null;
   const raw=links[0],url=new URL(raw);if(url.protocol!=='https:'||!url.hostname.endsWith('.chatgpt.site')||url.username||url.password||url.port||url.pathname!=='/'||url.search||url.hash||!(raw===url.origin||raw===url.origin+'/'))return null;
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url.href))),b=>b.toString(16).padStart(2,'0')).join('');if(digest!==hash)return null;values.push(url.href);
  }
  return values;
 }catch{return null}
}
