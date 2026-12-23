const repo='MaitreJediOniAxi/Jonaxi';
const limit=128*1024;
export const readFailure=error=>['limite-github','http-github','reponse-github','reseau-github'].includes(error?.code)?error.code:'reseau-github';
const failure=code=>Object.assign(Error(code),{code});

export async function readPublicIssue(fetcher=fetch){
 const response=await fetcher('https://api.github.com/repos/'+repo+'/issues/33',{
  method:'GET',redirect:'manual',headers:{Accept:'application/vnd.github+json','User-Agent':'JONAXI-council-command','X-GitHub-Api-Version':'2022-11-28'},
  signal:AbortSignal.timeout(8000)
 });
 if(response.status===429||response.status===403&&response.headers.get('x-ratelimit-remaining')==='0')throw failure('limite-github');
 if(!response.ok||response.redirected||!response.body)throw failure('http-github');
 const reader=response.body.getReader(), chunks=[];
 let n=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   n+=value.length;
   if(n>limit){await reader.cancel();throw failure('reponse-github');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(n);let i=0;
 for(const chunk of chunks){bytes.set(chunk,i);i+=chunk.length;}
 let issue;try{issue=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw failure('reponse-github');}
 const expected='https://github.com/'+repo+'/issues/33';
 if(issue?.number!==33||typeof issue.html_url!=='string'||issue.html_url.toLowerCase()!==expected.toLowerCase()||!['open','closed'].includes(issue.state)||typeof issue.title!=='string'||
  !issue.title.trim()||issue.title.length>180||typeof issue.updated_at!=='string'||
  !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(issue.updated_at)||!Number.isFinite(Date.parse(issue.updated_at)))throw failure('reponse-github');
 return {number:33,url:expected,state:issue.state,title:issue.title,updatedAt:issue.updated_at};
}
