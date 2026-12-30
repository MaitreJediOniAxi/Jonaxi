// Display taxonomy only: immutable source state and proof semantics are separate.
// Worker has no independent coordinator grant or reservation source; eligibility is
// deliberately false even for a task marked ready or explicitly a technical control.
export const DISPLAY_STATES=Object.freeze(['À faire','En cours','À contrôler','En attente','Bloqué','Terminé']);
const reasons=Object.freeze({'owner-decision':'Décision du Maître','third-party':'Retour d’un tiers','natural-use':'Usage réel','routine':'Routine','historical':'Historique','dependency':'Dépendance','proof-missing':'Preuve manquante','legacy-unclassified':'Vérification à qualifier'});
export function statusFields(record){
 const status=record?.status,cause=record?.workCause;
 const waited=reason=>({displayStatus:'En attente',waitReason:reason,workEligible:false});
 if(['Vérifié','Vérifiée','Terminé','Clôturée','Clôturé'].includes(status))return {displayStatus:'Terminé',workEligible:false};
 if(status==='Bloqué')return {displayStatus:'Bloqué',workEligible:false};
 if(status==='En cours')return {displayStatus:'En cours',workEligible:false};
 if(status==='À valider'||cause==='owner-decision'||record?.owner==='Damien')return waited('Décision du Maître');
 if(Object.hasOwn(reasons,cause))return waited(reasons[cause]);
 if(status==='À vérifier'||status==='À contrôler')return cause==='technical-control'?{displayStatus:'À contrôler',workEligible:false}:waited('Vérification à qualifier');
 if(status==='À faire'||status==='Planifiée'||status==='À prendre en charge')return {displayStatus:'À faire',workEligible:false};
 return waited(status==='En pause'?'En pause':status==='À évaluer'?'Évaluation préalable':status==='En test'?'Test à qualifier':'Motif à qualifier');
}
export function causeField(record){
 const c=record?.workCause;
 return Object.hasOwn(reasons,c)||c==='technical-control'&&['À vérifier','À contrôler'].includes(record.status)?{workCause:c}:{};
}
export function statusCounts(records){
 const counts=Object.fromEntries(DISPLAY_STATES.map(s=>[s,0]));
 for(const r of records)counts[statusFields(r).displayStatus]++;
 return counts;
}

const READY_KEY=/^[a-z0-9][a-z0-9-]{0,69}\/[A-Z0-9-]{1,60}$/;
export const READY_TTL=30*60*1000;
const unavailable=()=>({confirmed:false,at:null});
export function readReadyFile(blocks,now=Date.now()){
 const prefixes='PILOTAGE-READY-V1 | ';
 const lines=blocks.flatMap(b=>['paragraph','code'].includes(b?.type)?[(b[b.type]?.rich_text||[]).map(t=>t.plain_text??t.text?.content??'').join('')]:[]).filter(s=>s.startsWith(prefixes));
 if(lines.length!==1)return null;
 try{
  const raw=lines[0].slice(prefixes.length);if(raw.length>15000)return null;
  const x=JSON.parse(raw);
  if(JSON.stringify(x)!==raw||!x||Object.keys(x).length!==2||!Object.hasOwn(x,'at')||!Object.hasOwn(x,'keys')||typeof x.at!=='string')return null;
  const at=Date.parse(x.at);
  if(!Number.isFinite(at)||new Date(at).toISOString()!==x.at||at>now||now-at>=READY_TTL||!Array.isArray(x.keys)||x.keys.length>100||x.keys.some(k=>typeof k!=='string'||!READY_KEY.test(k))||new Set(x.keys).size!==x.keys.length)return null;
  return {at:x.at,keys:new Set(x.keys)};
 }catch{return null;}
}
// Display only; a matching readiness marker cannot reserve, launch or authorize work.
export function qualifyReadyFile(data,marker){
 if(!marker||data.partial)return unavailable();
 const matches=new Map();
 for(const group of [...data.modules,...data.projects]){
  if(group.id==='c2dd4d52-0b57-4d2a-9df5-baf3ef451d44')continue;
  for(const p of group.requests||[]){
   if(p.owner!=='Axicron'||!['Planifiée','En cours'].includes(p.recordedStatus??p.status))continue;
   for(const s of p.steps||[]){
    if(s.owner!=='Axicron'||!s.assignedAgent||s.activity?.state==='active'||!['À faire','À contrôler'].includes(statusFields(s).displayStatus))continue;
    const k=p.id+'/'+s.stepId;if(matches.has(k))return unavailable();matches.set(k,s);
   }
  }
 }
 if([...marker.keys].some(k=>!matches.has(k)))return unavailable();
 for(const k of marker.keys)matches.get(k).workEligible=true;
 return {confirmed:true,at:marker.at};
}
