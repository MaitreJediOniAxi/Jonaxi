/** Owner-only Council attachment transport. No bytes or file metadata are sent to the model. */
export const MAX_COUNCIL_FILE_BYTES=1024*1024;
const MAX_MULTIPART=MAX_COUNCIL_FILE_BYTES+16384;
const ID=/^[a-f0-9]{32}$/;
const enc=new TextEncoder();
const forms=/^multipart\/form-data\s*;\s*boundary=(?:"[^\r\n"]{1,70}"|[^\s;\r\n]{1,70})\s*$/i;
const dec=new TextDecoder('ascii');
const fail=status=>({status});
export function attachmentQuery(search){
 const m=/^\?attachment=([a-f0-9]{32})$/.exec(search);
 return m?.[1]??null;
}
export function attachmentFetchSameOrigin(request){
 const origin=request.headers.get('Origin');
 const site=request.headers.get('Sec-Fetch-Site');
 return (origin===null||origin===new URL(request.url).origin)&&(site===null||site==='same-origin');
}
export function multipartTurnType(request){return /^multipart\/form-data\b/i.test(request.headers.get('Content-Type')??'');}
function detected(bytes){
 if([137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)&&bytes.length>=24&&dec.decode(bytes.subarray(12,16))==='IHDR')return ['image/png','png'];
 if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217)return ['image/jpeg','jpg'];
 if(bytes.length>=8&&dec.decode(bytes.subarray(0,5))==='%PDF-'&&/^\d\.\d$/.test(dec.decode(bytes.subarray(5,8))))return ['application/pdf','pdf'];
 return null;
}
function nameFor(name,ext){
 const base=name.split(/[\\/]/).at(-1)?.normalize('NFKD').replace(/\p{M}/gu,'').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9 _-]/g,'_').trim().slice(0,60)||'piece-jointe';
 return base+'.'+ext;
}
export async function readAttachmentTurn(request){
 const contentType=request.headers.get('Content-Type')??'';
 if(!forms.test(contentType)||!request.body)return fail(400);
 const length=request.headers.get('Content-Length');
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_MULTIPART))return fail(413);
 const reader=request.body.getReader(), chunks=[];
 let n=0;
 try{
  while(true){
   const {done,value}=await reader.read();if(done)break;
   n+=value.byteLength;if(n>MAX_MULTIPART){void reader.cancel().catch(()=>{});return fail(413);}
   chunks.push(value);
  }
  const form=await new Request(request.url,{method:'POST',body:new Blob(chunks),headers:{'Content-Type':contentType}}).formData();
  const keys=[...form.keys()].sort().join();
  if(keys!=='file,id,text')return fail(400);
  const id=form.get('id'),value=form.get('text'),file=form.get('file');
  if(typeof id!=='string'||!ID.test(id)||typeof value!=='string'||enc.encode(value).byteLength>1200||typeof file==='string'||!file||!file.size)return fail(400);
  if(file.size>MAX_COUNCIL_FILE_BYTES)return fail(413);
  const data=await file.arrayBuffer(),kind=detected(new Uint8Array(data));
  if(!kind)return fail(415);
  const [type,ext]=kind;
  const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
  return {status:200,id,text:value.trim(),attachment:{name:nameFor(file.name,ext),type,size:file.size,sha256,data}};
 }catch{return fail(400);}finally{reader.releaseLock();}
}
export function forwardAttachmentTurn({id,text,attachment}){
 const form=new FormData();
 form.append('id',id);form.append('text',text);
 form.append('file',new Blob([attachment.data],{type:attachment.type}),attachment.name);
 return form;
}
export async function attachmentDownload(item){
 const data=item?.data instanceof ArrayBuffer?new Uint8Array(item.data):item?.data instanceof Uint8Array?item.data:null;
 if(!data||!['image/png','image/jpeg','application/pdf'].includes(item.type)||!/^[a-zA-Z0-9 _-]{1,60}\.(?:png|jpg|pdf)$/.test(item.name)||data.byteLength!==item.size||item.size<1||item.size>MAX_COUNCIL_FILE_BYTES)return null;
 const kind=detected(data);
 if(!kind||kind[0]!==item.type||!item.name.endsWith('.'+kind[1])||!(/^[a-f0-9]{64}$/).test(item.sha256??''))return null;
 const actual=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');
 if(actual!==item.sha256)return null;
 return new Response(data,{headers:{
  'Content-Type':item.type,'Content-Length':String(item.size),
  'Content-Disposition':'attachment; filename="'+item.name+'"',
  'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"sandbox; default-src 'none'",
  'Referrer-Policy':'no-referrer'
 }});
}
