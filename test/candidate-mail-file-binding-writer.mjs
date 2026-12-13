import assert from 'node:assert/strict';
import {verifiedPdfMailMarker} from '../mail-attachment-binding.js';
const source={messageId:'mail-synthetic-1',attachmentId:'part-synthetic-1',name:'Pièce fictive.pdf',bytes:800,mime:'application/pdf',inline:false};
const blockId='AAAAAAAA-AAAA-AAAA-AAAA-AAAAAAAAAAAA';
const verified={...source,blockId,status:'uploaded',verified:true};
assert.equal(verifiedPdfMailMarker(source,verified),'MAIL-ATTACHMENT | mail-synthetic-1 | Pièce fictive.pdf | '+blockId.toLowerCase());
for(const patch of [{messageId:'autre-mail'},{attachmentId:'autre-pièce'},{bytes:801},{name:'Autre.pdf'},{mime:'text/html'},{blockId:'faux-id'},{verified:false},{status:'pending'}])assert.equal(verifiedPdfMailMarker(source,{...verified,...patch}),null);
for(const patch of [{name:'Pièce|autre.pdf'},{name:'Pièce\nautre.pdf'},{name:'Pièce.exe'},{bytes:6*1024*1024},{bytes:0},{inline:true}])assert.equal(verifiedPdfMailMarker({...source,...patch},verified),null);
console.log('Préparation du lien : uniquement après vérification de la paire mail/pièce, nom, type, octets et bloc fichier ; 14 refus, aucun transfert.');
