const room='synthetic-355af0010000000000000022';
const replies=new Map([[2,['axi','smoke-reply-0']],[4,['oni','smoke-reply-1']],[6,['axi','smoke-reply-2']],[8,['oni','smoke-reply-3']]]);
export async function readCouncilModelReplies(namespace,after){
 if (![0,2,4,6,8].includes(after))return null;
 const ledger=namespace.get(namespace.idFromName(room));
 const response=await ledger.fetch(new Request('https://council.internal/history?after='+after));
 if(!response.ok||!response.headers.get('content-type')?.startsWith('application/json'))return null;
 const {events}=await response.json();
 if(!Array.isArray(events))return null;
 const expected=[...replies.keys()].filter(seq=>seq>after);
 const selected=events.filter(event=>Number.isSafeInteger(event?.seq)&&event.seq>after&&replies.has(event.seq));
 if(selected.length!==expected.length)return null;
 const items=[];
 for(const [i,event] of selected.entries()){
  const seq=expected[i], [actor,id]=replies.get(seq);
  if(event.seq!==seq||event.actor!==actor||event.client_id!==id||
     typeof event.body!=='string'||!event.body.trim()||event.body.length>4000)return null;
  items.push({seq,role:actor==='axi'?'Gemma – rôle A (TEST)':'Gemma – rôle B (TEST)',message:event.body});
 }
 return {fixture:true,model:'Gemma',agentsConnected:false,after,nextCursor:items.at(-1)?.seq??after,items};
}
