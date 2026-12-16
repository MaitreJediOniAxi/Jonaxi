import test from 'node:test';
import assert from 'node:assert/strict';
import {councilWorkersAI} from './workers-ai.mjs';
test('uses the proven model only with the allowed REX and sequential input; no tools',async()=>{
 const calls=[];const m=councilWorkersAI({async run(...x){calls.push(x);return {response:' Avis fictif '};}});
 assert.equal(await m.generate({role:'axi',input:'Question fictive'}),'Avis fictif');
 await m.generate({role:'oni',input:'Question fictive',prior:'Avis fictif'});
 assert.equal(calls.length,2);
 assert.equal(calls[0][0],'@cf/google/gemma-4-26b-a4b-it');
 assert.match(calls[0][1].messages[0].content,/même fiche Actions/);
 assert.equal(calls[0][1].tools,undefined);
 assert.deepEqual(JSON.parse(calls[1][1].messages[1].content),{message:'Question fictive',reponse_a_examiner:'Avis fictif'});
});
test('refuses oversized, missing prior, truncated and provider-less responses',async()=>{
 assert.equal(councilWorkersAI(null),null);
 let n=0;const m=councilWorkersAI({async run(){n++;return {response:'fictif',finish_reason:'length'};}});
 await assert.rejects(m.generate({role:'axi',input:'f'.repeat(1201)}),/invalid/);
 await assert.rejects(m.generate({role:'oni',input:'fictif'}),/invalid/);
 assert.equal(n,0);
 await assert.rejects(m.generate({role:'axi',input:'fictif'}),/incomplete/);
 assert.equal(n,1);
});
