const KEY=/^[a-z0-9][a-z0-9-]{0,69}$/;
const OWNERS=new Set(['Axicron','Onicron','Damien','À attribuer','Claude (futur)']);
export const MILESTONES=Object.freeze([
  Object.freeze({id:'code',label:'Développement',points:35}),
  Object.freeze({id:'test',label:'TEST',points:25}),
  Object.freeze({id:'prod',label:'PROD',points:25}),
  Object.freeze({id:'recipe',label:'Recette',points:15})
]);
const sum=items=>items.reduce((a,b)=>a+b,0);
const weights=values=>values.every(x=>Number.isSafeInteger(x)&&x>0&&x<=1000);
const round=(x,finished=false)=>finished?100:Math.min(99.9,Math.round(x*10)/10);
const stamp=x=>typeof x==='string'&&/^20\d\d-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
function proof(x){
  if(typeof x!=='string'||x.length>400)return false;
  try {
    const u=new URL(x);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.search)return false;
    return (u.hostname==='github.com'&&/^\/MaitreJediOniAxi\/Jonaxi\/(?:commit\/[a-f0-9]{40}|actions\/runs\/\d+|pull\/\d+)$/.test(u.pathname)&&!u.hash)
      || (u.hostname==='app.notion.com'&&/^\/p\/[a-f0-9]{32}$/.test(u.pathname)&&/^#[a-f0-9]{32}$/.test(u.hash));
  }catch{return false;}
}
function scopeOf(s){
  if(!s||!KEY.test(s.revision??'')||!Array.isArray(s.domains)||!s.domains.length||s.domains.length>100)
    throw Error('Périmètre incomplet');
  const ids=new Set(), work=new Map();
  for(const d of s.domains){
    if(!d||!KEY.test(d.id??'')||ids.has(d.id)||typeof d.title!=='string'||!d.title.trim()||d.title.length>100
      ||!OWNERS.has(d.owner)||!weights([d.weight])||!Array.isArray(d.tasks)||d.tasks.length>150)
      throw Error('Domaine invalide ou dupliqué');
    ids.add(d.id);
    for(const t of d.tasks){
      if(!t||!KEY.test(t.id??'')||work.has(t.id)||!weights([t.weight])||typeof t.title!=='string'||!t.title.trim()||t.title.length>140)
        throw Error('Étape invalide ou attribuée à deux domaines');
      work.set(t.id,{d,t});
    }
  }
  return work;
}
function legacyEstimate(scope,baseline){
  if(!baseline)return null;
  if(baseline.scopeRevision!==scope.revision||!stamp(baseline.at)||!Array.isArray(baseline.values))throw Error('Référence hors périmètre');
  if(baseline.values.some(x=>!x||!(x.percent>=0&&x.percent<=100)||!Number.isFinite(x.percent)))throw Error('Estimation invalide');
  const values=new Map(baseline.values.map(x=>[x.domainId,x.percent]));
  if(values.size!==baseline.values.length||values.size!==scope.domains.length||scope.domains.some(d=>!values.has(d.id)))throw Error('Référence estimative incomplète ou dupliquée');
  return {kind:'estimate-only',at:baseline.at,equalWeightAverage:Math.round(sum([...values.values()])/values.size*10)/10,zero:[...values.values()].filter(x=>x===0).length,
    domains:scope.domains.map(d=>({id:d.id,estimate:values.get(d.id)}))};
}
// verifiedEvents must come from a trusted verifier. A syntactically valid URL,
// an estimate, or a status self-declared in the UI is not a trusted event.
export function progressDashboard(scope,verifiedEvents,{asOf,baseline}={}){
  if(!stamp(asOf)||!Array.isArray(verifiedEvents)||verifiedEvents.length>24000)throw Error('Date ou preuves invalides');
  const work=scopeOf(scope), uses=new Map(), slots=new Map();
  for(const e of verifiedEvents){
    if(!e||!KEY.test(e.eventId??'')||!work.has(e.taskId)||e.scopeRevision!==scope.revision
      ||!stamp(e.at)||e.at>asOf||!MILESTONES.some(m=>m.id===e.milestone)||!proof(e.proof)
      ||!['verified','revoked'].includes(e.outcome))continue;
    const data=JSON.stringify([e.taskId,e.milestone,e.at,e.proof,e.outcome]);
    if(!uses.has(e.eventId))uses.set(e.eventId,{data,e});
    else if(uses.get(e.eventId)?.data!==data)uses.set(e.eventId,null);
  }
  for(const a of uses.values()){
    if(!a)continue;
    const e=a.e,k=e.taskId+':'+e.milestone;
    const old=slots.get(k);
    if(!old||e.at>old.at)slots.set(k,{at:e.at,verified:e.outcome==='verified',proof:e.proof,ambiguous:false});
    else if(e.at===old.at)slots.set(k,{...old,verified:false,ambiguous:true});
  }
  const domains=scope.domains.map(d=>{
    const tasks=d.tasks.map(t=>{
      const passed=[];let since='';
      for(const m of MILESTONES){
        const e=slots.get(t.id+':'+m.id);
        if(!e?.verified||e.at<since)break;
        since=e.at;passed.push({...m,proof:e.proof,at:e.at});
      }
      return {id:t.id,title:t.title,weight:t.weight,percent:sum(passed.map(x=>x.points)),passed,next:MILESTONES[passed.length]?.label??null};
    });
    const exact=tasks.length?sum(tasks.map(t=>t.weight*t.percent))/sum(tasks.map(t=>t.weight)):0;
    const validated=tasks.length>0&&tasks.every(t=>t.next===null);
    return {id:d.id,title:d.title,owner:d.owner,weight:d.weight,defined:tasks.length>0,
      percent:round(exact,validated),exact,validated,tasks};
  });
  const validated=domains.every(d=>d.validated), defined=domains.filter(d=>d.defined).length;
  return {scopeRevision:scope.revision,asOf,weights:'declared-domain-and-task-weights',
    verifiedPercent:round(sum(domains.map(d=>d.exact*d.weight))/sum(domains.map(d=>d.weight)),validated),
    coverage:{plannedDomains:domains.length,definedDomains:defined,validatedDomains:domains.filter(d=>d.validated).length},validated,
    domains:domains.map(({exact,...d})=>d),baseline:legacyEstimate(scope,baseline)};
}

const fmt=new Intl.DateTimeFormat('fr-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'});
const parisDay=x=>{const f=Object.fromEntries(fmt.formatToParts(new Date(x)).map(y=>[y.type,y.value]));return f.year+'-'+f.month+'-'+f.day;};
const monday=day=>{const date=new Date(day+'T00:00:00Z');date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);};
export function progressHistory(snapshots){
  if(!Array.isArray(snapshots)||snapshots.length>2000)throw Error('Historique invalide');
  const byTime=new Map();
  for(const s of snapshots){
    if(!s||!stamp(s.asOf)||!KEY.test(s.scopeRevision??'')||!Number.isFinite(s.verifiedPercent)||s.verifiedPercent<0||s.verifiedPercent>100)
      throw Error('Instantané invalide');
    const x={at:s.asOf,scopeRevision:s.scopeRevision,percent:s.verifiedPercent};
    const old=byTime.get(x.at);
    if(old&&(old.scopeRevision!==x.scopeRevision||old.percent!==x.percent))throw Error('Instantanés contradictoires');
    byTime.set(x.at,x);
  }
  const series=new Map();
  for(const s of [...byTime.values()].sort((a,b)=>a.at.localeCompare(b.at))){
    const day=parisDay(s.at), week=monday(day);
    if(!series.has(s.scopeRevision))series.set(s.scopeRevision,{scopeRevision:s.scopeRevision,daily:new Map(),weekly:new Map()});
    const group=series.get(s.scopeRevision);
    group.daily.set(day,{day,...s});group.weekly.set(week,{weekOf:week,...s});
  }
  return [...series.values()].map(({scopeRevision,daily,weekly})=>({scopeRevision,daily:[...daily.values()],weekly:[...weekly.values()]}));
}
