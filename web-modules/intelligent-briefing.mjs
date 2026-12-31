// Pure, read-only projection of an independently authenticated aggregate feed.
// A source adapter must establish verification and completeness; these flags are
// not proof by themselves. No raw text, name, address or ID is returned.
const TZ='Europe/Paris', DAY_MS=86400000, MAX_AGE=90*60000;
const dayFmt=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
const dateFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:TZ,hour:'2-digit',minute:'2-digit',day:'2-digit',month:'2-digit'});
const day=t=>Object.fromEntries(dayFmt.formatToParts(t).map(p=>[p.type,p.value]));
const key=t=>{const d=day(t);return d.year+'-'+d.month+'-'+d.day};
const exact=s=>{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(s))return NaN;const n=Date.parse(s);return Number.isFinite(n)&&new Date(n).toISOString()===s?n:NaN;};
const count=n=>Number.isSafeInteger(n)&&n>=0;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9._:-]{1,120}$/.test(x);
const boundary=k=>{const noon=Date.parse(k+'T12:00:00Z');for(let t=noon-18*3600000;t<=noon;t+=3600000){if(key(t)===k&&key(t-1)!==k)return t;}return NaN;};
const previousKey=k=>new Date(Date.parse(k+'T00:00:00Z')-DAY_MS).toISOString().slice(0,10);
const unique=(records,field,canonical)=>{
 const seen=new Map();
 for(const r of records){if(!r||!id(r[field]))return null;const sig=canonical(r);if(sig===null||seen.has(r[field])&&seen.get(r[field])!==sig)return null;seen.set(r[field],sig);}
 return [...seen.values()].map(s=>JSON.parse(s));
};
const windowRecords=(feed,from,to,{allowPartial=false}={})=>{
 if(!feed||!(feed.complete===true||allowPartial&&feed.complete===false)||exact(feed.from)!==from||exact(feed.to)!==to||!Array.isArray(feed.records)||feed.records.length>10000)return null;
 return feed.records.every(r=>r&&r.verified===true&&exact(r.at)>=from&&exact(r.at)<to&&(!Object.hasOwn(r,'atPrecision')||r.atPrecision==='minute'&&exact(r.at)%60000===0&&exact(r.at)+60000<=to))?feed.records:null;
};
const snapshot=(feed,at,fields)=>{
 if(!Array.isArray(feed)||feed.length>1000)return null;
 const rows=feed.filter(r=>r&&exact(r.at)===at&&r.verified===true);
 if(!rows.length||rows.some(r=>fields.some(f=>!count(r[f]))))return null;
 const values=fields.map(f=>rows[0][f]);return rows.every(r=>fields.every((f,i)=>r[f]===values[i]))?Object.fromEntries(fields.map((f,i)=>[f,values[i]])):null;
};
const referenceSnapshot=(feed,at,field)=>{
 if(!Array.isArray(feed)||feed.length>1000)return null;
 const relevant=feed.filter(r=>r?.verified===true&&Object.hasOwn(r,field));
 const exactRows=relevant.filter(r=>exact(r.at)===at);
 if(exactRows.length){const value=snapshot(relevant,at,[field]);return value?{value:value[field],at}:null;}
 const before=relevant.filter(r=>exact(r.at)<at&&at-exact(r.at)<=30*60000);
 if(!before.length)return null;
 const latest=Math.max(...before.map(r=>exact(r.at))),rows=before.filter(r=>exact(r.at)===latest);
 if(rows.some(r=>exact(r.boundary)!==at||r.latestBeforeBoundary!==true))return null;
 const row=snapshot(relevant,latest,[field]);return row?{value:row[field],at:latest}:null;
};
const spokenStamp=t=>new Intl.DateTimeFormat('fr-FR',{timeZone:TZ,day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}).format(t);
const currentSnapshot=(feed,at)=>{
 if(!Array.isArray(feed)||feed.length>1000)return null;
 const rows=feed.filter(r=>r?.verified===true&&Object.hasOwn(r,'toReview')&&exact(r.at)<=at&&at-exact(r.at)<=30*60000&&key(exact(r.at))===key(at));
 if(!rows.length)return null;
 const latest=Math.max(...rows.map(r=>exact(r.at)));
 const row=snapshot(rows,latest,['toReview']);
 return row?{...row,at:latest}:null;
};
const actionSummary=records=>{
 if(!records)return null;
 const rows=unique(records,'actionId',r=>r.status==='Exécuté'&&(r.receiptId===undefined||id(r.receiptId))?JSON.stringify({receiptId:r.receiptId??null}):null);
 if(!rows)return null;
 return {forms:rows.length,operations:rows.some(r=>!r.receiptId)?null:new Set(rows.map(r=>r.receiptId)).size};
};
const mailSummary=(records,complete)=>{
 if(!records)return null;
 const rows=unique(records,'receiptId',r=>{
  if(!count(r.moved)||r.moved>100000||r.kind!=='move')return null;
  if(Array.isArray(r.messageIds)&&r.messageIds.every(id)&&new Set(r.messageIds).size===r.moved&&r.messageIds.length===r.moved)return JSON.stringify({moved:r.moved,ids:[...r.messageIds].sort(),independent:r.independent===true});
  if(r.messageIds!==undefined||typeof r.independent!=='boolean')return null;
  return JSON.stringify({moved:r.moved,ids:null,independent:r.independent});
 });
 if(!rows)return null;
 // Each distinct receipt attests a number of movement operations, not a number
 // of distinct messages. Only ID coverage or explicitly disjoint lots can
 // support a second, distinct-message metric.
 const moves=rows.reduce((sum,r)=>sum+r.moved,0);
 if(!count(moves))return null;
 const ids=new Set(),unknown=rows.filter(r=>!r.ids&&r.moved>0);
 let duplicateKnown=false;
 for(const r of rows)for(const mid of r.ids||[]){if(ids.has(mid))duplicateKnown=true;ids.add(mid);}
 const distinct=unknown.length===0?ids.size:!duplicateKnown&&rows.every(r=>r.independent)?ids.size+unknown.reduce((sum,r)=>sum+r.moved,0):null;
 return {moves,distinct,complete:complete===true};
};
const alertsAllowed=Object.freeze({
 surveillance:{label:'Un avis de surveillance reste à examiner.',gesture:'Ouvre Actions pour vérifier cet avis.',rank:2},
 security:{label:'Un point de sécurité reste à examiner.',gesture:'Ouvre Actions pour vérifier cette alerte.',rank:0},
 deadline:{label:'Une échéance importante reste à vérifier.',gesture:'Ouvre Actions pour vérifier cette échéance.',rank:1}
});
const alertSummary=(feed,to)=>{
 const observedAt=exact(feed?.at);
 if(!Number.isFinite(observedAt)||observedAt>to||to-observedAt>30*60000||key(observedAt)!==key(to)||!Array.isArray(feed.records)||feed.records.length>1000)return {complete:false,known:[],at:null};
 const byId=new Map(),conflicts=new Set();
 let complete=feed.complete===true;
 for(const r of feed.records){
  if(!r||!id(r.alertId)||r.verified!==true||!Object.hasOwn(alertsAllowed,r.code)||!['open','resolved'].includes(r.status)){complete=false;continue;}
  const existing=byId.get(r.alertId),row={code:r.code,status:r.status};
  if(existing&&(existing.code!==row.code||existing.status!==row.status)){conflicts.add(r.alertId);complete=false;}
  else byId.set(r.alertId,row);
 }
 const known=[...byId].filter(([id,r])=>!conflicts.has(id)&&r.status==='open').map(([,r])=>r.code).sort((a,b)=>alertsAllowed[a].rank-alertsAllowed[b].rank);
 return {complete,known,at:observedAt};
};
export function projectIntelligentBriefing(feed,now=Date.now()){
 if(!feed||feed.schema!==1||!Number.isFinite(now))return null;
 const at=exact(feed.asOf);if(!Number.isFinite(at)||at>now||now-at>=MAX_AGE||key(at)!==key(now))return null;
 const today=key(at),yesterday=previousKey(today),start=boundary(today),prior=boundary(yesterday);
 if(!Number.isFinite(start)||!Number.isFinite(prior))return null;
 const verifiedA=referenceSnapshot(feed.snapshots,prior,'verifiedSteps'),verifiedB=referenceSnapshot(feed.snapshots,start,'verifiedSteps');
 const inboxA=referenceSnapshot(feed.snapshots,prior,'inbox'),inboxB=referenceSnapshot(feed.snapshots,start,'inbox');
 const current=currentSnapshot(feed.snapshots,at);
 const verifiedNet=verifiedA&&verifiedB?verifiedB.value-verifiedA.value:null;
 const a=actionSummary(windowRecords(feed.yesterdayActions,prior,start));
 const m=mailSummary(windowRecords(feed.yesterdayMail,prior,start,{allowPartial:true}),feed.yesterdayMail?.complete);
 const alerts=alertSummary(feed.alerts,at);
 // Only a positively verified milestone code can produce a factual phrase.
 const milestones=windowRecords(feed.todayMilestones,start,at,{allowPartial:true});
 const base=milestones?milestones.some(r=>r.code==='empty-base-created'):null;
 const partial=[verifiedNet,inboxA,inboxB,a,m,current,base].some(v=>v===null)||a?.operations===null||m?.complete!==true||m?.distinct===null||feed.todayMilestones?.complete!==true||!alerts.complete;
 const phrases=[];
 if(alerts.known.length){
  phrases.push(alertsAllowed[alerts.known[0]].label+(alerts.at!==at?' Dernière vérification à '+new Intl.DateTimeFormat('fr-FR',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}).format(alerts.at)+'.':''));
  if(alerts.known.length>1)phrases.push((alerts.complete?'Au total, ':'Au moins, ')+alerts.known.length+' avis importants ouverts sont vérifiés.');
 }
 if(!alerts.complete)phrases.push('Le nombre total d’alertes importantes reste à vérifier.');
 const yesterdayPhrases=[];
 const verifiedApproximate=verifiedA&&verifiedB&&(verifiedA.at!==prior||verifiedB.at!==start);
 if(verifiedNet!==null&&verifiedNet!==0){const net=(verifiedNet>0?'le nombre d’étapes vérifiées a augmenté de ':'le nombre d’étapes vérifiées a diminué de ')+Math.abs(verifiedNet);if(verifiedApproximate)phrases.push('Entre les relevés du '+spokenStamp(verifiedA.at)+' et du '+spokenStamp(verifiedB.at)+', '+net+'.');else yesterdayPhrases.push(net);}
 if(a?.forms>0)yesterdayPhrases.push(a.forms+' fiche'+(a.forms===1?'':'s')+' exécutée'+(a.forms===1?'':'s')+(a.operations!==null?' pour '+a.operations+' opération'+(a.operations===1?'':'s')+' distincte'+(a.operations===1?'':'s'):''));
 if(m?.moves>0)yesterdayPhrases.push((m.complete?'':'au moins ')+m.moves+' déplacement'+(m.moves===1?'':'s')+' attesté'+(m.moves===1?'':'s')+' par lots'+(m.distinct===null?' ; nombre de messages distincts non établi':' ('+m.distinct+' message'+(m.distinct===1?'':'s')+' distinct'+(m.distinct===1?'':'s')+')'));
 if(yesterdayPhrases.length)phrases.push('Hier, '+yesterdayPhrases.join(' ; ')+'.');
 if(inboxA&&inboxB&&inboxA.value!==inboxB.value)phrases.push(((inboxA.at!==prior||inboxB.at!==start)?'Entre les relevés mail du '+spokenStamp(inboxA.at)+' et du '+spokenStamp(inboxB.at)+', la réception ':'La réception ')+(inboxB.value>inboxA.value?'a toutefois augmenté':'a diminué')+', de '+inboxA.value+' à '+inboxB.value+' messages.');
 if(base)phrases.push('Aujourd’hui, une nouvelle base vide a été créée.');
 if(current?.toReview>0)phrases.push((current.at===at?'Il te reste ':'Au relevé de '+new Intl.DateTimeFormat('fr-FR',{timeZone:TZ,hour:'2-digit',minute:'2-digit'}).format(current.at)+', il restait ')+current.toReview+' élément'+(current.toReview===1?'':'s')+' à traiter.');
 if(partial)phrases.push('Certaines données manquent : ce bilan est partiel.');
 if(!phrases.length)phrases.push('Rien de nouveau à signaler dans les données vérifiées.');
 phrases.push(alerts.known.length?alertsAllowed[alerts.known[0]].gesture:current?.toReview>0?'Ton prochain geste : ouvre Actions.':partial?'Actualise le résumé pour vérifier les éléments manquants.':'Aucun geste prioritaire identifié.');
 return {schema:1,asOf:feed.asOf,partial,alertCount:alerts.complete?alerts.known.length:null,knownOpenAlertCount:alerts.known.length,summary:phrases.join(' '),stamp:dateFmt.format(at)};
}
