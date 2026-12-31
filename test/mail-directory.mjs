import test from 'node:test';import assert from 'node:assert/strict';
import {MAIL_PARENT_PAGE as parent,MAIL_DIRECTORY_PAGE as dir,readMailDirectory,readMailFolder,mailDirectoryRoute} from '../web-modules/mail-directory.mjs';import {messagerieRoute} from '../web-modules/messagerie.mjs';
const env={NOTION_TOKEN:'fixture-token',AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:true})}}}}}},epoch='bbbbbbbb-1111-2222-3333-444444444444',now=Date.parse('2026-12-30T16:30:00.000Z'),at=new Date(now-60000).toISOString(),folder='opaque-folder-1';
const page=i=>`aaaaaaa${i%10}-1111-2222-3333-${String(i).padStart(12,'0')}`;
const row=i=>({id:'opaque-mail-'+i,date:'Wed, 30 Dec 2026 10:00:00 +0000',subject:'Fixture '+i,sender:'Fictif',unread:i%2===0});
const block=(prefix,x)=>({type:'paragraph',paragraph:{rich_text:[{plain_text:prefix+JSON.stringify(x)}]}});
const chunk=(offset,items)=>block('MAIL-FOLDER-CHUNK-V1 | ',{epoch,folderId:folder,offset,items});
function fixture({count=120,folderAt=at,mutateManifest=x=>x,mutateChunks=x=>x,wrongParent=false,throttle=false,repeat=false}={}){
 const m=mutateManifest({at,epoch,folders:Array.from({length:41},(_,i)=>({id:i?'folder-'+i:folder,name:i?'Sous-dossier '+i:'00 — Actions/À traiter',pageId:page(i),total:i?null:count,unread:i?null:Math.ceil(count/2),complete:i===0,at:i?null:folderAt}))});
 const items=Array.from({length:count},(_,i)=>row(i));const parts=mutateChunks(count?[...Array.from({length:Math.ceil(count/100)},(_,i)=>chunk(i*100,items.slice(i*100,i*100+100)))]:[chunk(0,[])]);const calls=[],waits=[];
 const read=async(raw,o)=>{const u=new URL(raw);assert.equal(u.origin,'https://api.notion.com');assert.equal(o.method,'GET');assert.equal(o.redirect,'manual');assert.equal(o.headers.Authorization,'Bearer fixture-token');calls.push(u.pathname);const path=u.pathname;if(throttle&&calls.length===1)return new Response(null,{status:429,headers:{'Retry-After':'1'}});
 if(path===`/v1/pages/${dir}`)return Response.json({id:dir,parent:{type:'page_id',page_id:parent}});
 if(path===`/v1/pages/${page(0)}`)return Response.json({id:page(0),parent:{type:'page_id',page_id:wrongParent?parent:dir}});
 if(path===`/v1/blocks/${dir}/children`)return Response.json({results:[block('MAIL-DIRECTORY-V1 | ',m)],has_more:false,next_cursor:null});
 if(path===`/v1/blocks/${page(0)}/children`){if(repeat)return Response.json({results:[],has_more:true,next_cursor:'repeat'});const c=u.searchParams.get('start_cursor');return Response.json({results:c?parts.slice(1):parts.slice(0,1),has_more:!c&&parts.length>1,next_cursor:!c&&parts.length>1?'next':null})}
 throw Error('unexpected path');};return {calls,waits,opts:{now,read,wait:async(ms,s)=>{s.throwIfAborted();waits.push(ms)}}};
}
test('41 folders, progress may be incomplete but complete exact folder is available; pointers never exposed',async()=>{const f=fixture();const x=await readMailDirectory(env,f.opts);assert.equal(x.folders.length,41);assert.equal(x.folders[0].total,120);assert.equal(x.folders[1].complete,false);assert.equal(x.folders[1].total,null);assert.ok(!JSON.stringify(x).includes('pageId'));const q=await readMailFolder(env,{folder,epoch,offset:100},f.opts);assert.equal(q.items.length,20);assert.equal(q.nextOffset,null);assert.equal(q.folder.unread,60);assert.equal(q.stale,false);await assert.rejects(readMailFolder(env,{folder:'folder-1',epoch,offset:0},f.opts),{status:503});});
test('real empty folder requires explicit empty chunk',async()=>{const f=fixture({count:0});const q=await readMailFolder(env,{folder,epoch,offset:0},f.opts);assert.deepEqual(q.items,[]);assert.equal(q.folder.total,0);await assert.rejects(readMailFolder(env,{folder,epoch,offset:0},fixture({count:0,mutateChunks:()=>[]}).opts),{status:503});});
test('stale per folder independent of fresh manifest',async()=>{const f=fixture({folderAt:new Date(now-3600000).toISOString()});const q=await readMailFolder(env,{folder,epoch,offset:0},f.opts);assert.equal(q.stale,true);assert.equal(q.folder.stale,true);const d=await readMailDirectory(env,f.opts);assert.equal(d.stale,false);assert.equal(d.folders[0].stale,true);});
test('old epoch, missing folder, malformed offset, sibling pages fail closed',async()=>{const f=fixture();await assert.rejects(readMailFolder(env,{folder,epoch:'aaaaaaaa-2222-3333-4444-555555555555',offset:0},f.opts),{status:409});await assert.rejects(readMailFolder(env,{folder:'unlisted',epoch,offset:0},f.opts),{status:404});await assert.rejects(readMailFolder(env,{folder,epoch,offset:5},f.opts),{status:400});await assert.rejects(readMailFolder(env,{folder,epoch,offset:0},fixture({wrongParent:true}).opts),{status:503});});
test('duplicate ids, holes, wrong epoch, false count, unread discrepancy, cursor cycle reject whole folder',async()=>{for(const opts of [{mutateChunks:x=>[x[0],x[0]]},{mutateChunks:x=>[x[1]]},{mutateChunks:x=>[x[0],block('MAIL-FOLDER-CHUNK-V1 | ',{epoch:'other',folderId:folder,offset:100,items:[row(101)]})]},{mutateManifest:m=>(m.folders[0].total++,m)},{mutateManifest:m=>(m.folders[0].unread++,m)},{repeat:true}]){await assert.rejects(readMailFolder(env,{folder,epoch,offset:0},fixture(opts).opts),{status:503});}});
test('duplicate folder id or incomplete complete flag reject directory',async()=>{for(const opts of [{mutateManifest:m=>(m.folders[1].id=folder,m)},{mutateManifest:m=>(m.folders[1].complete=true,m)},{mutateManifest:m=>(m.folders[0].at=null,m)}])await assert.rejects(readMailDirectory(env,fixture(opts).opts),{status:503});});
test('bounded 429 retry honours official delay, no request mutation',async()=>{const f=fixture({throttle:true});await readMailDirectory(env,f.opts);assert.ok(f.waits.includes(1000));const bad={...f.opts,read:async()=>new Response(null,{status:429,headers:{'Retry-After':'60'}})};await assert.rejects(readMailDirectory(env,bad),{status:503});});
test('route strict params and owner gate',async()=>{const reply=(body,status=200)=>({body,status});const f=fixture();const base='https://owner.example/api/modules/messagerie';assert.equal((await mailDirectoryRoute(new Request(base+'?view=folder&folder='+folder+'&offset=0&epoch='+epoch+'&pageId=x'),env,reply,f.opts)).status,400);assert.equal((await messagerieRoute(new Request(base+'?view=directory'),env,'invalid',reply,f.opts)).status,401);assert.equal((await messagerieRoute(new Request(base+'?view=directory',{method:'POST'}),env,'a'.repeat(64),reply,f.opts)).status,405);assert.equal((await messagerieRoute(new Request(base+'?view=directory'),env,'a'.repeat(64),reply,f.opts)).status,200);});
test('read relay UI field absent OFF, wrong origin/owner, stale snapshot, missing migration or readiness; true only exact owner active source',async()=>{
 const f=fixture(),prod='https://jonaxi-api.damiendethoor.workers.dev/api/modules/messagerie',query='?view=folder&folder='+folder+'&offset=0&epoch='+epoch,reply=(body,status=200)=>({body,status});
 let readyCalls=0,ownerCalls=0;const active={...env,AUTH_DB:{prepare(q){assert.match(q,/SELECT.*jonaxi_mail_read_v1 LIMIT 0/);return {first:async()=>null}}},JONAXI_ENABLE_MAIL_READ_RELAY:'true',JONAXI_MAIL_READ_AGENT_SHA256:'a'.repeat(64),JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_ORIGIN:'https://jonaxi-mail-read.scentedivy65.chatgpt.site',JONAXI_MAIL_READ_SITE_SERVICE:'fixture-only-service'};
 const opts={...f.opts,owner:async()=>{ownerCalls++;return true},bridgeFetch:async(u,o)=>{readyCalls++;assert.equal(u,active.JONAXI_MAIL_READ_SITE_ORIGIN+'/mail-read-bridge/ready');assert.equal(o.redirect,'manual');return Response.json({ready:true})}};
 const get=(url,e=active,o=opts)=>mailDirectoryRoute(new Request(url),e,reply,o);
 for(const [url,e,o] of [[prod+'?view=directory',{...active,JONAXI_ENABLE_MAIL_READ_RELAY:'false'},opts],[prod+query,{...active,JONAXI_ENABLE_MAIL_READ_RELAY:'false'},opts],['https://other.invalid/api/modules/messagerie'+query,active,opts],[prod+query,active,{...opts,owner:async()=>false}],[prod+query,active,{...opts,owner:undefined}],[prod+query,{...active,AUTH_DB:{prepare(){throw Error('no migration')}}},opts]])assert.equal((await get(url,e,o)).body.readRelayEnabled,undefined);
 assert.equal(readyCalls,0);
 const old=fixture({folderAt:new Date(now-3600000).toISOString()});assert.equal((await get(prod+query,active,{...opts,...old.opts})).body.readRelayEnabled,undefined);
 assert.equal(readyCalls,0);
 const unavailable=await get(prod+query,active,{...opts,bridgeFetch:async()=>Response.json({ready:false})});assert.equal(unavailable.body.readRelayEnabled,undefined);assert.equal(unavailable.body.readRelayReason,'relay-unconfirmed');
 assert.equal((await get(prod+'?view=directory')).body.readRelayEnabled,true);
 assert.equal((await get(prod+query)).body.readRelayEnabled,true);
 assert.equal(readyCalls,2);
});
test('qualification explicitement owner PROD, disparition du bouton après existence de toute demande',async()=>{
 const f=fixture(),prod='https://jonaxi-api.damiendethoor.workers.dev/api/modules/messagerie',query='?view=folder&folder='+folder+'&offset=0&epoch='+epoch,reply=(body,status=200)=>({body,status});
 let occupied=false;const e={...env,AUTH_DB:{prepare(q){return {first:async()=>q.includes('LIMIT 1')&&occupied?{request_id:'fixture'}:null}}},JONAXI_ENABLE_MAIL_READ_RELAY:'qualification',JONAXI_MAIL_READ_AGENT_SHA256:'a'.repeat(64),JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_ORIGIN:'https://jonaxi-mail-read.scentedivy65.chatgpt.site',JONAXI_MAIL_READ_SITE_SERVICE:'fixture-only-service'};
 const opts={...f.opts,owner:async()=>true,bridgeFetch:async()=>Response.json({ready:true})};
 const get=(url)=>mailDirectoryRoute(new Request(url),e,reply,opts);
 for(const q of ['?view=directory',query]){const r=await get(prod+q);assert.equal(r.body.readRelayMode,'qualification');assert.equal(r.body.readRelayEnabled,true)}
 occupied=true;for(const q of ['?view=directory',query]){const r=await get(prod+q);assert.equal(r.body.readRelayEnabled,undefined);assert.equal(r.body.readRelayMode,undefined);assert.equal(r.body.readRelayReason,'qualification-used')}
});
test('accueil lightweight count is authenticated, uses only manifest, and normalizes compact Notion page ids',async()=>{
 const f=fixture({count:14,mutateManifest:m=>(m.folders[0].pageId=m.folders[0].pageId.replaceAll('-',''),m)}),reply=(body,status=200)=>({body,status});
 const request=new Request('https://owner.example/api/modules/messagerie?view=count');
 const r=await mailDirectoryRoute(request,env,reply,{...f.opts,owner:()=>{throw Error('must not probe relay')}});
 assert.equal(r.status,200);assert.deepEqual(r.body,{count:14,at,stale:false});assert.equal(f.calls.length,2);
 const q=await readMailFolder(env,{folder,epoch,offset:0},f.opts);assert.equal(q.items.length,14);
 const stale=fixture({count:0,folderAt:new Date(now-3600000).toISOString()});const old=await messagerieRoute(request,env,'a'.repeat(64),reply,stale.opts);assert.deepEqual(old.body,{count:0,at:new Date(now-3600000).toISOString(),stale:true});
 const duplicate=fixture({mutateManifest:m=>(m.folders[1].pageId=m.folders[0].pageId.replaceAll('-',''),m)});assert.equal((await messagerieRoute(request,env,'a'.repeat(64),reply,duplicate.opts)).status,503);
 assert.equal((await messagerieRoute(request,env,'invalid',reply,f.opts)).status,401);
});

test('diagnostic codes only for verified owner, no new bridge call or reason in OFF/non-owner',async()=>{
 const f=fixture(),prod='https://jonaxi-api.damiendethoor.workers.dev/api/modules/messagerie?view=directory',reply=(body,status=200)=>({body,status});
 let readyCalls=0;const e={...env,AUTH_DB:{prepare(){throw Error('migration absent')}},JONAXI_ENABLE_MAIL_READ_RELAY:'qualification',JONAXI_MAIL_READ_AGENT_SHA256:'a'.repeat(64),JONAXI_MAIL_READ_BRIDGE_KEY:'b'.repeat(64),JONAXI_MAIL_READ_SITE_ORIGIN:'https://jonaxi-mail-read.scentedivy65.chatgpt.site',JONAXI_MAIL_READ_SITE_SERVICE:'fixture-only-service'};
 const opts={...f.opts,owner:async()=>true,bridgeFetch:async()=>{readyCalls++;return Response.json({ready:true})}};
 const get=(e,o=opts)=>mailDirectoryRoute(new Request(prod),e,reply,o);
 assert.equal((await get(e)).body.readRelayReason,'schema');
 assert.equal((await get({...e,JONAXI_MAIL_READ_BRIDGE_KEY:''})).body.readRelayReason,'configuration');
 assert.equal((await get(e,{...opts,owner:async()=>false})).body.readRelayReason,undefined);
 assert.equal((await get({...e,JONAXI_ENABLE_MAIL_READ_RELAY:'false'})).body.readRelayReason,undefined);
 assert.equal(readyCalls,0);
});
