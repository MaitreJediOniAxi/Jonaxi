import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {makeDispatch,postEvent} from './dispatch.mjs';
const now=Date.now(),turn='1'.repeat(32),key=Buffer.alloc(32,7),agent='axi';
const sub={agent,subscription_id:'sub_'+'a'.repeat(40),url:'https://connectors.api.openai.com/webhook/mcp-events/fixture',secret:'whsec_'+key.toString('base64'),expires_at:now+3600000};
test('native notification contains reference only; signed and confined to correct official receiver',async()=>{
 const dispatch=await makeDispatch(turn,agent,now);let count=0;
 const r=await postEvent(sub,dispatch,async(url,o)=>{
  count++;assert.equal(url,sub.url);assert.equal(o.redirect,'error');assert.equal(o.headers['X-MCP-Subscription-Id'],sub.subscription_id);
  const ts=o.headers['webhook-timestamp'],event=JSON.parse(o.body);
  const sig=createHmac('sha256',key).update(event.eventId+'.'+ts+'.'+o.body).digest('base64');
  assert.equal(o.headers['webhook-signature'],'v1,'+sig);
  assert.deepEqual(Object.keys(event.data).sort(),['agent','kind','token','turn']);assert.equal(event.data.agent,'axi');assert.equal(event.data.turn,turn);
  assert(!('message' in event.data));assert(!JSON.stringify(dispatch.record).includes(event.data.token));
  return new Response('',{status:200});
 },now);
 assert.equal(r.state,'accepted');assert.equal(count,1);
});
test('refuse wrong recipient, retired subscription, new data, or foreign URL; error is not retried',async()=>{
 const dispatch=await makeDispatch(turn,agent,now);let count=0;const f=async()=>{count++;throw Error('uncertain')};
 for(const s of [{...sub,agent:'oni'},{...sub,expires_at:now},{...sub,url:'https://example.org/webhook/mcp-events/fixture'}])assert.equal((await postEvent(s,dispatch,f,now)).state,'not_sent');
 assert.equal((await postEvent(sub,{...dispatch,event:{...dispatch.event,data:{...dispatch.event.data,message:'private'}}},f,now)).state,'not_sent');assert.equal(count,0);
 assert.equal((await postEvent(sub,dispatch,f,now)).state,'unconfirmed');assert.equal(count,1);
});
