import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const proof='https://app.notion.com/p/'+'a'.repeat(32)+'#'+'b'.repeat(32);
const record=(id,title,at,state='recorded',module='dialogue')=>({id,title,status:'Vérifiée',module,
  owner:'Axicron',dialoguePickup:{state,at,proof,owner:'Axicron'}});
const data={projects:[],modules:[
 {id:'dialogue',title:'Dialogue',requests:[
   record('older','Une ancienne demande','2026-12-10T20:00:00.000Z'),
   record('exact','Dictée iPhone dans Dialogue','2026-12-13T20:00:00.000Z'),
   record('pending','Demande sans trace confirmée','2026-12-14T20:00:00.000Z','received')]},
 {id:'agenda',title:'Agenda',requests:[record('calendar','Rappel fictif','2026-12-13T22:00:00.000Z','recorded','agenda')]}
]};
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox']});
async function openOn(page, source){
 const raw=await fs.readFile(source,'utf8');
 const start=raw.indexOf('let projectActionsScope=null;'),stop=raw.indexOf('function actionExecutor',start);
 assert(start>=0&&stop>start);
 const actual=JSON.parse('"'+raw.slice(start,stop)+'"');
 await page.setContent('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main id="detail"></main>');
 await page.evaluate(({source,data})=>{
   window.d=document.querySelector('#detail');window.setProjectBadge=()=>{};
   window.openModule=(title,body)=>{d.replaceChildren();let h=document.createElement('h2'),p=document.createElement('p');h.textContent=title;p.textContent=body;d.append(h,p);};
   window.reads=0;
   window.fetch=async (url,opts)=>{
     if(url!=='/api/modules/projets'||opts?.method)throw Error('Écriture ou activité réseau inattendue');
     window.reads++;return {ok:true,json:async()=>structuredClone(data)};
   };
   return (new Function(source+'\nreturn loadProjects();'))();
 },{source:actual,data});
 await page.getByRole('button',{name:/^JONAXI, /}).click();
 await page.getByRole('button',{name:/^Dialogue, /}).click();
}
try{
 if(process.env.BASELINE_WORKER){
   const b=await browser.newPage({...devices['iPhone 13']});
   await openOn(b,process.env.BASELINE_WORKER);
   assert.equal(await b.getByRole('button',{name:/Ouvrir la fiche :/}).count(),0);
   assert.equal(await b.getByRole('button',{name:/^Dictée iPhone dans Dialogue/}).isVisible(),false);
   await b.getByText('Historique des demandes (3)',{exact:true}).click();
   await b.getByRole('button',{name:/^Dictée iPhone dans Dialogue/}).click();
   assert.equal(await b.getByRole('link',{name:'Voir la trace dans le Conseil Jedi'}).getAttribute('href'),proof);
   await b.close();console.log('Avant : la bonne fiche n’est accessible qu’en dépliant l’historique.');
 }
 for(const width of [320,375,390,430]){
   const page=await browser.newPage({...devices['iPhone 13'],viewport:{width,height:844},deviceScaleFactor:1});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await openOn(page,new URL('../worker.js',import.meta.url));
   const history=page.locator('details.proj-closed').filter({hasText:'Historique des demandes (3)'});
   assert.equal(await history.evaluate(e=>e.open),false);
   assert.equal(await page.getByRole('button',{name:/Ouvrir la fiche :/}).count(),1);
   await page.getByRole('button',{name:'Ouvrir la fiche : Dictée iPhone dans Dialogue'}).click();
   assert.equal(await page.getByRole('heading',{name:'Dictée iPhone dans Dialogue'}).isVisible(),true);
   assert.equal(await page.getByRole('link',{name:'Voir la trace dans le Conseil Jedi'}).getAttribute('href'),proof);
   await page.getByRole('button',{name:'‹ Dialogue'}).click();
   assert.equal(await history.evaluate(e=>e.open),false);
   await page.getByRole('button',{name:'‹ JONAXI'}).click();
   await page.getByRole('button',{name:/^Agenda, /}).click();
   assert.equal(await page.getByRole('button',{name:/Ouvrir la fiche :/}).count(),0);
   assert.equal(await page.evaluate(()=>window.reads),1);assert.deepEqual(errors,[]);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
   console.log(width+' px : clic direct, lien exact, historique replié et autres modules inchangés.');
   await page.close();
 }
}finally{await browser.close();}
