import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {DAY,dayAt,closed,performance,reputation,quote,marketBp,fee,lotteryCounts,lotteryPrizes,scratchTiers} from "../lib/company.ts";
import {SHIFT_MS,makePlan,replay,validMoves,type ShiftPlan,type Move} from "../lib/shift.ts";
process.env.DB_PATH=":memory:";
const {db,transaction,ready,postgresSchema,postgresSql}=await import("../server/db.ts");
const {getCompany,postCompany,advance,companyError}=await import("../server/company-api.ts");
const {ensurePlayer}=await import("../server/game-api.ts");
const {roundAt}=await import("../lib/game.ts");
const users={a:{player_id:"google:a",provider:"google" as const},b:{player_id:"google:b",provider:"google" as const},i:{player_id:"google:i",provider:"google" as const},guest:{player_id:"guest:g",provider:"guest" as const}};
type User=typeof users[keyof typeof users];
const run=(sql:string,...args:(string|number|null)[])=>db().prepare(sql).bind(...args).run();
const one=<T>(sql:string,...args:(string|number|null)[])=>db().prepare(sql).bind(...args).first<T>();
async function get(u:User){return (await transaction(()=>getCompany(u))).json()}
async function post(u:User,body:Record<string,unknown>,requestId:string=crypto.randomUUID()){
 try{const r=await transaction(()=>postCompany(u,{...body,requestId}));return {status:r.status,j:await r.json()}}catch(e){const r=companyError(e);if(!r)throw e;return {status:r.status,j:await r.json()}}
}
async function ok(u:User,body:Record<string,unknown>,requestId?:string){const r=await post(u,body,requestId);assert.equal(r.status,200,JSON.stringify(r.j));return r.j}
function perfect(plan:ShiftPlan):Move[]{return plan.orders.flatMap(o=>[...o.items.map((item,i)=>({t:o.at+200+i*150,op:"add" as const,item})),{t:o.at+200+o.items.length*150,op:"serve" as const}])}
async function work(u:User,k:string){
 const r=await ok(u,{action:"startShift",kind:k});assert.equal(r.plan.orders.length,8);
 assert.equal(r.started,Date.now());const moves=perfect(r.plan);assert.ok(validMoves(moves));
 const early=await post(u,{action:"finishShift",kind:k,token:r.token,moves});assert.equal(early.status,409);
 const resume=await ok(u,{action:"startShift",kind:k});assert.equal(resume.token,r.token);
 const orig=Date.now,now=Date.now();Date.now=()=>now+SHIFT_MS+500;
 try{
  const requestId="shift-"+r.token;const body={action:"finishShift",kind:k,token:r.token,moves};const p=await ok(u,body,requestId);assert.deepEqual(await ok(u,body,requestId),p);
  assert.equal(p.score,100);assert.equal(p.served,8);assert.equal(p.reward,2500);assert.ok(p.after.p>=p.before.p);
  assert.equal((await post(u,{action:"finishShift",kind:k,token:r.token,moves})).status,409);
 }finally{Date.now=orig}
}
test("45-second ordering simulation: exact items, timing, mistakes, patience, combos and input limits",()=>{
 const plan=makePlan("cafe",()=>0),moves=perfect(plan);
 assert.equal(plan.orders.length,8);assert.ok(validMoves(moves));const result=replay(plan,moves);
 assert.equal(result.served,8);assert.equal(result.bestCombo,8);assert.equal(result.score,100);assert.equal(result.missed,0);assert.ok(result.revenue>800);
 const rapid=plan.orders.flatMap(o=>[...o.items.map((item,i)=>({t:o.at+100+i,op:"add" as const,item})),{t:o.at+100+o.items.length,op:"serve" as const}]);assert.ok(validMoves(rapid));assert.equal(replay(plan,rapid).served,8);
 const empty=replay(plan,[]);assert.equal(empty.missed,8);assert.equal(empty.score,0);
 const bad:Move[]=[{t:100,op:"add",item:5},{t:300,op:"serve"},...moves.map(m=>m.t<5000?{...m,t:m.t+600}:m)];
 assert.ok(validMoves(bad));const wrong=replay(plan,bad);assert.equal(wrong.mistakes,1);assert.equal(wrong.missed,0);assert.equal(wrong.served,8);assert.equal(wrong.score,95);assert.ok(wrong.satisfaction<100);
 assert.equal(validMoves([{t:0,op:"add",item:0},{t:0,op:"serve"}]),false);
 assert.equal(validMoves([{t:45000,op:"serve"}]),false);assert.equal(validMoves([{t:0,op:"add",item:6}]),false);
 assert.equal(validMoves(Array.from({length:181},(_,i)=>({t:i*100,op:"clear"}))),false);
 assert.equal(replay(plan,[{t:0,op:"add",item:0}],100).tray[0],0);
 assert.equal(replay(plan,[{t:0,op:"add",item:0}],9000).tray.length,0);
 const convenience=makePlan("store",()=>5);assert.equal(replay(convenience,perfect(convenience)).score,100);
});

test("additive migration is PostgreSQL-compatible and preserves legacy balances/history",async(t)=>{
 const pg=new PGlite();t.after(()=>pg.close());
 await pg.exec("CREATE TABLE players(id text PRIMARY KEY,nickname text NOT NULL,balance bigint NOT NULL DEFAULT 1000000,earned bigint NOT NULL DEFAULT 0,spent bigint NOT NULL DEFAULT 0,best bigint NOT NULL DEFAULT 1000000,created bigint NOT NULL,resets bigint NOT NULL DEFAULT 0)");
 await pg.exec("INSERT INTO players(id,nickname,balance,created) VALUES ('old','기존 계정',3456789,1000)");
 await pg.exec(postgresSchema);
 await pg.exec(postgresSchema);
 assert.equal(Number((await pg.query<{balance:number}>("SELECT balance FROM players WHERE id='old'")).rows[0].balance),3456789);
 // Representative actual SQL on PostgreSQL syntax, including conflict handling and constraints.
 const q=(sql:string,...args:(string|number)[])=>pg.query<Record<string,number>>(postgresSql(sql),args);
 await q("INSERT OR IGNORE INTO ls_clock(id,day,first_day) VALUES(1,?,?)",1,1);
 await q("INSERT INTO ls_companies(id,name,name_key,founder,industry,intro,created_day) VALUES(?,?,?,?,?,?,?)","co","회사","회사","old","cafe","",1);
 await q("INSERT INTO ls_members(id,player,company,start_day) VALUES(?,?,?,?)","m","old","co",1);
 await q("INSERT INTO ls_company_days(company,day,p,q10,f10,rep,gp,members,active,focus,price,old_price,market_bp,price_bp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)","co",1,100,1000,1000,43,10,1,1,"product",104,100,80,386);
 assert.equal(Number((await q("SELECT COUNT(*) AS n FROM ls_company_days WHERE company=?","co")).rows[0].n),1);
});
test("day at 09 KST, fair formulas, prize arithmetic",()=>{
 assert.equal(dayAt(Date.UTC(2026,11,27)-1),dayAt(Date.UTC(2026,11,27))-1);
 assert.equal(closed(Date.UTC(2026,11,27)),true);assert.equal(closed(Date.UTC(2026,11,27)+300000),false);assert.equal(closed(Date.UTC(2026,11,27)-60000),true);
 assert.equal(performance(62.5,50,1),62);assert.equal(performance(0,0,3),0);assert.equal(reputation(40,70),43);
 assert.deepEqual(quote(100,80,65,20),{bp:210,price:102});assert.equal(marketBp(100),80);assert.equal(fee(2000),20);
 assert.equal(lotteryCounts.reduce((a,b)=>a+b,0),8145060);assert.equal(Math.round(lotteryCounts.reduce((s,c,i)=>s+c*lotteryPrizes[i],0)/8145060*100)/100,215.79);
 assert.equal(scratchTiers.reduce((s,x)=>s+x.weight,0),1000);assert.equal(scratchTiers.reduce((s,x)=>s+x.weight*x.prize,0)/1000,320);
});
test("end-to-end company, 7-day IPO, season trading, rewards and legacy preservation",async()=>{
 await ready;
 const orig=Date.now;let now=Date.UTC(2026,11,27,3);Date.now=()=>now;
 try{
  const day=dayAt();for(const u of Object.values(users)){await transaction(()=>ensurePlayer(u.player_id));await run("UPDATE players SET created=? WHERE id=?",now-DAY*2,u.player_id)}
  // Existing historical order and scratch preserve original payout, never charge again.
  await run("INSERT INTO rounds(id,numbers,bonus,sales,prizes,winners,rollover,drawn) VALUES(?,?,?,?,?,?,?,?)",roundAt()-1,"[1,2,3,4,5,6]",7,1000,"[0,12345,0,0,50000,5000]","[0,1,0,0,0,0]",0,now-1);
  await run("INSERT INTO lotto_orders(id,player,round,tickets,qty,cost,created) VALUES(?,?,?,?,?,?,?)","legacy",users.a.player_id,roundAt()-1,'[{"n":[1,2,3,4,5,6],"q":1}]',1,1000,now-10);
  await run("INSERT INTO scratch_orders(id,player,type,qty,prizes,cost,total,created) VALUES(?,?,?,?,?,?,?,?)","legacy-s",users.a.player_id,500,1,"[500]",500,500,now-10);
  assert.equal((await get(users.a)).me.balance,1012845);assert.equal((await get(users.a)).me.balance,1012845);
  assert.equal((await post(users.guest,{action:"create",name:"게스트 기업",industry:"cafe"})).status,403);assert.equal((await post(users.guest,{action:"startShift",kind:"product"})).status,403);
  await ok(users.a,{action:"create",name:"테스트 카페",industry:"cafe",intro:"테스트"});
  const c=(await get(users.a)).company;assert.ok(c);assert.equal(c.gp,0);assert.equal(c.rep,40);
  await ok(users.b,{action:"apply",company:c.id});
  const pending=(await get(users.a)).company.applications[0];await ok(users.a,{action:"accept",request:pending.id});
  assert.equal((await get(users.b)).company.id,c.id);assert.equal((await get(users.a)).company.members,2);
  await ok(users.i,{action:"create",name:"테스트 편의점",industry:"store"});
  await work(users.i,"product");assert.ok((await get(users.i)).portfolio);
  const startBalance=(await get(users.a)).me.balance,req=crypto.randomUUID();
  await ok(users.a,{action:"lottoBuy",day:day+1,mode:"manual",numbers:[1,2,3,4,5,6],qty:5},req);
  await ok(users.a,{action:"lottoBuy",day:day+1,mode:"manual",numbers:[1,2,3,4,5,6],qty:5},req);
  assert.equal((await get(users.a)).lottery.used,5);assert.equal((await get(users.a)).me.balance,startBalance-1500);
  assert.equal((await post(users.a,{action:"lottoBuy",day:day+1,mode:"auto",qty:1})).status,400);
  const sc=(await ok(users.a,{action:"scratchBuy"})).order;assert.ok(sc.board.every((v:unknown)=>v===null));
  assert.equal((await post(users.b,{action:"scratchReveal",order:sc.id,all:true})).status,404);
  const pa=(await get(users.a)).me.balance,scDone=(await ok(users.a,{action:"scratchReveal",order:sc.id,all:true})).order;
  assert.equal((await get(users.a)).me.balance,pa+scDone.prize);await ok(users.a,{action:"scratchReveal",order:sc.id,all:true});assert.equal((await get(users.a)).me.balance,pa+scDone.prize);
  const rows=Array.from({length:3},(_,i)=>scDone.board.slice(i*3,i*3+3));assert.equal(rows.filter(r=>r.every((a:string)=>a===r[0])).length,scDone.prize?1:0);
  await ok(users.a,{action:"scratchBuy"});await ok(users.a,{action:"scratchBuy"});assert.equal((await post(users.a,{action:"scratchBuy"})).status,400);
  for(let k=0;k<7;k++){
   const focus=(await get(users.a)).company.focus,other=["product","facility","brand"].find(v=>v!==focus)!;
   for(const u of [users.a,users.b]){await work(u,focus);await work(u,other);assert.equal((await post(u,{action:"startShift",kind:["product","facility","brand"].find(v=>v!==focus&&v!==other)})).status,400)}
   const own=(await get(users.a)).company;
   if(own.gp>=15&&own.product===0)await ok(users.a,{action:"upgrade",kind:"product"});
   else if(own.gp>=15&&own.facility===0)await ok(users.a,{action:"upgrade",kind:"facility"});
   now+=DAY;await transaction(()=>advance(now));
  }
  const co=(await get(users.a)).company;assert.equal(co.history.length,7);assert.equal(co.eligibility.ready,true,JSON.stringify(co.eligibility));assert.equal(co.eligibility.avg,100);assert.equal(co.rep,61);
  assert.equal((await post(users.b,{action:"list"})).status,403);await ok(users.a,{action:"list"});
  for(const u of [users.a,users.b]){const focus=(await get(u)).company.focus;await work(u,focus);await work(u,["product","facility","brand"].find(v=>v!==focus)!)}
  now+=DAY;await transaction(()=>advance(now));const listed=(await get(users.a)).company;assert.equal(listed.price,100);assert.notEqual(listed.listed_day,null);
  assert.equal((await post(users.a,{action:"trade",side:"buy",company:c.id,qty:1,price:100,day:dayAt()})).status,403);
  await ok(users.i,{action:"trade",side:"buy",company:c.id,qty:20,price:100,day:dayAt()});
  const i1=await get(users.i);assert.equal(i1.portfolio.cash,7980);assert.equal(i1.portfolio.holdings[0].qty,20);
  assert.equal((await get(users.a)).company.price,100);
  for(const u of [users.a,users.b]){const focus=(await get(u)).company.focus;await work(u,focus);await work(u,["product","facility","brand"].find(v=>v!==focus)!)}
  now+=DAY;await transaction(()=>advance(now));const i2=await get(users.i);assert.ok(i2.portfolio.holdings[0].price>100);assert.equal(i2.portfolio.nav,7980+20*i2.portfolio.holdings[0].price-fee(20*i2.portfolio.holdings[0].price));
  assert.equal((await post(users.i,{action:"trade",side:"sell",company:c.id,qty:20,price:100,day:dayAt()})).status,409);
  await ok(users.i,{action:"trade",side:"sell",company:c.id,qty:20,price:i2.portfolio.holdings[0].price,day:dayAt()});
  assert.equal((await get(users.i)).portfolio.holdings.length,0);
  assert.equal((await get(users.a)).lottery.tickets.filter((t:any)=>t.settled).length,5);
  assert.ok((await get(users.a)).scratch.orders.every((o:any)=>o.mask===511));
  now= (day+28)*DAY+3*3600000;await transaction(()=>advance(now));const ended=await get(users.i);assert.equal(ended.season,2);assert.equal(ended.portfolio.cash,10000);assert.ok(ended.previous);
 }finally{Date.now=orig}
});
