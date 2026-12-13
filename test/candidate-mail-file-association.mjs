import assert from 'node:assert/strict';
import worker from '../worker.js';
import {verifiedPdfMailMarker} from '../mail-attachment-binding.js';
const origin='https://candidate.example',page='433c3da5-045b-8104-99a5-cec249b32ddd';
const ok='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',legacy='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',other='cccccccc-cccc-cccc-cccc-cccccccccccc',duplicate='dddddddd-dddd-dddd-dddd-dddddddddddd',lost='eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const txt=t=>({type:'paragraph',paragraph:{rich_text:[{plain_text:t}]}});
const source={messageId:'Mail-1',attachmentId:'part-1',name:'exact.pdf',mime:'application/pdf',bytes:800,inline:false};
const generated=verifiedPdfMailMarker(source,{...source,blockId:ok.toUpperCase(),verified:true,status:'uploaded'});
assert.ok(generated);

const blob=(id,kind='file',type='file')=>({id,type:kind,[kind]:{type}});
let hits=0;
globalThis.fetch=async (u,o={})=>{const url=new URL(u);assert.equal(url.hostname,'api.notion.com');assert.ok(url.pathname.endsWith('/'+page+'/children'));assert.equal(o.method??'GET','GET');hits++;
 const next=url.searchParams.get('start_cursor');
 if(!next)return Response.json({has_more:true,next_cursor:'mock-2',results:[
 txt(generated),blob(ok),
 txt('MAIL-ATTACHMENT | Mail-2 | incorrect.pdf | '+other),blob(lost),
 txt('MAIL-ATTACHMENT | Mail-3 | historique.pdf'),txt('file-upload://synthetic')
 ]});
 return Response.json({has_more:false,results:[
 blob(legacy,'pdf'),
 txt('MAIL-ATTACHMENT | Mail-4 | doublon.pdf | '+duplicate),blob(duplicate),
 txt('MAIL-ATTACHMENT | Mail-5 | doublon.pdf | '+duplicate),blob(duplicate),
 txt('MAIL-ATTACHMENT | Mail-6 | externe.pdf | '+other),blob(other,'pdf','external'),
 txt('MAIL-ATTACHMENT | Mail-7 | non-lie.pdf | id-invalide'),blob(other),
 txt('MAIL-ATTACHMENT | Mail-8 | meme-nom.pdf'),blob(other),
 txt('MAIL-ATTACHMENT | Mail-8 | meme-nom.pdf'),blob(lost)
 ]});
};
const db={prepare(){return {bind(){return {first:async()=>({ok:true})}}}}};
const call=auth=>worker.fetch(new Request(origin+'/api/modules/messagerie',{headers:auth?{Cookie:'__Host-jonaxi='+'a'.repeat(64)}:{}}),{AUTH_DB:db,JONAXI_TEST_MODE:'true',NOTION_TOKEN:'fixture'});
assert.equal((await call(false)).status,401);assert.equal(hits,0);
const re=await call(true);assert.equal(re.status,200);const body=await re.json();assert.equal(hits,2);
assert.deepEqual(body.items.filter(i=>i.type==='attachment').map(i=>[i.text,i.blockId]),[
 ['MAIL-FILE | Mail-1 | exact.pdf',ok], ['MAIL-FILE | Mail-3 | historique.pdf',legacy]
]);
console.log('Pièces reçues : lien par ID exact, formats ambigus ignorés, ancien format compatible entre pages, aucune lecture de fichier.');
