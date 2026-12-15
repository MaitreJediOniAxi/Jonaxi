import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const start=source.indexOf('function addCouncilPairing(');
const end=source.indexOf('function renderCouncilResumeCard(',start);
assert.ok(start>0&&end>start);
const script=JSON.parse('"'+source.slice(start,end)+'"');
const props={};const calls=[];const clipboard=[];const sessions=new Map();
class Element{
 constructor(tag){this.tagName=tag;this.textContent='';this.hidden=false;this.children=[];}
 append(...nodes){this.children.push(...nodes)}
 setAttribute(name,value){this[name]=value}
}
const child=(p,text)=>p.children.find(x=>x.textContent===text);
let canRead=false;
const context=vm.createContext({
 crypto,TextEncoder,Uint8Array,Date,JSON,btoa,atob,
 document:{createElement:tag=>new Element(tag)},
 sessionStorage:{getItem:k=>sessions.get(k)??null,setItem:(k,v)=>sessions.set(k,v),removeItem:k=>sessions.delete(k)},
 navigator:{clipboard:{writeText:async x=>clipboard.push(x)},credentials:{get:async()=>({toJSON:()=>({id:'simulated-test-key'})})}},
 fetch:async(path,req)=>{calls.push({path,body:JSON.parse(req.body)});return {ok:true,json:async()=>path.endsWith('/options')?{id:'one-time-challenge',options:{challenge:'YWJj'}}:{authenticated:true}}},
 showModelTestTranscript:async(card,before)=>{assert.ok(card.children.includes(before));return canRead;},props
});
vm.runInContext(script+'\nprops.mount=addCouncilPairing;',context);
const card=new Element('details'),help=new Element('p'),launch=new Element('button'),panel=new Element('div');
props.mount(card,help,launch,panel);
assert.equal(card.children.some(x=>x.tagName==='a'),false);
const pair=child(card,'Préparer l’accès temporaire');await pair.onclick();
assert.equal(calls.length,0);
const proof=JSON.parse([...sessions.values()][0]).proof;
const label=child(card,'Référence de recette (pas un code d’accès)');const fingerprint=label.children[0].value;
assert.match(fingerprint,/^[a-f0-9]{64}$/);assert.notEqual(fingerprint,proof);
await child(card,'Copier la référence').onclick();assert.deepEqual(clipboard,[fingerprint]);
const button=child(card,'Ouvrir avec Face ID');
await button.onclick();
assert.equal(calls.length,2);
assert.equal(calls[0].path,'/passkeys/login/options');
assert.equal(calls[1].path,'/passkeys/login/verify');
assert.equal(calls[1].body.councilDeviceProof,proof);
assert.ok(child(card,'Face ID réussi. L’accès temporaire au fil n’est pas encore ouvert.'));
assert.ok(sessions.size);
canRead=true;
await button.onclick();
assert.ok(child(card,'Conseil TEST ouvert. Les quatre messages ci-dessous sont fictifs.'));
assert.equal(sessions.size,0);
assert.ok(button.hidden);
console.log('Interface Actions : référence non secrète, même fiche, Face ID sans nouvel onglet et effacement local après ouverture.');
