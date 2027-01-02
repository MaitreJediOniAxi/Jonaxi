import test from 'node:test';import assert from 'node:assert/strict';import worker from '../worker.js';import {signature,hashBody} from '../bridge-shared.mjs';
const main='https://jonaxi-api.damiendethoor.workers.dev',key='a'.repeat(64),token='fixture-token-for-site-only',cookie={'Cookie':'__Host-jonaxi='+'f'.repeat(64)},env={JONAXI_COUNCIL_ORIGIN_VERIFIED:'true',JONAXI_PWA_ROUTING_ACTIVE:"true",JONAXI_PWA_CONSEIL_KEY:key,JONAXI_PWA_CONSEIL_SERVICE:token,JONAXI_PWA_PILOTAGE_KEY:key,JONAXI_PWA_PILOTAGE_SERVICE:token,AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:1}),run:async()=>({success:true})}}}}}};
let calls=0,redirectCode=0;
globalThis.fetch=async (url,opts)=>{
 calls++;const u=new URL(url),service=u.hostname.includes('conseil')?'conseil':'pilotage';assert.ok([ 'https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site','https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site'].includes(u.origin));assert.ok(u.pathname.startsWith('/pwa-bridge/'+service+'/'));if(opts.redirect==='error')throw new TypeError('fixture old runtime rejects redirect error');assert.equal(opts.redirect,'manual');assert.equal(opts.headers.Cookie,undefined);assert.equal(opts.headers['OAI-Sites-Authorization'],'Bearer '+token);const stamp=Number(opts.headers['X-Jonaxi-Bridge-Time']),nonce=opts.headers['X-Jonaxi-Bridge-Nonce'];assert.equal(opts.headers['X-Jonaxi-Bridge-Mac'],await signature(key,opts.method,u.pathname.replace('/pwa-bridge/'+service,'')+u.search,stamp,nonce,opts.headers['Content-Type']??'',await hashBody(opts.body??new ArrayBuffer(0))));
 if(redirectCode)return new Response('PRIVATE_FIXTURE',{status:redirectCode,headers:{Location:'https://example.invalid/rejected','Content-Type':'text/plain'}});
 if(u.pathname.endsWith('/'+service+'/'))return new Response("<html><body><script>fetch('/api/fil')</script><a href=\"https://jonaxi-api.damiendethoor.workers.dev/face\">Accueil</a></body></html>",{headers:{'Content-Type':'text/html'}});
 if(u.pathname.endsWith('/app.js'))return new Response("fetch('/api/pilotage')",{headers:{'Content-Type':'application/javascript'}});
 return Response.json({ok:true});
};
test('Council and Pilotage same origin, Face ID session and scoped routes',async()=>{const req=(path,headers=cookie,method='GET',body)=>worker.fetch(new Request(main+path,{method,headers,...(body?{body}:{})}),{...env,JONAXI_PWA_TRIPARTITE_ENABLED:'true'});
 const status=await(await req('/api/pwa-other-status')).json();assert.deepEqual(status,{conseil:true,pilotage:true});
 assert.equal((await req('/app/conseil/',{})).status,303);assert.equal((await req('/app/pilotage/api/pilotage',{})).status,401);assert.equal((await req('/app/conseil/mcp')).status,403);assert.equal((await req('/app/conseil/api/partenaires',cookie,'POST','{}')).status,403);assert.equal((await req('/app/conseil/api/fil',{...cookie,Origin:'https://evil.example'},'POST','{}')).status,403);assert.equal((await req('/app/pilotage/api/pilotage',{...cookie,Origin:main},'POST','{}')).status,403);assert.equal(calls,0);
 assert.equal((await req('/modules/conseil')).headers.get('Location'),main+'/face?open=conseil-pwa');assert.equal((await req('/modules/pilotage')).headers.get('Location'),main+'/face?open=pilotage-pwa');let r=await req('/app/conseil/');assert.equal(r.status,200);let text=await r.text();assert.match(text,/fetch\('\/app\/conseil\/api\/fil'/);assert.match(text,/pwaLock/);assert.doesNotMatch(text,new RegExp(token));assert.equal((await req('/app/conseil/api/relancer',{...cookie,Origin:main,'Content-Type':'application/json'},'POST','{"confirm":true}')).status,200);
 r=await req('/app/pilotage/app.js?v=26');assert.equal(await r.text(),"fetch('/app/pilotage/api/pilotage')");assert.equal((await req('/app/pilotage/app.js?evil=1')).status,403);assert.equal(calls,3);assert.equal((await req('/app/conseil/api/agents-work')).status,200);assert.equal((await req('/app/conseil/api/agents-work',{})).status,401);assert.equal(calls,4);assert.equal((await req('/app/conseil/api/liaison',{})).status,401);assert.equal((await req('/app/conseil/api/liaison',cookie,'POST','{}')).status,403);assert.equal((await req('/app/conseil/api/liaison/oni')).status,403);assert.equal((await req('/app/pilotage/api/liaison')).status,403);assert.equal((await req('/app/conseil/api/liaison')).status,200);assert.equal(calls,5);assert.equal((await req('/app/conseil/api/agents-missions')).status,200);assert.equal((await req('/app/conseil/api/agents-missions',{})).status,401);assert.equal((await req('/app/conseil/api/agents-missions?x=1')).status,403);assert.equal((await req('/app/pilotage/api/agents-missions')).status,403);assert.equal(calls,6);
});

test('Council and Pilotage manual redirect is rejected or keeps a safe same-origin recovery',async()=>{
 const get=path=>worker.fetch(new Request(main+path,{headers:cookie}),env);
 for(const [module,remote] of [['conseil','https://jonaxi-conseil-jedi.scentedivy65.chatgpt.site/'],['pilotage','https://jonaxi-cockpit-pilotage.scentedivy65.chatgpt.site/']]){
  redirectCode=302;const before=calls,r=await get('/app/'+module+'/');assert.equal(r.status,503);assert.equal(r.headers.get('Location'),null);assert.match(await r.text(),/Accueil JONAXI/);assert.equal(calls,before+1);
  redirectCode=307;const api=await get('/app/'+module+'/api/'+(module==='conseil'?'fil':'pilotage'));assert.equal(api.status,502);assert.equal(api.headers.get('Location'),null);assert.doesNotMatch(await api.text(),/PRIVATE_FIXTURE|example.invalid|fixture-token/);assert.equal(calls,before+2);
 }
 redirectCode=308;const before=calls,r=await worker.fetch(new Request(main+'/app/conseil/api/fil',{method:'POST',headers:{...cookie,Origin:main,'Content-Type':'application/json'},body:'{}'}),{...env,JONAXI_PWA_TRIPARTITE_ENABLED:'true'});
 assert.equal(r.status,502);assert.equal(r.headers.get('Location'),null);assert.equal(calls,before+1);redirectCode=0;
});

import {adapt} from '../pwa-other-gateway.mjs';
test('Conseil is the native entry to the existing distinct Axi dialogue, with no external redirect even before client script',()=>{const html='<body><nav aria-label="Navigation JONAXI"></nav><a class="dialogue" id="axiChat" href="https://jonaxi-dialogue-prive-axi.scentedivy65.chatgpt.site">Axicron</a><a href="https://fixture.example/">Unrelated</a></body>';const rendered=adapt('conseil',html);assert.match(rendered,/id="axiChat" href="\/app\/dialogue\/"/);assert.doesNotMatch(rendered,/href="https:\/\/jonaxi-dialogue-prive-axi/);assert.match(rendered,/href="https:\/\/fixture.example\/"/)});

import {otherGateway} from '../pwa-other-gateway.mjs';
test('Tripartite composer OFF by default, verified owner and same-origin; session expires while reading body',async()=>{
 const active={...env,JONAXI_PWA_TRIPARTITE_ENABLED:'true'},path='/app/conseil/api/liaison/maitre',ok=async()=>true,no=async()=>false,body=JSON.stringify({id:'b'.repeat(32),text:'synthetic fixture'});
 let upstream=0;
 const provider=async(url,o)=>{upstream++;assert.equal(new URL(url).pathname,'/pwa-bridge/conseil/api/liaison/maitre');assert.equal(o.redirect,'manual');assert.equal(o.headers.Cookie,undefined);return Response.json({ok:true},{status:201})};
 const rq=(e=active,owner=ok,h={},b=body,p=path)=>otherGateway(new Request(main+p,{method:'POST',headers:{Origin:main,'Content-Type':'application/json',...h},body:b}),e,ok,provider,'V1.49.165',owner);
 for(const args of [[env],[active,no],[active,ok,{Origin:'https://fixture.invalid'}],[active,ok,{Authorization:'Bearer fixture'}],[active,ok,{'X-Jonaxi-Bridge-Mac':'fixture'}],[active,ok,{},body,path+'?q=x'],[{...active,JONAXI_TEST_MODE:'true'}]])assert.equal((await rq(...args)).status,403);
 for(const value of [undefined,'false'])assert.equal((await rq({...active,JONAXI_COUNCIL_ORIGIN_VERIFIED:value})).status,503);assert.equal((await rq(active,ok,{},'x'.repeat(4097))).status,413);assert.equal(upstream,0);
 let count=0;assert.equal((await rq(active,async()=>++count===1)).status,401);assert.equal(count,2);assert.equal(upstream,0);
 assert.equal((await rq()).status,201);assert.equal(upstream,1);
 const shell=async()=>new Response('<body><script>const ready=/*PWA_TRIPARTITE_SITE_READY_V48*/false;fetch("/api/liaison/maitre")</script></body>',{headers:{'Content-Type':'text/html'}});
 for(const route of ['/app/conseil','/app/conseil/']){
  const get=async(e,owner)=>await(await otherGateway(new Request(main+route),e,ok,shell,'V1.49.165',owner)).text();
  assert.match(await get(active,ok),/\/\*PWA_TRIPARTITE_SITE_READY_V48\*\/true/);
  assert.match(await get(active,no),/\/\*PWA_TRIPARTITE_SITE_READY_V48\*\/false/);
  assert.match(await get(env,ok),/\/\*PWA_TRIPARTITE_SITE_READY_V48\*\/false/);
 }
});

// Release .157 cutover proof, synthetic only; no external request.
test('Council origin and composer ON in config; synthetic negative and positive matrix',async()=>{const {readFileSync}=await import('node:fs');const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));assert.equal(config.vars.JONAXI_COUNCIL_ORIGIN_VERIFIED,'true');assert.equal(config.vars.JONAXI_PWA_TRIPARTITE_ENABLED,'true');assert.equal(config.vars.JONAXI_CLAUDE_MCP_ENABLED,'false');assert.equal(config.keep_vars,true);for(const [e,o,t] of [[{},false,false],[{JONAXI_COUNCIL_ORIGIN_VERIFIED:'false',JONAXI_PWA_TRIPARTITE_ENABLED:'true',JONAXI_PWA_ROUTING_ACTIVE:'true'},false,false],[{JONAXI_COUNCIL_ORIGIN_VERIFIED:'true'},true,false],[{JONAXI_COUNCIL_ORIGIN_VERIFIED:'true',JONAXI_PWA_TRIPARTITE_ENABLED:'true',JONAXI_PWA_ROUTING_ACTIVE:'true'},true,true],[{JONAXI_COUNCIL_ORIGIN_VERIFIED:'true',JONAXI_PWA_TRIPARTITE_ENABLED:'true',JONAXI_PWA_ROUTING_ACTIVE:'true',JONAXI_TEST_MODE:'true'},false,false]]){const r=await worker.fetch(new Request(main+'/health/version'),e);assert.equal(r.status,200);const h=await r.json();assert.equal(h.councilOriginVerified,o);assert.equal(h.councilTripartiteEnabled,t);assert.equal(h.version,'V1.49.165');assert.equal(h.build,'stickers-pwa-free-off-01')}});

test('Conseil read-only stage denies every legacy and tripartite POST before request body or upstream',async()=>{const ok=async()=>true,readEnv={...env,JONAXI_PWA_TRIPARTITE_ENABLED:'false'};let reads=0;const provider=async(u,o)=>{reads++;assert.equal(o.method,'GET');return Response.json({ok:true})};for(const flag of [undefined,'false'])for(const p of ['/api/fil','/api/relancer','/api/liaison/maitre']){const r=new Request(main+'/app/conseil'+p,{method:'POST',headers:{Origin:main,'Content-Type':'application/json'},body:'{}'});assert.equal((await otherGateway(r,{...readEnv,JONAXI_PWA_TRIPARTITE_ENABLED:flag},ok,provider,'V1.49.165',ok)).status,403);assert.equal(r.bodyUsed,false)}assert.equal(reads,0);assert.equal((await otherGateway(new Request(main+'/app/conseil/api/liaison'),readEnv,ok,provider,'V1.49.165',ok)).status,200);assert.equal(reads,1)});

test('Stickers release OFF denies every PWA sticker entry before transport (synthetic only)',async()=>{
 const previous=globalThis.fetch;let sent=0;globalThis.fetch=async()=>{sent++;throw Error('Network forbidden')};
 try{const config=JSON.parse((await import('node:fs')).readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));assert.equal(Object.hasOwn(config.vars,'JONAXI_PWA_STICKERS_V1_ENABLED'),false);
 const paths=['/app/conseil/api/stickers-v1/messages','/app/dialogue/api/stickers-v1/messages/general','/app/oni/api/stickers-v1/messages','/app/conseil/api/stickers-v1/sheet','/app/dialogue/api/stickers-v1/sheet','/app/oni/api/stickers-v1/sheet','/app/pilotage/api/stickers-v1/messages'];
 for(const value of [undefined,'false','not-true','true'])for(const path of paths)for(const method of ['GET','POST']){const r=await worker.fetch(new Request(main+path,{method,headers:{...cookie,Origin:main,'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})}),{...env,JONAXI_PWA_ONI_ACTIVE:'true',JONAXI_PWA_STICKERS_V1_ENABLED:value});assert.equal(r.status,403,path+' '+method)}assert.equal(sent,0);
 }finally{globalThis.fetch=previous}
});
