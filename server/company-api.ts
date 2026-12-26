import {randomInt,randomUUID} from "node:crypto";
import {db} from "./db.ts";
import {ensurePlayer,settleLegacy} from "./game-api.ts";
import {rankTicket} from "../lib/game.ts";
import {DAY,dayAt,closed,kinds,kindName,performance,reputation,marketBp,quote,fee,IPO_PRICE,IC_START,LOTTO_PRICE,LOTTO_LIMIT,SCRATCH_PRICE,SCRATCH_LIMIT,lotteryPrizes,scratchTiers,seasonAt,seasonStart,type Kind} from "../lib/company.ts";
import {SHIFT_MS,SHIFT_GRACE,makePlan,isPlan,validMoves,replay,type ShiftPlan} from "../lib/shift.ts";
type Arg=string|number|null;
const one=<T>(sql:string,...args:Arg[])=>db().prepare(sql).bind(...args).first<T>();
const all=async<T>(sql:string,...args:Arg[]) => (await db().prepare(sql).bind(...args).all<T>()).results;
const run=(sql:string,...args:Arg[])=>db().prepare(sql).bind(...args).run();
const uid=randomUUID;
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
class Problem extends Error{status:number;constructor(msg:string,status=400){super(msg);this.status=status}}
function fail(msg:string,status=400):never{throw new Problem(msg,status)}
const parse=<T>(s:string)=>JSON.parse(s) as T;
const kind=(v:unknown):Kind=>kinds.includes(v as Kind)?v as Kind:fail("업무 종류를 확인하세요.");
const integer=(v:unknown,lo:number,hi:number)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=lo&&v<=hi?v:fail("수량을 확인하세요.");
const maskAll=511;
type Company={id:string;name:string;founder:string;industry:string;intro:string;created_day:number;gp:number;rep:number;focus:Kind;next_focus:Kind|null;product:number;facility:number;brand:number;listed_day:number|null;price:number;requested:number;inactive:number};
type Member={id:string;player:string;company:string;start_day:number;end_day:number|null;nickname?:string};
type Mission={player:string;company:string;day:number;kind:Kind;attempts:number;score:number;paid:number;token:string|null;questions:string|null;started:number|null};
type Daily={company:string;day:number;p:number;q10:number;f10:number;rep:number;gp:number;members:number;active:number;focus:Kind;price:number|null;old_price:number|null;market_bp:number|null;price_bp:number|null};
type Clock={day:number;first_day:number};
type Account={player:string;season:number;opened_day:number;cash:number};
type Holding={company:string;qty:number;name:string;price:number};
type Lottery={day:number;numbers:string;bonus:number;drawn:number};
type LottoTicket={id:string;player:string;day:number;numbers:string;cost:number;settled:number;rank:number|null;prize:number};
type Scratch={id:string;player:string;day:number;board:string;mask:number;prize:number;settled:number};
type User={player_id:string;provider:"google"|"guest"};
const date=()=>dayAt();
const members=(company:string,day:number)=>all<Member>("SELECT m.*,p.nickname FROM ls_members m JOIN players p ON p.id=m.player WHERE company=? AND start_day<=? AND (end_day IS NULL OR end_day>?) ORDER BY start_day,id",company,day,day);
const membership=(id:string,day:number)=>one<Member>("SELECT * FROM ls_members WHERE player=? AND start_day<=? AND (end_day IS NULL OR end_day>?) ORDER BY start_day DESC LIMIT 1",id,day,day);
const futureMembership=(id:string,day:number)=>one<Member>("SELECT * FROM ls_members WHERE player=? AND start_day>? AND (end_day IS NULL OR end_day>start_day) ORDER BY start_day LIMIT 1",id,day);
const company=(id:string)=>one<Company>("SELECT * FROM ls_companies WHERE id=?",id);
function pub(c:Company){const {founder,...rest}=c;return rest}
async function ledger(asset:string,owner:string,delta:number,reason:string){await run("INSERT INTO ls_ledger(id,asset,owner,delta,reason,created) VALUES(?,?,?,?,?,?)",uid(),asset,owner,delta,reason,Date.now())}
async function creditVC(id:string,amount:number,reason:string){
 if(!amount)return;
 await run("UPDATE players SET balance=balance+?,earned=earned+?,best=MAX(best,balance+?) WHERE id=?",amount,amount,amount,id);
 await ledger("VC",id,amount,reason);
}
async function debitVC(id:string,amount:number,reason:string){
 const r=await run("UPDATE players SET balance=balance-?,spent=spent+? WHERE id=? AND balance>=?",amount,amount,id,amount);
 if(!r.meta.changes)fail("개인 가상머니가 부족합니다.",409);
 await ledger("VC",id,-amount,reason)
}
function shuffled<T>(xs:T[]){const a=[...xs];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
async function companyPreview(c:Company,day:number){
 const ms=await members(c.id,day),missions=await all<Mission>("SELECT * FROM ls_missions WHERE company=? AND day=?",c.id,day);
 let sum=0,focused=0,active=0;
 for(const m of ms){const arr=missions.filter(x=>x.player===m.player&&x.paid);sum+=arr.reduce((s,x)=>s+x.score,0)/2;if(arr.some(x=>x.kind===c.focus))focused++;if(arr.length)active++}
 const q=ms.length?sum/ms.length:0,f=ms.length?focused/ms.length*100:0,p=performance(q,f,c[c.focus]);
 return {p,rep:reputation(c.rep,p),gp:Math.floor(p/10),q,f,active,members:ms.length};
}
function storedPlan(s:string|null):ShiftPlan|null {if(!s)return null;try{const data=parse<unknown>(s);return isPlan(data)?data:null}catch{return null}}
async function eligibility(c:Company,day:number){
 const days=await all<Daily>("SELECT * FROM ls_company_days WHERE company=? AND day>=? AND day<? ORDER BY day DESC",c.id,day-7,day);
 const avg=days.length?days.reduce((s,d)=>s+d.p,0)/days.length:0;
 const ms=await members(c.id,day);
 let qualified=0;
 for(const m of ms){
  const account=await one<{created:number}>("SELECT created FROM players WHERE id=?",m.player);
  const active=await all<{day:number}>("SELECT DISTINCT day FROM ls_missions WHERE player=? AND company=? AND day>=? AND day<? AND paid=1",m.player,c.id,day-7,day);
  if(account && account.created<=day*DAY-DAY && active.length>=3)qualified++;
 }
 const count=kinds.filter(k=>c[k]>=1).length;
 return {days:days.length,avg:Math.round(avg*10)/10,rep:c.rep,upgrades:count,qualified,ready:days.length>=7&&avg>=60&&c.rep>=50&&count>=2&&qualified>=2}
}
async function holdings(id:string,season:number){return all<Holding>("SELECT h.company,h.qty,c.name,c.price FROM ls_holdings h JOIN ls_companies c ON c.id=h.company WHERE h.player=? AND h.season=? AND h.qty>0 ORDER BY c.name",id,season)}
async function portfolio(a:Account){const h=await holdings(a.player,a.season);const nav=a.cash+h.reduce((s,x)=>s+x.qty*x.price-fee(x.qty*x.price),0);return {cash:a.cash,nav,roi:(nav-IC_START)/100,holdings:h,openedDay:a.opened_day}}
async function rankings(first:number,day:number,season:number){
 const start=seasonStart(season,first),end=Math.min(day,start+28);
 const companies=await all<Company>("SELECT * FROM ls_companies WHERE created_day<? ORDER BY created_day,id",end);
 const league:{name:string;id:string;score:number;avg:number;days:number}[]=[],newcomers:typeof league=[];
 for(const c of companies){
  const isNew=c.created_day>=start;
  const min=isNew?c.created_day:start,max=isNew?Math.min(c.created_day+7,end):end,den=max-min;
  if(den<=0)continue;
  const ds=await all<{p:number}>("SELECT p FROM ls_company_days WHERE company=? AND day>=? AND day<?",c.id,min,max);
  const avg=ds.reduce((s,d)=>s+d.p,0)/den,high=ds.filter(d=>d.p>=70).length,score=avg*.7+Math.min(1,high/(isNew?3:10))*30;
  (isNew?newcomers:league).push({id:c.id,name:c.name,score:Math.round(score*100)/100,avg:Math.round(avg*100)/100,days:den});
 }
 const sort=(rows:typeof league)=>rows.sort((a,b)=>b.score-a.score||b.avg-a.avg||a.name.localeCompare(b.name)).slice(0,50);
 const accounts=await all<Account>("SELECT * FROM ls_accounts WHERE season=? AND opened_day<?",season,start+7);
 const investors:{name:string;roi:number;nav:number}[]=[];
 for(const a of accounts){
  if(end-a.opened_day<7)continue;
  const t=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_trades WHERE player=? AND season=?",a.player,season);
  if(!t?.n)continue;
  const p=await one<{nickname:string}>("SELECT nickname FROM players WHERE id=?",a.player),v=await portfolio(a);
  investors.push({name:p?.nickname??"투자자",nav:v.nav,roi:v.roi})
 }
 return {companies:sort(league),newcomers:sort(newcomers),investors:investors.sort((a,b)=>b.nav-a.nav||a.name.localeCompare(b.name)).slice(0,50)}
}
async function draw(day:number){
 const exists=await one<Lottery>("SELECT * FROM ls_lottery WHERE day=?",day);
 if(exists)return exists;
 const ns=shuffled(Array.from({length:45},(_,i)=>i+1)).slice(0,7);
 const result={day,numbers:JSON.stringify(ns.slice(0,6).sort((a,b)=>a-b)),bonus:ns[6],drawn:Date.now()};
 await run("INSERT INTO ls_lottery(day,numbers,bonus,drawn) VALUES(?,?,?,?)",day,result.numbers,result.bonus,result.drawn);
 const tickets=await all<LottoTicket>("SELECT * FROM ls_tickets WHERE day=? AND settled=0",day);
 for(const t of tickets){const r=rankTicket(parse<number[]>(t.numbers),ns.slice(0,6),ns[6]),prize=lotteryPrizes[r];await creditVC(t.player,prize,"로또 "+t.id);await run("UPDATE ls_tickets SET settled=1,rank=?,prize=? WHERE id=?",r,prize,t.id)}
 return result
}
async function revealScratch(s:Scratch,mask=maskAll){
 const next=s.mask|mask,settled=next===maskAll;
 if(settled&&!s.settled)await creditVC(s.player,s.prize,"스크래치 "+s.id);
 await run("UPDATE ls_scratch SET mask=?,settled=? WHERE id=?",next,settled?1:0,s.id);
 return scratchPublic({...s,mask:next,settled:settled?1:0})
}
function scratchPublic(s:Scratch){return {id:s.id,day:s.day,mask:s.mask,board:parse<string[]>(s.board).map((v,i)=>s.mask&(1<<i)?v:null),prize:s.settled?s.prize:null}}
function scratchBoard(){
 let n=randomInt(1000),tier=scratchTiers[0];for(const t of scratchTiers){if(n<t.weight){tier=t;break}n-=t.weight}
 const symbols=scratchTiers.slice(0,4).map(t=>t.symbol),line=tier.prize?randomInt(3):-1,board:string[]=[];
 for(let i=0;i<3;i++){if(i===line){board.push(tier.symbol,tier.symbol,tier.symbol);continue}let row:string[];do{row=Array.from({length:3},()=>symbols[randomInt(symbols.length)])}while(row.every(x=>x===row[0]));board.push(...row)}
 return {board,prize:tier.prize}
}
// Caller holds the same DB transaction lock as legacy purchases and wallet operations.
export async function advance(now=Date.now()){
 const today=dayAt(now);
 await run("INSERT OR IGNORE INTO ls_clock(id,day,first_day) VALUES(1,?,?)",today,today);
 let clock=(await one<Clock>("SELECT day,first_day FROM ls_clock WHERE id=1"))!;
 while(clock.day<today){
  const day=clock.day,next=day+1,companies=await all<Company>("SELECT * FROM ls_companies WHERE created_day<=?",day);
  const totals:{c:Company;p:number;rep:number;gp:number;q:number;f:number;n:number;active:number}[]=[];
  for(const c of companies){
   const ms=await members(c.id,day),missions=await all<Mission>("SELECT * FROM ls_missions WHERE company=? AND day=?",c.id,day);
   let sum=0,focused=0,active=0;
   for(const m of ms){const arr=missions.filter(x=>x.player===m.player&&x.paid);sum+=arr.reduce((s,x)=>s+x.score,0)/2;if(arr.some(x=>x.kind===c.focus))focused++;if(arr.length)active++}
   const q=ms.length?sum/ms.length:0,f=ms.length?focused/ms.length*100:0,p=performance(q,f,c[c.focus]),rep=reputation(c.rep,p),gp=Math.floor(p/10);
   totals.push({c,p,rep,gp,q,f,n:ms.length,active})
  }
  const listed=totals.filter(t=>t.c.listed_day!==null&&t.c.listed_day<=day),m=marketBp(listed.length?listed.reduce((s,x)=>s+x.p,0)/listed.length:60);
  for(const t of totals){
   const c=t.c,isListed=c.listed_day!==null&&c.listed_day<=day,priced=isListed?quote(c.price,t.p,t.rep,m):null;
   await run("INSERT INTO ls_company_days(company,day,p,q10,f10,rep,gp,members,active,focus,price,old_price,market_bp,price_bp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",c.id,day,t.p,Math.round(t.q*10),Math.round(t.f*10),t.rep,t.gp,t.n,t.active,c.focus,priced?.price??null,isListed?c.price:null,isListed?m:null,priced?.bp??null);
   await run("UPDATE ls_companies SET gp=gp+?,rep=?,price=?,inactive=? WHERE id=?",t.gp,t.rep,priced?.price??c.price,t.active?0:c.inactive+1,c.id);
   if(t.gp)await ledger("GP",c.id,t.gp,"일일 실적 "+day)
  }
  const oldSeason=seasonAt(day,clock.first_day);
  if(seasonAt(next,clock.first_day)!==oldSeason){const r=await rankings(clock.first_day,next,oldSeason);await run("INSERT OR IGNORE INTO ls_season_history(season,results,ended_day) VALUES(?,?,?)",oldSeason,JSON.stringify(r),next)}
  for(const t of totals){
   const c=(await company(t.c.id))!;
   if(c.requested&&c.listed_day===null){const e=await eligibility(c,next);await run("UPDATE ls_companies SET requested=0,listed_day=?,price=? WHERE id=?",e.ready?next:null,IPO_PRICE,c.id)}
   const upgrades=await all<{id:string;kind:Kind;level:number}>("SELECT id,kind,level FROM ls_upgrades WHERE company=? AND applied=0 AND effective_day<=?",c.id,next);
   for(const u of upgrades){const k=kind(u.kind);await run("UPDATE ls_companies SET "+k+"=? WHERE id=?",u.level,c.id);await run("UPDATE ls_upgrades SET applied=1 WHERE id=?",u.id)}
   await run("UPDATE ls_companies SET focus=?,next_focus=NULL WHERE id=?",c.next_focus??kinds[(kinds.indexOf(c.focus)+1)%3],c.id)
  }
  await draw(next);
  for(const s of await all<Scratch>("SELECT * FROM ls_scratch WHERE day<? AND settled=0",next))await revealScratch(s);
  await run("UPDATE ls_clock SET day=? WHERE id=1",next);clock={...clock,day:next};
 }
 return clock
}
async function accountFor(u:User,clock:Clock,create=false){
 const season=seasonAt(clock.day,clock.first_day);
 const old=await one<Account>("SELECT * FROM ls_accounts WHERE player=? AND season=?",u.player_id,season);
 if(old||!create)return old;
 if(u.provider!=="google")return null;
 const p=await ensurePlayer(u.player_id),completed=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_missions WHERE player=? AND paid=1",u.player_id);
 if(Date.now()-p.created<DAY||!completed?.n)return null;
 await run("INSERT OR IGNORE INTO ls_accounts(player,season,opened_day,cash) VALUES(?,?,?,?)",u.player_id,season,clock.day,IC_START);
 await ledger("IC",u.player_id,IC_START,"시즌 "+season+" 시작");
 return one<Account>("SELECT * FROM ls_accounts WHERE player=? AND season=?",u.player_id,season)
}
async function getState(u:User,clock:Clock){
 const id=u.player_id,day=clock.day,season=seasonAt(day,clock.first_day);
 await ensurePlayer(id);await settleLegacy(id);
 const p=await ensurePlayer(id),mem=await membership(id,day),future=await futureMembership(id,day);
 const c=mem?await company(mem.company):null;
 const a=await accountFor(u,clock,true);
 const rows=await all<Company>("SELECT * FROM ls_companies ORDER BY listed_day DESC,created_day DESC LIMIT 200");
 const history=await all<Daily>("SELECT * FROM ls_company_days WHERE day>=? ORDER BY day DESC",day-7);
 const counts=await all<{company:string;n:number}>("SELECT company,COUNT(*) AS n FROM ls_members WHERE start_day<=? AND (end_day IS NULL OR end_day>?) GROUP BY company",day,day);
 const lookup=(c:Company)=>({...pub(c),members:counts.find(x=>x.company===c.id)?.n??0,last:history.find(x=>x.company===c.id)??null});
 const me=c?{...lookup(c),preview:await companyPreview(c,day),isFounder:c.founder===id,leaving:mem?.end_day===day+1,eligibility:await eligibility(c,day),membersList:(await members(c.id,day)).map(m=>({id:m.id,name:m.nickname,founder:m.player===c.founder,me:m.player===id,leaving:m.end_day===day+1})),upgrades:await all("SELECT kind,level,effective_day FROM ls_upgrades WHERE company=? AND applied=0",c.id),applications:c.founder===id?await all("SELECT a.id,p.nickname FROM ls_applications a JOIN players p ON p.id=a.player WHERE a.company=? AND a.status='pending' ORDER BY a.created",c.id):[],history:history.filter(d=>d.company===c.id)}:null;
 const missionRows=await all<Mission>("SELECT * FROM ls_missions WHERE player=? AND day=?",id,day);
 const myMissions=missionRows.map(x=>({kind:x.kind,score:x.score,attempts:x.attempts,completed:!!x.paid,active:!!x.token&&!!storedPlan(x.questions)&&!!x.started&&Date.now()<=x.started+SHIFT_MS+SHIFT_GRACE}));
 const draws=(await all<Lottery>("SELECT * FROM ls_lottery ORDER BY day DESC LIMIT 10")).map(r=>({...r,numbers:parse<number[]>(r.numbers)}));
 const tickets=(await all<LottoTicket>("SELECT * FROM ls_tickets WHERE player=? ORDER BY day DESC,id LIMIT 100",id)).map(t=>({...t,numbers:parse<number[]>(t.numbers),player:undefined}));
 const scratches=(await all<Scratch>("SELECT * FROM ls_scratch WHERE player=? ORDER BY day DESC,id LIMIT 60",id)).map(scratchPublic);
 const open=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_tickets WHERE player=? AND day=?",id,day+1),sc=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_scratch WHERE player=? AND day=?",id,day);
 const prev=await one<{results:string;season:number}>("SELECT results,season FROM ls_season_history ORDER BY season DESC LIMIT 1");
 return {day,serverTime:Date.now(),nextAt:(day+1)*DAY,closed:closed(),season,seasonEnd:(seasonStart(season,clock.first_day)+28)*DAY,
  me:{nickname:p.nickname,balance:p.balance,provider:u.provider},company:me,pendingCompany:future? (await company(future.company))?.name:null,companies:rows.map(lookup),
  applications:await all("SELECT company,status FROM ls_applications WHERE player=? AND status='pending'",id),
  missions:myMissions,portfolio:a?await portfolio(a):null,rankings:await rankings(clock.first_day,day,season),previous:prev?{season:prev.season,results:parse(prev.results)}:null,
  trades:a?await all("SELECT t.side,t.qty,t.price,t.fee,t.created,c.name FROM ls_trades t JOIN ls_companies c ON c.id=t.company WHERE player=? AND season=? ORDER BY created DESC LIMIT 20",id,season):[],
  lottery:{draws,tickets,used:open?.n??0},scratch:{orders:scratches,used:sc?.n??0}}
}
export async function getCompany(u:User){const clock=await advance();return json(await getState(u,clock))}
function google(u:User){if(u.provider!=="google")fail("정식 회사 활동과 투자에는 Google 로그인이 필요합니다.",403)}
async function requireMember(u:User,day:number){const m=await membership(u.player_id,day);if(!m)fail("먼저 회사에 가입하세요.",403);const c=await company(m.company);if(!c)fail("회사를 찾을 수 없습니다.",404);return {m,c}}
async function requireFounder(u:User,day:number){const x=await requireMember(u,day);if(x.c.founder!==u.player_id)fail("대표만 설정할 수 있습니다.",403);return x}
function clean(v:unknown,max:number,min=0){const s=String(v??"").trim().normalize("NFKC");if(s.length<min||s.length>max||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s))fail("입력 내용을 확인하세요.");return s}
function nums(v:unknown):number[]{if(!Array.isArray(v)||v.length!==6||new Set(v).size!==6||!v.every(n=>typeof n==="number"&&Number.isInteger(n)&&n>=1&&n<=45))fail("서로 다른 번호 6개를 골라주세요.");return [...v].sort((a,b)=>a-b)}
async function action(u:User,body:Record<string,unknown>,clock:Clock){
 const id=u.player_id,day=clock.day,season=seasonAt(day,clock.first_day),act=body.action;
 // No writes during the daily close except revealing existing immutable results.
 if(closed()&&act!=="scratchReveal"&&act!=="finishShift"&&act!=="startShift")fail("09시 정산 중입니다. 09:05 이후 다시 시도하세요.",409);
 if(act==="create"){
  google(u);if(await membership(id,day)||await futureMembership(id,day))fail("이미 가입한 회사가 있습니다.",409);
  const old=await one("SELECT id FROM ls_members WHERE player=? LIMIT 1",id);if(old)fail("회사를 다시 만들려면 운영 지원이 필요합니다.",409);
  const name=clean(body.name,16,2),intro=clean(body.intro,80),industry=body.industry==="cafe"||body.industry==="store"?body.industry:fail("업종을 선택하세요.");
  if(await one("SELECT id FROM ls_companies WHERE name_key=?",name.toLowerCase()))fail("이미 사용 중인 회사명입니다.",409);
  const cid=uid();await run("INSERT INTO ls_companies(id,name,name_key,founder,industry,intro,created_day) VALUES(?,?,?,?,?,?,?)",cid,name,name.toLowerCase(),id,industry,intro,day);
  await run("INSERT INTO ls_members(id,player,company,start_day) VALUES(?,?,?,?)",uid(),id,cid,day);
  await run("UPDATE ls_applications SET status='cancelled' WHERE player=? AND status='pending'",id);
  return {ok:true}
 }
 if(act==="apply"){
  google(u);if(await membership(id,day)||await futureMembership(id,day))fail("이미 소속 회사가 있습니다.",409);
  const c=await company(String(body.company));if(!c)fail("회사 없음",404);
  const roster=await members(c.id,day+1);if(!roster.some(m=>m.player===c.founder))fail("모집 중인 회사가 아닙니다.",409);if(roster.length>=8)fail("정원이 찼습니다.",409);
  if(await one("SELECT id FROM ls_applications WHERE company=? AND player=? AND status='pending'",c.id,id))fail("이미 신청했습니다.");
  await run("INSERT INTO ls_applications(id,company,player,created) VALUES(?,?,?,?)",uid(),c.id,id,Date.now());return {ok:true}
 }
 if(act==="accept"||act==="reject"){
  google(u);const {c}=await requireFounder(u,day);const r=await one<{player:string;id:string}>("SELECT id,player FROM ls_applications WHERE id=? AND company=? AND status='pending'",String(body.request),c.id);if(!r)fail("가입 신청이 없습니다.",404);
  if(act==="reject"){await run("UPDATE ls_applications SET status='rejected' WHERE id=?",r.id);return {ok:true}}
  if(await membership(r.player,day)||await futureMembership(r.player,day))fail("이미 다른 회사에 가입했습니다.",409);
  if((await members(c.id,day+1)).length>=8||(await members(c.id,day)).length>=8)fail("회사 정원이 찼습니다.",409);
  const held=await one<{qty:number}>("SELECT qty FROM ls_holdings WHERE player=? AND season=? AND company=? AND qty>0",r.player,season,c.id);if(held)fail("소속 예정 회사의 주식을 먼저 모두 팔아야 합니다.",409);
  const previous=await one("SELECT id FROM ls_members WHERE player=? LIMIT 1",r.player),start=previous?day+1:day;
  await run("INSERT INTO ls_members(id,player,company,start_day) VALUES(?,?,?,?)",uid(),r.player,c.id,start);
  await run("UPDATE ls_applications SET status='accepted' WHERE id=?",r.id);await run("UPDATE ls_applications SET status='cancelled' WHERE player=? AND status='pending'",r.player);
  return {ok:true}
 }
 if(act==="leave"||act==="remove"||act==="transfer"){
  google(u);const {m,c}=await requireMember(u,day);
  if(act==="leave"){if(c.founder===id&&(await members(c.id,day+1)).some(m=>m.player!==id))fail("대표 권한을 먼저 양도하세요.");await run("UPDATE ls_members SET end_day=? WHERE id=?",day+1,m.id);return {ok:true}}
  if(c.founder!==id)fail("대표만 관리할 수 있습니다.",403);
  const target=(await members(c.id,day)).find(x=>x.id===body.member&&x.player!==id);if(!target)fail("구성원 없음",404);
  if(act==="transfer"){if(target.end_day!==null)fail("탈퇴 예정인 직원에게 양도할 수 없습니다.");await run("UPDATE ls_companies SET founder=? WHERE id=?",target.player,c.id)}
  else await run("UPDATE ls_members SET end_day=? WHERE id=?",day+1,target.id);
  await ledger("GP",c.id,0,act==="transfer"?"대표 권한 양도":"직원 제명: "+clean(body.reason,80,2));return {ok:true}
 }
 if(act==="focus"||act==="upgrade"||act==="list"){
  google(u);const {c}=await requireFounder(u,day);
  if(act==="focus"){const k=kind(body.kind);await run("UPDATE ls_companies SET next_focus=? WHERE id=?",k,c.id);return {ok:true}}
  if(act==="list"){if(c.listed_day!==null||c.requested)fail("이미 상장되었거나 심사 대기 중입니다.");if(!(await eligibility(c,day)).ready)fail("상장 요건을 모두 충족해 주세요.");await run("UPDATE ls_companies SET requested=1 WHERE id=?",c.id);return {ok:true}}
  const k=kind(body.kind),level=c[k]+1,cost=level*15;if(level>3)fail("최대 단계입니다.");
  if(await one("SELECT id FROM ls_upgrades WHERE company=? AND kind=? AND applied=0",c.id,k))fail("이미 예약되었습니다.");
  if(c.gp<cost)fail("회사 성장점이 부족합니다.");
  await run("UPDATE ls_companies SET gp=gp-? WHERE id=?",cost,c.id);await run("INSERT INTO ls_upgrades(id,company,kind,level,effective_day,cost) VALUES(?,?,?,?,?,?)",uid(),c.id,k,level,day+1,cost);await ledger("GP",c.id,-cost,"업그레이드 "+k);return {ok:true}
 }
 if(act==="startShift"||act==="finishShift"){
  google(u);const {c}=await requireMember(u,day),k=kind(body.kind);
  const old=await one<Mission>("SELECT * FROM ls_missions WHERE player=? AND day=? AND kind=?",id,day,k);
  if(act==="startShift"){
   const existing=storedPlan(old?.questions??null),now=Date.now();
   if(old?.token&&existing&&old.started!==null&&now<=old.started+SHIFT_MS+SHIFT_GRACE)
    return {token:old.token,plan:existing,started:old.started,serverTime:now,kind:k};
   if(closed())fail("09시 정산 중입니다. 09:05 이후 다시 시도하세요.",409);
   if(old&&old.attempts>=2)fail("오늘 이 교대의 시도 횟수를 모두 사용했습니다.");
   if(now+SHIFT_MS>= (day+1)*DAY-60000)fail("정산 전에는 새 교대를 시작할 수 없어요. 09:05 이후에 시작하세요.",409);
   if(!old){const count=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_missions WHERE player=? AND day=?",id,day);if((count?.n??0)>=2)fail("하루 최대 두 교대에 기여할 수 있습니다.")}
   const other=await one<Mission>("SELECT * FROM ls_missions WHERE player=? AND day=? AND kind<>? AND token IS NOT NULL",id,day,k);
   if(other&&storedPlan(other.questions)&&other.started!==null&&now<=other.started+SHIFT_MS+SHIFT_GRACE)fail("진행 중인 교대를 먼저 마쳐 주세요.",409);
   const token=uid(),plan=makePlan(c.industry==="store"?"store":"cafe",randomInt);
   if(old)await run("UPDATE ls_missions SET token=?,questions=?,started=?,attempts=attempts+1 WHERE player=? AND day=? AND kind=?",token,JSON.stringify(plan),now,id,day,k);
   else await run("INSERT INTO ls_missions(player,company,day,kind,token,questions,started,attempts) VALUES(?,?,?,?,?,?,?,1)",id,c.id,day,k,token,JSON.stringify(plan),now);
   return {token,plan,started:now,serverTime:Date.now(),kind:k}
  }
  const plan=storedPlan(old?.questions??null);
  if(!old?.token||old.token!==body.token||!plan||old.started===null||old.company!==c.id)fail("유효한 교대를 먼저 시작하세요.",409);
  const elapsed=Date.now()-old.started;
  if(elapsed<SHIFT_MS)fail("45초 교대 시간이 아직 끝나지 않았어요.",409);
  if(elapsed>SHIFT_MS+SHIFT_GRACE)fail("교대 기록 제출 시간이 지났어요.",409);
  if(!validMoves(body.moves))fail("조작 기록이 올바르지 않습니다.");
  const result=replay(plan,body.moves),score=result.score,best=Math.max(old.score,score),paid=old.paid||best>=70;
  const before=await companyPreview(c,day);
  await run("UPDATE ls_missions SET score=?,paid=?,token=NULL,questions=NULL WHERE player=? AND day=? AND kind=?",best,paid?1:0,id,day,k);
  const reward=paid&&!old.paid?2500:0;
  if(reward)await creditVC(id,reward,"매장 교대 "+day+" "+k);
  return {...result,best,reward,completed:!!paid,before,after:await companyPreview(c,day)}
 }
 if(act==="trade"){
  google(u);const a=await accountFor(u,clock,true);if(!a)fail("계정 생성 24시간 경과와 업무 완료 기록이 필요합니다.",403);
  const c=await company(String(body.company));if(!c||c.listed_day===null)fail("상장된 회사를 선택하세요.");
  const side=body.side==="buy"||body.side==="sell"?body.side:fail("매매 유형 확인");
  const qty=integer(body.qty,1,20);if(body.price!==c.price||body.day!==day)fail("시세가 변경되었습니다. 다시 확인하세요.",409);
  const mem=await membership(id,day),future=await futureMembership(id,day);
  const left=await one("SELECT id FROM ls_members WHERE player=? AND company=? AND end_day>=? AND end_day<=?",id,c.id,day,day);
  if(mem?.company===c.id||future?.company===c.id||(left&&side==="buy"))fail("소속 또는 탈퇴 직후 회사의 주식은 거래할 수 없습니다.",403);
  const n=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_trades WHERE player=? AND day=?",id,day);if((n?.n??0)>=10)fail("하루 거래는 10건까지 가능합니다.");
  const h=await holdings(id,season),old=h.find(x=>x.company===c.id)?.qty??0,amount=qty*c.price,commission=fee(amount),delta=side==="buy"?-amount-commission:amount-commission;
  if(side==="buy"&&(a.cash+delta<0||old+qty>40||(old+qty)*c.price>5000||(!old&&h.length>=3)))fail("투자금 또는 종목별 보유 한도를 확인하세요.");
  if(side==="sell"&&old<qty)fail("보유 수량을 초과할 수 없습니다.");
  const next=old+(side==="buy"?qty:-qty);
  await run("INSERT OR IGNORE INTO ls_holdings(player,season,company,qty) VALUES(?,?,?,0)",id,season,c.id);
  await run("UPDATE ls_holdings SET qty=? WHERE player=? AND season=? AND company=?",next,id,season,c.id);
  await run("UPDATE ls_accounts SET cash=cash+? WHERE player=? AND season=?",delta,id,season);
  await run("INSERT INTO ls_trades(player,request,season,company,day,side,qty,price,fee,created) VALUES(?,?,?,?,?,?,?,?,?,?)",id,String(body.requestId),season,c.id,day,side,qty,c.price,commission,Date.now());await ledger("IC",id,delta,"거래 "+c.name);
  return {ok:true,quantity:next,fee:commission}
 }
 if(act==="lottoBuy"){
  const qty=integer(body.qty,1,LOTTO_LIMIT);if(body.day!==day+1)fail("판매 회차가 변경되었습니다.",409);
  const n=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_tickets WHERE player=? AND day=?",id,day+1);if((n?.n??0)+qty>LOTTO_LIMIT)fail("하루 5게임까지만 구매할 수 있습니다.");
  const selected=body.mode==="manual"?nums(body.numbers):null;
  await debitVC(id,qty*LOTTO_PRICE,"일일 로또");const tickets=[];
  for(let i=0;i<qty;i++){const ns=selected??shuffled(Array.from({length:45},(_,j)=>j+1)).slice(0,6).sort((a,b)=>a-b),tid=uid();await run("INSERT INTO ls_tickets(id,player,day,numbers,cost) VALUES(?,?,?,?,?)",tid,id,day+1,JSON.stringify(ns),LOTTO_PRICE);tickets.push(ns)}
  return {ok:true,tickets}
 }
 if(act==="scratchBuy"){
  const count=await one<{n:number}>("SELECT COUNT(*) AS n FROM ls_scratch WHERE player=? AND day=?",id,day);if((count?.n??0)>=SCRATCH_LIMIT)fail("하루 3장까지만 구매할 수 있습니다.");
  await debitVC(id,SCRATCH_PRICE,"스크래치");const {board,prize}=scratchBoard(),s={id:uid(),player:id,day,board:JSON.stringify(board),mask:0,prize,settled:0};await run("INSERT INTO ls_scratch(id,player,day,board,prize) VALUES(?,?,?,?,?)",s.id,id,day,s.board,prize);return {order:scratchPublic(s)}
 }
 if(act==="scratchReveal"){
  const s=await one<Scratch>("SELECT * FROM ls_scratch WHERE id=? AND player=?",String(body.order),id);if(!s)fail("복권이 없습니다.",404);
  const mask=body.all===true?maskAll:Array.isArray(body.cells)&&body.cells.length<=9?body.cells.reduce((m,v)=>m|(1<<integer(v,0,8)),0):fail("공개할 칸을 선택하세요.");
  return {order:await revealScratch(s,mask)}
 }
 fail("지원하지 않는 요청입니다.")
}
// Domain errors return only before mutation; thrown DB failures roll back the transaction.
export async function postCompany(u:User,body:Record<string,unknown>){
 const clock=await advance();await ensurePlayer(u.player_id);await settleLegacy(u.player_id);
 const req=body.requestId;
 if(typeof req!=="string"||!/^[-a-zA-Z0-9]{16,80}$/.test(req))return json({error:"올바른 요청 식별자가 필요합니다."},400);
 const prior=await one<{result:string}>("SELECT result FROM ls_requests WHERE player=? AND id=?",u.player_id,req);
 if(prior)return json(parse(prior.result));
 const result=await action(u,body,clock);
 await run("INSERT INTO ls_requests(player,id,result) VALUES(?,?,?)",u.player_id,req,JSON.stringify(result));
 return json(result)
}
export function companyError(error:unknown){return error instanceof Problem?json({error:error.message},error.status):null}
