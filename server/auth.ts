import {createHash,randomBytes,randomUUID,createPublicKey,verify,timingSafeEqual} from "node:crypto";
import {db,transaction} from "./db.ts";
import type {IncomingMessage,ServerResponse} from "node:http";
const SESSION="ls_session", FLOW="ls_oauth", MAX_AGE=30*86400;
const token=()=>randomBytes(32).toString("base64url");
const hash=(v:string)=>createHash("sha256").update(v).digest("hex");
const challenge=(v:string)=>createHash("sha256").update(v).digest("base64url");
const safeEq=(a:string,b:string)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
const clientId=process.env.GOOGLE_CLIENT_ID?.trim()||"";
const clientSecret=process.env.GOOGLE_CLIENT_SECRET?.trim()||"";
export const origin=new URL(process.env.APP_ORIGIN||process.env.RENDER_EXTERNAL_URL||`http://localhost:${process.env.PORT||10000}`).origin;
const secure=origin.startsWith("https:");
if(process.env.NODE_ENV==="production"&&!secure)throw new Error("Production APP_ORIGIN must use HTTPS");
export const googleEnabled=Boolean(clientId&&clientSecret);
export type Session={player_id:string,provider:"google"|"guest",expires:number};
function cookie(req:IncomingMessage,key:string){return(req.headers.cookie||"").split(";").map(v=>v.trim()).find(v=>v.startsWith(key+"="))?.slice(key.length+1)||""}
function putCookie(res:ServerResponse,name:string,value:string,age:number){
 const v=`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure?"; Secure":""}`;
 const prev=res.getHeader("Set-Cookie");res.setHeader("Set-Cookie",[...(Array.isArray(prev)?prev:prev?[String(prev)]:[]),v]);
}
export async function session(req:IncomingMessage):Promise<Session|null>{
 const t=cookie(req,SESSION);if(!/^[A-Za-z0-9_-]{43}$/.test(t))return null;
 return await db().prepare("SELECT player_id,provider,expires FROM auth_sessions WHERE hash=? AND expires>?").bind(hash(t),Date.now()).first<Session>();
}
async function removeSession(req:IncomingMessage){const t=cookie(req,SESSION);if(t)await db().prepare("DELETE FROM auth_sessions WHERE hash=?").bind(hash(t)).run()}
async function startSession(req:IncomingMessage,res:ServerResponse,id:string,provider:Session["provider"]){
 const t=token();await transaction(async()=>{
 await removeSession(req);await db().prepare("DELETE FROM auth_sessions WHERE expires<=?").bind(Date.now()).run();
 await db().prepare("INSERT INTO auth_sessions(hash,player_id,provider,expires) VALUES(?,?,?,?)").bind(hash(t),id,provider,Date.now()+MAX_AGE*1000).run();
 });
 putCookie(res,SESSION,t,MAX_AGE);
}
export function sameOrigin(req:IncomingMessage){return req.headers.origin===origin&&req.headers["sec-fetch-site"]!=="cross-site"}
export async function guest(req:IncomingMessage,res:ServerResponse){
 const current=await session(req);if(current)return current.provider;
 await startSession(req,res,`guest:${randomUUID()}`,"guest");return "guest";
}
export async function logout(req:IncomingMessage,res:ServerResponse){await transaction(()=>removeSession(req));putCookie(res,SESSION,"",0);putCookie(res,FLOW,"",0)}
function redirect(res:ServerResponse,path:string){res.writeHead(303,{"Location":path,"Cache-Control":"no-store"});res.end()}
const callbackUrl=()=>origin+"/auth/google/callback";
export async function beginGoogle(req:IncomingMessage,res:ServerResponse){
 if(!googleEnabled)return redirect(res,"/?auth_error=google_unconfigured");
 const state=token(),verifier=token(),nonce=token();
 await db().batch([db().prepare("DELETE FROM auth_oauth_flows WHERE expires<=?").bind(Date.now()),db().prepare("INSERT INTO auth_oauth_flows(state_hash,verifier,nonce,expires) VALUES(?,?,?,?)").bind(hash(state),verifier,nonce,Date.now()+600000)]);
 putCookie(res,FLOW,state,600);
 const params=new URLSearchParams({client_id:clientId,redirect_uri:callbackUrl(),response_type:"code",scope:"openid profile",state,nonce,code_challenge:challenge(verifier),code_challenge_method:"S256",access_type:"online",prompt:"select_account"});
 redirect(res,"https://accounts.google.com/o/oauth2/v2/auth?"+params.toString());
}
type JwtClaims={iss?:string,aud?:string|string[],sub?:string,nonce?:string,exp?:number,iat?:number,azp?:string};
type Key=JsonWebKey&{kid?:string,alg?:string,use?:string};
export async function verifyGoogleIdToken(jwt:string,nonce:string,options:{audience?:string,keys?:Key[],now?:number}={}){
 const parts=jwt.split(".");if(parts.length!==3)throw Error("Invalid ID token");
 const head=JSON.parse(Buffer.from(parts[0],"base64url").toString()) as {alg:string,kid:string};
 const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString()) as JwtClaims;
 if(head.alg!=="RS256"||!head.kid)throw Error("Invalid signing algorithm");
 const keys=options.keys??await fetch("https://www.googleapis.com/oauth2/v3/certs",{signal:AbortSignal.timeout(10000)}).then(async r=>{if(!r.ok)throw Error("Google key endpoint error");return (await r.json() as {keys:Key[]}).keys});
 if(!Array.isArray(keys))throw Error("Invalid JWKS response");
 const key=keys.find(k=>k.kid===head.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig"));
 if(!key||!verify("RSA-SHA256",Buffer.from(parts[0]+"."+parts[1]),createPublicKey({key:key as import("node:crypto").JsonWebKey,format:"jwk"}),Buffer.from(parts[2],"base64url")))throw Error("Invalid ID token signature");
 const now=options.now??Math.floor(Date.now()/1000),audience=options.audience??clientId;
 const audiences=Array.isArray(claims.aud)?claims.aud:[claims.aud];
 if(!audience||!audiences.includes(audience)||(claims.azp&&claims.azp!==audience)||(audiences.length>1&&claims.azp!==audience))throw Error("Invalid audience");
 if(!["https://accounts.google.com","accounts.google.com"].includes(claims.iss||"")||typeof claims.exp!=="number"||claims.exp<=now||typeof claims.iat!=="number"||claims.iat>now+60||typeof claims.nonce!=="string"||!safeEq(nonce,claims.nonce)||typeof claims.sub!=="string"||!/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub))throw Error("Invalid ID token claims");
 return claims.sub;
}
export async function finishGoogle(req:IncomingMessage,res:ServerResponse,url:URL){
 const state=url.searchParams.get("state")||"",saved=cookie(req,FLOW);
 putCookie(res,FLOW,"",0);
 if(!googleEnabled||!state||!saved||!safeEq(state,saved))return redirect(res,"/?auth_error=google_state");
 const flow=await transaction(()=>db().prepare("DELETE FROM auth_oauth_flows WHERE state_hash=? AND expires>? RETURNING verifier,nonce").bind(hash(state),Date.now()).first<{verifier:string,nonce:string}>());
 if(!flow||url.searchParams.has("error"))return redirect(res,"/?auth_error=google_cancelled");
 try{
  const code=url.searchParams.get("code");if(!code)throw Error("Missing authorization code");
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:callbackUrl(),grant_type:"authorization_code",code_verifier:flow.verifier}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error("Google token exchange failed");
  const {id_token}=await r.json() as {id_token?:string};if(!id_token)throw Error("Missing ID token");
  const sub=await verifyGoogleIdToken(id_token,flow.nonce);
  await startSession(req,res,"google:"+sub,"google");return redirect(res,"/");
 }catch{redirect(res,"/?auth_error=google_failed")}
}
