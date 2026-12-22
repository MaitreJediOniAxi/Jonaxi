const repo='MaitreJediOniAxi/Jonaxi';
const limit=128*1024;

export async function readPublicIssue(fetcher=fetch){
 const response=await fetcher('https://api.github.com/repos/'+repo+'/issues/33',{
  method:'GET',redirect:'manual',headers:{Accept:'application/vnd.github+json','User-Agent':'JONAXI-council-command'},
  signal:AbortSignal.timeout(8000)
 });
 if(!response.ok||response.redirected||!response.body)throw Error('GitHub indisponible');
 const reader=response.body.getReader(), chunks=[];
 let n=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   n+=value.length;
   if(n>limit){await reader.cancel();throw Error('GitHub : réponse trop grande');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let i=0;
 for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}
 const issue=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
 const expected='https://github.com/'+repo+'/issues/33';
 if(issue.number!==33||issue.html_url!==expected||!['open','closed'].includes(issue.state)||typeof issue.title!=='string'||
  !issue.title.trim()||issue.title.length>180||typeof issue.updated_at!=='string'||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(issue.updated_at)||!Number.isFinite(Date.parse(issue.updated_at)))throw Error('GitHub : résultat hors périmètre');
 return {number:33,url:expected,state:issue.state,title:issue.title,updatedAt:issue.updated_at};
}
