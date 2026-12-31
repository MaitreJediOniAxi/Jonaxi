import test from 'node:test';
import assert from 'node:assert/strict';
import {challengeRoute} from '../web-modules/challenge.mjs';
import {PREFIX} from '../web-modules/challenge-season.mjs';
const token='a'.repeat(64),env={AUTH_DB:{prepare(){return{bind(){return{first:async()=>({ok:true})}}}}},NOTION_TOKEN:'FIXTURE'};
const reply=(body,status=200)=>({body,status});
const block=(n,text,type='paragraph')=>({id:'00000000-0000-0000-0000-'+String(n).padStart(12,'0'),type,[type]:{rich_text:[{plain_text:text}]},has_children:false});
const score={saison:'2026-2027',type:'score',id:'FIX-SCORE',date:'2026-12-01',revision:1,etat:'provisoire',maitre:42,ia:7,axi:null,oni:null,versionRegles:null,source:{type:'registre-prive',ref:'FIXTURE-PRIVATE'}};
const req=method=>new Request('https://fixture.invalid/api/modules/challenge',{method});
test('route retains authentication and GET-only, no external read when unauthorized',async()=>{const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('must not fetch')};try{assert.equal((await challengeRoute(req('GET'),env,'invalid',reply)).status,401);assert.equal((await challengeRoute(req('POST'),env,token,reply)).status,405);assert.equal(calls,0)}finally{globalThis.fetch=old}});
test('complete exact private pagination projects only explicit score; retains raw historical API items',async()=>{const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return Response.json(calls===1?{results:[block(1,'Historique fictif')],has_more:true,next_cursor:'fixture-cursor'}:{results:[block(2,PREFIX+JSON.stringify(score))],has_more:false,next_cursor:null})};try{const r=await challengeRoute(req('GET'),env,token,reply);assert.equal(r.status,200);assert.equal(r.body.items.length,2);assert.equal(r.body.season.score.maitre,42);assert.equal(r.body.partial,false);assert.equal(calls,2)}finally{globalThis.fetch=old}});
test('missing cursor, repeated page block or malformed fragments => partial and no score',async()=>{for(const scenario of ['no-cursor','duplicate','bad-fragment','child']){const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;const first=block(1,PREFIX+JSON.stringify(score));if(scenario==='bad-fragment')first.paragraph.rich_text.push({x:'malformed'});if(scenario==='child')first.has_children=true;if(scenario==='no-cursor')return Response.json({results:[first],has_more:true,next_cursor:null});if(scenario==='duplicate')return Response.json({results:[first],has_more:calls===1,next_cursor:calls===1?'fixture-cursor':null});return Response.json({results:[first],has_more:false,next_cursor:null})};try{const r=await challengeRoute(req('GET'),env,token,reply);assert.equal(r.body.partial,true);assert.equal(r.body.season.score,null)}finally{globalThis.fetch=old}}});
test('has_more false with non-null/missing cursor or malformed has_more and true cursor => partial, no score',async()=>{
 const cases=[
  {has_more:false,next_cursor:'unexpected'},
  {has_more:false,next_cursor:0},
  {has_more:false,next_cursor:''},
  {has_more:false},
  {has_more:'false',next_cursor:null},
  {has_more:0,next_cursor:null},
  {next_cursor:null},
  {has_more:true,next_cursor:null},
  {has_more:true,next_cursor:''},
  {has_more:true,next_cursor:' leading'},
  {has_more:true,next_cursor:'a\u0000b'},
  {has_more:true,next_cursor:'a'.repeat(513)}
 ];
 for(const response of cases){
  let calls=0;const old=globalThis.fetch;globalThis.fetch=async()=>{calls++;return Response.json({results:[block(1,PREFIX+JSON.stringify(score))],...response})};
  try{const r=await challengeRoute(req('GET'),env,token,reply);assert.equal(r.status,200);assert.equal(r.body.partial,true,JSON.stringify(response));assert.equal(r.body.season.score,null);assert.equal(calls,1);}finally{globalThis.fetch=old}
 }
});
