const model='@cf/google/gemma-4-26b-a4b-it';
const base='Conseil privé JONAXI. Réponds en français, brièvement. Tu produis du texte uniquement : ne prétends pas avoir exécuté une action ou modifié un dossier.';
const approvedRex='REX validé : revenir et actualiser la même fiche Actions dans le même onglet. Un essai local ne valide pas la recette iPhone.';
const bytes=s=>new TextEncoder().encode(s).length;
export function councilWorkersAI(binding){
 if(typeof binding?.run!=='function')return null;
 return {async generate({role,input,prior}){
  if(typeof input!=='string'||!input||bytes(input)>1200||!['axi','oni'].includes(role)||
     (role==='oni'&&(typeof prior!=='string'||!prior||bytes(prior)>1200)))throw Error('invalid-request');
  const roleGuide=role==='axi'?'Rôle Axi : propose une réponse pratique.':'Rôle Oni : relis la première réponse, confirme ou signale un point à corriger.';
  const messages=[{role:'system',content:base+' '+roleGuide+' '+approvedRex},
   {role:'user',content:JSON.stringify(role==='axi'?{message:input}:{message:input,reponse_a_examiner:prior})}];
  const r=await binding.run(model,{messages,max_completion_tokens:120,temperature:0.2,chat_template_kwargs:{enable_thinking:false}});
  const stop=r?.choices?.[0]?.finish_reason??r?.finish_reason;
  if(['length','content_filter'].includes(stop))throw Error('incomplete');
  const raw=r?.response??r?.choices?.[0]?.message?.content;
  if(typeof raw!=='string'||!raw.trim()||bytes(raw.trim())>1200)throw Error('unexpected-output');
  return raw.trim();
 }};
}
