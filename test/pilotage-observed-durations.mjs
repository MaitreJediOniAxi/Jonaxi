import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readObservedDurations,projectObservedDurations} from '../observed-durations.mjs';
import {pilotageProjection,pilotageRoute} from '../pilotage.mjs';
import {pilotageSource,projectRecords,requestRegister} from '../projects.js';
const now=Date.parse('2026-01-02T10:00:00.000Z'),at=new Date(now).toISOString(),stamp=t=>new Date(t).toISOString();
const row={agent:'developpement',mission:'Fixture libellé auteur fictif',elapsedMs:2400,state:'done',at:stamp(now-1000),ref:'fixture-run-opaque-0001'};
const record={at,rows:[row]},block=(r,type='paragraph')=>({type,[type]:{rich_text:[{plain_text:'PILOTAGE-DUREES-OBSERVEES-V1 | '+JSON.stringify(r)}]}});
const empty={projects:[],modules:[],partial:false};
test('One complete stable marker, chronological exact observations; client never receives raw mission or reference',()=>{
 const second={...row,agent:'qualite',mission:'Contrôle qualité',state:'blocked',at:stamp(now-100),ref:'fixture-run-opaque-0002',elapsedMs:1};
 const value={at,rows:[row,second]},source=readObservedDurations([block(value,'code')]);
 assert.deepEqual(source,value);
 const x=projectObservedDurations(source,now);
 assert.deepEqual(x,{at,stale:false,rows:[{agent:'qualite',mission:'Contrôle qualité',state:'blocked',at:second.at,elapsedMs:1},{agent:'developpement',mission:'Développement',state:'done',at:row.at,elapsedMs:2400}]});
 assert.doesNotMatch(JSON.stringify(x),/fixture-run|libellé auteur|ref|ETA|score|somme/i);
 assert.deepEqual(projectObservedDurations(readObservedDurations([block({at,rows:[]})]),now),{at,stale:false,rows:[]});
 assert.equal(readObservedDurations([]),null);
 for(const mission of ['Fixture / autre sujet','https://example.invalid/private','fixture@example.invalid','bearer 0123456789']){const raw=readObservedDurations([block({at,rows:[{...row,mission}]})]);assert.ok(raw);const sanitized=projectObservedDurations(raw,now);assert.equal(sanitized.rows[0].mission,'Développement');assert.ok(!JSON.stringify(sanitized).includes(mission));}
 assert.equal(readObservedDurations([block(value),block(value)]),null);
 assert.equal(readObservedDurations([block(value),{type:'code',code:{rich_text:[{plain_text:'PILOTAGE-DUREES-OBSERVEES-V1 | malformed'}]}}]),null);
});
test('Reject whole snapshot for bad keys, agent/state/ref/duplicate, date or duration outside bounds, malformed labels',()=>{
 const variants=[{...row,agent:'unknown'},{...row,state:'active'},{...row,ref:'https://example.invalid'},{...row,elapsedMs:0},{...row,elapsedMs:900001},{...row,elapsedMs:1.5},{...row,elapsedMs:'10'},{...row,at:'2026-02-31T10:00:00Z'},{...row,at:stamp(now+1)},{...row,mission:''},{...row,mission:' fixture '},{...row,mission:'fixture\nline'},{...row,mission:'x'.repeat(121)},{...row,extra:'fixture'}];
 for(const v of variants)assert.equal(readObservedDurations([block({at,rows:[v]})]),null,JSON.stringify(v));
 assert.equal(readObservedDurations([block({at,rows:[row,{...row,agent:'oni'}]})]),null);
 assert.equal(readObservedDurations([block({at,rows:[row,{...row,at:row.at.replace('.000Z','Z'),ref:'fixture-distinct-ref'}]})]),null);
 assert.equal(readObservedDurations([block({at,rows:[{...row,at:'1970-01-01T00:00:00.001Z',elapsedMs:2}]})]),null);
 assert.equal(readObservedDurations([block({at:'1970-01-01T00:00:00.000Z',rows:[]})]),null);
 assert.equal(readObservedDurations([block({at,rows:Array.from({length:11},(_,i)=>({...row,ref:'fixture-'+i}))})]),null);
 assert.equal(readObservedDurations([block({at,rows:[row],extra:true})]),null);
 assert.equal(readObservedDurations([{...block(record),archived:true}]),null);
 assert.equal(readObservedDurations([{type:'code',code:{rich_text:[{plain_text:'PILOTAGE-DUREES-OBSERVEES-V1 | '},{plain_text:JSON.stringify(record)},{unknown:true}]}}]),null);
});
test('Historical observations remain dated after 90 minutes, future and partial source fail closed',()=>{
 assert.equal(projectObservedDurations(record,now+90*60000).stale,false);
 const old=projectObservedDurations(record,now+90*60000+1);assert.equal(old.stale,true);assert.equal(old.at,at);assert.equal(old.rows[0].elapsedMs,2400);
 assert.equal(projectObservedDurations(record,now-1),null);
 const p=pilotageProjection({...empty,observedDurationsRecord:record},now);assert.equal(p.observedDurations.rows[0].mission,'Développement');assert.equal(p.remainingEstimate,null);assert.equal(p.tasks.length,19);
 assert.equal(pilotageProjection(empty,now).observedDurations,null);
 assert.throws(()=>pilotageProjection({...empty,partial:true,observedDurationsRecord:record},now));
 assert.doesNotMatch(JSON.stringify(p),/fixture-run-opaque|libellé auteur/);
});
test('Exact existing Pilotage source paginates without widening normal projects projection or reading other pages',async()=>{
 const saved=globalThis.fetch;let calls=0;
 globalThis.fetch=async (url,options)=>{calls++;const u=new URL(url);assert.equal(u.origin,'https://api.notion.com');assert.match(u.pathname,/\/v1\/blocks\/[0-9a-f-]+\/children/);assert.equal(options.headers.Authorization,'Bearer fixture-notion-credential');return Response.json(calls===1?{results:[],has_more:true,next_cursor:'fixture-cursor'}:{results:[block(record)],has_more:false});};
 try{const source=await pilotageSource({NOTION_TOKEN:'fixture-notion-credential'});assert.equal(calls,2);assert.deepEqual(source.observedDurationsRecord,record);assert.equal(pilotageProjection(source,now).observedDurations.rows[0].mission,'Développement');assert.deepEqual(projectRecords([block(record)]),[]);assert.ok(requestRegister([block(record)],[]).every(m=>!m.requests.length));}finally{globalThis.fetch=saved}
});
test('Private scoped route returns only projected historical metadata, never refs or free labels; rejects unauthenticated',async()=>{
 const token='d'.repeat(64),env={PILOTAGE_READ_KEY_SHA256:createHash('sha256').update(token).digest('hex')};let calls=0;
 const url='https://jonaxi-api.damiendethoor.workers.dev/api/pilotage/live',load=async()=>{calls++;return {...empty,observedDurationsRecord:record}};
 assert.equal((await pilotageRoute(new Request(url),env,{load,now:()=>now})).status,404);assert.equal(calls,0);
 const r=await pilotageRoute(new Request(url,{headers:{Authorization:'Bearer '+token}}),env,{load,now:()=>now});assert.equal(r.status,200);const x=await r.json();assert.equal(x.observedDurations.rows[0].mission,'Développement');assert.doesNotMatch(JSON.stringify(x),/fixture-run|libellé auteur|fixture-notion-credential/);assert.equal(calls,1);
});
