import test from 'node:test';
import assert from 'node:assert/strict';
import {architectureScope} from '../dashboard-scope-live.mjs';
const domains=['architecture','accueil','actions','dialogue','resume','projets','taches','routines','icloud','agenda','documents','administration','finances','contacts','moteur-veille','harley','automobile','immobilier','facebook','linkedin','coordination','autonomie','claude','memoire'];
const base={revision:'jonaxi-reference-20261213',domains:domains.map(id=>[id,id,99])};
const step={requestId:'dashboard-pilotage-jonaxi',stepId:'ARBITRAGE-PERIMETRE',ref:'AXI-DASHBOARD-ARBITRAGE-APPROUVE-1828',status:'Vérifié',owner:'Damien',proof:'https://app.notion.com/p/433c3da5045b81419889cc9b4aa87084'};
const b=(prefix,x)=>({type:'code',code:{rich_text:[{plain_text:prefix+' | '+JSON.stringify(x)}]}});
test('exact scope approval yields 18/6 and weights 45 but no percentage or task score',()=>{
 const source=[b('DASHBOARD-BASELINE-V1',base),b('PROJECT-REQUEST-STEP-V1',step)];
 const p=architectureScope(source,[{id:'dialogue',requests:[{private:'never exposed'}]}]);
 assert.equal(p.domainCount,18);assert.equal(p.extensions,6);assert.equal(p.totalWeight,45);assert.equal(p.score,null);
 assert.deepEqual(p.groups.map(g=>g.domains.length),[9,9,6]);assert.deepEqual(p.groups.map(g=>g.weight),[3,2,null]);
 assert.equal(p.groups[0].domains.find(d=>d.id==='dialogue').requestCount,1);
 assert(!JSON.stringify(p).includes('99'));assert(!JSON.stringify(p).includes('never exposed'));
});
test('scope approval missing, later revision or duplicate cannot present old scope as approved',()=>{
 const source=[b('DASHBOARD-BASELINE-V1',base),b('PROJECT-REQUEST-STEP-V1',step)];
 assert.equal(architectureScope(source.slice(0,1),[]),null);
 assert.equal(architectureScope([...source,source[1]],[]),null);
 assert.equal(architectureScope([...source,b('PROJECT-REQUEST-STEP-V1',{...step,ref:'AUTRE',status:'À vérifier'})],[]),null);
 assert.equal(architectureScope([b('DASHBOARD-BASELINE-V1',{...base,domains:base.domains.slice(0,23)}),source[1]],[]),null);
});

test('private exact project links show distinct verified steps without exposing project identity or inventing a score',()=>{
 const id='12345678-1234-5234-8234-123456789abc',link={domain:'memoire',projectId:id,scopeRevision:base.revision,ref:'AXI-P4-10-DOMAIN-LINK-20261222'};const source=[b('DASHBOARD-BASELINE-V1',base),b('PROJECT-REQUEST-STEP-V1',step),b('DASHBOARD-DOMAIN-LINK-V1',link)];
 const project={id,title:'private title',steps:[{status:'Vérifié',proof:'private'},{status:'Vérifié'},{status:'En pause'}]};const modules=[{id:'veilles',requests:[{}]},{id:'conseil',requests:[{},{}]}];
 let result=architectureScope(source,modules,[project]);const get=(r,n)=>r.groups.flatMap(g=>g.domains).find(x=>x.id===n);assert.deepEqual(get(result,'memoire'),{id:'memoire',title:'memoire',mapped:true,kind:'project',requestCount:null,stepCount:3,verifiedSteps:1});assert.equal(get(result,'moteur-veille').requestCount,1);assert.equal(get(result,'coordination').mapped,false);assert.equal(result.score,null);assert(!JSON.stringify(result).includes(id));assert(!JSON.stringify(result).includes('private'));
 assert.equal(get(architectureScope([...source,source[2]],modules,[project]),'memoire').mapped,false);assert.equal(get(architectureScope(source,modules,[{...project,parentModule:'architecture'}]),'memoire').mapped,false);assert.equal(get(architectureScope(source,modules,[]),'memoire').mapped,false);assert.equal(get(architectureScope([...source,b('DASHBOARD-DOMAIN-LINK-V1',{...link,domain:'harley'})],modules,[project]),'memoire').mapped,false);
});

test('specific milestones report partial evidence, no duplicate mapping, routines report inventory not executions',()=>{
 const id='12345678-1234-5234-8234-123456789abc',link={domain:'routines',projectId:id,scopeRevision:base.revision,ref:'AXI-P4-10-DOMAIN-LINK-20261222'};const ml={domain:'coordination',scopeRevision:base.revision,ref:'AXI-P4-02-JALONS-20261222',refs:[['sample','TRACE'],['sample','PENDING'],['sample','ABSENT']]};const source=[b('DASHBOARD-BASELINE-V1',base),b('PROJECT-REQUEST-STEP-V1',step),b('DASHBOARD-DOMAIN-LINK-V1',link),b('DASHBOARD-DOMAIN-MILESTONES-V1',ml)];const modules=[{id:'architecture',requests:[{id:'sample',steps:[{stepId:'TRACE',status:'Vérifié',proof:'private'},{stepId:'PENDING',status:'À vérifier'}]}]}],proj={id,steps:[],requests:[{id:'routine-one',status:'En attente'},{id:'routine-two',status:'Vérifiée'}]};const get=(r,n)=>r.groups.flatMap(g=>g.domains).find(x=>x.id===n);const p=architectureScope(source,modules,[proj]);assert.deepEqual(get(p,'coordination'),{id:'coordination',title:'coordination',mapped:true,kind:'milestones',requestCount:null,milestoneCount:3,knownMilestones:2,verifiedMilestones:1});assert.equal(get(p,'routines').routineCount,2);assert.equal(get(p,'routines').verifiedSteps,undefined);assert.equal(get(architectureScope([...source,b('DASHBOARD-DOMAIN-MILESTONES-V1',{...ml,domain:'autonomie'})],modules,[proj]),'coordination').mapped,false);assert(!JSON.stringify(p).includes('sample'));assert(!JSON.stringify(p).includes('routine-one'));assert.equal(p.score,null);
});

test('routine receipts distinguish proven execution and planned next passage; invalid records and free text never leak',()=>{
 const id='12345678-1234-5234-8234-123456789abc',link={domain:'routines',projectId:id,scopeRevision:base.revision,ref:'AXI-P4-10-DOMAIN-LINK-20261222'};
 const src=[b('DASHBOARD-BASELINE-V1',base),b('PROJECT-REQUEST-STEP-V1',step),b('DASHBOARD-DOMAIN-LINK-V1',link)];
 const at='2026-12-23T12:00:00Z',nextAt='2026-12-23T12:30:00Z',now=Date.parse('2026-12-23T12:10:00Z');
 const rec={requestId:'routine-axi-mail',stepId:'MAIL',status:'Vérifié',owner:'Axicron',proof:'https://example.test/PRIVATE',routineReceipt:{version:1,at,nextAt,result:'verified',trigger:'scheduled'},detail:'PRIVATE_TEXT'};
 const project={id,steps:[],requests:[{id:'routine-axi-mail',owner:'Axicron'},{id:'routine-axi-drive',owner:'Axicron'}]};
 const get=records=>architectureScope([...src,...records.map(x=>b('PROJECT-REQUEST-STEP-V1',x))],[],[project],now).groups[0].domains.find(d=>d.id==='routines');
 let r=get([rec]);assert.equal(r.routineCount,2);assert.equal(r.routineReceipts.length,1);assert.deepEqual(r.routineReceipts[0],{key:'mail',at:'2026-12-23T12:00:00.000Z',nextAt:'2026-12-23T12:30:00.000Z',result:'verified',trigger:'scheduled'});assert(!JSON.stringify(r).includes('PRIVATE'));
 assert.equal(get([{...rec,routineReceipt:{...rec.routineReceipt,at:'2026-12-24T12:00:00Z'}}]).routineReceipts.length,0);
 assert.equal(get([{...rec,owner:'Onicron'}]).routineReceipts.length,0);assert.equal(get([{...rec,status:'En attente'}]).routineReceipts.length,0);assert.equal(get([{...rec,routineReceipt:undefined}]).routineReceipts.length,0);
});
