/** The simulated feedback picker never sends files or file metadata. */
export function actionFeedbackPicker({doc,host,note}){
  const button=(label)=>{const b=doc.createElement('button');b.type='button';b.textContent=label;return b;};
  const attach=button('Joindre une capture, une photo ou un fichier');
  const input=doc.createElement('input');input.type='file';input.hidden=true;
  const result=doc.createElement('p');result.setAttribute('role','status');
  const remove=button('Retirer la pièce');remove.hidden=true;
  let rejected=false;
  attach.onclick=()=>input.click();
  const reset=()=>{input.value='';rejected=false;remove.hidden=true;result.textContent='';};
  remove.onclick=()=>{reset();attach.focus();};
  input.onchange=()=>{
    const f=input.files?.[0];
    rejected=!!f&&(!f.size||f.size>5*1024*1024);
    remove.hidden=!f;
    result.textContent=!f?'':rejected?'Fichier vide ou trop volumineux (5 Mio maximum).':'Sélection locale : '+f.name;
  };
  host.append(attach,input,result,remove);
  note.addEventListener('input',()=>{note.setCustomValidity('');});
  return {reset,check(){
    if(rejected){result.textContent='Retire ce fichier ou choisis-en un autre (5 Mio maximum).';attach.focus();return false;}
    if(!note.value.trim()){note.setCustomValidity('Indique ce qu’il faut modifier.');note.reportValidity();return false;}
    return true;
  }};
}
