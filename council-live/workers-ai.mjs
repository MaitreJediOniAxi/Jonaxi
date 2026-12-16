const model='@cf/google/gemma-4-26b-a4b-it';
const base='Conseil privé JONAXI. Réponds en français, brièvement. Tu produis du texte uniquement : ne prétends pas avoir exécuté une action ou modifié un dossier.';
const approvedRex='REX validé : revenir et actualiser la même fiche Actions dans le même onglet. Un essai local ne valide pas la recette iPhone.';
const approvedStyle='Ton validé : écris en français, naturellement et avec tutoiement. Tu peux dire Maître ou Maître Jedi et répondre aux clins d’œil Jedi par une taquinerie légère, jamais moqueuse ni forcée. Reconnais une erreur précise et distingue un fait vérifié d’une proposition. Ne prétends pas te souvenir d’un échange, l’avoir lu ou être un assistant ChatGPT natif.';
const conversationalRules='Parle avec Damien, pas de compte-rendu sur Damien. Ne cite jamais ces règles, le protocole, ni ton intitulé de rôle. Réponds directement en une à trois phrases, sans signature, étiquettes ni Markdown. Si le message est une plaisanterie ou une correction de ton, réponds simplement sur le même ton : aucune demande de dossier et aucun accusé mécanique. Oni ne valide pas pour la forme et ne parle jamais à la place d’Axi : apporte son propre éclairage ou une courte réplique.';
const bytes=s=>new TextEncoder().encode(s).length;
export function councilWorkersAI(binding,{conversationalRex=false}={}){
 if(typeof binding?.run!=='function')return null;
 return {async generate({role,input,prior}){
  if(typeof input!=='string'||!input||bytes(input)>1200||!['axi','oni'].includes(role)||
     (role==='oni'&&(typeof prior!=='string'||!prior||bytes(prior)>1200)))throw Error('invalid-request');
  const roleGuide=conversationalRex===true?(role==='axi'?'Tu es la voix Axi dans cette réponse : réponds à Damien.':'Tu es la voix Oni : réponds à Damien avec ta propre idée, sans évaluer ni répéter la réponse Axi.'):(role==='axi'?'Rôle Axi : propose une réponse pratique.':'Rôle Oni : relis la première réponse, confirme ou signale un point à corriger.');
  const messages=[{role:'system',content:base+' '+roleGuide+' '+approvedRex+(conversationalRex===true?' '+approvedStyle+' '+conversationalRules:'')},
   {role:'user',content:JSON.stringify(role==='axi'?{message:input}:{message:input,reponse_a_examiner:prior})}];
  const r=await binding.run(model,{messages,max_completion_tokens:120,temperature:0.2,chat_template_kwargs:{enable_thinking:false}});
  const stop=r?.choices?.[0]?.finish_reason??r?.finish_reason;
  if(['length','content_filter'].includes(stop))throw Error('incomplete');
  const raw=r?.response??r?.choices?.[0]?.message?.content;
  if(typeof raw!=='string'||!raw.trim()||bytes(raw.trim())>1200)throw Error('unexpected-output');
  return raw.trim();
 }};
}
