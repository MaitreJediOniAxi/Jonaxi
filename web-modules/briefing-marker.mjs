import {projectIntelligentBriefing} from './intelligent-briefing.mjs';
export const markerPrefix='BRIEFING-DAILY-V1 | ';
const stem='BRIEFING-DAILY-V1';
const MAX=60000;
export const validSegment=s=>typeof s==='string'&&s.length>0&&s.length<=2000&&[...s].every(ch=>ch.length!==1||ch.charCodeAt(0)<0xD800||ch.charCodeAt(0)>0xDFFF);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(x);
const iso=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const num=x=>Number.isSafeInteger(x)&&x>=0;
const exact=(x,required,allowed=required)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&required.every(k=>Object.hasOwn(x,k))&&Object.keys(x).every(k=>allowed.includes(k));
const record=(r,required,optional=[])=>exact(r,['verified','at',...required],['verified','at',...required,...optional])&&r.verified===true&&iso(r.at);
const snapshot=r=>record(r,['proofRef'],['verifiedSteps','inbox','toReview','boundary','latestBeforeBoundary'])&&id(r.proofRef)&&['verifiedSteps','inbox','toReview'].some(k=>Object.hasOwn(r,k))&&['verifiedSteps','inbox','toReview'].every(k=>!Object.hasOwn(r,k)||num(r[k]))&&((!Object.hasOwn(r,'boundary')&&!Object.hasOwn(r,'latestBeforeBoundary'))||(iso(r.boundary)&&r.latestBeforeBoundary===true&&Date.parse(r.at)<=Date.parse(r.boundary)&&Date.parse(r.boundary)-Date.parse(r.at)<=30*60000));
const action=r=>record(r,['actionId','status'],['receiptId','proofRef','atPrecision'])&&(!Object.hasOwn(r,'atPrecision')||r.atPrecision==='minute'&&Date.parse(r.at)%60000===0)&&id(r.actionId)&&r.status==='Exécuté'&&(!Object.hasOwn(r,'receiptId')||id(r.receiptId))&&(!Object.hasOwn(r,'proofRef')||id(r.proofRef))&&(id(r.receiptId)||id(r.proofRef));
const mail=r=>record(r,['receiptId','kind','moved'],['messageIds','independent'])&&id(r.receiptId)&&r.kind==='move'&&num(r.moved)&&r.moved<=100000&&(!Object.hasOwn(r,'independent')||typeof r.independent==='boolean')&&(Array.isArray(r.messageIds)?r.messageIds.length===r.moved&&r.messageIds.every(id)&&new Set(r.messageIds).size===r.moved:!Object.hasOwn(r,'messageIds')&&typeof r.independent==='boolean');
const milestone=r=>record(r,['code','proofRef'])&&r.code==='empty-base-created'&&id(r.proofRef);
const alert=r=>exact(r,['verified','alertId','code','status','proofRef'])&&r.verified===true&&id(r.alertId)&&id(r.proofRef)&&['surveillance','security','deadline'].includes(r.code)&&['open','resolved'].includes(r.status);
const windowOf=(x,validator)=>x===null||exact(x,['complete','from','to','records'])&&typeof x.complete==='boolean'&&iso(x.from)&&iso(x.to)&&Date.parse(x.from)<=Date.parse(x.to)&&Array.isArray(x.records)&&x.records.length<=10000&&x.records.every(r=>validator(r)&&Date.parse(r.at)>=Date.parse(x.from)&&Date.parse(r.at)<Date.parse(x.to)&&(!Object.hasOwn(r,'atPrecision')||Date.parse(r.at)+60000<=Date.parse(x.to)));
const alertsOf=x=>x===null||exact(x,['complete','at','records'])&&typeof x.complete==='boolean'&&iso(x.at)&&Array.isArray(x.records)&&x.records.length<=1000&&x.records.every(alert);
const feedOf=x=>exact(x,['schema','asOf','snapshots','yesterdayActions','yesterdayMail','todayMilestones','alerts'])&&x.schema===1&&iso(x.asOf)&&Array.isArray(x.snapshots)&&x.snapshots.length<=1000&&x.snapshots.every(snapshot)&&windowOf(x.yesterdayActions,action)&&windowOf(x.yesterdayMail,mail)&&windowOf(x.todayMilestones,milestone)&&alertsOf(x.alerts);
// This is a private owner-maintained assertion contract, not cryptographic proof.
export function readBriefingMarker(blocks,{complete=false,now=Date.now()}={}){
 if(complete!==true||!Array.isArray(blocks))return null;
 const matches=[];
 for(const b of blocks){
  const rich=b?.[b?.type]?.rich_text;
  if(!Array.isArray(rich))continue;
  const text=rich.map(t=>typeof t?.plain_text==='string'?t.plain_text:'').join('');
  if(!text.trimStart().startsWith(stem))continue;
  matches.push({b,text,rich});
 }
 if(matches.length!==1)return null;
 const {b,text,rich}=matches[0];
 if(b.archived!==false||b.in_trash!==false||b.has_children!==false||!['paragraph','code'].includes(b.type)||!text.startsWith(markerPrefix)||text.length>MAX||rich.length>100||
    rich.some(t=>t?.type!=='text'||!validSegment(t.plain_text)||t.text?.content!==t.plain_text||t.text?.link!==null||t.href!==null))return null;
 const raw=text.slice(markerPrefix.length);
 let m;try{m=JSON.parse(raw);}catch{return null;}
 // JSON.stringify excludes duplicate keys, alternate escapes, trailing content.
 if(JSON.stringify(m)!==raw||!exact(m,['schema','source','scope','proofRef','feed'])||m.schema!==2||m.source!=='AXI'||m.scope!=='JONAXI'||!id(m.proofRef)||!feedOf(m.feed))return null;
 return projectIntelligentBriefing(m.feed,now);
}
