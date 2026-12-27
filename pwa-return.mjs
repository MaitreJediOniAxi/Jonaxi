// Neutral same-origin landing page. No session reads/writes, credential exchange,
// data, query parameters, external URL or cookie changes. The cockpit guard alone
// decides whether a previously existing session is valid.
const PROD='https://jonaxi-api.damiendethoor.workers.dev';
const target='/cockpit?fresh=1';
const script="location.replace('/cockpit?fresh=1');";
const csp="default-src 'none'; script-src 'sha256-fo2rcvGxK2XTXtvhyizHYmKTzPHGtadIuA0vxsJPsTc='; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const headers={'Cache-Control':'no-store','Content-Security-Policy':csp,'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
export function pwaReturn(request,env){
 const u=new URL(request.url);
 if(u.origin!==PROD||u.pathname!=='/retour'||u.search||request.method!=='GET'||env?.JONAXI_TEST_MODE==='true')return new Response('Introuvable',{status:404,headers});
 return new Response('<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Retour JONAXI</title><style>body{background:#071522;color:#edf7ff;font:16px system-ui;margin:32px 16px}a{color:#5bd9f7;display:inline-block;padding:12px 0}</style></head><body><main><h1>Retour à JONAXI</h1><p>Ouverture de l’accueil…</p><a href="'+target+'">Ouvrir l’accueil</a></main><script>'+script+'</script></body></html>',{status:200,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
}
