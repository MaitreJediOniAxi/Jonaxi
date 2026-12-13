const KEY=/^[a-z0-9][a-z0-9-]{0,79}$/;
const ENV=new Set(['Code','TEST','PROD']);
const STATE=new Set(['Vérifié','À revoir','Approuvé']);
const KIND=new Set(['Technique','Recette iPhone']);
const fmt=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
function dayOf(at){
  const parts=Object.fromEntries(fmt.formatToParts(new Date(at)).map(p=>[p.type,p.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
}
function mondayOf(day){
  const t=new Date(day+'T00:00:00.000Z');t.setUTCDate(t.getUTCDate()-(t.getUTCDay()+6)%7);
  return t.toISOString().slice(0,10);
}
// Events are curated observations, not inputs to the percentage calculation.
export function observedMilestones(events,asOf){
  if(!iso(asOf)||!Array.isArray(events)||events.length>96)throw Error('Journal invalide');
  const unique=new Map();
  for(const x of events){
    if(!x||!KEY.test(x.id??'')||!KEY.test(x.lot??'')||!ENV.has(x.environment)||!STATE.has(x.status)
      ||!KIND.has(x.kind)||!iso(x.at)||typeof x.title!=='string'||!x.title.trim()||x.title.length>140
      ||typeof x.proof!=='string'||x.proof.length>400)throw Error('Observation invalide');
    if(x.at>asOf)continue;
    const y={id:x.id,lot:x.lot,environment:x.environment,kind:x.kind,status:x.status,at:x.at,title:x.title,proof:x.proof};
    if(unique.has(y.id)&&JSON.stringify(unique.get(y.id))!==JSON.stringify(y))throw Error('Observation contradictoire');
    unique.set(y.id,y);
  }
  const daily=new Map(),weekly=new Map();
  for(const r of [...unique.values()].sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id))){
    const day=dayOf(r.at),week=mondayOf(day);
    for(const [key,map] of [[day,daily],[week,weekly]]){
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(r);
    }
  }
  const format=m=>[...m].map(([period,entries])=>({period,entries}));
  return {daily:format(daily),weekly:format(weekly)};
}
