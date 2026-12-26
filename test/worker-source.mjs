import {readFileSync} from 'node:fs';
// Existing static checks inspect both the route and the escaped HTML source. The runtime route now delegates presentation.
export function workerSource(){
 const worker=readFileSync(new URL('../worker.js',import.meta.url),'utf8');
 const shell=readFileSync(new URL('../web-shell/cockpit.mjs',import.meta.url),'utf8');
 const line=shell.split('\n').find(x=>x.startsWith('      return new Response('));
 if(!line||!worker.includes('      return cockpitResponse();'))throw Error('Cockpit renderer source unavailable');
 return worker.replace('      return cockpitResponse();',()=>line);
}
