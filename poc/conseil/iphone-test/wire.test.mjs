import assert from "node:assert/strict";
class El extends EventTarget{
 constructor(tag){super();this.nodeName=tag;this.textContent="";this.children=[];this.attrs={};this.style={color:"",getPropertyValue:()=>this.style.color,setProperty:(_,v)=>{this.style.color=v;}};}
 setAttribute(k,v){this.attrs[k]=v;}
 append(...nodes){this.children.push(...nodes);}
 cloneNode(){const c=new El(this.nodeName);c.src=this.src;return c;}
 get firstElementChild(){return this.children.at(0)}
 get lastElementChild(){return this.children.at(-1)}
 querySelector(tag){return this.children.find(x=>x.nodeName===tag)}
 focus(){this.focused=true}
}
const ids=Object.fromEntries(["messages","send","status","back","clip","mic","composer","draft","connection"].map(id=>[id,new El(id)]));
const icon=new El("svg");ids.send.append(icon); ids.draft.value="";
const portraits=["Maître Jedi","Axicron","Onicron","Claude","Hermès"].map((n,i)=>{
 const el=new El("div"),img=new El("img"),name=new El("span");
 img.src="fixture"+i;name.textContent=n;el.style.color="color"+i;el.append(img,name);return el;
});
const document={getElementById:id=>ids[id],querySelectorAll:s=>{assert.equal(s,".agents .agent");return portraits},createElement:t=>new El(t)};
globalThis.document=document;
let navigation;globalThis.location={origin:"http://127.0.0.1:1234",assign:p=>{navigation=p}};
const lifecycle=new EventTarget();
globalThis.addEventListener=lifecycle.addEventListener.bind(lifecycle);
let stream,post;
class Stream{
 constructor(u){stream=this;this.url=u;this.readyState=1}
 close(){this.readyState=2}
 message(seq,actor,body){this.onmessage({lastEventId:String(seq),data:JSON.stringify({seq,actor,body})})}
}
globalThis.__LOCAL_ONLY_FIXTURE__={origin:"https://jonaxi-test.damiendethoor.workers.dev",makeId:()=>"test-id",EventStream:Stream,fetchImpl:async(u,r)=>{
 post={u,r,x:JSON.parse(r.body)};
 return {ok:true,json:async()=>({event:{seq:1,body:post.x.body,client_id:post.x.clientId}})};
}};
await import("./wire.mjs");
assert(ids.send.disabled);
assert.equal(stream.url.searchParams.get("after"),"0");
stream.onopen();assert(!ids.send.disabled);assert.equal(ids.send.firstElementChild,icon);
ids.draft.value="<i>texte fictif</i>";
assert.equal(ids.composer.dispatchEvent(new Event("submit",{cancelable:true})),false);
await new Promise(r=>setTimeout(r,0));
assert.equal(post.r.credentials,"same-origin");
assert.equal(post.x.clientId,"test-id");
assert.equal(ids.messages.children.length,0);
stream.message(1,"master",post.x.body);
stream.message(1,"master",post.x.body);
assert.equal(ids.messages.children.length,1);
const msg=ids.messages.firstElementChild;
assert.equal(msg.firstElementChild.src,"fixture0");
assert.equal(msg.lastElementChild.lastElementChild.textContent,post.x.body);
assert.equal(msg.lastElementChild.lastElementChild.children.length,0);
ids.mic.onclick();assert(ids.draft.focused);
ids.clip.onclick();assert.match(ids.status.textContent,/pas encore disponibles/);
ids.back.onclick();assert.equal(navigation,"/face");
lifecycle.dispatchEvent(new Event("pagehide"));
assert.equal(stream.readyState,2);assert(ids.send.disabled);
console.log("Câblage maquette : vérifications réussies sur DOM simulé ; pas de Safari/iPhone.");
