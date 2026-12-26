import {workerSource} from './worker-source.mjs';
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const w=workerSource();
const a=w.indexOf("async function fittedPhoto(file)"),b=w.indexOf("fileInput.onchange=async()=>",a);
const js=JSON.parse('"'+w.slice(a,b)+'"');
let drawn=0,closed=0;
const ctx={
 File, make:()=>({getContext:()=>({fillRect(){},drawImage(){drawn++}}),toBlob:cb=>cb(new Blob(['image'],{type:'image/jpeg'}))}),
 createImageBitmap:async()=>({width:4000,height:3000,close:()=>closed++})
};
vm.createContext(ctx);vm.runInContext(js+"; this.fit=fittedPhoto;",ctx);
const raw=new File(['hi'],'original.jpeg',{type:'image/jpeg'});
assert.equal(await ctx.fit(raw),raw);
const raw2={size:2*1024*1024,name:'Photo échantillon.heic'};
const jpg=await ctx.fit(raw2);
assert.equal(jpg.type,'image/jpeg');assert.match(jpg.name,/\.jpg$/);assert.equal(drawn,1);assert.equal(closed,1);
await assert.rejects(()=>ctx.fit({size:25*1024*1024,name:'big.heic'}),/moins de 24 Mo/);
ctx.createImageBitmap=async()=>{throw Error('decode')};
await assert.rejects(()=>ctx.fit(raw2),/ne peut pas être convertie/);
console.log("Sélection photo : JPEG inchangé, photo lourde convertie localement, taille et erreur de décodage gérées.");
