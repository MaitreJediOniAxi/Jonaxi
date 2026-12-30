import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const source=readFileSync(new URL('../web-shell/theme-v8.mjs',import.meta.url),'utf8');
const css=source.slice(source.indexOf('export const themeV8Css = `')+27,source.indexOf('export const themeV8Script'));
const start=source.indexOf('function decorateV8Module(');
const fn=source.slice(start,source.indexOf('function installV8Layout()',start));
const titles=['Agenda','Résumé','Actions','Messagerie','Mails à traiter','Projets','Veilles','Réseaux sociaux','Dialogue JONAXI','Challenge','Conseil Jedi','Pilotage','Routines','Briefing vocal','Prochaine échéance'];
const routeIds={'Agenda':'jonaxi-agenda-module','Résumé':'jonaxi-resume-module','Actions':'jonaxi-actions-module','Messagerie':'jonaxi-messagerie-module','Mails à traiter':'mailToday','Projets':'jonaxi-projets-module','Veilles':'jonaxi-veilles-module','Réseaux sociaux':'jonaxi-reseaux-sociaux-module','Routines':'v8-routines','Briefing vocal':'voice','Prochaine échéance':'nextToday'};
class Node{
 constructor(tag,text='',className=''){this.tag=tag;this.textContent=text;this.className=className;this.dataset={};this.attributes={};this.children=[];this.isConnected=true;}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=[...nodes]}
 setAttribute(k,v){this.attributes[k]=v}
 showModal(){this.open=true}
 close(){this.open=false}
 querySelectorAll(){return []}
}
function fixture(title){
 const d=new Node('div'),h=new Node('h2',title),p=new Node('p','Chargement…'),back=new Node('button');
 const calls=[];const document={hidden:false,getElementById:id=>id?({click:()=>calls.push(id)}):null,querySelector:()=>({click:()=>calls.push('challenge')})};
 const ctx={d,v8Modules:{[title]:['Description longue','gold']},v8Element:(tag,txt,cls)=>new Node(tag,txt??'',cls??''),v8ReturnHome:null,document,v8Status:null,v8Calendar:()=>calls.push('calendrier'),window:{confirm:()=>true},maybeReloadVersion:async()=>{},jarvis:()=>calls.push('dialogue'),council:()=>calls.push('conseil'),openModule:()=>calls.push('reopen')};
 vm.runInNewContext(fn,ctx);ctx.decorateV8Module(title,back,h,p);
 return {d,h,p,back,calls,ctx};
}
for(const title of titles)test('Entête '+title+' préserve contenu, info et Actualiser',async()=>{
 const {d,h,p,calls}=fixture(title);const [header,status,dialog]=d.children;
 assert.equal(header.className,'v8-module-head');assert.equal(header.children[0],h);assert.equal(status,p);assert.equal(status.textContent,'Chargement…');assert.equal(dialog.tag,'dialog');
 const [info,refresh]=header.children[1].children;
 assert.equal(info.textContent,'ⓘ');assert.equal(refresh.textContent,'Actualiser');assert.equal(info.attributes['aria-label'],'Informations du module');
 if(title==='Actions'){assert.equal(header.dataset.compactModule,undefined);assert.equal(p.dataset.compactModuleStatus,undefined);assert.equal(refresh.attributes['aria-label'],undefined)}
 else{assert.equal(header.dataset.compactModule,'true');assert.equal(p.dataset.compactModuleStatus,'true');assert.equal(refresh.attributes['aria-label'],'Actualiser')}
 p.textContent='Notion HTTP 429';info.onclick();assert.equal(dialog.open,true);assert.equal(dialog.children[2].textContent,p.textContent);dialog.children[3].onclick();assert.equal(dialog.open,false);
 await refresh.onclick();assert.ok(calls.includes(routeIds[title]??({Challenge:'challenge','Dialogue JONAXI':'dialogue','Conseil Jedi':'conseil',Pilotage:'reopen'})[title]));
});
test('CSS compacte exclusivement entêtes non-Actions, statut lisible et accès tactile',()=>{
 assert.match(css,/\.panel>\.v8-module-head\[data-compact-module\]\{display:grid;grid-template-columns:minmax\(0,1fr\) auto/);
 assert.match(css,/\.panel>\.v8-module-head\[data-compact-module\] \.v8-module-actions button\{min-width:44px;min-height:44px/);
 assert.match(css,/\+p\[data-compact-module-status\]\{margin:-12px 0 0;padding:2px 0 6px;[^}]*font-size:11px;line-height:1\.3;overflow-wrap:anywhere;white-space:normal/);
 assert.match(css,/\+p\[data-compact-module-status\]:empty\{display:none!important\}/);
 assert.match(css,/@media\(max-width:360px\)\{\.panel>\.v8-module-head\[data-compact-module\]/);
 assert.match(css,/\.v8-module-refresh::after\{content:'↻';font-size:20px\}/);
});
