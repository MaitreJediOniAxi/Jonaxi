import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const raw=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const embedded=raw.slice(raw.indexOf('function renderRexCouncilAction('),raw.indexOf('function renderFreshCouncilSend('));
const source=JSON.parse('"'+embedded+'"');
const parts=['ACT-RECETTE-REX-CONSEIL-TEST-20261216','Axicron','titre','À valider','Exécutant : Damien','Demande-ID : conseil-realtime-p0-jalon6'];
const rows=['publication','axi','oni'].map((role,i)=>({role,sequence:i+1,text:'<fictif>',afterPublicationMs:i*1000}));
function setup(reads){
 const methods=[];let tick=0;
 const ctx={document:{createElement(tag){return {tag,isConnected:true,children:[],setAttribute(){},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x}}}},
  fetch:async(_url,opts)=>{const m=opts.method??'GET';methods.push(m);if(m==='POST')return {status:202};const v=reads.shift();return {ok:!!v,json:async()=>v};},
  performance:{now(){return ++tick;}},requestAnimationFrame:f=>f(),setTimeout:f=>f()
 };
 vm.createContext(ctx);vm.runInContext(source,ctx);return {render:ctx.renderRexCouncilAction,methods};
}
test('exact embedded panel sends once, reads twice after click, shows both replies and separate timing',async()=>{
 const x=setup([{fixture:true,status:'ready',items:[]},{fixture:true,status:'pending',items:rows.slice(0,2)},{fixture:true,status:'recorded',items:rows}]);
 const c=x.render(parts,'jonaxi-test.damiendethoor.workers.dev',true);
 await new Promise(setImmediate);
 assert.equal(c.children[3].disabled,false);
 await Promise.all([c.children[3].onclick(),c.children[3].onclick()]);
 assert.deepEqual(x.methods,['GET','POST','GET','GET']);
 assert.deepEqual(Array.from(c.children[2].children,e=>e.textContent),['Message fictif : <fictif>','Axi TEST : <fictif> (1.00 s après publication)','Oni TEST : <fictif> (2.00 s après publication)']);
 assert.match(c.children[5].textContent,/15 s.*Affichage depuis le clic/);
});
test('non-TEST, wrong Action, or missing session cannot show a send button enabled',async()=>{
 const x=setup([]);
 assert.equal(x.render(parts,'jonaxi-api.damiendethoor.workers.dev',true),null);
 assert.equal(x.render(parts,'jonaxi-test.damiendethoor.workers.dev',false),null);
 assert.equal(x.render(parts.slice(0,-1),'jonaxi-test.damiendethoor.workers.dev',true),null);
 const c=x.render(parts,'jonaxi-test.damiendethoor.workers.dev',true);
 await new Promise(setImmediate);
 assert.equal(c.children[3].disabled,true);assert.match(c.children[5].textContent,/Ne renvoie pas/);
});

test('reads the recorded fixture without POST and applies the 15 second server threshold',async()=>{
 for(const [ms,expected] of [[8030,/dans la limite de 15 s/],[15000,/dans la limite de 15 s/],[15001,/au-delà de 15 s/]]){
  const recorded={fixture:true,status:'recorded',items:rows.map((r,i)=>i===2?{...r,afterPublicationMs:ms}:r)};
  const x=setup([recorded,recorded]); const c=x.render(parts,'jonaxi-test.damiendethoor.workers.dev',true);
  await new Promise(setImmediate); await c.children[4].onclick(); await c.children[3].onclick();
  assert.deepEqual(x.methods,['GET','GET']); assert.equal(c.children[2].children.length,3);
  assert.equal(c.children[3].disabled,true); assert.match(c.children[5].textContent,expected);
 }
});
