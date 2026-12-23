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
    const collected=new Map(),seen=new Set();let cursor=null;
    for(let page=0;page<16;page++){
     const endpoint='/api/council/exchanges?batch=1'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
     const r=await fetch(endpoint,{method:'GET',credentials:'same-origin',cache:'no-store',signal:control.signal});
     if(!r.ok){
      const error=await r.json().catch(()=>({}));if(exchangeRead!==control)return;
      const explanation=r.status===404?'Session ou accès au registre non confirmé.':error.reason==='rate_limit'?'Le registre limite momentanément les lectures.':error.reason==='timeout'?'La lecture du registre a dépassé son délai.':'La source du registre est indisponible.';
      note.textContent=explanation+(messages.children.length?' Échanges partiels conservés.':' Aucun échange confirmé.');return;
     }
     const data=await r.json();if(exchangeRead!==control)return;
     if(!Array.isArray(data.items)||data.items.length>20||!(data.next===null||typeof data.next==='string'))throw Error('journal');
     for(const row of data.items){const prior=collected.get(row.ref);if(!prior||row.date>prior.date)collected.set(row.ref,row);}
     const latest=[...collected.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.ref.localeCompare(b.ref)).slice(0,20);
     const rows=latest.map(row=>{
      const li=document.createElement('li'),heading=document.createElement('strong'),body=document.createElement('p'),ref=document.createElement('small');
      heading.textContent=row.signataire+' → '+row.destinataire+' · '+dateFmt.format(new Date(row.date));
      body.textContent=row.text;ref.textContent=row.ref;li.append(heading,body,ref);return li;
     });
     messages.replaceChildren(...rows);
     if(data.next===null){note.textContent=rows.length?'Derniers échanges consignés.':'Aucun échange consigné dans ce périmètre.';return;}
     if(seen.has(data.next))throw Error('journal');seen.add(data.next);cursor=data.next;
     note.textContent='Lecture du registre en cours… '+(page+1)+' lot(s) reçu(s). Les échanges affichés sont provisoires.';
    }
    note.textContent='Lecture partielle : limite atteinte. Les échanges affichés ne sont pas forcément les derniers.';
   }catch{if(exchangeRead===control)note.textContent=messages.children.length?'Lecture interrompue. Échanges partiels ; referme pour réessayer.':'Lecture indisponible. Referme puis réouvre les échanges.';}
   finally{if(exchangeRead===control)exchangeRead=null;}
  };
 }
`;
