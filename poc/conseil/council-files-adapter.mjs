const formats={'image/png':[[137,80,78,71,13,10,26,10],'png'],'image/jpeg':[[255,216,255],'jpg'],'application/pdf':[[37,80,68,70,45],'pdf']};
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,120}$/.test(s);
const key=(c,m,f)=>'private/'+c+'/'+m+'/'+f;
const max=1048576, headers={'Cache-Control':'private, no-store'};
const no=status=>new Response(null,{status,headers});
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
export function createCouncilFiles({bucket,lookupMessage,lookupFile,createFile,authorize,origin}) {
 return {
 async put({principal,messageId,request}) {
  if(typeof origin!=='string'||request.headers.get('Origin')!==origin)return no(403);
  try{
   const c=principal?.councilId;
   if(!id(c)||!id(messageId))return no(404);
   const m=await lookupMessage(c,messageId);
   if(!m||m.councilId!==c||m.id!==messageId||m.actor!==principal.actor||!authorize(principal,m,'upload'))return no(404);
   const type=request.headers.get('Content-Type'), format=Object.hasOwn(formats,type)?formats[type]:null;
   if(!format)return no(415);
   if(Number(request.headers.get('Content-Length'))>max)return no(413);
   const reader=request.body?.getReader();
   if(!reader)return no(400);
   const chunks=[];let size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){void reader.cancel().catch(()=>{});return no(413);}chunks.push(value);}}
   finally{reader.releaseLock();}
   const bytes=new Uint8Array(size);let pos=0;for(const x of chunks){bytes.set(x,pos);pos+=x.length;}
   if(!format[0].every((v,i)=>bytes[i]===v))return no(415);
   const sha256=await hash(bytes),fileId=crypto.randomUUID(),k=key(c,messageId,fileId);
   await bucket.put(k,bytes,{httpMetadata:{contentType:type}});
   try{await createFile({fileId,councilId:c,messageId,actor:principal.actor,type,size,sha256,scanStatus:'pending'});}
   catch{
    // Do not delete on an uncertain metadata commit; a private lifecycle review resolves any orphan.
    return no(503);
   }
   return Response.json({fileId,scanStatus:'pending'},{status:201,headers});
  }catch{return no(503);}
 },
 async get({principal,fileId}) {
  try{
   const c=principal?.councilId;
   if(!id(c)||!id(fileId))return no(404);
   const f=await lookupFile(c,fileId);
   if(!f||f.fileId!==fileId||f.councilId!==c||!id(f.messageId)||f.scanStatus!=='clean'||!Object.hasOwn(formats,f.type)||!authorize(principal,f,'download'))return no(404);
   const m=await lookupMessage(c,f.messageId);
   if(!m||m.councilId!==c||m.id!==f.messageId||m.actor!==f.actor||!authorize(principal,m,'read'))return no(404);
   const obj=await bucket.get(key(c,f.messageId,fileId));
   if(!obj||obj.size!==f.size||obj.size>max)return no(404);
   const bytes=await obj.arrayBuffer();
   if(bytes.byteLength!==f.size||await hash(bytes)!==f.sha256)return no(404);
   return new Response(bytes,{headers:{...headers,'Content-Type':f.type,'Content-Disposition':'attachment; filename="document.'+formats[f.type][1]+'"','X-Content-Type-Options':'nosniff'}});
  }catch{return no(503);}
 }
 };
}
