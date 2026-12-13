import {verifiedPdfMailMarker} from './mail-attachment-binding.js';

const MAIL_PAGE='433c3da5-045b-8104-99a5-cec249b32ddd';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const folded=v=>typeof v==='string'?v.toLowerCase():'';
const textOf=b=>Array.isArray(b.paragraph?.rich_text)
  ? b.paragraph.rich_text.map(t=>t.plain_text??t.text?.content??'').join('').trim()
  : '';
const blockIsFile=b=>['pdf','file'].includes(b.type)&&b[b.type]?.type==='file'&&b.parent?.page_id===MAIL_PAGE;

// This is a read-only planner. The caller supplies one complete private-page
// readback of ordered blocks, and an independently verified upload witness.
// Only a position, not attachment bytes or a download URL, leaves the planner.
export function planExactReceivedAttachment(source,witness,snapshot){
  const marker=verifiedPdfMailMarker(source,witness);
  if(!marker)return {state:'unverified'};
  if(snapshot?.pageId!==MAIL_PAGE||snapshot.complete!==true||!Array.isArray(snapshot.blocks)
    ||snapshot.blocks.length>3000||snapshot.blocks.some(b=>!b||typeof b.type!=='string'))return {state:'snapshot-incomplete'};
  const rows=snapshot.blocks;
  const wanted=folded(witness.blockId);
  let fileIndex=-1;
  for(let i=0;i<rows.length;i++){
    if(folded(rows[i].id)!==wanted)continue;
    if(fileIndex!==-1||!blockIsFile(rows[i]))return {state:'block-ambiguous'};
    fileIndex=i;
  }
  if(fileIndex===-1)return {state:'block-not-found'};
  const found=[];
  for(let i=0;i<rows.length;i++){
    const v=textOf(rows[i]);
    if(!v.startsWith('MAIL-ATTACHMENT | '))continue;
    const [,id,name,explicit]=v.split(' | ');
    let j=i+1;if(rows[j]&&textOf(rows[j]).startsWith('file-upload://'))j++;
    const next=rows[j];
    if(folded(explicit)===wanted||j===fileIndex||id===source.messageId&&name===source.name)
      found.push({text:v,index:i,neighbor:next&&blockIsFile(next)&&folded(next.id)===wanted});
  }
  if(found.length){
    if(found.length!==1||!found[0].neighbor)return {state:'existing-conflict'};
    if(found[0].text===marker)return {state:'already-linked'};
    if(found[0].text===marker.slice(0,marker.lastIndexOf(' | ')))return {state:'legacy-preserved'};
    return {state:'existing-conflict'};
  }
  const i=fileIndex-1;
  // Do not guess what an unattached old upload hint means.
  if(i>=0&&textOf(rows[i]).startsWith('file-upload://'))return {state:'existing-conflict'};
  const before=rows[fileIndex].id;
  const anchor=i>=0?rows[i].id:null;
  if(!uuid.test(before)||(i>=0&&!uuid.test(anchor??'')))return {state:'no-safe-position'};
  return {state:'ready',pageId:MAIL_PAGE,beforeBlockId:before,afterBlockId:anchor,marker};
}
