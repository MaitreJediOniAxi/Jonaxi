// Canonical private register records only. Never infer a score from prose or sum events.
export const PREFIX='CHALLENGE-JEDI-V1 | ';
export const PREFIX_V2='CHALLENGE-JEDI-V2 | ';
export const SAISON=Object.freeze({id:'2026-2027',debut:'2026-09-19',fin:'2027-09-19'});
const exact=(x,keys)=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).join('|')===keys.join('|');
const id=x=>typeof x==='string'&&/^[A-Z0-9][A-Z0-9-]{2,63}$/.test(x);
const safeText=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069<>]/u.test(x);
const date=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x&&x>=SAISON.debut&&x<=SAISON.fin;
const positive=x=>Number.isSafeInteger(x)&&x>=1&&x<=100000;
const numberByVersion=(x,version,bound)=>typeof x==='number'&&Math.abs(x)<=bound&&(version===2?Number.isSafeInteger(x*2):Number.isSafeInteger(x));
const count=(x,version)=>numberByVersion(x,version,100000)&&x>=0;
const nullableCount=(x,version)=>x===null||count(x,version);
const source=x=>exact(x,['type','ref'])&&['registre-prive','conversation','arbitrage'].includes(x.type)&&typeof x.ref==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{2,99}$/.test(x.ref);
const common=['saison','type','id','date'];
const commonValid=x=>x?.saison===SAISON.id&&id(x.id)&&date(x.date);
const allowedBlock=new Set(['paragraph','bulleted_list_item','numbered_list_item','code']);
function parse(text){
 const version=text.startsWith(PREFIX_V2)?2:text.startsWith(PREFIX)?1:0;
 if(!version)return null;const raw=text.slice(version===2?PREFIX_V2.length:PREFIX.length);if(raw.length>4096)return null;
 try{
  const x=JSON.parse(raw);
  if(!commonValid(x)||JSON.stringify(x)!==raw)return null; // Reject duplicate keys, whitespace variants, noncanonical numbers.
  if(x.type==='score'){
   if(!exact(x,[...common,'revision','etat','maitre','ia','axi','oni','versionRegles','source'])||!positive(x.revision)||!['provisoire','non-confirme'].includes(x.etat)||!nullableCount(x.maitre,version)||!nullableCount(x.ia,version)||!nullableCount(x.axi,version)||!nullableCount(x.oni,version)||!(x.versionRegles===null||positive(x.versionRegles))||!source(x.source))return null;
   if(x.etat==='provisoire'&&(!count(x.maitre,version)||!count(x.ia,version))||x.etat==='non-confirme'&&[x.maitre,x.ia,x.axi,x.oni].some(v=>v!==null))return null;
  }else if(x.type==='evenement'){
   if(!exact(x,[...common,'statut','beneficiaire','agent','points','motif','source','referenceEvenement','versionRegles'])||!['attribué','contesté','récompense','correction'].includes(x.statut)||!['maitre','ia',null].includes(x.beneficiaire)||!['axi','oni',null].includes(x.agent)||!(x.points===null||numberByVersion(x.points,version,1000))||!safeText(x.motif,240)||!source(x.source)||!(x.referenceEvenement===null||id(x.referenceEvenement))||!(x.versionRegles===null||positive(x.versionRegles)))return null;
   if(x.statut==='correction'&&(!x.referenceEvenement||x.referenceEvenement===x.id)||x.referenceEvenement!==null&&!['correction','contesté'].includes(x.statut)||x.points!==null&&x.beneficiaire===null||x.statut!=='correction'&&x.points!==null&&x.points<0)return null;
  }else if(x.type==='regles'){
   if(!exact(x,[...common,'version','regles','source'])||!positive(x.version)||!Array.isArray(x.regles)||x.regles.length<1||x.regles.length>8||!x.regles.every(v=>safeText(v,240))||!source(x.source))return null;
  }else return null;
  return x;
 }catch{return null;}
}
function parisToday(){const parts=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());const f=Object.fromEntries(parts.map(p=>[p.type,p.value]));return f.year+'-'+f.month+'-'+f.day;}
export function projectChallenge(items,{partial=false,asOf=parisToday()}={}){
 const legacyIndices=[],rows=[],ids=new Map(),badIds=new Set();let invalid=0,structured=0;
 for(const [i,item] of items.entries()){
  const t=item?.text;
  if(typeof t!=='string'||!t.startsWith('CHALLENGE-JEDI-')){legacyIndices.push(i);continue;}
  structured++;
  const x=(t.startsWith(PREFIX)||t.startsWith(PREFIX_V2))&&allowedBlock.has(item.type)?parse(t):null;
  if(!x||((x.type==='score'||x.type==='evenement')&&x.date>asOf)){invalid++;continue;}
  if(ids.has(x.id)){badIds.add(x.id);invalid++;}else{ids.set(x.id,x);rows.push(x);}
 }
 const filtered=rows.filter(x=>!badIds.has(x.id));
 const versions=new Map(),badVersions=new Set(),revisions=new Map(),badRevisions=new Set();
 for(const x of filtered){
  if(x.type==='regles'){if(versions.has(x.version)){badVersions.add(x.version);invalid++;}else versions.set(x.version,x);}
  if(x.type==='score'){if(revisions.has(x.revision)){badRevisions.add(x.revision);invalid++;}else revisions.set(x.revision,x);}
 }
 const regles=filtered.filter(x=>x.type==='regles'&&!badVersions.has(x.version)).sort((a,b)=>b.version-a.version);
 const versionOK=x=>x.versionRegles===null||regles.some(r=>r.version===x.versionRegles&&r.date<=x.date);
 const events=filtered.filter(x=>x.type==='evenement');
 const byEvent=new Map(events.map(x=>[x.id,x]));
 const badEvents=new Set();
 for(const x of events){
  if(!versionOK(x)){badEvents.add(x.id);invalid++;continue;}
  if(x.referenceEvenement!==null){const prior=byEvent.get(x.referenceEvenement);if(!prior||prior.date>x.date||prior.id===x.id){badEvents.add(x.id);invalid++;}}
 }
 // Cyclic correction/contestation references never appear as accepted history.
 for(const x of events){
  let at=x;const seen=new Set();
  // Check EVERY node, including an invalid terminal with referenceEvenement:null.
  // A dependant of a missing, invalid or cyclic target is itself unqualified.
  while(at){
   if(seen.has(at.id)||badEvents.has(at.id)){if(!badEvents.has(x.id)){badEvents.add(x.id);invalid++;}break;}
   seen.add(at.id);
   if(at.referenceEvenement===null)break;
   at=byEvent.get(at.referenceEvenement);
   if(!at){if(!badEvents.has(x.id)){badEvents.add(x.id);invalid++;}break;}
  }
 }
 const historique=events.filter(x=>!badEvents.has(x.id)).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const scores=filtered.filter(x=>x.type==='score'&&!badRevisions.has(x.revision)).sort((a,b)=>b.revision-a.revision);
 for(const x of scores)if(!versionOK(x))invalid++;
 for(let i=1;i<scores.length;i++)if(scores[i].date>scores[i-1].date)invalid++;
 const newest=scores[0]??null;
 // No fallback to an older numeric score after recent non-confirmed snapshot, malformed record or partial fetch.
 const score=(!partial&&!invalid&&newest?.etat==='provisoire')?newest:null;
 const lastScore=(!partial&&!invalid&&newest?.etat==='non-confirme')?{date:newest.date,source:newest.source,revision:newest.revision}:null;
 return {saison:SAISON,etat:score?'provisoire':'non-confirme',score,lastScore,historique,regles,legacyIndices:invalid?items.map((_,i)=>i):legacyIndices,structured,invalid,partial:!!partial};
}
