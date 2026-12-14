import {openCouncilClient} from "./session-client.mjs";

const names={master:"Maître Jedi",axi:"Axicron",oni:"Onicron",claude:"Claude",hermes:"Hermès"};
const labels={connecting:"Connexion…",connected:"Connecté",reconnecting:"Reconnexion…",unavailable:"Conseil indisponible",closed:"Déconnecté"};

export function bindCouncilView({form, input, send, log, status, feedback, open=openCouncilClient, clientOptions={}}) {
 const doc=log.ownerDocument;
 let pending=null, running=false, connected=false, closed=false;
 const refresh=()=>{
  send.disabled=closed || running || !connected;
  input.readOnly=pending!==null;
  send.textContent=pending?"Réessayer":"Envoyer";
 };
 const client=open({...clientOptions,onStatus(value){
  connected=value==="connected";
  status.textContent=labels[value]??labels.unavailable;
  refresh();
 },onMessage(message){
  const entry=doc.createElement("li"), author=doc.createElement("strong"), body=doc.createElement("p");
  author.textContent=names[message.actor];
  body.textContent=message.body;
  entry.append(author,body);
  log.append(entry);
 }});
 async function submit(event){
  event.preventDefault();
  if (closed || running || !connected) return;
  if (!pending) {
   const text=input.value;
   if (!text.trim() || new TextEncoder().encode(text).length>65536) {
    feedback.textContent="Le message est vide ou trop long.";
    return;
   }
   pending={text,id:(clientOptions.makeId??(()=>globalThis.crypto.randomUUID()))()};
  }
  running=true;
  const current=pending;
  feedback.textContent="Envoi…";
  refresh();
  try {
   const receipt=await client.send(current.text,current.id);
   if(closed)return;
   if (receipt.state==="committed") {
    pending=null;
    input.value="";
    feedback.textContent="Message enregistré.";
   } else if (receipt.state==="session-required") {
    feedback.textContent="Session à rouvrir dans JONAXI avant de réessayer.";
   } else if (receipt.state==="conflict") {
    feedback.textContent="Envoi non confirmé : identifiant en conflit. Aucun renvoi automatique.";
   } else {
    feedback.textContent="Envoi non confirmé. Réessayer reprend le même message, sans en créer un second.";
   }
  } catch {
   if(!closed)feedback.textContent="Envoi non confirmé. Tu peux réessayer.";
  } finally {
   running=false;
   refresh();
  }
 }
 form.addEventListener("submit",submit);
 refresh();
 client.connect();
 return Object.freeze({close(){
  if(closed)return;
  closed=true;
  form.removeEventListener("submit",submit);
  client.close();
  refresh();
 }});
}
