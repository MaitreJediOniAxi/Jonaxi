import {actionsToolsView} from '../web-shell/views/actions.mjs';import {webcrypto} from 'node:crypto';
import {workerSource} from './worker-source.mjs';
import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const w=workerSource(), start=w.indexOf("function recipeChecks(",w.indexOf('function actionExecutor(')),end=w.indexOf('function actionWho(',start);
const src=JSON.parse('"'+w.slice(start,end)+'"');
const mk=(tag)=>({tag,dataset:{},children:[],textContent:'',append(...a){this.children.push(...a)},setAttribute(){}});let sent=0,done=false;
const ctx=vm.createContext({document:{createElement:mk},location:{hostname:'jonaxi-test.damiendethoor.workers.dev'},sessionStorage:{getItem(key){return key.startsWith('joni-recipe-v1:')?'[]':null},setItem(){},removeItem(){}},fetch(){sent++}});
Object.assign(ctx,{setTimeout,clearTimeout,crypto:webcrypto,TextEncoder,Uint8Array});vm.runInContext(actionsToolsView.slice(0,actionsToolsView.indexOf('function actionExecutor'))+src,ctx);
const parts=['ACT-RECETTE-JONAXI-20261213','Axicron','Recette','À valider','info',...['PROJETS','ACTIONS','VEILLES','DIALOGUE','FICHES'].map(k=>'Test '+k+' : '+k+' :: Mode d’emploi')];
const steps=ctx.recipeChecks(parts);assert.equal(steps.length,5);assert.equal(ctx.recipeChecks([...parts,parts[5]]).length,0);
const tree=ctx.renderRecipeChecklist({id:'s',text:'r'},parts,steps,()=>{done=true},{});
const list=tree.children.find(e=>e.tag==='fieldset'),button=tree.children.find(e=>e.tag==='button');
assert.equal(button.disabled,true);assert.equal(list.children.length,6);
for(const [i,row] of list.children.slice(1).entries()){const box=row.children[0].children[0];box.checked=true;box.onchange();assert.equal(button.disabled,i<4);}
await button.onclick();assert.equal(sent,0);assert.equal(done,false);assert.ok(tree.children.at(-1).textContent.includes('simulée'));
let writes=0;ctx.location.hostname='jonaxi-api.damiendethoor.workers.dev';ctx.confirm=()=>true;ctx.fetch=async (url,o)=>{writes++;assert.deepEqual(JSON.parse(o.body).checked,['PROJETS','ACTIONS','VEILLES','DIALOGUE','FICHES']);return Response.json({ok:true});};
const prod=ctx.renderRecipeChecklist({id:'s',text:'r'},parts,steps,()=>{done=true},{});
const go=prod.children.find(e=>e.tag==='button');
await go.onclick();assert.equal(writes,0);
for(const row of prod.children.find(e=>e.tag==='fieldset').children.slice(1)){const box=row.children[0].children[0];box.checked=true;box.onchange();}
await go.onclick();assert.equal(writes,1);assert.equal(done,true);
console.log('Recette : cinq coches, validation unique, simulation sans écriture.');
