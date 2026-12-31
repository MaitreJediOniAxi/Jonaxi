import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {projectLink,projectRecords,requestRegister} from '../projects.js';
import {projectsView} from '../web-shell/views/projets.mjs';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';

const origin='https://jonaxi-nsg-elections.scentedivy65.chatgpt.site', url=origin+'/', id='447c3da5-045b-81d1-82f2-c31ce830ab87', rid='nsg-elections-2027-vice-presidence';
const row=(k,x)=>({type:'paragraph',created_time:'2026-12-31T12:00:00Z',paragraph:{rich_text:[{plain_text:k+' | '+JSON.stringify(x)}]}});
const rejects=[origin+'?token=private',url+'#grille',url+'api/history',origin+':443',origin+'@example.com',origin.replace('https','http'),origin+'.evil.com',origin.replace('https://','https://user@'),url+'%2e',origin.replace('jonaxi-nsg-elections','other'),origin+'\\',origin+'\n',' '+origin,'javascript:alert(1)'];
test('only exact private site root accepted; ordinary authorized URLs preserved',()=>{
 for(const item of [origin,url])assert.equal(projectLink(item),url);
 for(const item of rejects)assert.equal(projectLink(item),null,item);
 assert.equal(projectLink('https://github.com/MaitreJediOniAxi/Jonaxi/pull/42'),'https://github.com/MaitreJediOniAxi/Jonaxi/pull/42');
});
const fixture=({proof=origin,projectId=id,requestId=rid,stepId='GRILLE-INTERACTIVE'}={})=>{
 const rows=[row('PROJECT-V1',{id:projectId,title:'NSG — Élections',category:'NSG',need:'Dossier privé'}),
 row('PROJECT-REQUEST-V1',{id:requestId,title:'2027 — Vice-présidence',projectId,status:'À vérifier',owner:'Axicron',sources:[{channel:'JONAXI',ref:'nsg-election'}],next:'Adresse '+origin}),
 row('PROJECT-REQUEST-STEP-V1',{requestId,stepId,title:'Grille interactive',status:'Vérifié',owner:'Axicron',proof})];
 const projects=projectRecords(rows);const modules=requestRegister(rows,projects);
 return {projects,modules};
};
const mk=tag=>({tag,children:[],textContent:'',isConnected:true,append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},focus(){},contains(){return false},setAttribute(k,v){this[k]=v}});
const walk=(e)=>[e,...(e.children||[]).flatMap(walk)];
async function load(data){
 let status;const d=mk('detail');d.querySelector=()=>status;
 const c=vm.createContext({d,document:{createElement:mk,getElementById:()=>null},performance,setProjectBadge(){},setTimeout(){},actorBadge:(owner,label)=>mk('small'),openModule(t){assert.equal(t,'Projets');status=mk('p');d.replaceChildren(status);},fetch:async()=>Response.json(data)});
 await vm.runInContext(projectsView+';loadProjects()',c);
 return d;
}
function click(root,label){const b=walk(root).find(e=>e.tag==='button'&&e.textContent===label);assert.ok(b,label);b.onclick();}
const links=d=>walk(d).filter(e=>e.className==='proj-doc proj-election-link');
function assertLink(d){const found=links(d);assert.equal(found.length,1);const [a]=found;assert.equal(a.tag,'a');assert.equal(a.textContent,'Ouvrir le dossier d’élection');assert.equal(a.href,url);assert.equal(a.target,'_blank');assert.equal(a.rel,'noopener noreferrer');assert.equal(a.referrerPolicy,'no-referrer');assert.equal(a.children[0].textContent,'Discours · Hypothèses · Grille interactive');}
test('real registry projection, projects list to project fiche to request fiche: exact direct link visible before progress',async()=>{
 const data=fixture();assert.equal(data.projects[0].requests[0].steps[0].proof,url);
 const d=await load(data);assert.equal(links(d).length,0);click(d,'NSG — Élections');assertLink(d);
 const area=d.children[1];assert.equal(area.children[2].href,url);
 click(d,'2027 — Vice-présidence');assertLink(d);
 assert.ok(area.children.indexOf(links(d)[0])<area.children.findIndex(x=>x.className==='proj-progress'));
 click(d,'‹ NSG — Élections');assertLink(d);
 const html=cockpitMarkup();assert.match(html,/\.proj-area \.proj-election-link\{display:block;width:100%;min-height:48px/);assert.doesNotThrow(()=>new Function(projectsView));
});
test('untrusted proof, wrong scope, wrong step or URL only in free text never creates the CTA',async()=>{
 for(const opt of [{proof:undefined},{proof:null},...rejects.map(proof=>({proof})),{projectId:'11111111-1111-4111-8111-111111111111'},{requestId:'nsg-other'},{stepId:'OTHER'}]){
  if(Object.hasOwn(opt,'proof')&&opt.proof===undefined)opt.proof='';
  const d=await load(fixture(opt));click(d,'NSG — Élections');assert.equal(links(d).length,0,JSON.stringify(opt));click(d,'2027 — Vice-présidence');assert.equal(links(d).length,0,JSON.stringify(opt));
 }
});
