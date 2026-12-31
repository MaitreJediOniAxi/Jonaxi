import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {challengeView} from '../web-shell/views/challenge.mjs';
const origin='https://jonaxi-api.damiendethoor.workers.dev',token='a'.repeat(64),db={prepare(){return{bind(){return{first:async()=>({ok:1})}}}}};
const env={AUTH_DB:db,NOTION_TOKEN:'fixture'},path='/api/modules/challenge';
const call=(p=path,{auth=true,method='GET',config=env}={})=>worker.fetch(new Request(origin+p,{method,headers:auth?{Cookie:'__Host-jonaxi='+token}:{}}),config);
let fetches=0,mode='empty';
let ids=0;
const block=(type,text,children=false)=>({id:'00000000-0000-0000-0000-'+String(++ids).padStart(12,'0'),type,[type]:{rich_text:[{plain_text:text}]},has_children:children});
globalThis.fetch=async (target,{headers})=>{fetches++;const u=new URL(target);assert.equal(u.origin,'https://api.notion.com');assert.equal(u.pathname,'/v1/blocks/433c3da5-045b-81f2-954d-c26a978bae72/children');assert.equal(headers.Authorization,'Bearer fixture');if(mode==='error')return new Response(null,{status:503});if(mode==='partial')return Response.json({results:[block('paragraph','Exemple',true)],has_more:false,next_cursor:null});if(mode==='data')return Response.json({results:[block('heading_2','Journal fictif'),block('paragraph','<script>texte non interprété</script>')],has_more:false,next_cursor:null});return Response.json({results:[],has_more:false,next_cursor:null})};
assert.equal((await call(path,{auth:false})).status,401);assert.equal((await call(path,{method:'POST'})).status,405);assert.equal((await call(path,{config:{AUTH_DB:db}})).status,503);assert.equal(fetches,0);
let empty=await call();assert.equal(empty.headers.get('Cache-Control'),'no-store');assert.deepEqual((await empty.json()).items,[]);mode='data';let data=await (await call()).json();assert.deepEqual(data.items.map(x=>x.text),['Journal fictif','<script>texte non interprété</script>']);mode='partial';assert.equal((await (await call()).json()).partial,true);mode='error';assert.equal((await call()).status,502);
let html=await (await call('/cockpit?fresh=1&open=challenge')).text();for(const m of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);assert.ok(html.includes('jonaxi-challenge-module'));assert.ok(html.includes("'/api/modules/challenge'"));assert.ok(html.includes('Score non confirmé'));assert.ok(challengeView.includes('row.textContent=item.text'));assert.ok(!challengeView.includes('innerHTML'));
console.log('Challenge : lecture seule authentifiée du registre exact, empty/partial/error, destination directe et texte sûr. Aucun score calculé.');
function element(tag){return {tag,children:[],style:{cssText:''},textContent:'',isConnected:true,append(...x){this.children.push(...x)}}}
for(const [response,expected] of [
 [{ok:true,json:async()=>({items:[],partial:false,source:'Journal réel'})},'Score non confirmé'],
 [{ok:true,json:async()=>({items:[],partial:true,source:'Journal réel'})},'Relevé incomplet : aucun total affiché.'],
 [{ok:true,json:async()=>({items:[{type:'paragraph',text:'<img onerror=alert(1)>'}],source:'Journal réel'})},'<img onerror=alert(1)>'],
 [{ok:false,json:async()=>({error:'Lecture Challenge indisponible'})},'Lecture Challenge indisponible']
]){
  const panel=element('section'),p=element('p');panel.querySelector=()=>p;
  let opened=false;const ctx={name:'☆ Challenge',split:1,d:panel,openModule(t){assert.equal(t,'Challenge');opened=true;},fetch:async(url)=>{assert.equal(url,'/api/modules/challenge');return response},document:{createElement:element},innerCard:(title,body)=>{const a=element('article');a.append({textContent:title},{textContent:body||''});return a}};
  vm.runInNewContext('(function(){'+challengeView+'})()',ctx);
  await new Promise(resolve=>setImmediate(resolve));assert.ok(opened);
  assert.ok(JSON.stringify([p,panel]).includes(expected));
}
console.log('Challenge : déclenchement via le bouton, état vide, partiel, panne et texte non interprété contrôlés.');
