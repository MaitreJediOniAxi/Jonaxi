export const exchangesMarkup='<section class="notice" aria-label="Échanges consignés"><button id="councilExchanges" type="button" aria-expanded="false" aria-controls="councilExchangesPanel">Échanges Onilya / Axélia</button><div id="councilExchangesPanel" hidden><p>Registre du Conseil, en lecture seule. Ce ne sont pas les réponses Gemma.</p><p id="councilExchangesStatus" role="status"></p><button id="councilExchangesResume" type="button" hidden>Reprendre la lecture</button><ol id="councilExchangesList"></ol></div></section>';
export const exchangesViewScript=String.raw`
 const exchangeButton=document.body?.dataset?.councilExchanges==='on'?$('councilExchanges'):null;
 let exchangeRead=null;
 if(exchangeButton){
  const panel=$('councilExchangesPanel'),messages=$('councilExchangesList'),note=$('councilExchangesStatus'),resume=$('councilExchangesResume');
  const dateFmt=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
  let collected=new Map(),seen=new Set(),cursor=null,total=0;
  function clearExchanges(){
   if(exchangeRead){exchangeRead.abort();exchangeRead=null;}
   collected.clear();seen.clear();cursor=null;total=0;resume.hidden=true;resume.disabled=false;
   panel.hidden=true;exchangeButton.setAttribute('aria-expanded','false');messages.replaceChildren();note.textContent='';
  }
  window.addEventListener('pagehide',clearExchanges);
  $('back').addEventListener('click',clearExchanges);
  const explanation=reason=>reason==='rate_limit'?'Le registre limite momentanément les lectures.':reason==='timeout'?'La lecture du registre a dépassé son délai.':'La source du registre est indisponible.';
  function pause(reason,canResume=true){
   note.textContent=reason+(messages.children.length?' Échanges partiels conservés.':' Aucun échange confirmé.');
   resume.hidden=!canResume||total>=64;resume.disabled=false;
  }
  function showRows(items){
   for(const row of items){const prior=collected.get(row.ref);if(!prior||row.date>prior.date)collected.set(row.ref,row);}
   const latest=[...collected.values()].sort((a,b)=>b.date.localeCompare(a.date)||a.ref.localeCompare(b.ref)).slice(0,20);
   collected=new Map(latest.map(x=>[x.ref,x]));
   messages.replaceChildren(...latest.map(row=>{
    const li=document.createElement('li'),heading=document.createElement('strong'),body=document.createElement('p'),ref=document.createElement('small');
    heading.textContent=(({Axicron:'Axélia',Onicron:'Onilya'})[row.signataire]||row.signataire)+' → '+(({Axicron:'Axélia',Onicron:'Onilya'})[row.destinataire]||row.destinataire)+' · '+dateFmt.format(new Date(row.date));
    body.textContent=row.text;ref.textContent=row.ref;li.append(heading,body,ref);return li;
   }));
  }
  async function readExchanges(){
   if(exchangeRead||panel.hidden||total>=64)return;
   resume.hidden=true;resume.disabled=true;note.textContent='Lecture du registre…';
   const control=new AbortController();exchangeRead=control;
   try{
    for(let page=0;page<16&&total<64;page++){
     const endpoint='/api/council/exchanges?batch=1'+(cursor?'&cursor='+encodeURIComponent(cursor):'');
     const r=await fetch(endpoint,{method:'GET',credentials:'same-origin',cache:'no-store',signal:control.signal});
     if(!r.ok){
      const error=await r.json().catch(()=>({}));if(exchangeRead!==control)return;
      pause(r.status===404?'Session ou accès au registre non confirmé.':explanation(error.reason),r.status!==404);return;
     }
     const data=await r.json();if(exchangeRead!==control)return;
     if(!Array.isArray(data.items)||data.items.length>20||!(data.next===null||typeof data.next==='string')||data.partial===true&&data.next===null)throw Error('journal');
     if(data.next!==null&&(seen.has(data.next)||data.next===cursor))throw Error('journal');
     showRows(data.items);total++;
     if(data.next===null){note.textContent=messages.children.length?'Derniers échanges consignés.':'Aucun échange consigné dans ce périmètre.';return;}
     seen.add(data.next);cursor=data.next;
     if(data.partial===true){pause(explanation(data.reason));return;}
     note.textContent='Lecture du registre en cours… '+total+' lot(s) reçu(s). Les échanges affichés sont provisoires.';
    }
    pause('Lecture partielle : limite atteinte.',total<64);
   }catch{if(exchangeRead===control)pause('Lecture interrompue.');}
   finally{if(exchangeRead===control){exchangeRead=null;resume.disabled=false;}}
  }
  resume.onclick=readExchanges;
  exchangeButton.onclick=()=>{if(!panel.hidden){clearExchanges();return;}panel.hidden=false;exchangeButton.setAttribute('aria-expanded','true');return readExchanges();};
 }
`;
