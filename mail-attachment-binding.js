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
