export const exchangesMarkup='<section class="notice" aria-label="Échanges consignés"><button id="councilExchanges" type="button" aria-expanded="false" aria-controls="councilExchangesPanel">Échanges Oni / Axi</button><div id="councilExchangesPanel" hidden><p>Registre du Conseil, en lecture seule. Ce ne sont pas les réponses Gemma.</p><p id="councilExchangesStatus" role="status"></p><ol id="councilExchangesList"></ol></div></section>';
export const exchangesViewScript=String.raw`
 const exchangeButton=document.body?.dataset?.councilExchanges==='on'?$('councilExchanges'):null;
 let exchangeRead=null;
 if(exchangeButton){
  const panel=$('councilExchangesPanel'),messages=$('councilExchangesList'),note=$('councilExchangesStatus');
  const dateFmt=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
  function clearExchanges(){
   if(exchangeRead){exchangeRead.abort();exchangeRead=null;}
   panel.hidden=true;exchangeButton.setAttribute('aria-expanded','false');messages.replaceChildren();note.textContent='';
  }
  window.addEventListener('pagehide',clearExchanges);
  $('back').addEventListener('click',clearExchanges);
  exchangeButton.onclick=async()=>{
   if(!panel.hidden){clearExchanges();return;}
   panel.hidden=false;exchangeButton.setAttribute('aria-expanded','true');note.textContent='Lecture du registre…';
   const control=new AbortController();exchangeRead=control;
   try{
    const r=await fetch('/api/council/exchanges',{method:'GET',credentials:'same-origin',cache:'no-store',signal:control.signal});
    if(!r.ok)throw Error('journal');
    const data=await r.json();
    if(exchangeRead!==control)return;
    if(!Array.isArray(data.items)||data.items.length>20)throw Error('journal');
    const rows=data.items.map(row=>{
     const li=document.createElement('li'),heading=document.createElement('strong'),body=document.createElement('p'),ref=document.createElement('small');
     heading.textContent=row.signataire+' → '+row.destinataire+' · '+dateFmt.format(new Date(row.date));
     body.textContent=row.text;ref.textContent=row.ref;li.append(heading,body,ref);return li;
    });
    messages.replaceChildren(...rows);note.textContent=rows.length?'Derniers échanges consignés.':'Aucun échange consigné dans ce périmètre.';
   }catch{if(exchangeRead===control)note.textContent='Lecture indisponible. Referme puis réouvre les échanges.';}
   finally{if(exchangeRead===control)exchangeRead=null;}
  };
 }
`;
