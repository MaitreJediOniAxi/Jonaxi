import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {CouncilLedger,makeCouncilEndpoint} from './council-transport.mjs';
const dir=mkdtempSync(join(tmpdir(),'jonaxi-p0-')), file=join(dir,'events.sqlite');
let db, ledger;
function reopen(){
 db?.close();db=new DatabaseSync(file);db.exec('PRAGMA synchronous=FULL');
 const storage={sql:{exec(sql,...args){
  if(sql.startsWith('CREATE ')){db.exec(sql);return {toArray:()=>[]};}
  const s=db.prepare(sql);return {toArray:()=>s.all(...args)};
 }},transactionSync(cb){db.exec('BEGIN IMMEDIATE');try{const x=cb();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}};
 ledger=new CouncilLedger({storage});
}
reopen();
const origin='https://test.invalid';
let revoked=false;
const endpoint=makeCouncilEndpoint({origin,councilId:'synthetic',authenticate:async req=>{
 const actor=req.headers.get('x-fixture');return actor==='master'||actor==='axi'&&!revoked?{actor}:null;
},authorize:p=>!!p,ledgerFor:()=>({fetch:(a,b)=>ledger.fetch(new Request(a,b))}),pollMs:25,streamMs:4000});
const req=(actor,body,id,opts={})=>endpoint(new Request(origin+'/api/p0/council'+(opts.query??''),{method:body===undefined?'GET':'POST',headers:{'x-fixture':actor,...(body===undefined?{}:{'content-type':'application/json',origin:opts.origin??origin}),...opts.headers},body:body===undefined?undefined:JSON.stringify({body,clientId:id,actor:'not-a-trusted-identity'})}));
const stream=async(actor,opts)=>{const res=await req(actor,undefined,undefined,opts);assert.equal(res.status,200);return res.body.getReader();};
const see=async rd=>{const decoder=new TextDecoder();while(true){const k=await rd.read();if(k.done)return null;const p=decoder.decode(k.value).split('\n').find(l=>l.startsWith('data: '));if(p)return JSON.parse(p.slice(6));}};
let assertions=0;const eq=(a,b)=>{assert.equal(a,b);assertions++};
try{
 eq((await req('unknown','text','zero')).status,403);
 eq((await req('master','text','zero',{origin:'https://other.invalid'})).status,403);
 eq((await req('master',undefined,undefined,{query:'?after=-1'})).status,400);
 eq((await req('master',' ','invalid')).status,400);
 eq((await req('master','x'.repeat(65537),'oversize')).status,400);
 const ax=await stream('axi'), ma=await stream('master'), times=[];
 for(let i=1;i<=30;i++){
  const writer=i%2?'master':'axi', start=performance.now();
  const res=await req(writer,'fictif-'+i,'event-'+i);eq(res.status,201);
  const a=await res.json();eq(a.event.actor,writer);eq(a.event.seq,i);
  const seen=await Promise.all([see(ax),see(ma)]);eq(seen[0]?.seq,i);eq(seen[1]?.seq,i);
  times.push(performance.now()-start);
 }
 eq((await req('axi','fictif-30','event-30')).status,200);
 eq((await req('axi','autre','event-30')).status,409);
 await Promise.all([ax.cancel(),ma.cancel()]);reopen();
 const replay=await stream('master',{headers:{'Last-Event-ID':'28'}});
 eq((await see(replay)).seq,29);eq((await see(replay)).seq,30);
 eq((await req('axi','reconnexion','event-31')).status,201);
 eq((await see(replay)).seq,31);await replay.cancel();
 const stop=await stream('axi');revoked=true;
 const stopped=await stop.read();eq(stopped.done,false);
 eq((await stop.read()).done,true);
 const sorted=times.sort((a,b)=>a-b);
 console.log(JSON.stringify({assertions,events:31,pairedRoundTripP95Ms:sorted[Math.ceil(sorted.length*.95)-1],maxMs:sorted.at(-1),mode:'local SQLite and ReadableStream; no internet or live credentials'}));
}finally{db.close();rmSync(dir,{recursive:true,force:true});}
