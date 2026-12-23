const BLOCK_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PDF=5*1024*1024;
const field=(v,max)=>typeof v==='string'&&v===v.trim()&&v.length>0&&v.length<=max&&!/[|\u0000-\u001f\u007f]/u.test(v);

// Called only after the upload and exact Notion block have been reread.
// It constructs metadata, never reads a URL, uploads or writes anything.
export function verifiedPdfMailMarker(source,notion){
  if(!source||!notion||!field(source.messageId,512)||!field(source.attachmentId,512)||!field(source.name,240)
    ||!source.name.toLowerCase().endsWith('.pdf')||source.mime!=='application/pdf'||source.inline!==false
    ||!Number.isSafeInteger(source.bytes)||source.bytes<=0||source.bytes>MAX_PDF)return null;
  if(notion.status!=='uploaded'||notion.verified!==true||!BLOCK_ID.test(notion.blockId??'')
    ||notion.name!==source.name||notion.bytes!==source.bytes||notion.mime!==source.mime
    ||notion.messageId!==source.messageId||notion.attachmentId!==source.attachmentId)return null;
  return 'MAIL-ATTACHMENT | '+source.messageId+' | '+source.name+' | '+notion.blockId.toLowerCase();
}

const HEX=/^[a-f0-9]{64}$/;
const MARKER='MAIL-ATTACHMENT | ', RECEIPT='MAIL-ATTACHMENT-PROOF-V1 | ';
/** A plan only. The caller must own the mail workflow, reread the complete
 * private register and independently compare actual bytes before any write.
 * No upload, mail, external fetch or write is performed here. */
export function prepareVerifiedReceivedPdfBinding(source,notion,register){
 const marker=verifiedPdfMailMarker(source,notion);
 if(!marker||!HEX.test(source?.sha256??'')||source.sha256!==notion?.sha256||register?.complete!==true||!Array.isArray(register.lines))return {state:'refused'};
 const blockId=notion.blockId.toLowerCase(),proof={messageId:source.messageId,attachmentId:source.attachmentId,name:source.name,mime:source.mime,bytes:source.bytes,sha256:source.sha256,blockId};
 let matchingMarker=0,matchingProof=0;
 for(const row of register.lines){if(typeof row!=='string')return {state:'refused'};
  if(row.startsWith(MARKER)){
   const fields=row.slice(MARKER.length).split(' | ');if(fields.length!==3||!BLOCK_ID.test(fields[2]))return {state:'verify-existing'};
   const [mail,name,id]=fields,normalized=id.toLowerCase();
   if(mail===source.messageId&&name===source.name){if(normalized!==blockId)return {state:'conflict'};matchingMarker++;}
   else if(normalized===blockId)return {state:'conflict'};
  }else if(row.startsWith(RECEIPT)){
   let x;try{x=JSON.parse(row.slice(RECEIPT.length));}catch{return {state:'verify-existing'};}
   if(!x||!field(x.messageId,512)||!field(x.attachmentId,512)||!BLOCK_ID.test(x.blockId??'')||!HEX.test(x.sha256??''))return {state:'verify-existing'};
   const samePair=x.messageId===source.messageId&&x.attachmentId===source.attachmentId, sameName=x.messageId===source.messageId&&x.name===source.name;
   if(samePair){if(Object.keys(proof).some(k=>proof[k]!==x[k]))return {state:'conflict'};matchingProof++;}
   else if(sameName||x.blockId.toLowerCase()===blockId)return {state:'conflict'};
  }
 }
 if(matchingMarker===1&&matchingProof===1)return {state:'already-bound'};
 if(matchingMarker||matchingProof)return {state:'verify-existing'};
 return {state:'ready',lines:[marker,RECEIPT+JSON.stringify(proof)]};
}
