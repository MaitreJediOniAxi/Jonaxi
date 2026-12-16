import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
const {default:worker}=await import(process.env.JONAXI_WORKER_BUNDLE||'../worker.js');
import {LiveCouncilService,origin} from './service.mjs';
const binary=process.env.JONAXI_CHROMIUM;
const pwPath=process.env.JONAXI_PLAYWRIGHT;
test('official cockpit keeps one mobile tab, one exchange, and no duplicates on reopen', {skip:!binary||!pwPath},async()=>{
 const {chromium}=await import(pwPath);
 const media=process.env.JONAXI_MEDIA_FIXTURE==='true';
 const browser=await chromium.launch({executablePath:binary,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const token='c'.repeat(64),hash=s=>createHash('sha256').update(s).digest('hex');
 try{
  for(const width of [320,375,390,430]){
   const db=new DatabaseSync(':memory:');
   const storage={sql:{exec(q,...args){if(q.startsWith('CREATE ')){db.exec(q);return {toArray:()=>[]};}const s=db.prepare(q),a=s.columns().length?s.all(...args):(s.run(...args),[]);return {toArray:()=>a};}},
    transactionSync(fn){db.exec('BEGIN');try{const x=fn();db.exec('COMMIT');return x;}catch(e){db.exec('ROLLBACK');throw e;}}};
   const pending=[],calls=[];let post=0,logout=0;
   const rooms={idFromName:s=>s,get(s){return {fetch:r=>new LiveCouncilService({id:s,storage,waitUntil:p=>pending.push(p)},env).fetch(r)};}};
   const env={AUTH_DB:{prepare(sql){return {bind(d){return {first:async()=>d===hash(token)&&/auth_sessions/.test(sql)?{ok:true}:null};}};}},
     COUNCIL_LIVE_ENABLED:'true',COUNCIL_FREE_PLAN_VERIFIED:'true',
     COUNCIL_ATTACHMENTS_ENABLED:String(media),COUNCIL_DICTATION_ENABLED:String(media),COUNCIL_OWNER_CREDENTIAL_SHA256:hash('fictif'),COUNCIL_LIVE_ROOMS:rooms,
     COUNCIL_ENGINE:{async generate(x){calls.push(x);return x.role==='axi'?'Avis Axi fictif':'Avis Oni fictif';}}};
   const context=await browser.newContext({viewport:{width,height:780},isMobile:true,hasTouch:true,serviceWorkers:'block'});
   await context.addCookies([{name:'__Host-jonaxi',value:token,url:origin,secure:true,httpOnly:true,sameSite:'Strict'}]);
   await context.route('**/*',async route=>{
    const cur=route.request(),u=new URL(cur.url());
    if(u.origin!==origin)return route.abort();
    if(u.pathname==='/logout'){logout++;return route.fulfill({status:204});}
    if(!['/cockpit','/session','/conseil/direct','/conseil/direct/status','/api/council/live'].includes(u.pathname))return route.fulfill({status:200,json:{items:[],counts:{}}});
    const method=cur.method();if(u.pathname==='/api/council/live'&&method==='POST')post++;
    const req=new Request(cur.url(),{method,headers:await cur.allHeaders(),...(method==='POST'?{body:cur.postDataBuffer()}:{} )});
    const res=await worker.fetch(req,env,{waitUntil:p=>pending.push(p)});
    return route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
   });
   if(media)await context.addInitScript(()=>{
    class FakeRecognition {
     start(){this.onstart?.();this.onresult?.({resultIndex:0,results:[{0:{transcript:'Phrase fictive dictée'},isFinal:true,length:1}]});this.onend?.();}
     abort(){this.onend?.();}
     stop(){this.onend?.();}
    }
    window.SpeechRecognition=FakeRecognition;
   });
   const page=await context.newPage();
   page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.goto(origin+'/cockpit?fresh=1');
   await page.locator('#jonaxi-council-module').click();
   const frame=page.frameLocator('iframe[title="Conseil Jedi"]');
   await frame.locator('#send').waitFor();
   assert.equal(await frame.locator('.agent').count(),5);
   assert.equal(await frame.locator('#find').count(),0);
   await frame.getByText('Le fil est prêt.',{exact:true}).waitFor();
   assert.deepEqual(errors,[]);
   assert.equal(await frame.locator('#messages .msg').count(),0);
   if(media){
    await frame.locator('#mic').click();
    assert.match(await frame.locator('#draft').inputValue(),/Phrase fictive dictée/);
    assert.equal(post,0,'dictation never publishes');
   }
   await frame.locator('#draft').fill('Message fictif uniquement');
   await frame.locator('#send').click();
   await frame.locator('#messages .msg').nth(2).waitFor();
   await Promise.all(pending);assert.equal(calls.length,2);assert.equal(post,1);
   const fit=await frame.locator('main').evaluate(el=>({doc:el.ownerDocument.documentElement.scrollWidth,viewport:el.ownerDocument.defaultView.innerWidth,composer:el.querySelector('.compose').getBoundingClientRect().right}));
   assert.ok(fit.doc<=fit.viewport+1&&fit.composer<=fit.viewport+1,JSON.stringify({width,fit}));
   await frame.locator('#back').click();
   await page.locator('#jonaxi-council-module').click();
   await frame.locator('#messages .msg').nth(2).waitFor();
   assert.equal(await frame.locator('#messages .msg').count(),3);
   assert.equal(context.pages().length,1);assert.equal(logout,0);assert.equal(post,1);
   if(media){
    const fixture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAHnOcQAAAAABJRU5ErkJggg==','base64');
    await frame.locator('#file').setInputFiles({name:'conseil-fictif.png',mimeType:'image/png',buffer:fixture});
    await frame.getByText('conseil-fictif.png',{exact:false}).first().waitFor();
    assert.equal(post,1,'file selection must not upload');
    await frame.getByRole('button',{name:'Retirer la pièce jointe'}).click();
    assert.equal(await frame.locator('#attach span').count(),0);
    await frame.locator('#file').setInputFiles({name:'conseil-fictif.png',mimeType:'image/png',buffer:fixture});
    await frame.locator('#send').click();
    await frame.getByText('Pièce jointe publiée.',{exact:true}).waitFor();
    assert.equal(post,2);assert.equal(calls.length,2,'file-only turn must not invoke model');
    const link=frame.getByRole('link',{name:/conseil-fictif.png/});
    const href=await link.getAttribute('href');
    assert.match(href,/^\/api\/council\/live\?attachment=[a-f0-9]{32}$/);
    const bytes=await frame.locator('main').evaluate(async(_,url)=>{
     const r=await fetch(url);if(!r.ok||!r.headers.get('Content-Disposition')?.startsWith('attachment'))return null;
     return Array.from(new Uint8Array(await r.arrayBuffer()));
    },href);
    assert.deepEqual(Buffer.from(bytes),fixture);
    await frame.locator('#back').click();
    await page.locator('#jonaxi-council-module').click();
    await frame.getByRole('link',{name:/conseil-fictif.png/}).waitFor();
    assert.equal(await frame.locator('#messages .msg').count(),4);assert.equal(post,2);
   }
   await context.close();db.close();
  }
 }finally{await browser.close();}
});
