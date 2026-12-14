import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import worker from '../worker.js';
const source=await fs.readFile(new URL('../worker.js',import.meta.url),'utf8');
const start=source.indexOf('function draftReviewCard('), end=source.indexOf('function selfMailTestCard(',start);
assert.ok(end>start);
const actual=JSON.parse('"'+source.slice(start,end)+'"');
const TEST='https://jonaxi-test.damiendethoor.workers.dev',ALT='https://example.invalid';
const env={JONAXI_TEST_MODE:'true',AUTH_DB:{prepare(){return {bind(){return {first:async()=>({ok:true})}}}}}};
const route=(origin,path,enabled,auth)=>worker.fetch(new Request(origin+path,{headers:auth?{Cookie:'__Host-jonaxi='+'0'.repeat(64)}:{}}),{...env,JONAXI_TEST_MODE:String(enabled)});
function node(tag,text){return {tag,textContent:text,style:{},listeners:{},children:[],isConnected:true,addEventListener(k,f){this.listeners[k]=f;},setAttribute(){},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes;}};}
const document={createElement:node,createTextNode:text=>node('#text',text)};
for(const [origin,enabled,auth,expect] of [[TEST,true,true,true],[TEST,true,false,false],[TEST,false,true,false],[ALT,true,true,false]]){
 const requests=[];
 const context={document,actionWho:()=>node('span'),refreshActionCount:()=>{},encodeURIComponent,fetch:async(path,o={})=>{assert.equal(o.method??'GET','GET');requests.push(path);return route(origin,path,enabled,auth)}};
 const card=vm.runInNewContext(actual+';draftReviewCard({id:"simulation-draft",text:"Simulation"},["ACT","Axicron","Brouillon fictif","À valider"],()=>{})',context);
 card.open=true;await card.listeners.toggle();
 const explore=n=>[n,...n.children.flatMap(explore)];
 const links=explore(card).filter(n=>n.tag==='a'&&n.href==='/test/piece-jointe-fictive');
 assert.equal(links.length,expect?1:0);
 assert.deepEqual(requests,['/api/action-drafts?id=simulation-draft']);
 if(expect){const page=await route(origin,links[0].href,enabled,auth);assert.equal(page.status,200);assert.match(page.headers.get('Content-Security-Policy'),/connect-src 'none'/);}
}
console.log('Carte Actions exécutée : lien exact présent uniquement sur la simulation authentifiée TEST. Aucun POST.');
