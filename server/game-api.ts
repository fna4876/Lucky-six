import {db} from "./db.ts";
import {roundSchedule,START,SEED_JACKPOT,SCRATCH,rankTicket,roundAt,closeAt} from "../lib/game.ts";
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
type Player={id:string,nickname:string,balance:number,earned:number,spent:number,best:number,resets:number};
type Order={id:string,player:string,round:number,tickets:string,qty:number,cost:number,created:number,settled:number,prize:number,wins:string};
type Round={id:number,numbers:string,bonus:number,sales:number,prizes:string,winners:string,rollover:number,drawn:number};
type ScratchOrder={id:string,player:string,type:number,qty:number,prizes:string,total:number,created:number,cost:number,claimed:number};
type Pool={type:number,series:number,counts:string,version:number};
type Ticket={n:number[],q:number};
function randomBelow(n:number){if(n<=0||n>4294967296)throw Error("invalid range");const a=new Uint32Array(1);const max=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(a);}while(a[0]>=max);return a[0]%n;}
function pick(n=6){const a=Array.from({length:45},(_,i)=>i+1);for(let i=0;i<n;i++){const j=i+randomBelow(45-i);[a[i],a[j]]=[a[j],a[i]];}return a.slice(0,n);}
function uuid(){return crypto.randomUUID();}
function parse<T>(s:string):T{return JSON.parse(s) as T;}
const premium=[0,0,0,0,50000,5000];
function validNums(n:unknown):n is number[]{return Array.isArray(n)&&n.length===6&&new Set(n).size===6&&n.every(x=>Number.isInteger(x)&&x>=1&&x<=45);}
function randomNickname(){
 const adjectives=["행운의","반짝이는","용감한","신나는","기분좋은","느긋한","빛나는","씩씩한","호기심많은","황금빛"];
 const nouns=["고양이","토끼","여우","수달","구름","별빛","코알라","펭귄","다람쥐","거북이"];
 return adjectives[randomBelow(adjectives.length)]+nouns[randomBelow(nouns.length)]+String(randomBelow(10000)).padStart(4,"0");
}
async function player(id:string){await db().prepare("INSERT OR IGNORE INTO players(id,nickname,balance,best,created) VALUES(?,?,?,?,?)").bind(id,randomNickname(),START,START,Date.now()).run();return (await db().prepare("SELECT * FROM players WHERE id=?").bind(id).first<Player>())!;}
function ranksFor(order:Order,r:Round){const wins=[0,0,0,0,0,0];const win=parse<number[]>(r.numbers);for(const t of parse<Ticket[]>(order.tickets))wins[rankTicket(t.n,win,r.bonus)]+=t.q;return wins;}
async function ensureRound(id:number):Promise<Round>{
  const existing=await db().prepare("SELECT * FROM rounds WHERE id=?").bind(id).first<Round>();if(existing)return existing;
  if(id>=roundAt())throw Error("아직 추첨 전입니다.");
  const all=(await db().prepare("SELECT * FROM lotto_orders WHERE round=?").bind(id).all<Order>()).results;
  const drawn=pick(7),numbers=drawn.slice(0,6).sort((a,b)=>a-b),bonus=drawn[6];
  const wins=[0,0,0,0,0,0];let sales=0;
  for(const o of all){sales+=o.cost;for(const t of parse<Ticket[]>(o.tickets))wins[rankTicket(t.n,numbers,bonus)]+=t.q;}
  const prev=await db().prepare("SELECT rollover FROM rounds WHERE id<? ORDER BY id DESC LIMIT 1").bind(id).first<{rollover:number}>();
  const carry=prev?.rollover??SEED_JACKPOT;
  const pool=Math.max(0,Math.floor(sales/2)-wins[4]*50000-wins[5]*5000);
  const top=Math.floor(pool*.75)+carry;
  const prizes=[0,wins[1]?Math.floor(top/wins[1]):0,wins[2]?Math.floor(pool*.125/wins[2]):0,wins[3]?Math.floor(pool*.125/wins[3]):0,50000,5000];
  const rollover=wins[1]?0:top;
  await db().prepare("INSERT OR IGNORE INTO rounds(id,numbers,bonus,sales,prizes,winners,rollover,drawn) VALUES(?,?,?,?,?,?,?,?)").bind(id,JSON.stringify(numbers),bonus,sales,JSON.stringify(prizes),JSON.stringify(wins),rollover,closeAt(id)).run();
  return (await db().prepare("SELECT * FROM rounds WHERE id=?").bind(id).first<Round>())!;
}
async function settle(id:string,cur:number){
 const missing=(await db().prepare("SELECT DISTINCT o.round AS id FROM lotto_orders o LEFT JOIN rounds r ON o.round=r.id WHERE o.round<? AND r.id IS NULL ORDER BY o.round LIMIT 50").bind(cur).all<{id:number}>()).results;
 for(const row of missing)await ensureRound(row.id);
 if(cur>1)await ensureRound(cur-1);
 const pending=(await db().prepare("SELECT * FROM lotto_orders WHERE player=? AND round<? AND settled=0 ORDER BY round LIMIT 100").bind(id,cur).all<Order>()).results;
 for(const o of pending){
  const r=await ensureRound(o.round),wins=ranksFor(o,r),prizes=parse<number[]>(r.prizes);let won=0;for(let i=1;i<=5;i++)won+=wins[i]*prizes[i];
  await db().batch([
    db().prepare("UPDATE players SET balance=balance+?,earned=earned+?,best=MAX(best,balance+?) WHERE id=? AND EXISTS(SELECT 1 FROM lotto_orders WHERE id=? AND player=? AND settled=0)").bind(won,won,won,id,o.id,id),
    db().prepare("UPDATE lotto_orders SET settled=1,prize=?,wins=? WHERE id=? AND player=? AND settled=0").bind(won,JSON.stringify(wins),o.id,id)
  ]);
 }
}
async function initPool(type:number){
 const s=SCRATCH.find(x=>x.id===type);if(!s)throw Error("복권 종류를 확인하세요.");
 await db().prepare("INSERT OR IGNORE INTO scratch_pools(type,series,counts,version) VALUES(?,1,?,0)").bind(type,JSON.stringify(s.counts)).run();
 return s;
}
async function state(id:string){
 const cur=roundAt();await player(id);await settle(id,cur);
 const me=(await db().prepare("SELECT * FROM players WHERE id=?").bind(id).first<Player>())!;
 const board=(await db().prepare("SELECT id,nickname,balance,best FROM players ORDER BY balance DESC,id LIMIT 50").all<Player>()).results.map((x,i)=>({rank:i+1,me:x.id===id,nickname:x.nickname,balance:x.balance,best:x.best}));
 const rank=(await db().prepare("SELECT COUNT(*) AS n FROM players WHERE balance>? OR (balance=? AND id<?)").bind(me.balance,me.balance,id).first<{n:number}>())!.n+1;
 const last=(await db().prepare("SELECT * FROM rounds WHERE id<? ORDER BY id DESC LIMIT 10").bind(cur).all<Round>()).results.map(x=>({...x,numbers:parse<number[]>(x.numbers),prizes:parse<number[]>(x.prizes),winners:parse<number[]>(x.winners)}));
 const orders=(await db().prepare("SELECT * FROM lotto_orders WHERE player=? ORDER BY created DESC LIMIT 80").bind(id).all<Order>()).results.map(o=>({...o,tickets:parse<Ticket[]>(o.tickets).slice(0,10),wins:parse<number[]>(o.wins)}));
 const scratch=(await db().prepare("SELECT * FROM scratch_orders WHERE player=? ORDER BY created DESC LIMIT 60").bind(id).all<ScratchOrder>()).results.map(o=>({id:o.id,type:o.type,qty:o.qty,cost:o.cost,created:o.created,claimed:!!o.claimed,total:o.claimed?o.total:null,prizes:o.claimed?parse<number[]>(o.prizes):[]}));
 const sales=(await db().prepare("SELECT COALESCE(SUM(cost),0) AS n, COALESCE(SUM(qty),0) AS q FROM lotto_orders WHERE round=?").bind(cur).first<{n:number,q:number}>())!;
 const pools=await Promise.all(SCRATCH.map(async s=>{await initPool(s.id);const p=(await db().prepare("SELECT * FROM scratch_pools WHERE type=?").bind(s.id).first<Pool>())!;const c=parse<number[]>(p.counts);return {type:s.id,series:p.series,remaining:c.reduce((a,b)=>a+b,0),topRemaining:c[0]};}));
 const currentQty=(await db().prepare("SELECT COALESCE(SUM(qty),0) AS n FROM lotto_orders WHERE player=? AND round=?").bind(id,cur).first<{n:number}>())!.n;
 return {me:{nickname:me.nickname,balance:me.balance,earned:me.earned,spent:me.spent,best:me.best,resets:me.resets,rank},board,last,orders,scratch,pools,round:cur,endsAt:closeAt(cur),intervalMs:roundSchedule().interval,serverTime:Date.now(),sales:sales.n,plays:sales.q,jackpot:(last[0]?.rollover??SEED_JACKPOT)+Math.floor(sales.n*.375),currentQty};
}
export async function getGame(id:string){return response(await state(id));}
export async function postGame(id:string,body:Record<string,unknown>){
  await player(id);const act=body.action;
  if(act==="nickname"){const nick=String(body.nickname??"").trim();if(nick.length<2||nick.length>18||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(nick))return response({error:"닉네임은 일반 문자로 2~18자 입력하세요."},400);await db().prepare("UPDATE players SET nickname=? WHERE id=?").bind(nick,id).run();return response({ok:true});}
  if(act==="buy"){
    const qty=Number(body.qty),now=Date.now(),r=roundAt(now),schedule=roundSchedule(now);if(!Number.isSafeInteger(qty)||qty<1||qty>1000)return response({error:"한 요청은 1~1,000게임까지 가능합니다."},400);
    if(Number(body.round)!==r||closeAt(r)-Date.now()<1500)return response({error:"판매가 마감되었습니다. 다음 추첨을 확인하세요."},409);
    const tickets:Ticket[]=body.mode==="auto"?Array.from({length:qty},()=>({n:pick().sort((a,b)=>a-b),q:1})):validNums(body.nums)?[{n:[...body.nums].sort((a,b)=>a-b),q:qty}]:[];
    if(!tickets.length)return response({error:"번호 6개를 선택하세요."},400);
    const order=uuid(),cost=1000*qty;
    const batch=await db().batch([
       db().prepare("INSERT INTO lotto_orders(id,player,round,tickets,qty,cost,created) SELECT ?,?,?,?,?,?,? FROM players WHERE id=? AND balance>=? AND CAST((unixepoch()*1000-?)/? AS INTEGER)+1=?").bind(order,id,r,JSON.stringify(tickets),qty,cost,now,id,cost,schedule.epoch,schedule.interval,r),
       db().prepare("UPDATE players SET balance=balance-?,spent=spent+? WHERE id=? AND EXISTS(SELECT 1 FROM lotto_orders WHERE id=? AND player=?)").bind(cost,cost,id,order,id)
    ]);
    if(!batch[0].meta.changes)return response({error:"잔액이 부족하거나 판매가 마감되었습니다."},409);
    return response({ok:true,qty,order,preview:tickets.slice(0,5)});
  }
  if(act==="scratch"){
    const type=Number(body.type),qty=Number(body.qty);if(!Number.isSafeInteger(qty)||qty<1||qty>1000)return response({error:"한 요청은 1~1,000장까지 가능합니다."},400);
    const s=await initPool(type),cost=s.price*qty;const me=await player(id);if(me.balance<cost)return response({error:"가상머니가 부족합니다."},409);
    const order=uuid();
    for(let retry=0;retry<12;retry++){
      const pool=(await db().prepare("SELECT * FROM scratch_pools WHERE type=?").bind(type).first<Pool>())!;
      let counts=parse<number[]>(pool.counts),series=pool.series,remaining=counts.reduce((a,b)=>a+b,0);const prizes:number[]=[];let total=0;
      for(let n=0;n<qty;n++){if(remaining===0){counts=[...s.counts];series++;remaining=s.total;}let ix=randomBelow(remaining),k=0;while(ix>=counts[k]){ix-=counts[k];k++;}counts[k]--;remaining--;const prize=s.prizes[k];prizes.push(prize);total+=prize;}
      const result=await db().batch([
       db().prepare("INSERT INTO scratch_orders(id,player,type,qty,prizes,cost,total,created) SELECT ?,?,?,?,?,?,?,? FROM players p,scratch_pools s WHERE p.id=? AND p.balance>=? AND s.type=? AND s.version=?").bind(order,id,type,qty,JSON.stringify(prizes),cost,total,Date.now(),id,cost,type,pool.version),
       db().prepare("UPDATE scratch_pools SET counts=?,series=?,version=version+1 WHERE type=? AND version=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=?)").bind(JSON.stringify(counts),series,type,pool.version,order),
       db().prepare("UPDATE players SET balance=balance-?,spent=spent+? WHERE id=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=? AND player=?)").bind(cost,cost,id,order,id)
      ]);
      if(result[0].meta.changes)return response({ok:true,order,qty,type});
      if((await player(id)).balance<cost)return response({error:"가상머니가 부족합니다."},409);
    }
    return response({error:"복권이 동시에 판매되고 있습니다. 다시 시도해 주세요."},409);
  }
  if(act==="reveal"){
    const oid=String(body.order??"");const o=await db().prepare("SELECT * FROM scratch_orders WHERE id=? AND player=?").bind(oid,id).first<ScratchOrder>();if(!o)return response({error:"복권을 찾을 수 없습니다."},404);
    await db().batch([
     db().prepare("UPDATE players SET balance=balance+?,earned=earned+?,best=MAX(best,balance+?) WHERE id=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=? AND player=? AND claimed=0)").bind(o.total,o.total,o.total,id,oid,id),
     db().prepare("UPDATE scratch_orders SET claimed=1 WHERE id=? AND player=? AND claimed=0").bind(oid,id)
    ]);
    return response({ok:true,prizes:parse<number[]>(o.prizes),total:o.total});
  }
  if(act==="reset"){
    await settle(id,roundAt());
    const result=await db().prepare("UPDATE players SET balance=?,resets=resets+1,best=MAX(best,?) WHERE id=? AND balance<500 AND NOT EXISTS(SELECT 1 FROM scratch_orders WHERE player=? AND claimed=0) AND NOT EXISTS(SELECT 1 FROM lotto_orders WHERE player=? AND settled=0)").bind(START,START,id,id,id).run();
    if(!result.meta.changes)return response({error:"잔액이 500원 미만이고 미정산 복권이 없을 때 재시작할 수 있습니다."},409);
    return response({ok:true});
  }
  return response({error:"알 수 없는 요청입니다."},400);
}
