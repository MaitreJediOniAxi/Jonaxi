const assert=require("node:assert/strict"), fs=require("node:fs"), http=require("node:http");
const {chromium,devices}=require("playwright");
let i=0;
const events=[], resumeRequests=[], streams=new Set(), files=new Set(["session-client.mjs","council-view.mjs","wire.mjs"]);
const sse=(res,e)=>res.write("id: "+e.seq+"\ndata: "+JSON.stringify(e)+"\n\n");
const server=http.createServer(async(req,res)=>{
 const u=new URL(req.url,"http://127.0.0.1");
 if(u.pathname==="/api/p0/council"&&req.method==="POST"){
  const parts=[]; for await(const part of req)parts.push(part);
  const x=JSON.parse(Buffer.concat(parts)); let entry=events.find(e=>e.client_id===x.clientId);
  if(!entry){entry={seq:++i,actor:"master",body:x.body,client_id:x.clientId};events.push(entry);for(const r of streams)sse(r,entry);}
  return res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({event:entry}));
 }
 if(u.pathname==="/api/p0/council"){
  res.writeHead(200,{"content-type":"text/event-stream","cache-control":"no-store"});res.write("retry: 400\n: ready\n\n");
  resumeRequests.push(req.headers["last-event-id"]??null);
  streams.add(res);res.on("close",()=>streams.delete(res));
  for(const e of events)if(e.seq>Number(req.headers["last-event-id"]||u.searchParams.get("after")||0))sse(res,e);
  return;
 }
 if(u.pathname==="/"){return res.writeHead(200,{"content-type":"text/html; charset=utf-8"}).end(fs.readFileSync("index.html"));}
 if(u.pathname==="/face")return res.end("Retour TEST");
 const file=u.pathname.slice(1);
 if(files.has(file))return res.writeHead(200,{"content-type":"text/javascript"}).end(fs.readFileSync(file));
 res.writeHead(404).end();
});
(async()=>{
 await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve)); 
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.CHR_BIN||"/usr/bin/chromium",args:["--no-sandbox"]});
  const base="http://127.0.0.1:"+server.address().port;
  const ctx=await browser.newContext({...devices["iPhone 13"],defaultBrowserType:"chromium"});
  await ctx.addInitScript(()=>{
   const Native=EventSource;
   const local=x=>new URL(x.pathname+x.search,location.origin);
   globalThis.__LOCAL_ONLY_FIXTURE__={origin:"https://jonaxi-test.damiendethoor.workers.dev",EventStream:class extends Native{constructor(u){super(local(u))}},fetchImpl:(u,c)=>fetch(local(u),c)};
  });
  const a=await ctx.newPage(),b=await ctx.newPage();const issues=[];
  for(const p of [a,b])p.on("pageerror",e=>issues.push(e.message));
  await Promise.all([a.goto(base),b.goto(base)]);
  for(const p of [a,b])await p.locator("#connection").getByText("Connecté",{exact:true}).waitFor();
  assert.equal(await a.locator(".agents img").count(),5);
  assert.equal(await a.locator("#find,#search,nav").count(),0);
  assert.equal(await a.locator("#send svg").count(),1);
  assert.equal(await a.locator("#messages article").count(),0);
  const sample="<b>message de recette fictif</b>";
  await a.locator("#draft").fill(sample);
  await a.locator("#send").click();
  for(const p of [a,b]){
   await p.locator(".bubble").getByText(sample,{exact:true}).waitFor();
   assert.equal(await p.locator(".bubble b").count(),0);
   assert.equal(await p.locator(".bubble").count(),1);
  }
  assert.equal(events.length,1);
  await b.reload();
  await b.locator(".bubble").getByText(sample,{exact:true}).waitFor();
  assert.equal(await b.locator("#messages article").count(),1);
  for(const link of streams)link.end();
  events.push({seq:++i,actor:"oni",body:"rattrapage fictif"});
  for(const p of [a,b]){
   await p.locator(".bubble").getByText("rattrapage fictif",{exact:true}).waitFor();
   assert.equal(await p.locator(".bubble").count(),2);
   assert.equal(await p.locator(".bubble").first().innerText(),sample);
  }
  assert.equal(resumeRequests.filter(x=>x==="1").length,2);
  for(const width of [320,375,390,430]){
   await a.setViewportSize({width,height:844});
   assert(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  await a.locator("#mic").click(); assert.equal(await a.evaluate(()=>document.activeElement.id),"draft");
  await a.locator("#clip").click(); await a.locator("#status").getByText(/pas encore disponibles/).waitFor();
  await a.locator("#back").click(); await a.waitForURL(base+"/face");
  assert.deepEqual(issues,[]);
  console.log("Chromium mobile local : maquette, 5 portraits, pas de loupe, icône intacte, envoi fictif et diffusion SSE entre deux onglets, une seule copie après réouverture, reprise native Last-Event-ID et rattrapage, 4 largeurs, micro clavier, pièce annoncée indisponible, retour.");
 }finally{await browser?.close();server.closeAllConnections();server.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
