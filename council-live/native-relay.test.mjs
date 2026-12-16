import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {explicitNativeDraft,nativeDraft,NativeRelayJournal} from './native-relay.mjs';
const a='a'.repeat(32),b='b'.repeat(32),t=1_000_000;
const msg={id:a,kind:'consigne',recipient:'axi',body:'Essai fictif : note seulement un point d’ergonomie.'};
function fileDb(file=':memory:'){
 const db=new DatabaseSync(file);
 const storage={sql:{exec(q,...args){if(q.startsWith('CREATE ')){db.exec(q);return {toArray:()=>[]};}const s=db.prepare(q);return {toArray:()=>s.columns().length?s.all(...args):(s.run(...args),[])};}},
 transactionSync(fn){db.exec('BEGIN');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}};
 return {relay:new NativeRelayJournal(storage),close:()=>db.close()};
}
test('only explicit addressee; no history, file, wildcard or embedded invocation',()=>{
 assert.equal(explicitNativeDraft('Bonjour',a),null);
 assert.equal(explicitNativeDraft('Oni dit de demander à @Axi : bonjour',a),null);
 assert.equal(explicitNativeDraft('@Axione bonjour',a),null);
 assert.deepEqual(explicitNativeDraft('@Oni, Bonjour',a),{id:a,recipient:'oni',kind:'message',body:'Bonjour'});
 assert.equal(nativeDraft({...msg,archive:'not allowed'}),null);
 assert.equal(nativeDraft({...msg,recipient:'all'}),null);
 assert.equal(nativeDraft({...msg,body:'🙂'.repeat(301)}),null);
});
test('a queued item is not received: only scoped agent can acknowledge and answer; no duplicate',()=>{
 const {relay:r,close}=fileDb();try{
 assert.equal(r.reserve(msg,t,false).status,'refused');
 assert.equal(r.reserve(msg,t,true).status,'queued');
 assert.equal(r.reserve(msg,t+1,true).status,'queued');
 assert.equal(r.reserve({...msg,recipient:'oni'},t+1,true).status,'conflict');
 assert.equal(r.reserve({...msg,body:'Un autre texte'},t+1,true).status,'conflict');
 assert.equal(r.status(a,t+1,false).status,'refused');
 assert.equal(r.offer(a,t+1,'oni'),null);
 assert.equal(r.answer(a,t+1,'axi','Réponse fictive').status,'refused');
 assert.deepEqual(r.offer(a,t+2,'axi'),{...msg,executionAuthorized:false});
 assert.deepEqual(r.offer(a,t+2,'axi'),{...msg,executionAuthorized:false});
 assert.equal(r.status(a,t+2,true).status,'queued');
 assert.equal(r.acknowledge(a,t+2,'oni').status,'refused');
 const ack=r.acknowledge(a,t+2,'axi');
 assert.deepEqual(r.acknowledge(a,t+3,'axi'),ack);
 assert.equal(r.status(a,t+3,true).status,'received');
 assert.equal(r.answer(a,t+4,'oni','Faux rôle').status,'refused');
 const reply=r.answer(a,t+4,'axi','Réponse fictive');
 assert.equal(reply.status,'answered');
 assert.deepEqual(r.answer(a,t+5,'axi','Réponse fictive'),reply);
 assert.equal(r.answer(a,t+5,'axi','Texte altéré').status,'conflict');
 assert.equal(r.status(a,t+5,true).answer,'Réponse fictive');
 }finally{close();}
});
test('exact receipt and answer persist after reopening; expiry never requeues',()=>{
 const dir=mkdtempSync(join(tmpdir(),'jonaxi-native-relay-'));
 const path=join(dir,'relay.db');let db=fileDb(path);
 try{
  db.relay.reserve(msg,t,true);
  db.relay.acknowledge(a,t+1,'axi');
  db.relay.answer(a,t+2,'axi','Réponse fictive');
  db.relay.reserve({...msg,id:b,recipient:'oni'},t,true);
  db.close();db=fileDb(path);
  assert.equal(db.relay.status(a,t+3,true).answer,'Réponse fictive');
  assert.equal(db.relay.offer(a,t+3,'axi'),null);
  const later=t+24*60*60*1000;
  assert.equal(db.relay.status(b,later,true).status,'expired');
  assert.equal(db.relay.reserve({...msg,id:b,recipient:'oni'},later,true).status,'expired');
  assert.equal(db.relay.offer(b,later,'oni'),null);
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});
