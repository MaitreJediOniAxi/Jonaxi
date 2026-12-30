import {statusFields,READY_TTL} from './work-status.mjs';
import {assignmentFields} from './projects.js';
const AGENTS=new Set(['Axicron','Onicron','Hermicron','Chronocron','Orchicron','Technicron','Vigicron','Omnicron','Damien']);
const REQUEST=new Set(['À évaluer','Planifiée','En cours','En test','En attente','À valider','À vérifier','Vérifiée','Clôturée','Bloqué','En pause','Terminé']);
const STEP=new Set(['À faire','En cours','En test','À vérifier','À contrôler','Vérifié','Bloqué','En attente','En pause','Terminé']);
const PRIORITY=new Set(['P1','P2','P3','P4']);
// Titles are the only requested display text. A pasted credential/contact/link is never a title on this projection.
function title(value){
 if(typeof value!=='string'||!value.trim()||value.length>240)return null;
 const text=value.trim().replace(/[\x00-\x1f\x7f]/g,' ');
 if(/https?:\/\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:oni_session_|oni_|sk-)[a-z0-9_-]{20,}|\b[a-f0-9]{32,}\b|\b(?:\d[ .-]?){10,}\b/i.test(text))return 'Titre à consulter dans Projets';
 return text;
}
function agent(record){const a=assignmentFields(record).assignedAgent;if(AGENTS.has(a))return a;return ['Onicron','Damien'].includes(record?.owner)?record.owner:null;}
export function workPlanProjection(data,now=Date.now()){
 if(!data||data.partial||!Array.isArray(data.projects)||!Array.isArray(data.modules)||!Number.isSafeInteger(now))return null;
 const projects=[],seen=new Set();let requests=0,steps=0;
 const files=data.readyFile,stamp=Date.parse(files?.at),ready=files?.confirmed===true&&Number.isFinite(stamp)&&stamp<=now&&now-stamp<READY_TTL;
 function listSteps(list){if(!Array.isArray(list))throw Error();const ids=new Set();return list.map(s=>{const t=title(s?.title);if(!t||!s.stepId||ids.has(s.stepId)||!STEP.has(s.status)||++steps>3000)throw Error();ids.add(s.stepId);return {title:t,status:s.status,...statusFields(s),workEligible:ready&&s.workEligible===true&&['À faire','À contrôler'].includes(statusFields(s).displayStatus),agent:agent(s)};});}
 function mapRequest(r){const t=title(r?.title);if(!t||!r.id||seen.has(r.id)||!REQUEST.has(r.status)||++requests>500)throw Error();seen.add(r.id);return {title:t,status:r.status,...statusFields(r),priority:PRIORITY.has(r.level)?r.level:null,agent:agent(r),steps:listSteps(r.steps)};}
 function group(p,t,extra=false){if(!t||!Array.isArray(p.requests))throw Error();const rs=p.requests.map(mapRequest);if(extra&&Array.isArray(p.steps)&&p.steps.length){if(++requests>500)throw Error();rs.unshift({title:'Étapes du projet',kind:'project-steps',status:p.status==='À prendre en charge'?'À évaluer':REQUEST.has(p.status)?p.status:'À évaluer',...statusFields(p),priority:null,agent:null,steps:listSteps(p.steps)});}if(rs.length){if(projects.length>=100)throw Error();projects.push({title:t,scope:!extra||p.category==='JONAXI'&&p.id!=='c2dd4d52-0b57-4d2a-9df5-baf3ef451d44'?'JONAXI':p.id==='c2dd4d52-0b57-4d2a-9df5-baf3ef451d44'?'routines':'other',requests:rs});}}
 try{
  // The normalized registry assigns each request either to a module or to a personal/root project.
  for(const m of data.modules)group(m,title(m.title));
  for(const p of data.projects)group(p,title(p.title),true);
  return {at:new Date(now).toISOString(),complete:true,projects,...(files?{readyFile:{confirmed:ready,at:ready?files.at:null}}:{})};
 }catch{return null;}
}
