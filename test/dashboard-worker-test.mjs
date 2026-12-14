import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
const origin='https://candidate.example', token='__Host-jonaxi='+'a'.repeat(64);
const env={NOTION_TOKEN:'mock',JONAXI_TEST_MODE:'true',AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})}}}}}};
const f=(path,auth=true,stage=true,method='GET')=>worker.fetch(new Request(origin+path,{method,headers:auth?{Cookie:token}:{}}),{...env,JONAXI_TEST_MODE:String(stage)});
const key='DASHBOARD-BASELINE-V1 | ';
const def={revision:'test-preserve',at:'2026-12-13T21:16:00.000Z',domains:Array.from({length:24},(_,i)=>['scope-'+i,'Module '+i,i%2?40:0])};
const b=s=>({type:'paragraph',paragraph:{rich_text:[{plain_text:s.slice(0,100)},{plain_text:s.slice(100)}]}});
const row=()=>b(key+JSON.stringify(def));
let pages=0,mode='good';
globalThis.fetch=async (u,o={})=>{pages++;const url=new URL(u);assert.equal(url.hostname,'api.notion.com');assert.equal(url.pathname,'/v1/blocks/433c3da5-045b-81d4-987b-f6f24177101a/children');assert.equal(o.method??'GET','GET');
 if(mode==='error')return new Response('',{status:403});
 if(!url.searchParams.has('start_cursor'))return Response.json({has_more:true,next_cursor:'after',results:[b('WIP'),...(mode==='duplicate'?[row()]:[])]});
 return Response.json({has_more:mode==='cycle',next_cursor:mode==='cycle'?'after':null,results:mode==='absent'?[]:[row()]});
};
for(const path of ['/pilotage','/pilotage.js','/pilotage.css','/api/modules/pilotage']){
 assert.equal((await f(path,false)).status,401);
 assert.equal((await f(path,true,false)).status,404);
 assert.equal((await f(path,true,true,'POST')).status,405);
}
assert.equal(pages,0);
const r=await f('/api/modules/pilotage');assert.equal(r.status,200);assert.equal(pages,2);
assert.match(r.headers.get('cache-control'),/no-store/);
const x=await r.json();assert.equal(x.referenceOnly,true);assert.equal(x.view.baseline.equalWeightAverage,20);assert.equal(x.view.baseline.zero,12);
assert.equal(x.view.verifiedPercent,null);assert.equal(x.view.globalStatus,'scope-not-approved');
assert(x.view.domains.every(row=>row.percent===null));
assert.equal(x.view.coverage.plannedDomains,24);assert.equal(x.view.coverage.definedDomains,0);assert.deepEqual(x.history,[]);
for(const [state,status] of [['duplicate',503],['absent',503],['error',502],['cycle',502]]){
 mode=state;const q=await f('/api/modules/pilotage');assert.equal(q.status,status);
 assert.equal('view' in await q.json(),false);
}
mode='good';def.domains.pop();
assert.equal((await f('/api/modules/pilotage')).status,502);
const face=await f('/pilotage');assert.equal(face.status,200);assert.match(face.headers.get('content-security-policy'),/script-src 'self'/);
assert.match(await face.text(),/<script src="\/pilotage.js" defer>/);
const js=await f('/pilotage.js');assert.match(js.headers.get('content-type'),/javascript/);
assert.match(await js.clone().text(),/Avancement vérifié : non calculé/);
new vm.Script(await js.text());
const cockpit=await f('/cockpit?fresh=1');assert.equal(cockpit.status,200);
assert.match(await cockpit.text(),/href="\/pilotage">Tableau de bord d’avancement/);
assert.doesNotMatch(await (await f('/cockpit?fresh=1',true,false)).text(),/href="\/pilotage"/);
console.log('Route cockpit → tableau de bord, session TEST, 24 domaines, référence privée paginée, ambiguïté et panne, aucun accès PROD et aucune écriture.');
