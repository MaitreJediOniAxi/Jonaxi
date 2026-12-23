export const github33Markup='<section class="notice" aria-label="Commande de lecture GitHub"><button id="github33Open" type="button" aria-expanded="false" aria-controls="github33Panel">Chantier GitHub n° 33</button><div id="github33Panel" hidden><p>Lecture unique du ticket public, avec reçu conservé. Ne lance pas les agents et ne modifie pas GitHub.</p><button id="github33Read" type="button" disabled>Lire le ticket</button><p id="github33Status" role="status" aria-atomic="true"></p><div id="github33Result"></div></div></section>';
export const github33ViewScript=String.raw`
 const github33Open=document.body?.dataset?.councilGithub33==='on'?$('github33Open'):null;
 if(github33Open){
  const panel=$('github33Panel'),read=$('github33Read'),note=$('github33Status'),result=$('github33Result');
  let fetching=false,submitted=false,retry=false;
  const path='/api/council/commands/github-33';
  const dateFmt=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'});
  function display(receipt){
   result.replaceChildren();read.disabled=true;retry=false;read.textContent='Lire le ticket';
   if(receipt===null){note.textContent='Aucun reçu enregistré. Tu peux demander la lecture une seule fois.';read.disabled=false;return;}
   if(receipt?.status==='pending'){note.textContent='Lecture réservée, résultat non confirmé. Ne relance pas.';return;}
   if(receipt?.status==='failed'){
    if(receipt.retryAvailable===true){note.textContent='Première lecture échouée, reçu conservé. Une nouvelle lecture est possible.';retry=true;submitted=false;read.textContent='Réessayer la lecture';read.disabled=false;return;}
    const reasons={'limite-github':'Limite temporaire GitHub','http-github':'Réponse HTTP GitHub refusée','reponse-github':'Réponse GitHub non conforme','reseau-github':'Connexion GitHub indisponible'};
    note.textContent=(reasons[receipt.failure]||'Lecture échouée')+'. Reçu conservé, aucun renvoi automatique.';return;}
   if(receipt?.status!=='complete'||receipt.result?.number!==33||!['open','closed'].includes(receipt.result?.state)||typeof receipt.result?.title!=='string'||!Number.isFinite(Date.parse(receipt.result?.updatedAt)))throw Error('reçu invalide');
   const title=document.createElement('strong'),meta=document.createElement('p'),link=document.createElement('a');
   title.textContent=receipt.result.title;meta.textContent=(receipt.result.state==='open'?'Ouvert':'Fermé')+' · Dernière mise à jour GitHub : '+dateFmt.format(new Date(receipt.result.updatedAt));
   link.href='https://github.com/MaitreJediOniAxi/Jonaxi/issues/33';link.target='_blank';link.rel='noopener noreferrer';link.textContent='Consulter le ticket public';
   result.append(title,meta,link);note.textContent=receipt.recovery===true?'Lecture récupérée. Premier échec conservé, aucune commande supplémentaire.':'Reçu unique conservé. Aucune commande supplémentaire.';
  }
  async function load(command=false){
   if(fetching)return;
   fetching=true;read.disabled=true;note.textContent=command?'Lecture en cours…':'Lecture du reçu…';
   try{
    const r=await fetch(path+(command?(retry?'/retry':''):'/status'),{method:command?'POST':'GET',credentials:'same-origin',cache:'no-store'});
    if(!r.ok)throw Error('reçu indisponible');
    const data=await r.json();if(!Object.hasOwn(data,'receipt'))throw Error('reçu incomplet');
    display(data.receipt);
   }catch{note.textContent='Résultat non confirmé. Referme puis réouvre ce panneau pour relire. Aucun renvoi automatique.';read.disabled=true;}
   finally{fetching=false;}
  }
  github33Open.onclick=()=>{
   panel.hidden=!panel.hidden;github33Open.setAttribute('aria-expanded',String(!panel.hidden));
   if(!panel.hidden)void load();
  };
  read.onclick=()=>{if(fetching||read.disabled||submitted)return;submitted=true;void load(true);};
 }
`;
