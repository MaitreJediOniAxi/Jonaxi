/** Browser code as text: Wrangler must not inject Worker-only helpers. */
export const attachmentViewScript=String.raw`
 const clip=$('clip'),chooser=$('file'),selection=$('attach');
 const attachmentEnabled=document.body?.dataset?.councilAttachments==='on';
 const maxAttachmentBytes=1024*1024;
 let selected=null;
 const acceptedFileTypes=['image/png','image/jpeg','application/pdf'];
 function clearAttachment(){
  selected=null;chooser.value='';selection.replaceChildren();
 }
 function showAttachment(){
  selection.replaceChildren();
  if(!selected)return;
  const caption=document.createElement('span'),remove=document.createElement('button');
  caption.textContent=selected.name+' ('+Math.ceil(selected.size/1024)+' Kio) ';
  remove.type='button';remove.textContent='Retirer';remove.setAttribute('aria-label','Retirer la pièce jointe');
  remove.disabled=!!pending||busy;
  remove.onclick=()=>{if(!pending&&!busy){clearAttachment();state('Pièce jointe retirée.');}};
  selection.append(caption,remove);
 }
 if(attachmentEnabled){
  chooser.accept=acceptedFileTypes.join(',');
  clip.title='Joindre un fichier';
  clip.onclick=()=>{if(ready&&!busy&&!closed&&!pending)chooser.click();};
  chooser.onchange=()=>{
   if(!ready||busy||closed||pending)return;
   const file=chooser.files?.[0];chooser.value='';
   if(!file)return;
   if(!acceptedFileTypes.includes(file.type)||file.size<1||file.size>maxAttachmentBytes){
    state('Choisis un fichier PNG, JPEG ou PDF de 1 Mio maximum.');return;
   }
   selected=file;showAttachment();
   state('Pièce prête. Elle reste sur cet appareil jusqu’à l’envoi.');
  };
 }
 function attachToMessage(section,x){
  if(!attachmentEnabled||x.role!=='maitre'||!x.attachment||
     typeof x.attachment.name!=='string'||x.attachment.name.length>150||
     !acceptedFileTypes.includes(x.attachment.type)||
     !Number.isSafeInteger(x.attachment.size)||x.attachment.size<1||
     x.attachment.size>maxAttachmentBytes||!(/^[a-f0-9]{32}$/).test(x.turn))return;
  const link=document.createElement('a');
  link.href=path+'?attachment='+x.turn;link.download='';
  link.style.color='inherit';link.style.display='block';link.style.padding='6px 0';
  link.textContent='📎 '+x.attachment.name;
  section.append(link);
 }
 function councilSubmission(x){
  const {id,text,file}=x;
  if(!file)return {headers,body:JSON.stringify({id,text})};
  const form=new FormData();
  form.set('id',id);form.set('text',text);form.set('file',file,file.name);
  return {body:form};
 }
`;
