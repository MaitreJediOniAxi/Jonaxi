import assert from "node:assert/strict";
import {openCouncilClient} from "./session-client.mjs";
const origin="https://jonaxi-test.damiendethoor.workers.dev";
let src,views=[],received=[],posts=[],fail=false;
class ES{
 constructor(url){this.url=url;src=this;this.readyState=0;}
 close(){this.readyState=2;}
 emit(seq,actor="axi",sseId=String(seq)){this.onmessage({data:JSON.stringify({seq,actor,body:"test "+seq,created_at:1}),lastEventId:sseId});}
}
assert.throws(()=>openCouncilClient({origin:"https://jonaxi-api.damiendethoor.workers.dev"}),/test-origin/);
assert.throws(()=>openCouncilClient({origin,initialCursor:-1}),/invalid-cursor/);
const c=openCouncilClient({origin,EventStream:ES,initialCursor:7,
 onMessage:x=>received.push(x.seq),onStatus:s=>views.push(s),makeId:()=>"test-id",
 fetchImpl:async(url,opt)=>{
  posts.push({url,opt});
  if(fail===true)throw new Error("transport lost");
  if(fail===403)return new Response("",{status:403});
  let v=JSON.parse(opt.body);
  return Response.json({event:{seq:10,client_id:v.clientId,body:v.body},replayed:posts.length>1},{status:201});
 }});
c.connect();
assert.equal(src.url.href,origin+"/api/p0/council?after=7");
src.onopen();src.emit(7);src.emit(8);src.emit(8);src.onerror();src.onopen();src.emit(9);
assert.deepEqual(received,[8,9]);
assert.equal(c.cursor(),9);
assert.deepEqual(views,["connecting","connected","reconnecting","connected"]);
fail=true;
assert.deepEqual(await c.send("bonjour"),{state:"unconfirmed",clientId:"test-id"});
assert.equal(posts.length,1);
fail=false;
assert.deepEqual(await c.send("bonjour","test-id"),{state:"committed",clientId:"test-id",seq:10,replayed:true});
assert.equal(posts[1].opt.credentials,"same-origin");
assert.equal(posts[1].opt.redirect,"error");
assert.equal(posts[0].opt.body,posts[1].opt.body);
assert.deepEqual(received,[8,9]);src.emit(10);src.emit(10);assert.deepEqual(received,[8,9,10]);
fail=403;assert.equal((await c.send("auth", "next")).state,"session-required");
c.close();src.emit(11);assert.deepEqual(received,[8,9,10]);
assert.equal(src.readyState,2);
await assert.rejects(c.send("later"),/invalid-or-busy/);
console.log("18 assertions passed: origin, ordered reconciliation, explicit resend, session and close.");

const gapSeen=[], gapStatus=[], queue=[];
const g=openCouncilClient({origin,EventStream:ES,
 scheduleRetry:(run,ms)=>{queue.push({run,ms,canceled:false});return queue.length-1;},
 cancelRetry:index=>{queue[index].canceled=true;},
 onMessage:x=>gapSeen.push(x.seq),onStatus:s=>gapStatus.push(s)});
g.connect();
src.onopen();src.emit(1);
const old=src;old.emit(3);old.emit(2);old.emit(3);
assert.deepEqual(gapSeen,[1]);assert.equal(g.cursor(),1);assert.equal(old.readyState,2);
assert.equal(queue[0].ms,400);queue[0].run();
assert.equal(src.url.href,origin+"/api/p0/council?after=1");
src.onopen();src.emit(2);src.emit(3);src.emit(3);
assert.deepEqual(gapSeen,[1,2,3]);assert.equal(g.cursor(),3);
const active=src;active.emit(4,"unknown");assert.equal(g.cursor(),3);
assert.equal(queue[1].ms,400);queue[1].run();
src.emit(5);assert.equal(queue[2].ms,800);queue[2].run();
src.emit(5);assert.equal(queue[3].ms,1200);queue[3].run();
src.emit(5);
assert.equal(queue.length,4);assert.equal(gapStatus.at(-1),"unavailable");
assert.equal(g.cursor(),3);g.close();
const stoppable=openCouncilClient({origin,EventStream:ES,
 scheduleRetry:run=>{queue.push({run,canceled:false});return queue.length-1;},
 cancelRetry:index=>{queue[index].canceled=true;}});
stoppable.connect();src.emit(2);stoppable.close();assert.equal(queue[4].canceled,true);
console.log("Sequence 1,3,2 now resumes at 1, replays 2 and 3 once, and bounds persistent retries.");
