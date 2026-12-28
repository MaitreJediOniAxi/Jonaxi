// Private Pilotage metadata only. One curated historical snapshot, not an estimate.
// Raw run references are used for uniqueness here and never returned to the Site.
const PREFIX='PILOTAGE-DUREES-OBSERVEES-V1 | ';
const MISSION_LABELS=Object.freeze({axi:'Coordination',oni:'Contrôle indépendant',messagerie:'Messagerie',routines:'Routines',pilotage:'Pilotage',developpement:'Développement',qualite:'Contrôle qualité',polyvalent:'Mission polyvalente'});
const AGENTS=new Set(Object.keys(MISSION_LABELS));
const exact=(x,fields)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join()===fields;
const utc=value=>{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value))return null;
 const n=Date.parse(value),canonical=value.length===20?value.replace('Z','.000Z'):value;
 return Number.isFinite(n)&&n>0&&new Date(n).toISOString()===canonical?n:null;
};
// Validate the authored label but never return its free text. The private Site
// receives only the canonical neutral category selected from the agent role.
const missionLabel=v=>typeof v==='string'&&v===v.trim()&&v.length>=1&&v.length<=120&&!/[\u0000-\u001f\u007f]/u.test(v);
function recordValid(record){
 if(!exact(record,'at,rows')||utc(record.at)===null||!Array.isArray(record.rows)||record.rows.length>10)return false;
 const seen=new Set(),seenAgentEnd=new Set(),at=utc(record.at);
 for(const row of record.rows){
  if(!exact(row,'agent,at,elapsedMs,mission,ref,state')||!AGENTS.has(row.agent)||!missionLabel(row.mission)||!Number.isSafeInteger(row.elapsedMs)||row.elapsedMs<1||row.elapsedMs>900000||!['done','blocked'].includes(row.state)||typeof row.ref!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(row.ref)||seen.has(row.ref)||utc(row.at)===null||utc(row.at)>at||utc(row.at)-row.elapsedMs<0)return false;
  const agentEnd=row.agent+':'+utc(row.at);if(seenAgentEnd.has(agentEnd))return false;
  seen.add(row.ref);seenAgentEnd.add(agentEnd);
 }
 return true;
}
export function readObservedDurations(blocks){
 if(!Array.isArray(blocks))return null;
 const matches=[];
 for(const block of blocks){
  if(!['paragraph','code'].includes(block?.type))continue;
  const parts=block[block.type]?.rich_text;
  if(!Array.isArray(parts))continue;
  const strings=parts.map(p=>typeof p?.plain_text==='string'?p.plain_text:typeof p?.text?.content==='string'?p.text.content:null);
  const line=strings.map(x=>x??'').join('');
  if(!line.startsWith(PREFIX))continue;
  // A malformed or duplicate stable marker suppresses the entire optional snapshot.
  if(strings.some(x=>x===null)||line.length>9000||block.archived===true||block.in_trash===true)return null;
  matches.push(line);
 }
 if(matches.length!==1)return null;
 try{const record=JSON.parse(matches[0].slice(PREFIX.length));return recordValid(record)?record:null}catch{return null}
}
export function projectObservedDurations(record,now=Date.now()){
 if(!Number.isSafeInteger(now)||!recordValid(record))return null;
 const at=utc(record.at);if(at>now)return null;
 const rows=[...record.rows].sort((a,b)=>utc(b.at)-utc(a.at)||a.ref.localeCompare(b.ref))
  .map(({agent,elapsedMs,state,at})=>({agent,mission:MISSION_LABELS[agent],elapsedMs,state,at}));
 return {at:record.at,stale:now-at>90*60*1000,rows};
}
