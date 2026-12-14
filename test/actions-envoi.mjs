import assert from 'node:assert/strict';
import vm from 'node:vm';
import worker from '../worker.js';
import {draftFixtureAction,fixtureDraft} from '../action-drafts.js';
import {makeSignedReceipt,sendPlanFromCard,sendPresentation} from '../action-send.js';
const origin='https://jonaxi-test.damiendethoor.workers.dev',token='__Host-jonaxi='+'a'.repeat(64);
const env={JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture',AUTH_DB:{prepare(sql){assert.match(sql,/SELECT 1 FROM auth_sessions/);return {bind:()=>({first:async()=>({ok:true})})}}}};
let calls=0;
globalThis.fetch=async()=>{calls++;throw Error('Network forbidden in simulation')};
const call=(path,{body,auth=true,from=origin,settings=env}={})=>worker.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{...(auth?{Cookie:token}:{}),Origin:from,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),settings);
const read=await (await call('/api/action-drafts?id=simulation-draft')).json();
assert.equal(read.sendPlan.markRead,true);assert.equal(read.sendPlan.folder,'Immobilier (simulation)');
const draft=await fixtureDraft();
const payload={id:'simulation-draft',expected:draftFixtureAction,revision:draft.revision,folder:read.sendPlan.folder,markRead:true,confirm:'send-copy-and-file-read'};
const route='/api/action-send';
assert.equal((await call(route,{body:payload,auth:false})).status,401);
assert.equal((await call(route,{body:payload,from:'https://example.test'})).status,403);
assert.equal((await call(route,{body:{...payload,confirm:'just-review'}})).status,400);
assert.equal((await call(route,{body:{...payload,folder:'Dossier différent'}})).status,409);
const altFixture={...payload,folder:'Documents (simulation)',destination:'sim-documents'};
assert.equal((await call(route,{body:altFixture})).status,200);
assert.equal((await call(route,{body:{...altFixture,destination:'sim-appartement'}})).status,409);

assert.equal((await call(route,{body:{...payload,revision:'a'.repeat(64)}})).status,409);
assert.equal((await call(route,{body:{...payload,markRead:false}})).status,400);
const sim=await call(route,{body:payload});assert.equal(sim.status,200);assert.deepEqual(await sim.json(),{ok:true,simulation:true,sent:false,filed:false,markedRead:false});
const prod={...env,JONAXI_TEST_MODE:'false'};
assert.equal((await call(route,{body:payload,settings:prod})).status,503);
assert.equal((await call('/api/action-send/key',{auth:false,settings:prod})).status,503);
assert.deepEqual(sendPresentation([],prod),{available:false});
assert.equal(calls,0);
const p=['ACT-DRAFT-X','Axicron','Brouillon','À valider','Original iCloud : '+('x'.repeat(30)),'Dossier iCloud : '+('y'.repeat(30)),'Dossier affiché : Immobilier'];
assert.equal(sendPlanFromCard(p).markRead,true);
assert.equal(sendPlanFromCard([...p,'Dossier affiché : Autre']),null);
const kp=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
const b64=x=>Buffer.from(x).toString('base64');
const privateKey=b64(await crypto.subtle.exportKey('pkcs8',kp.privateKey));
const publicKey=b64(await crypto.subtle.exportKey('spki',kp.publicKey));
const receipt={intent:'send-one-approved-mail',revision:draft.revision,folder:'Immobilier',markRead:true};
const x=await makeSignedReceipt({privateKey,publicKey,receipt});
const verify=(data)=>crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},kp.publicKey,Buffer.from(x.signature,'base64url'),data);
assert.equal(await verify(Buffer.from(x.payload,'base64url')),true);
assert.equal(await verify(Buffer.from(JSON.stringify({...receipt,markRead:false}))),false);
const live={...prod,JONAXI_MAIL_RELAY_ENABLED:'true',JONAXI_MAIL_APPROVAL_PKCS8:privateKey,JONAXI_MAIL_APPROVAL_SPKI:publicKey};
const action='12345678-1234-1234-1234-123456789abc',draftId='12345678-1234-1234-1234-123456789abd';
const actPage='433c3da5-045b-8141-9889-cc9b4aa87084',mailPage='433c3da5-045b-8104-99a5-cec249b32ddd';
const altId='z'.repeat(30);const row=p.join(' | ')+' | Brouillon privé : '+draftId+' | Classements possibles : '+JSON.stringify([{id:altId,label:'Appartement'}]);let saved=null,writes=0;
const block=(parent,text)=>({parent:{page_id:parent},type:'paragraph',paragraph:{rich_text:[{plain_text:text}]}});
globalThis.fetch=async (target,init)=>{
  const u=new URL(target),id=u.pathname.split('/').at(-1);
  assert.equal(u.hostname,'api.notion.com');assert.equal(init.headers.Authorization,'Bearer fixture');
  if(id===action)return Response.json(block(actPage,row));
  if(id===draftId)return Response.json(block(mailPage,'MAIL-DRAFT-V1 | '+JSON.stringify({actionKey:'ACT-DRAFT-X',from:'f@example.test',to:['t@example.test'],subject:'Objet précis',body:'Texte complet.'})));
  assert.equal(u.pathname,'/v1/blocks/'+mailPage+'/children');
  if(init.method==='PATCH'){
    writes++;saved=JSON.parse(init.body).children[0].paragraph.rich_text[0].text.content;
    return Response.json({results:[{id:'one'}]});
  }
  return Response.json({results:saved?[block(mailPage,saved)]:[],has_more:false});
};
const realRead=await (await call('/api/action-drafts?id='+action,{settings:live})).json();
assert.equal(realRead.sendPlan.folder,'Immobilier');
const direct={...payload,id:action,revision:realRead.draft.revision,expected:row,folder:'Appartement',destination:altId};
assert.equal((await call(route,{settings:live,body:{...direct,folder:'Autre'}})).status,409);
const staged=await call(route,{settings:live,body:direct});
assert.equal(staged.status,200);assert.deepEqual(await staged.json(),{ok:true,queued:true,sent:false});
const savedTicket=JSON.parse(saved.slice(saved.lastIndexOf(' | ')+3));
assert.equal(await crypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},kp.publicKey,Buffer.from(savedTicket.signature,'base64url'),Buffer.from(savedTicket.payload,'base64url')),true);
const receiptData=JSON.parse(Buffer.from(savedTicket.payload,'base64url').toString('utf8'));
assert.deepEqual(receiptData.to,['t@example.test']);assert.equal(receiptData.folder,'Appartement');assert.equal(receiptData.destination,altId);assert.equal(receiptData.markRead,true);assert.match(receiptData.cardHash,/^[a-f0-9]{64}$/);
assert.equal((await (await call(route,{settings:live,body:direct})).json()).replayed,true);
assert.equal(writes,1);
const html=await (await call('/cockpit?fresh=1')).text();
for(const [,body] of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(body);
for(const label of ['Simuler l’envoi et le classement','Confirmer la simulation','original marqué lu','Aucun envoi ni changement dans iCloud'])assert.ok(html.includes(label),label);
// Exercise the exact iPhone sequence reported by the owner: approve text, then open send.
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(x=>x[1]).find(x=>x.includes('function draftReviewCard('));
const startUi=script.indexOf('function actionFilePicker('),endUi=script.indexOf('function openModule(',startUi);
const buildCard=script.slice(startUi,endUi);
class Elem {
  constructor(tag){this.tag=tag;this.children=[];this.textContent='';this.isConnected=true;this.disabled=false;this.events={};this.style={};}
  append(...els){for(const x of els){x.parent=this;this.children.push(x)}}
  prepend(...els){for(const x of els)x.parent=this;this.children.unshift(...els);}
  replaceChildren(...els){for(const x of this.children)x.parent=null;this.children=[];this.append(...els)}
  remove(){if(this.parent){this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}}
  addEventListener(name,fn){this.events[name]=fn}
  setAttribute(k,v){this[k]=v}
  focus(){}
  descendants(){return this.children.flatMap(x=>[x,...x.descendants()])}
  querySelectorAll(tag){return this.descendants().filter(x=>x.tag===tag)}
  querySelector(){return null}
  async click(){if(!this.disabled&&this.onclick)return this.onclick()}
}
async function uiCase({sim,decision,fail=false,changeFolder=false}){
  const before=sim?draftFixtureAction:'ACT-DRAFT-X | Axicron | Relire | À valider | Brouillon privé';
  const after=before.replace('À valider','Approuvé')+' | Révision signée';
  const reads=[];
  const opts={document:{createElement:t=>new Elem(t),createTextNode:t=>Object.assign(new Elem('#text'),{textContent:t})},actionWho:()=>new Elem('p'),refreshActionCount:()=>{},encodeURIComponent,fetch:async(url,request)=>{
    if(url.startsWith('/api/action-drafts'))return Response.json({draft:changeFolder?draft:{...draft,body:'Bonjour. Voici mon retour.'},sendPlan:{available:true,simulation:sim,folder:'Immobilier',destination:'initial',options:[{label:'Immobilier',id:'initial'},{label:'Appartement',id:'alternative'}],markRead:true}});
    reads.push([url,JSON.parse(request.body)]);
    if(url==='/api/modules/actions')return fail?Response.json({error:'Erreur simulée'},{status:502}):Response.json({ok:true,...(sim?{}:{actionText:after})});
    if(url==='/api/action-send')return fail?Response.json({error:'Erreur simulée'},{status:502}):Response.json({ok:true,simulation:sim,sent:false});
    throw Error('Route imprévue');
  }};
  const fn=vm.runInNewContext(buildCard+';draftReviewCard',opts),item={id:sim?'simulation-draft':'12345678-1234-1234-1234-123456789abc',text:before};
  const card=fn(item,before.split(' | '));card.open=true;await card.events.toggle();
  const button=n=>card.querySelectorAll('button').find(x=>x.textContent===n||x['aria-label']===n);
  const label=sim?'Simuler l’envoi et le classement':'Envoyer et classer';
  assert.ok(button(label));assert.equal(button(label).disabled,false);
  assert.equal(button('Refuser'),undefined);assert.equal(button('Valider le texte'),undefined);
  if(decision==='modify'){
    await button('Demander une modification').click();
    await button('Annuler').click();assert.equal(reads.length,0);
    await button('Demander une modification').click();
    await button('Envoyer la demande de modification').click();assert.equal(reads.length,0);
    card.querySelectorAll('textarea')[0].value='Préciser le délai';
    await button('Envoyer la demande de modification').click();
    assert.equal(button(label),undefined);assert.equal(reads.length,1);
    assert.equal(reads[0][0],'/api/modules/actions');assert.equal(reads[0][1].status,'À revoir');
    assert.equal(reads[0][1].proposal,'Préciser le délai');return;
  }
  if(changeFolder){const picker=card.querySelectorAll('select')[0];assert.ok(picker);picker.value='alternative';picker.onchange();}
  assert.equal(card.descendants().some(e=>e.textContent.startsWith('Ce brouillon annonce une pièce jointe.')),sim&&changeFolder);
  if(sim){const picker=card.querySelectorAll('input')[0];assert.equal(picker.type,'file');assert.ok(button('Joindre un fichier'));picker.files=[{name:'plan-test.pdf',size:1024}];picker.onchange();}
  else assert.equal(button('Joindre un fichier'),undefined);
  await button(label).click();
  assert.ok(card.querySelectorAll('dialog').length);
  if(sim)assert.ok(card.querySelectorAll('dialog')[0].descendants().some(e=>e.textContent==='Pièce jointe (simulation) : plan-test.pdf'));
  await button('Annuler').click();assert.equal(reads.length,0);
  await button(label).click();
  await button(sim?'Confirmer la simulation':'Confirmer l’envoi et le classement').click();
  assert.equal(reads.length,1);assert.equal(reads[0][0],'/api/action-send');
  assert.equal(reads[0][1].expected,before);assert.ok(!JSON.stringify(reads[0][1]).includes('plan-test.pdf'));assert.equal(reads[0][1].markRead,true);
  assert.equal(reads[0][1].folder,changeFolder?'Appartement':'Immobilier');
  assert.equal(reads[0][1].destination,changeFolder?'alternative':'initial');
  if(fail){assert.ok(button('Annuler'));await button('Annuler').click();assert.equal(button(label).disabled,false);}

}
await uiCase({sim:true,decision:'approve',changeFolder:true});
await uiCase({sim:false,decision:'approve'});
await uiCase({sim:true,decision:'modify'});
await uiCase({sim:true,decision:'approve',fail:true});
console.log('Actions envoi/classement/lu : simulation sans effet, refus hors session et signature testés.');
