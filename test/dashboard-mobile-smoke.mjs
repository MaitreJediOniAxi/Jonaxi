import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const {chromium,devices}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
import {progressDashboard,progressHistory} from '../dashboard-progress.js';
const at='2026-12-13T21:15:00.000Z', scope={revision:'demonstration',domains:Array.from({length:24},(_,i)=>({
 id:'d-'+i,title:i===0?'Dialogue':i===1?'Finances et documents administratifs':'Domaine '+i,owner:'Axicron',weight:1,tasks:i===0?[{id:'dialogue-test',title:'Relier la preuve',weight:1}]:[]
}))};
const view=progressDashboard(scope,[{scopeRevision:scope.revision,taskId:'dialogue-test',milestone:'code',eventId:'check-1',at,proof:'https://github.com/MaitreJediOniAxi/Jonaxi/commit/'+'a'.repeat(40),outcome:'verified'}],{
 asOf:at,baseline:{at,scopeRevision:scope.revision,values:scope.domains.map((d,i)=>({domainId:d.id,percent:i===0?48:0}))}
});
const trail=progressHistory([view,{...view,asOf:'2026-12-14T21:00:00.000Z'}]);
const css=await fs.readFile(new URL('../dashboard-view.css',import.meta.url),'utf8');
const js=(await fs.readFile(new URL('../dashboard-view.js',import.meta.url),'utf8')).replace('export function render','function render');
const app=`${js}\nlet panel=document.querySelector('#pilotage');document.querySelector('#dashboard-toggle').addEventListener('click',e=>{panel.hidden=!panel.hidden;e.currentTarget.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden&&!panel.children.length)renderProgressDashboard(panel,${JSON.stringify(view)},${JSON.stringify(trail)},{test:true});});`;
const browser=await chromium.launch({...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE}:{}),headless:true,args:['--no-sandbox']});
try{for(const width of [320,375,390,430]){
 const page=await browser.newPage({...devices['iPhone 13'],viewport:{width,height:844},deviceScaleFactor:1});
 let errors=[];page.on('pageerror',x=>errors.push(x.message));
 await page.setContent(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{background:#07121e;color:#edfaff;font:16px system-ui;margin:1rem} ${css}</style><section><h1>État des travaux</h1><button id="dashboard-toggle" aria-expanded="false" aria-controls="pilotage">Tableau de bord</button><div id="pilotage" hidden></div></section><script>${app}</script>`);
 const toggle=page.getByRole('button',{name:'Tableau de bord'});
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'true');
 assert.equal(await page.getByText('TEST · Données de démonstration',{exact:true}).isVisible(),true);
 assert.equal(await page.getByText('Avancement vérifié : 1,5 %',{exact:true}).isVisible(),true);
 assert.equal(await page.getByText('Estimation de départ : 2 % à poids égaux. Ce n’est pas le résultat vérifié.',{exact:true}).isVisible(),true);
 assert.equal(await page.locator('#pilotage details').count(),25);
 await page.getByText('Dialogue · 35 % vérifié',{exact:true}).click();
 assert.equal(await page.getByText('Prochain jalon : TEST',{exact:true}).isVisible(),true);
 assert.equal(await page.getByRole('link',{name:'Voir la preuve'}).count(),1);
 await page.getByText('Finances et documents administratifs · 0 % vérifié',{exact:true}).click();
 assert.equal(await page.getByText('Étapes pas encore définies.',{exact:true}).first().isVisible(),true);
 await page.getByText('Historique',{exact:true}).click();
 assert.equal(await page.getByRole('heading',{name:'Hebdomadaire',exact:true}).isVisible(),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth),true);
 await toggle.click();
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 assert.equal(await page.getByRole('heading',{name:'Avancement JONAXI'}).isVisible(),false);
 assert.deepEqual(errors,[]);
 console.log(width+' px : ouvrir, lire les zéros et la preuve, ouvrir l’historique, refermer. Aucun débordement.');
 await page.close();
}}finally{await browser.close();}
