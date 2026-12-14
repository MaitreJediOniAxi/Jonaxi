import assert from 'node:assert/strict';
import draft from '../dashboard-scope-proposal-data.js';
import {pilotageData} from '../dashboard-route.js';

const baseline={revision:'fixture-only',at:'2026-12-01T10:00:00.000Z',domains:draft.domains.map(row=>[row.domainId,row.domainId,0])};
const marker='DASHBOARD-BASELINE-V1 | ';
const block=(type,id,...pieces)=>({id,type,[type]:{rich_text:pieces.map(plain_text=>({plain_text}))}});
const ref=(type='paragraph',id='baseline')=>block(type,id,marker,JSON.stringify(baseline));
const page=(results,next_cursor=null)=>Response.json({results,has_more:next_cursor!==null,next_cursor});
const originalFetch=globalThis.fetch;
async function run(responses){
  const cursors=[];
  globalThis.fetch=async (u,o)=>{
    assert.equal(new URL(u).hostname,'api.notion.com');
    assert.equal(o.method??'GET','GET');
    assert.equal(o.headers.Authorization,'Bearer test-key');
    cursors.push(new URL(u).searchParams.get('start_cursor'));
    const fn=responses[cursors.length-1];
    if(!fn)throw new Error('unexpected extra read');
    return fn();
  };
  const out=await pilotageData({NOTION_TOKEN:'test-key'},(body,status=200)=>({body,status}));
  assert.equal(cursors.length,responses.length);
  assert.doesNotMatch(JSON.stringify(out),/test-key|never echo/);
  return {...out,cursors};
}
try{
  const okay = await run([()=>page([block('paragraph','one','not a record')],'two'),()=>new Response('never echo',{status:503}),()=>page([ref('code')])]);
  assert.deepEqual(okay.cursors,[null,'two','two']);
  assert.equal(okay.status,200);assert.equal(okay.body.view.domains.length,24);assert.equal(okay.body.view.verifiedPercent,null);
  assert.equal((await run([()=>page([ref()])])).status,200);
  assert.equal((await run([()=>{throw new TypeError('never echo')},()=>page([ref()])])).status,200);
  assert.equal((await run([()=>new Response(null,{status:503}),()=>new Response(null,{status:503})])).body.reason,'projects-unavailable');
  assert.equal((await run([()=>new Response(null,{status:429})])).body.reason,'projects-busy');
  assert.equal((await run([()=>new Response(null,{status:403})])).body.reason,'projects-access');
  assert.equal((await run([()=>page([ref(),ref('code','second')])])).body.reason,'reference-ambiguous');
  assert.equal((await run([()=>page([ref()],'two'),()=>page([ref()])])).body.reason,'projects-incomplete');
  assert.equal((await run([()=>page([ref()],'loop'),()=>page([], 'loop')])).body.reason,'projects-incomplete');
  assert.equal((await run([()=>Response.json({results:[ref()]})])).body.reason,'reference-unverifiable');
  console.log('Ten register scenarios: bounded retry, exact cursor, two block types, no partial or conflicting report and no score.');
}finally{globalThis.fetch=originalFetch;}
