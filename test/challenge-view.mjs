import test from 'node:test';
import assert from 'node:assert/strict';
import {projectChallenge,PREFIX} from '../web-modules/challenge-season.mjs';
import {challengeView} from '../web-shell/views/challenge.mjs';
class El{
 constructor(tag){this.tagName=tag;this.children=[];this.style={cssText:''};this.isConnected=true;this._text=''}
 append(...xs){this.children.push(...xs);}
 set textContent(x){this._text=String(x);this.children=[];}
 get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ')}
 set innerHTML(x){throw Error('HTML use forbidden')}
 querySelector(tag){return this.children.find(x=>x.tagName===tag)}
 descendants(){return [this,...this.children.flatMap(x=>x.descendants())]}
}
async function render(x){
 const d=new El('div'),document={createElement:t=>new El(t)};
 const openModule=(title,body)=>{const h=new El('h2'),p=new El('p');h.textContent=title;p.textContent=body;d.children=[h,p]};
 const innerCard=(title,body='')=>{const s=new El('section'),h=new El('h3');h.textContent=title;s.append(h);if(body){const p=new El('p');p.textContent=body;s.append(p)}return s};
 const fetch=async(url,options)=>{assert.equal(url,'/api/modules/challenge');assert.equal(options.cache,'no-store');return{ok:true,json:async()=>x}};
 new Function('name','d','document','fetch','openModule','innerCard','const split=name.indexOf(" ");'+challengeView)('★ Challenge',d,document,fetch,openModule,innerCard);
 await new Promise(r=>setImmediate(r));return d;
}
test('view code executes and displays provisional exact score, independent individuals, no mutation controls or links',async()=>{
 const source={type:'registre-prive',ref:'FIXTURE'};
 const row={saison:'2026-2027',type:'score',id:'FIX-SCORE',date:'2026-12-01',revision:1,etat:'provisoire',maitre:42,ia:7,axi:null,oni:3,versionRegles:null,source};
 const items=[{type:'paragraph',text:PREFIX+JSON.stringify(row)}],d=await render({items,partial:false,season:projectChallenge(items)});
 assert.match(d.textContent,/Score provisoire/);assert.match(d.textContent,/Maître Jedi 42/);assert.match(d.textContent,/IA collectif 7/);assert.match(d.textContent,/Onilya : 3/);
 assert.equal(d.descendants().filter(e=>['button','a','input','textarea','img'].includes(e.tagName)).length,0);
 assert.ok(d.descendants().some(e=>e.style.cssText.includes('repeat(2,minmax(0,1fr))')));
});
test('legacy fallback no numeric score and dangerous markup is literal text, partial suppresses numeric',async()=>{
 const raw={type:'paragraph',text:'Fiction score 99–98 <img src=x onerror=alert(1)>'},items=[raw];
 const d=await render({items,partial:false,season:projectChallenge(items)});
 assert.match(d.textContent,/Score non confirmé/);assert.match(d.textContent,/Maître Jedi —/);assert.match(d.textContent,/IA collectif —/);assert.match(d.textContent,/<img src=x/);assert.equal(d.descendants().filter(e=>e.tagName==='img').length,0);
 const old=await render({items,partial:false});assert.match(old.textContent,/Score non confirmé/);assert.match(old.textContent,/Fiction score 99–98/);
});
test('V2 half points rendered in French and remain independent of score',async()=>{
 const source={type:'registre-prive',ref:'FIXTURE'};
 const row={saison:'2026-2027',type:'score',id:'FIX-SCORE',date:'2026-12-01',revision:1,etat:'provisoire',maitre:42.5,ia:7,axi:0.5,oni:null,versionRegles:null,source};
 const event={saison:'2026-2027',type:'evenement',id:'FIX-EVENT',date:'2026-12-02',statut:'récompense',beneficiaire:'ia',agent:'oni',points:0.5,motif:'Motif fictif.',source,referenceEvenement:null,versionRegles:null};
 const items=[row,event].map(x=>({type:'paragraph',text:'CHALLENGE-JEDI-V2 | '+JSON.stringify(x)}));
 const d=await render({items,partial:false,season:projectChallenge(items)});
 assert.match(d.textContent,/Maître Jedi 42,5/);assert.match(d.textContent,/IA collectif 7/);assert.match(d.textContent,/Axilya : 0,5/);assert.match(d.textContent,/\+0,5 point/);assert.doesNotMatch(d.textContent,/IA collectif 7,5/);
});
