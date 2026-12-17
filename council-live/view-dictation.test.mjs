import test from 'node:test';
import assert from 'node:assert/strict';
import {liveView} from './view.mjs';
function setup(recognition){
 let focus=0,sends=0,closes=0;const cells=new Map(),events={};
 const el=id=>{if(!cells.has(id))cells.set(id,{value:'',children:[],textContent:'',disabled:true,attrs:{},
  setAttribute(n,v){this.attrs[n]=v},focus(){focus++},replaceChildren(){this.children=[]}});return cells.get(id)};
 const document={body:{dataset:{councilDictation:'on'}},getElementById:el,querySelectorAll:()=>[]};
 const window={SpeechRecognition:recognition,addEventListener:(name,f)=>{events[name]=f}};
 return {el,events,document,window,fetch:async(url,opts)=>{
  if(opts.method==='POST')sends++;
  return Response.json({items:[],cursor:0,more:false});
 },parent:{postMessage(){closes++}},stats:()=>({focus,sends,closes})};
}
async function run(h){
 const html=await liveView({dictationEnabled:true}).text();
 assert.match(html,/data-council-dictation="on"/);
 const s=html.match(/<script nonce="[a-f0-9]+">([\s\S]*?)<\/script>/)?.[1];assert.ok(s);
 new Function('document','fetch','window','parent','location',s)(h.document,h.fetch,h.window,h.parent,{origin:'https://fixture.test'});
 await new Promise(setImmediate);
 assert.equal(h.el('mic').disabled,false);
}
test('French dictation appends text without sending and ignores a callback after returning',async()=>{
 let active;class Speech{constructor(){active=this;}start(){}abort(){this.aborted=true;}}
 const h=setup(Speech);await run(h);
 h.el('draft').value='Déjà écrit';h.el('mic').onclick();
 assert.equal(active.lang,'fr-FR');assert.equal(h.el('mic').attrs['aria-pressed'],'true');
 const event={resultIndex:0,results:[{0:{transcript:' en français '},isFinal:true}]};
 active.onresult(event);assert.equal(h.el('draft').value,'Déjà écrit en français');assert.equal(h.stats().sends,0);
 h.el('back').onclick();assert.equal(active.aborted,true);active.onresult(event);
 assert.equal(h.el('draft').value,'Déjà écrit en français');assert.equal(h.stats().closes,1);
});
test('unavailable browser speech focuses the iPhone keyboard without sending',async()=>{
 const h=setup(undefined);await run(h);h.el('mic').onclick();
 assert.equal(h.stats().focus,1);assert.equal(h.stats().sends,0);
 assert.match(h.el('status').textContent,/micro du clavier iPhone/);
});
test('denied browser permission does not change or send a draft',async()=>{
 class Speech{start(){this.onerror({error:'not-allowed'});}abort(){}}
 const h=setup(Speech);await run(h);h.el('draft').value='À relire';h.el('mic').onclick();
 assert.equal(h.el('mic').attrs['aria-pressed'],'false');assert.equal(h.stats().focus,1);assert.equal(h.stats().sends,0);
 assert.equal(h.el('draft').value,'À relire');
});
