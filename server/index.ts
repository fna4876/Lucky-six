import {createServer,type IncomingMessage,type ServerResponse} from "node:http";
import {readFile,stat} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {ready,transaction,databaseKind} from "./db.ts";
import {getGame,postGame} from "./game-api.ts";
import {getCompany,postCompany,companyError,advance} from "./company-api.ts";
import {DAY,dayAt} from "../lib/company.ts";
import {guest,logout,beginGoogle,finishGoogle,session,origin,sameOrigin,googleEnabled} from "./auth.ts";
await ready;
const root=resolve("dist"),port=Number(process.env.PORT||10000);
const types:Record<string,string>={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".ico":"image/x-icon",".json":"application/json; charset=utf-8"};
function json(res:ServerResponse,status:number,body:unknown){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});res.end(JSON.stringify(body))}
async function send(res:ServerResponse,r:Response){res.writeHead(r.status,Object.fromEntries(r.headers));res.end(await r.text())}
async function readJson(req:IncomingMessage){let data="",n=0;for await(const chunk of req){n+=chunk.length;if(n>65536)throw Error("Request too large");data+=chunk.toString()}const body=JSON.parse(data);if(!body||typeof body!=="object"||Array.isArray(body))throw Error("Invalid body");return body}
let queue=Promise.resolve();
function serial<T>(fn:()=>Promise<T>){const work=queue.then(fn,fn);queue=work.then(()=>{},()=>{});return work}
const server=createServer(async(req,res)=>{
 res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("Referrer-Policy","no-referrer");res.setHeader("X-Frame-Options","DENY");
 try{
  const url=new URL(req.url||"/",origin),path=url.pathname,method=req.method||"GET";
  if(path==="/healthz"&&method==="GET")return json(res,200,{ok:true,release:"company-v0.2.1-shift"});
  if(path==="/api/auth/status"&&method==="GET")return json(res,200,{provider:(await session(req))?.provider??null,googleEnabled});
  if(path==="/auth/google"&&method==="GET")return await beginGoogle(req,res);
  if(path==="/auth/google/callback"&&method==="GET")return await finishGoogle(req,res,url);
  if(path==="/api/auth/guest"&&method==="POST"){if(!sameOrigin(req))return json(res,403,{error:"허용되지 않은 요청입니다."});const provider=await guest(req,res);return json(res,200,{ok:true,provider})}
  if(path==="/api/auth/logout"&&method==="POST"){if(!sameOrigin(req))return json(res,403,{error:"허용되지 않은 요청입니다."});await logout(req,res);return json(res,200,{ok:true})}
  if(path==="/api/company"){
   if(method==="POST"&&!sameOrigin(req))return json(res,403,{error:"허용되지 않은 요청입니다."});
   const user=await session(req);if(!user)return json(res,401,{error:"로그인이 필요합니다."});
   try{
    if(method==="GET")return await send(res,await serial(()=>transaction(()=>getCompany(user))));
    if(method==="POST"){let body;try{body=await readJson(req)}catch{return json(res,400,{error:"잘못된 요청입니다."})}return await send(res,await serial(()=>transaction(()=>postCompany(user,body))))}
    return json(res,405,{error:"지원하지 않는 방식입니다."})
   }catch(e){const known=companyError(e);if(known)return await send(res,known);throw e}
  }
  if(path==="/api/game"){
   if(method==="POST"&&!sameOrigin(req))return json(res,403,{error:"허용되지 않은 요청입니다."});
   const user=await session(req);if(!user)return json(res,401,{error:"로그인이 필요합니다."});
   if(method==="GET")return await send(res,await serial(()=>transaction(()=>getGame(user.player_id))));
   if(method==="POST"){let body;try{body=await readJson(req)}catch{return json(res,400,{error:"잘못된 요청입니다."})}return await send(res,await serial(()=>transaction(()=>postGame(user.player_id,body))))}
   return json(res,405,{error:"지원하지 않는 방식입니다."})
  }
  if(path.startsWith("/api/")||path.startsWith("/auth/"))return json(res,404,{error:"Not found"});
  if(method!=="GET"&&method!=="HEAD")return json(res,405,{error:"Method not allowed"});
  const file=resolve(root,"."+decodeURIComponent(path==="/"?"/index.html":path));
  if(!file.startsWith(root+sep))return json(res,403,{error:"Forbidden"});
  const info=await stat(file).catch(()=>null);if(!info?.isFile())return json(res,404,{error:"Not found"});
  res.writeHead(200,{"Content-Type":types[extname(file)]||"application/octet-stream","Cache-Control":path.startsWith("/assets/")?"public, max-age=31536000, immutable":"no-cache"});
  return res.end(method==="HEAD"?undefined:await readFile(file))
 }catch(error){console.error("Request failed",error instanceof Error?error.message:"Unknown");if(!res.headersSent)json(res,500,{error:"서버 오류가 발생했습니다."});else res.end()}
});
// The clock is server-owned. When the free host sleeps, the next request catches up
// in chronological order using the persisted day cursor.
await transaction(()=>advance());
function scheduleDaily(retry=false){
 const delay=retry?30000:Math.max(100,(dayAt()+1)*DAY-Date.now()+20);
 const timer=setTimeout(async()=>{try{await serial(()=>transaction(()=>advance()));scheduleDaily()}catch(e){console.error("Daily settlement failed",e instanceof Error?e.message:"Unknown");scheduleDaily(true)}},delay);
 timer.unref();
}
scheduleDaily();
server.listen(port,"0.0.0.0",()=>console.log("LUCKY SIX listening on port "+port+" ("+databaseKind+")"));
