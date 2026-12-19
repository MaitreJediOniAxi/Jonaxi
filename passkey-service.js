import {rexAction} from './rex-app-adapter.mjs';
import {redeemVerifiedPairing} from './pairing.mjs';
import {renewP0Grant,freshIphoneAction,councilGitHubAction} from './p0-inline-grants.js';
import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from "@simplewebauthn/server";
import {initialize,saveChallenge,consumeChallenge,createSession} from "./passkey-storage.js";
const encode=bytes=>btoa(String.fromCharCode(...bytes));
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
export async function passkey(request,env,authorized) {
 const rpID=env.JONAXI_TEST_MODE==="true"?"jonaxi-test.damiendethoor.workers.dev":"jonaxi-api.damiendethoor.workers.dev";
 const origin="https://"+rpID;
 const reply=(data,status=200,extra={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store",...extra}});
 if(request.method!=="POST" || request.headers.get("Origin")!==origin) return reply({error:"Forbidden"},403);
 const path=new URL(request.url).pathname;
 const registration=path.startsWith("/passkeys/register/");
 if(registration && !authorized) return reply({error:"Unauthorized"},401);
 try {
 const db=env.AUTH_DB;
 await initialize(db);
 const body=await request.json();
 if(path==="/passkeys/register/options"){
 const existing=await db.prepare("SELECT id FROM passkeys").all();
 const options=await generateRegistrationOptions({rpName:"JONAXI",rpID,userName:"Jedi",userID:new TextEncoder().encode("jonaxi-owner"),attestationType:"none",excludeCredentials:existing.results.map(r=>({id:r.id})),authenticatorSelection:{authenticatorAttachment:"platform",residentKey:"required",userVerification:"required"}});
 return reply({options,id:await saveChallenge(db,options.challenge,"registration")});
 }
 if(path==="/passkeys/register/verify"){
 const challenge=await consumeChallenge(db,body.id,"registration");
 if(!challenge)return reply({error:"Expired challenge"},400);
 const result=await verifyRegistrationResponse({response:body.response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});
 if(!result.verified || !result.registrationInfo)return reply({error:"Verification failed"},401);
 const c=result.registrationInfo.credential;
 await db.prepare("INSERT INTO passkeys VALUES (?,?,?,?)").bind(c.id,encode(c.publicKey),c.counter,Math.floor(Date.now()/1000)).run();
 return reply({registered:true});
 }
 if(path==="/passkeys/login/options"){
 const options=await generateAuthenticationOptions({rpID,userVerification:"required"});
 return reply({options,id:await saveChallenge(db,options.challenge,"authentication")});
 }
 if(path==="/passkeys/login/verify"){
 const challenge=await consumeChallenge(db,body.id,"authentication");
 if(!challenge)return reply({error:"Expired challenge"},400);
 const c=await db.prepare("SELECT * FROM passkeys WHERE id=?").bind(body.response.id).first();
 if(!c)return reply({error:"Unauthorized"},401);
 const result=await verifyAuthenticationResponse({response:body.response,expectedChallenge:challenge,expectedOrigin:origin,expectedRPID:rpID,credential:{id:c.id,publicKey:decode(c.public_key),counter:c.counter},requireUserVerification:true});
 if(!result.verified)return reply({error:"Unauthorized"},401);
 const update=await db.prepare("UPDATE passkeys SET counter=? WHERE id=? AND counter=?").bind(result.authenticationInfo.newCounter,c.id,c.counter).run();
 if(update.meta.changes!==1)return reply({error:"Retry authentication"},409);
 const token=await createSession(db);
 try {
  if(typeof body.councilDeviceProof==='string') await redeemVerifiedPairing({
    origin,env,credentialId:c.id,deviceProof:body.councilDeviceProof,now:Math.floor(Date.now()/1000)
  });
  await renewP0Grant(origin,env,c.id,token);
  if(env.P0_COUNCIL_REX_APP==='true')await renewP0Grant(origin,env,c.id,token,Math.floor(Date.now()/1000),rexAction);
  if(env.P0_COUNCIL_NEW_SEND_TEST==='true')await renewP0Grant(origin,env,c.id,token,Math.floor(Date.now()/1000),'ACT-RECETTE-NOUVEL-ENVOI-CONSEIL-TEST-20261216');
  if(env.P0_COUNCIL_FRESH_IPHONE==='true')await renewP0Grant(origin,env,c.id,token,Math.floor(Date.now()/1000),freshIphoneAction);
  if(env.P0_COUNCIL_GITHUB_READ==='true')await renewP0Grant(origin,env,c.id,token,Math.floor(Date.now()/1000),councilGitHubAction);
 } catch { /* Normal sign-in does not grant Conseil access. */ }
 return reply({authenticated:true},200,{"Set-Cookie":"__Host-jonaxi="+token+"; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=3600"});
 }
 return reply({error:"Not found"},404);
 }catch{return reply({error:"Passkey request failed"},400);}
}
