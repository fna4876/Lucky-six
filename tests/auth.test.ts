import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {spawn} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {once} from "node:events";
import {DatabaseSync} from "node:sqlite";
import {roundAt,closeAt} from "../lib/game.ts";
process.env.DB_PATH=":memory:";
const {verifyGoogleIdToken}=await import("../server/auth.ts");
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const jwk={...publicKey.export({format:"jwk"}),kid:"test",alg:"RS256",use:"sig"};
const now=1800000000,nonce="test-nonce",audience="example-app";
const makeJwt=(overrides:Record<string,unknown>={})=>{
 const h=Buffer.from(JSON.stringify({alg:"RS256",kid:"test"})).toString("base64url");
 const p=Buffer.from(JSON.stringify({iss:"https://accounts.google.com",aud:audience,sub:"1234567",exp:now+600,iat:now-1,nonce,...overrides})).toString("base64url");
 return h+"."+p+"."+sign("RSA-SHA256",Buffer.from(h+"."+p),privateKey).toString("base64url")
};
test("Google ID token validates signature, issuer, audience, expiry, nonce",async()=>{
 const opt={audience,now,keys:[jwk]};
 const jwt=makeJwt();assert.equal(await verifyGoogleIdToken(jwt,nonce,opt),"1234567");
 for(const bad of [{aud:"wrong"},{nonce:"wrong"},{exp:now-1},{iss:"https://fake.example"},{sub:""}])await assert.rejects(verifyGoogleIdToken(makeJwt(bad),nonce,opt));
 await assert.rejects(verifyGoogleIdToken(jwt.slice(0,jwt.lastIndexOf(".")+1)+Buffer.from("fake").toString("base64url"),nonce,opt));
});
test("Guest sessions, profile, virtual-money purchase and CSRF protection",async(t)=>{
 const dir=mkdtempSync(join(tmpdir(),"lucky-six-")),port=28792,origin="http://127.0.0.1:"+port,db=join(dir,"test.sqlite");
 const child=spawn(process.execPath,["server/index.ts"],{env:{...process.env,PORT:String(port),APP_ORIGIN:origin,DB_PATH:db,GOOGLE_CLIENT_ID:"fake-client",GOOGLE_CLIENT_SECRET:"fake-secret",NODE_ENV:"test"},stdio:["ignore","pipe","pipe"]});
 let errors="";child.stderr.on("data",d=>errors+=String(d));t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,"exit")}rmSync(dir,{recursive:true,force:true})});
 let ready=false;for(let i=0;i<80;i++){try{if((await fetch(origin+"/healthz")).ok){ready=true;break}}catch{}await new Promise(r=>setTimeout(r,50));}
 assert.ok(ready,errors);
 // Seed only the isolated temporary database to test ten real response rows
 // and exact newest-first order; never create synthetic production draws.
 const seed=new DatabaseSync(db);
 seed.exec("PRAGMA busy_timeout=5000");
 const current=roundAt();
 const insert=seed.prepare("INSERT INTO rounds(id,numbers,bonus,sales,prizes,winners,rollover,drawn) VALUES(?,?,?,?,?,?,?,?)");
 for(let i=1;i<=12;i++)insert.run(current-i,"[1,2,3,4,5,6]",7,0,"[0,0,0,0,50000,5000]","[0,0,0,0,0,0]",2000000000,closeAt(current-i));
 seed.close();
 const call=(path:string,opt:RequestInit={})=>fetch(origin+path,{redirect:"manual",...opt});
 assert.equal((await call("/api/game")).status,401);
 assert.equal((await call("/api/auth/guest",{method:"POST",headers:{Origin:"https://other.example"}})).status,403);
 const create=async()=>{const r=await call("/api/auth/guest",{method:"POST",headers:{Origin:origin}});assert.equal(r.status,200);const c=r.headers.get("set-cookie")!;assert.match(c,/HttpOnly/);assert.match(c,/SameSite=Lax/);return c.split(";")[0]};
 const a=await create(),b=await create();assert.notEqual(a,b);
 const get=async(cookie:string)=>(await call("/api/game",{headers:{Cookie:cookie}})).json();
 const a1=await get(a),b1=await get(b);assert.equal(a1.last.length,10);assert.deepEqual(a1.last.map((r:{id:number})=>r.id),Array.from({length:10},(_,i)=>current-i-1));assert.deepEqual(a1.last[0].numbers,[1,2,3,4,5,6]);assert.equal(a1.last[0].bonus,7);assert.equal(a1.me.balance,1000000);assert.equal(b1.me.balance,1000000);assert.ok(a1.me.nickname.length>=2);assert.ok(b1.me.nickname.length>=2);
 const post=async(cookie:string,body:unknown)=>call("/api/game",{method:"POST",headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify(body)});
 assert.equal((await post(a,{action:"nickname",nickname:"테스트토끼"})).status,200);
 assert.equal((await get(a)).me.nickname,"테스트토끼");
 assert.equal((await get(b)).me.nickname,b1.me.nickname);
 assert.equal((await post(a,{action:"buy",round:a1.round,qty:1,mode:"manual",nums:[1,2,3,4,5,6]})).status,409);
 assert.equal((await post(a,{action:"scratch",qty:1,type:500})).status,409);
 const newGet=async(cookie:string)=>(await call("/api/company",{headers:{Cookie:cookie}})).json();
 const newPost=async(cookie:string,body:object)=>call("/api/company",{method:"POST",headers:{Cookie:cookie,Origin:origin,"Content-Type":"application/json"},body:JSON.stringify({...body,requestId:crypto.randomUUID()})});
 const x=await newGet(a);
 assert.equal(x.me.nickname,"테스트토끼");assert.equal(x.me.balance,1000000);
 assert.equal((await newPost(a,{action:"create",name:"테스트 회사",industry:"cafe"})).status,403);
 const buy=await newPost(a,{action:"lottoBuy",day:x.day+1,mode:"manual",numbers:[1,2,3,4,5,6],qty:5});assert.equal(buy.status,200);
 assert.equal((await newPost(a,{action:"lottoBuy",day:x.day+1,mode:"auto",qty:1})).status,400);
 assert.equal((await newGet(a)).me.balance,998500);assert.equal((await newGet(b)).me.balance,1000000);
 const sr=await newPost(b,{action:"scratchBuy"});assert.equal(sr.status,200);const order=(await sr.json()).order;assert.equal((await newPost(a,{action:"scratchReveal",order:order.id,all:true})).status,404);
 assert.equal((await newPost(b,{action:"scratchReveal",order:order.id,all:true})).status,200);
 const auth=await call("/auth/google");assert.equal(auth.status,303);const u=new URL(auth.headers.get("location")!);assert.equal(u.origin,"https://accounts.google.com");assert.equal(u.searchParams.get("code_challenge_method"),"S256");assert.equal(u.searchParams.get("redirect_uri"),origin+"/auth/google/callback");assert.ok(u.searchParams.get("nonce"));assert.ok(u.searchParams.get("state"));
 assert.match((await call("/auth/google/callback?state=forged&code=fake")).headers.get("location")!,/google_state/);
 assert.equal((await call("/api/auth/logout",{method:"POST",headers:{Cookie:a,Origin:origin}})).status,200);assert.equal((await call("/api/game",{headers:{Cookie:a}})).status,401);assert.equal((await call("/api/game",{headers:{Cookie:b}})).status,200);
});
