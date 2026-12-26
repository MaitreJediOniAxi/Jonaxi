import {readFileSync} from 'node:fs';
import {cockpitMarkup} from '../web-shell/cockpit.mjs';
export function workerSource(){
 const worker=readFileSync(new URL('../worker.js',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../web-shell/cockpit.mjs',import.meta.url),'utf8');
 const prefix='return new Response(cockpitMarkup(),';const a=shell.indexOf(prefix),b=shell.indexOf(');}',a);
 if(a<0||b<a||!worker.includes('      return cockpitResponse();'))throw Error('Cockpit renderer source unavailable');
 const restored='      return new Response('+JSON.stringify(cockpitMarkup())+','+shell.slice(a+prefix.length,b)+');';
 return worker.replace('      return cockpitResponse();',()=>restored);
}
