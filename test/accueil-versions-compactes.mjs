import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {releaseStatusScript} from '../web-shell/release-status.mjs';import {themeV8Css,themeV8Script} from '../web-shell/theme-v8.mjs';import {cockpitMarkup} from '../web-shell/cockpit.mjs';
const installed=/installedClientVersion='([^']+)'/.exec(releaseStatusScript)[1],next='V1.49.'+(Number(installed.split('.').at(-1))+1);
test('Accueil: versions condensées sans effacer le serveur ni le choix explicite de mise à jour',()=>{const d={hidden:true,querySelector:()=>null},label={textContent:'',attrs:{},setAttribute(k,v){this.attrs[k]=v}},button={hidden:true},ctx={d,label,button};vm.createContext(ctx);vm.runInContext(releaseStatusScript,ctx);vm.runInContext('releaseLabel=label;releaseButton=button;releaseText()',ctx);assert.match(label.textContent,/Serveur \?/);assert.equal(button.hidden,true);vm.runInContext('serverRelease=installedClientVersion;releaseText()',ctx);assert.equal(label.textContent,installed+' · Serveur ✓');assert.equal(button.hidden,true);assert.match(label.title,/Version chargée :/);assert.match(label.attrs['aria-label'],/Serveur :/);vm.runInContext('serverRelease='+JSON.stringify(next)+';releaseText()',ctx);assert.match(label.textContent,/→ \./);assert.equal(button.hidden,false);assert.ok(label.title.includes(next));d.hidden=false;vm.runInContext('releaseText()',ctx);assert.equal(label.textContent,'Version chargée : '+installed+' · Serveur : '+next);assert.equal(button.hidden,false)});
test('Accueil place le titre dans le cadre unique, garde Face ID et reparenting du même indicateur entre accueil et module; pied de page centré et compact',()=>{assert.match(themeV8Css,/\.mast\[hidden\]\{display:none!important\}/);assert.match(themeV8Css,/\.v8-footer\{flex-wrap:nowrap;justify-content:center/);assert.match(themeV8Script,/mast.hidden=false/);assert.match(cockpitMarkup(),/<header class="mast"><h1>JONAXI<\/h1>/);assert.doesNotMatch(themeV8Script,/ESPACE PRIVÉ · FACE ID/);assert.match(themeV8Script,/meta.replaceChildren\(secure\)/);assert.match(themeV8Script,/footer.insertBefore\(releaseHost,meta\)/);assert.match(themeV8Script,/d.before\(releaseHost\)/);assert.match(cockpitMarkup(),/Face ID ✓/);assert.match(cockpitMarkup(),/installedClientVersion/);assert.match(themeV8Css,/#jonaxi-release-status button:not\(\[hidden\]\)/)});
test('Conseil Accueil : un seul cadre cliquable, titres rapprochés et centrés et même typographie, triangle des trois portraits/Équipe conservés',()=>{
 const make=(tag,txt,cls)=>({tag,txt,cls,dataset:{},children:[],setAttribute(){},append(...nodes){this.children.push(...nodes)},replaceChildren(...nodes){this.children=nodes}});
 const councilBtn=make('button'),mast=make('header',null,'mast'),conversations=make('div'),cardText=(title,sub)=>[make('span',title,'v8-main'),make('span',sub,'v8-sub')];
 const document={createElement:tag=>make(tag)};
 const code=themeV8Script.slice(themeV8Script.indexOf('function v8Element('),themeV8Script.indexOf('const v8Modules='));
 const row=themeV8Script.slice(themeV8Script.indexOf(' const teamRow='),themeV8Script.indexOf(' const mailCount='));
 const ctx={make,cardText,councilBtn,mast,conversations,document};vm.createContext(ctx);vm.runInContext(code+row,ctx);
 assert.deepEqual(conversations.children,[councilBtn]);
 assert.equal(councilBtn.children.length,2);assert.equal(councilBtn.children[0],mast);
 const command=councilBtn.children[1];assert.equal(command.cls,'v8-home-command');assert.equal(command.tag,'span');
 const [team,title,subtitle]=command.children;
 assert.deepEqual(team.children.slice(0,3).map(x=>x.src),['/assets/agent-portrait/maitre','/assets/agent-portrait/axi','/assets/agent-portrait/oni']);
 assert.equal(team.children[3].txt,'Équipe');assert.equal(title.txt,'Conseil Jedi');assert.equal(subtitle.txt,'Centre de commandement');
 assert.match(themeV8Script,/councilBtn\.replaceChildren\(mast,command\);conversations\.append\(councilBtn\)/);
 assert.match(themeV8Script,/v8-conversations v8-home-unified/);
 assert.doesNotMatch(themeV8Script,/v8-home-duo|v8-single-conversation/);
 assert.match(themeV8Css,/\.v8-home-unified\{grid-template-columns:1fr/);
 assert.match(themeV8Css,/\.v8-home-unified #jonaxi-council-module\{display:grid!important;grid-template-columns:max-content max-content/);
 assert.match(themeV8Css,/\.v8-home-unified \.mast:not\(\[hidden\]\)\{display:block;grid-column:1;grid-row:1;align-self:baseline;min-width:0;margin:0;padding:0;border:0;background:transparent/);
 assert.match(themeV8Css,/\.v8-home-unified \.mast h1,\.v8-board \.v8-home-unified #jonaxi-council-module \.v8-main\{font-size:clamp\(17px,4\.5vw,20px\);font-weight:750;line-height:1\.15;letter-spacing:\.015em/);
 assert.match(themeV8Css,/\.v8-home-unified #jonaxi-council-module \.v8-main\{grid-column:2;grid-row:1;align-self:baseline/);
 assert.match(themeV8Css,/\.v8-home-unified \.v8-home-command\{display:contents/);
 assert.match(themeV8Css,/@media\(max-width:350px\)\{\.v8-board \.v8-home-unified #jonaxi-council-module \.v8-portrait-row/);
 // Triangle explicite : Maître centré au sommet, Axi et Oni alignés dessous.
 assert.match(themeV8Css,/\.v8-home-unified #jonaxi-council-module \.v8-portrait-row\{grid-column:1 \/ -1;grid-row:2;display:grid/);
 assert.match(themeV8Css,/img\[data-agent=maitre\]\{grid-column:2 \/ 4;grid-row:1/);
 assert.match(themeV8Css,/img\[data-agent=axi\],.*img\[data-agent=oni\]\{grid-row:2;width:22px;height:22px;margin:0/);
 assert.match(themeV8Css,/img\[data-agent=axi\]\{grid-column:2\}/);
 assert.match(themeV8Css,/img\[data-agent=oni\]\{grid-column:3\}/);

 assert.match(themeV8Css,/\.v8-home-unified #jonaxi-council-module \.v8-sub\{grid-column:1 \/ -1;grid-row:3/);
});
