const HOST="jonaxi-test.damiendethoor.workers.dev";
const CLAIM_HASH="802827f64e7297f5d34bb8d2db01ca23495b00ec0c26bb4a64f8e925813aada7";
const KEY="jonaxi-self-pdf-v1";
const FILENAME="jonaxi-test-piece.pdf";
const SUBJECT="[JONAXI TEST] Envoi à moi-même avec PDF";
const BODY="Bonjour, ceci est un essai d’envoi depuis Actions dans JONAXI TEST. Le PDF joint est fictif. Aucune réponse ni démarche n’est attendue.";
const hex=/^[a-f0-9]{64}$/;
async function digest(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");}
const enc=new TextEncoder();
function pdf(){
  const content="BT /F1 19 Tf 72 730 Td (JONAXI TEST - document fictif) Tj ET\n";
  const objects=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Kids [3 0 R] /Count 1 >>","<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+content.length+" >>\nstream\n"+content+"endstream"];
  let s="%PDF-1.4\n";const offsets=["0000000000 65535 f \n"];
  objects.forEach((v,i)=>{offsets.push(String(s.length).padStart(10,"0")+" 00000 n \n");s+=(i+1)+" 0 obj\n"+v+"\nendobj\n";});
  const start=s.length;return enc.encode(s+"xref\n0 "+offsets.length+"\n"+offsets.join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n");
}
export function selfTestEnabled(url,env){return url.protocol==="https:"&&url.hostname===HOST&&env.JONAXI_TEST_MODE==="true";}
async function trustedRelay(request){
  const token=(request.headers.get("Authorization")||"").replace(/^Bearer /,"");if(!hex.test(token))return false;
  const hashed=await digest(enc.encode(token));
  let diff=0;for(let i=0;i<64;i++)diff|=hashed.charCodeAt(i)^CLAIM_HASH.charCodeAt(i);return diff===0;
}
async function smallJson(request){const declared=Number(request.headers.get("Content-Length")||0);if(declared>400)return null;const t=await request.text();if(t.length>400)return null;try{return JSON.parse(t);}catch{return null;}}
const table="CREATE TABLE IF NOT EXISTS jonaxi_test_self_mail (id TEXT PRIMARY KEY, phase TEXT NOT NULL, queued_at INTEGER NOT NULL)";
export async function selfTestRoute(request,env,reply,sessionOk){
  const url=new URL(request.url);if(!selfTestEnabled(url,env))return reply({error:"Route indisponible"},404);
  const op=url.pathname.split("/").at(-1);const isRelay=["claim","finish"].includes(op);
  if(isRelay?!(await trustedRelay(request)):!sessionOk&&op!=="pdf")return reply({error:"Accès non autorisé"},401);
  const bytes=pdf();const sha=await digest(bytes);
  if(op==="pdf"&&request.method==="GET")return new Response(bytes,{headers:{"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="'+FILENAME+'"',"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
  if(!((op==="status"&&request.method==="GET")||(["confirm","claim","finish"].includes(op)&&request.method==="POST")))return reply({error:"Méthode interdite"},405);
  if(op==="confirm"&&(request.headers.get("Origin")!==url.origin||!request.headers.get("Content-Type")?.startsWith("application/json")))return reply({error:"Confirmation interdite"},403);
  const input=(op==="confirm"||op==="finish")?await smallJson(request):null;
  if(op==="confirm"&&(!input||Object.keys(input).length!==2||input.intent!=="mail-to-myself-with-test-pdf"||input.pdfSha!==sha))return reply({error:"Choisis le PDF de recette intact puis confirme."},400);
  if(op==="finish"&&(!input||Object.keys(input).length!==1||!["verified","uncertain","rejected"].includes(input.phase)))return reply({error:"Résultat invalide"},400);
  try{
    const db=env.AUTH_DB;await db.prepare(table).run();const now=Date.now();
    const read=()=>db.prepare("SELECT phase, queued_at FROM jonaxi_test_self_mail WHERE id = ?").bind(KEY).first();
    const snapshot=r=>r?.phase==="queued"&&now-r.queued_at>1200000?"expired":r?.phase||"ready";
    if(op==="status")return reply({phase:snapshot(await read()),subject:SUBJECT,text:BODY,fileName:FILENAME});
    if(op==="confirm"){
      await db.prepare("INSERT INTO jonaxi_test_self_mail (id,phase,queued_at) VALUES (?,?,?) ON CONFLICT(id) DO NOTHING").bind(KEY,"queued",now).run();
      return reply({phase:snapshot(await read())});
    }
    if(op==="claim"){
      const row=await db.prepare("UPDATE jonaxi_test_self_mail SET phase = 'claimed' WHERE id = ? AND phase = 'queued' AND queued_at >= ? RETURNING queued_at").bind(KEY,now-1200000).first();
      return row?reply({phase:"claimed",job:KEY,recipientPolicy:"verified-icloud-owner-only",subject:SUBJECT,text:BODY,fileName:FILENAME,pdfSha:sha,queuedAt:row.queued_at}):reply({phase:snapshot(await read())},409);
    }
    const row=await db.prepare("UPDATE jonaxi_test_self_mail SET phase = ? WHERE id = ? AND phase = 'claimed' RETURNING phase").bind(input.phase,KEY).first();
    return row?reply(row):reply({error:"Ce test ne peut pas être finalisé de nouveau"},409);
  }catch{return reply({error:"File de test indisponible. Aucun envoi confirmé."},503);}
}
