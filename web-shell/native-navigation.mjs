// Fixed server-rendered fallback, even if a script fails before V8 hydration.
const coreHref=slug=>'/cockpit?fresh=1&open='+slug;
export const nativeCards=[
 ['jarvis','Dialogue Axi','/app/dialogue/'],['jonaxi-council-module','Conseil Jedi','/app/conseil/'],
 ['jonaxi-actions-module','Actions',coreHref('actions')],['mailToday','Mails à traiter',coreHref('mails-a-traiter')],
 ['jonaxi-agenda-module','Agenda',coreHref('agenda')],['jonaxi-resume-module','Résumé',coreHref('resume')],
 ['jonaxi-messagerie-module','Messagerie',coreHref('messagerie')],['jonaxi-projets-module','Projets',coreHref('projets')],
 ['jonaxi-veilles-module','Veilles',coreHref('veilles')],['jonaxi-reseaux-sociaux-module','Réseaux sociaux',coreHref('reseaux-sociaux')],
 ['jonaxi-pilotage-module','Pilotage','/app/pilotage/'],['v8-routines','Routines',coreHref('routines')],
 ['jonaxi-challenge-module','Challenge',coreHref('challenge')]
];
export const nativePaths=[...new Set(['/cockpit?fresh=1',...nativeCards.map(x=>x[2])])];
export const nativeFallbackMarkup='<noscript><style>.board,#cockpit-status{display:none!important}</style></noscript><section id="jonaxi-native-fallback" aria-label="Accès direct JONAXI"><h2>Accès direct</h2>'+nativeCards.map(([,label,href])=>'<a data-jonaxi-native="1" href="'+href.replaceAll('&','&amp;')+'">'+label+'</a>').join('')+'</section>';
export function nativeNavigationClick(e,a,origin,paths){
 if(e.isTrusted!==true||e.defaultPrevented||e.button!==0||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||!a||a.dataset?.jonaxiNative!=='1'||a.hasAttribute('download')||!['','_self'].includes(a.target||''))return false;
 try{const href=a.getAttribute('href');if(typeof href!=='string'||!paths.includes(href))return false;const u=new URL(href,origin);return u.origin===origin&&!u.username&&!u.password&&!u.port&&!u.hash&&href===u.pathname+u.search}catch{return false}
}
export const nativeNavigationScript='const jonaxiNativePaths='+JSON.stringify(nativePaths)+';'+nativeNavigationClick.toString()+';function installNativeHomeLinks(){if(typeof location!=="object"||location.origin!=="https://jonaxi-api.damiendethoor.workers.dev")return;const cards='+JSON.stringify(nativeCards)+';const convert=(node,href)=>{if(!node||typeof node.replaceWith!=="function"||!node.attributes||!node.childNodes)return false;const a=document.createElement("a");for(const attr of node.attributes)a.setAttribute(attr.name,attr.value);a.removeAttribute("type");a.classList.add("v8-card");a.href=href;a.dataset.jonaxiNative="1";a.referrerPolicy="no-referrer";a.append(...node.childNodes);const handler=node.onclick;a.onclick=e=>{if(e?.isTrusted!==true){e?.preventDefault();if(typeof handler==="function")return handler.call(node,e)}};node.replaceWith(a);return true};let complete=true;for(const [id,,href] of cards)if(!convert(document.getElementById(id),href))complete=false;const nav=document.querySelector(".v8-nav");if(!nav||nav.children.length!==3)complete=false;else{const nodes=Array.from(nav.children);for(let i=0;i<3;i++)if(!convert(nodes[i],["/cockpit?fresh=1","/cockpit?fresh=1&open=actions","/app/conseil/"][i]))complete=false}const fallback=document.getElementById("jonaxi-native-fallback");if(complete&&fallback)fallback.hidden=true}';
