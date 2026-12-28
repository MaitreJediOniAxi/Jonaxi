import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {projectRecords,requestRegister} from '../projects.js';
import {projectsView} from '../web-shell/views/projets.mjs';
const now=Date.now(),owner='Axicron',stamp=t=>new Date(t).toISOString(),block=(prefix,x,i=0)=>({type:'code',created_time:stamp(now-60000+i),code:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
const levels=['P4','P3','bad','P2','P1'],id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const project=(n,level)=>({id:id(n),title:'Fixture '+level,category:'JONAXI',need:'Test',createdAt:stamp(now-60000+n)});
const mkRequest=(level,n)=>({id:'fixture-request-'+n,module:'conseil',title:'Fixture '+level,status:'Planifiée',owner,level,reason:'Priorité consignée',sources:[{channel:'Axicron',ref:'FIXTURE-'+n}],dueDate:'2099-01-02'});
test('P4 direct and request structured priority, malformed rejected, exact deadline and historic order unchanged',()=>{
 const rows=levels.flatMap((level,n)=>[block('PROJECT-V1',project(n+1,level),n),block('PROJECT-PRIORITY-V1',{projectId:id(n+1),level,reason:'Priorité consignée'},n+5),block('PROJECT-REQUEST-V1',mkRequest(level,n),n),block('PROJECT-DEADLINE-V1',{projectId:id(n+1),dueDate:'2099-01-02'},n+10)]);
 const projects=projectRecords(rows);assert.deepEqual(projects.map(p=>p.priority?.level??null),['P1','P2',null,'P3','P4']);
 assert.equal(projects.find(p=>p.priority?.level==='P4').dueDate,'2099-01-02');
 const modules=requestRegister(rows,projects),requests=modules.find(m=>m.id==='conseil').requests;
 assert.deepEqual(requests.map(r=>r.level),['P1','P2',null,'P3','P4']);for(const r of requests){assert.equal(r.dueDate,'2099-01-02');assert.equal(r.activity,null);assert.equal(r.status,'Planifiée');}
});
function ui(model,selected,options={}){
 let time=now,mono=0,timerId=0,status,network='ok',nextModel=model,renderCount=0;const timers=new Map(),listeners=new Set();
 const doc={hidden:false,activeElement:null,createElement:tag=>{if(options.expireOnTag===tag){options.expireOnTag=null;time+=1001;mono+=1001;}return new El(tag)},getElementById:()=>null,addEventListener:(k,fn)=>{if(k==='visibilitychange'){listeners.add(fn);if(options.expireOnSchedule){options.expireOnSchedule=false;time+=1001;mono+=1001;}}},removeEventListener:(k,fn)=>{if(k==='visibilitychange')listeners.delete(fn)}};
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.parent=null;this.textContent='';this.className='';this.attributes={};this.open=false;this.value='';}
  get isConnected(){return this===d||!!this.parent?.isConnected}
  append(...nodes){for(const x of nodes){x.parent=this;this.children.push(x)}}
  replaceChildren(...nodes){for(const x of this.children)x.parent=null;this.children=[];this.append(...nodes);renderCount++}
  focus(){doc.activeElement=this}
  contains(n){return n===this||this.children.some(c=>c.contains(n))}
  matches(){return ['button','a','input','select','textarea'].includes(this.tag)}
  setAttribute(k,v){this.attributes[k]=String(v)}
  querySelector(sel){return sel==='p'?walk(this).find(x=>x.tag==='p')||null:walk(this).find(x=>x.tag==='details'&&x.open)||null}
 }
 const d=new El('detail');const walk=node=>[node,...node.children.flatMap(walk)];d.querySelector=()=>status;
 const ctx=vm.createContext({d,Date:class extends Date{constructor(...a){super(...(a.length?a:[time]))}static now(){return time}},document:doc,performance:{now:()=>mono},setTimeout:(fn,delay)=>{const k=++timerId;timers.set(k,{fn,at:mono+delay});return k},clearTimeout:k=>timers.delete(k),setProjectBadge(){},openModule(){status=new El('p');d.replaceChildren(status)},fetch:async()=>{if(network==='failure')throw Error('fixture network down');return Response.json(nextModel)},actorBadge:(actor,label)=>{const x=new El('small');x.textContent=label;return x}});
 const ready=vm.runInContext(projectsView+';loadProjects('+JSON.stringify(selected)+')',ctx);
 const advanceMono=async ms=>{mono+=ms;for(;;){const due=[...timers].filter(([,v])=>v.at<=mono).sort((a,b)=>a[1].at-b[1].at)[0];if(!due)break;timers.delete(due[0]);await due[1].fn();}};const advance=async ms=>{time+=ms;await advanceMono(ms);};
 return {ready,d,doc,walk:()=>walk(d),reload:()=>vm.runInContext('loadProjects('+JSON.stringify(selected)+')',ctx),advance,advanceMono,wallAdjust:ms=>{time+=ms},jump:ms=>{time+=ms;mono+=ms},timers,listeners,renderCount:()=>renderCount,network:x=>network=x,model:x=>nextModel=x};
}
const active=until=>({state:'active',owner,label:'Fixture active',until:stamp(now+until)});
const fixture=(until=1000)=>({projects:[{...project(7,'P4'),status:'En cours',priority:{level:'P4',reason:'Fixture'},activity:active(until),steps:[{stepId:'A',title:'Étape fictive',status:'À faire',owner}],requests:[],documents:[],updatedAt:stamp(now),dueDate:'2099-01-02'}],modules:[{id:'conseil',title:'Conseil fixture',requests:[{...mkRequest('P4',7),status:'En cours',activity:active(until),steps:[],next:'Suite fictive'}]}],partial:false});
const find=(u,p)=>u.walk().find(p),green=u=>u.walk().some(x=>x.className==='proj-working'||x.attributes['data-state']==='active');
test('P4 row order is P1/P2/unrated/P3/P4 and due date stays a distinct label',async()=>{
 const model={projects:levels.map((level,n)=>({...project(n+1,level),status:'À prendre en charge',priority:level==='bad'?null:{level,reason:'Fixture'},steps:[],documents:[],requests:[],dueDate:'2099-01-02'})),modules:[],partial:false};
 const u=ui(model);await u.ready;
 const labels=u.walk().filter(x=>x.className==='proj-row').map(x=>x.textContent);
 assert.deepEqual(labels,['Fixture P1','Fixture P2','Fixture bad','Fixture P3','Fixture P4']);assert.ok(find(u,x=>x.textContent==='P4'));assert.ok(find(u,x=>x.textContent.startsWith('Échéance :')));
});
test('Three project surfaces and request row expire locally in place, no loss of focus or open details',async()=>{
 for(const selected of [undefined,id(7),'workspace:jonaxi','module:conseil']){
  const u=ui(fixture(),selected);await u.ready;
  if(selected==='module:conseil')assert.ok(find(u,x=>x.textContent.includes('Fixture active')));else assert.ok(green(u));
  const focus=find(u,x=>x.tag==='button');focus.focus();focus.value='draft fixture';const detail=find(u,x=>x.tag==='details');if(detail)detail.open=true;
  const before=u.renderCount();assert.equal(u.listeners.size,1);assert.ok(u.timers.size<=2);
  await u.advance(1001);assert.equal(u.renderCount(),before);assert.equal(u.doc.activeElement,focus);assert.equal(focus.value,'draft fixture');if(detail)assert.equal(detail.open,true);
  assert.equal(green(u),false);assert.equal(find(u,x=>x.textContent.includes('Fixture active')),undefined);assert.equal(u.listeners.size,0);assert.ok(u.timers.size<=1);
 }
});
test('Refresh failure or partial while focus held neutralizes existing active proof and never renews it',async()=>{
 const model=fixture(60000),u=ui(model,'workspace:jonaxi');await u.ready;assert.ok(green(u));
 const focus=find(u,x=>x.tag==='button');focus.focus();const before=u.renderCount();u.network('failure');await u.advance(30001);
 assert.equal(green(u),false);assert.equal(u.doc.activeElement,focus);assert.equal(u.renderCount(),before);assert.equal(u.listeners.size,0);
 u.network('ok');u.model({...model,partial:true,synchronized:true});await u.advance(30001);assert.equal(green(u),false);assert.equal(u.renderCount(),before);assert.equal(u.doc.activeElement,focus);
 u.model(model);await u.advance(30001);assert.equal(green(u),false);assert.equal(u.doc.activeElement,focus);
 const p=ui({...model,partial:true,synchronized:true},'workspace:jonaxi');await p.ready;assert.equal(green(p),false);assert.equal(p.listeners.size,0);
});
test('Visibility callback expires a throttled timer; leaving view clears listeners and never duplicates schedules',async()=>{
 const u=ui(fixture(1000),'workspace:jonaxi');await u.ready;assert.ok(green(u));assert.equal(u.listeners.size,1);
 await u.reload();assert.equal(u.listeners.size,1);assert.equal([...u.timers.values()].filter(t=>t.at<30000).length,1);const first=find(u,x=>x.className==='proj-module-row');first.onclick();assert.ok(u.listeners.size<=1);
 u.doc.hidden=true;u.jump(1001);u.doc.hidden=false;for(const listener of [...u.listeners])listener();assert.equal(find(u,x=>x.textContent.includes('Fixture active')),undefined);assert.equal(u.listeners.size,0);
 // Leaving the module disconnects status, cleanup on refresh (or sooner expiration).
 u.d.replaceChildren();await u.advance(30001);assert.equal(u.timers.size,0);assert.equal(u.listeners.size,0);
});

test('Expiry during render or timer scheduling is neutralized even when the last deadline already passed',async()=>{
 const render=ui(fixture(1000),id(7),{expireOnTag:'progress'});await render.ready;assert.equal(green(render),false);assert.equal(render.listeners.size,0);assert.ok(render.timers.size<=1);
 const during=ui(fixture(1000),'workspace:jonaxi',{expireOnSchedule:true});await during.ready;
 // The old activity was painted before schedule advanced the clock. There must
 // be an immediate expiry timer, not a missing timer with a green DOM.
 assert.ok(during.timers.size>=2);const focus=find(during,x=>x.tag==='button');focus.focus();const before=during.renderCount();await during.advance(1);
 assert.equal(green(during),false);assert.equal(during.doc.activeElement,focus);assert.equal(during.renderCount(),before);assert.equal(during.listeners.size,0);assert.ok(during.timers.size<=1);
});
test('Monotonic high-water clock advances through wall-clock rollback and observes forward jumps without repaint',async()=>{
 const back=ui(fixture(1000),'workspace:jonaxi');await back.ready;assert.ok(green(back));
 const node=find(back,x=>x.className==='proj-module-row');node.focus();back.wallAdjust(-60000);await back.advanceMono(1001);assert.equal(green(back),false);assert.equal(back.doc.activeElement,node);
 const forward=ui(fixture(1000),'workspace:jonaxi');await forward.ready;assert.ok(green(forward));const before=forward.renderCount();forward.wallAdjust(5000);for(const listener of [...forward.listeners])listener();assert.equal(green(forward),false);assert.equal(forward.renderCount(),before);assert.equal(forward.listeners.size,0);
});
