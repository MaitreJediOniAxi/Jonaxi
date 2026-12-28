// Preserve all exact native text/link fragments when adding a follow-up or changing the specific activation-card status.
export function updateActionRich(block,oldValue,newValue,oldStatus,newStatus){
 const prior=block?.paragraph?.rich_text;if(!Array.isArray(prior)||!prior.length||prior.some(v=>v.type!=='text'||v.text?.content!==v.plain_text||v.text.content.length>2000)||prior.map(v=>v.plain_text).join('')!==oldValue)return null;
 const chunks=v=>Array.from(v.matchAll(/[\s\S]{1,950}/gu),m=>({type:'text',text:{content:m[0]}}));const copy=(v,content)=>({type:'text',text:{content,...(v.text.link?{link:{url:v.text.link.url}}:{})},...(v.annotations?{annotations:v.annotations}:{})});
 const pre=oldValue.split(' | ').slice(0,3).join(' | ').length+3,end=pre+oldStatus.length;if(oldValue.slice(pre,end)!==oldStatus)return null;
 const unchanged=oldValue.slice(0,pre)+newStatus+oldValue.slice(end);if(!newValue.startsWith(unchanged+' | '))return null;
 const rich=[];let offset=0,inserted=false;
 for(const row of prior){const text=row.text.content,stop=offset+text.length;if(oldStatus===newStatus||stop<=pre||offset>=end){rich.push(copy(row,text));}else{if(row.text.link)return null;const left=text.slice(0,Math.max(0,pre-offset)),right=text.slice(Math.max(0,end-offset));if(left)rich.push(copy(row,left));if(!inserted){rich.push(copy(row,newStatus));inserted=true;}if(right)rich.push(copy(row,right));}offset=stop;}
 if(oldStatus!==newStatus&&!inserted)return null;const result=rich.concat(chunks(newValue.slice(unchanged.length)));return result.length<=100&&result.map(x=>x.text.content).join('')===newValue?result:null;
}
