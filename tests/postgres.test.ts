import test from "node:test";
import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {roundAt,roundSchedule,ROUND_MS,LEGACY_ROUND_MS,CUTOVER_AT,LEGACY_LAST_ROUND,closeAt} from "../lib/game.ts";
process.env.DB_PATH=":memory:";
const {postgresSchema,postgresSql}=await import("../server/db.ts");
test("Actual PostgreSQL engine accepts schema, login/session persistence and all core game SQL",async(t)=>{
 const pg=new PGlite();t.after(()=>pg.close());
 await pg.exec(postgresSchema);
 const query=(sql:string,...args:(string|number)[])=>pg.query<Record<string,unknown>>(postgresSql(sql),args);
 await query("INSERT OR IGNORE INTO players(id,nickname,balance,best,created) VALUES(?,?,?,?,?)","a","행운의고양이0123",1000000,1000000,Date.now());
 await query("INSERT OR IGNORE INTO players(id,nickname,balance,best,created) VALUES(?,?,?,?,?)","a","do not overwrite",1000000,1000000,Date.now());
 await query("INSERT INTO auth_sessions(hash,player_id,provider,expires) VALUES(?,?,?,?)","testhash","a","guest",Date.now()+100000);
 assert.equal((await query("SELECT player_id,provider,expires FROM auth_sessions WHERE hash=? AND expires>?","testhash",Date.now())).rows[0]?.player_id,"a");
 const now=Date.now(),r=roundAt(now),schedule=roundSchedule(now),order="order1";
 await query("BEGIN");
 await query("SELECT pg_advisory_xact_lock(620241226)");
 const b=await query("INSERT INTO lotto_orders(id,player,round,tickets,qty,cost,created) SELECT ?,?,?,?,?,?,? FROM players WHERE id=? AND balance>=? AND CAST((unixepoch()*1000-?)/? AS INTEGER)+1=?",order,"a",r,"[]",1,1000,now,"a",1000,schedule.epoch,schedule.interval,r);
 assert.equal(b.affectedRows,1);
 await query("UPDATE players SET balance=balance-?,spent=spent+? WHERE id=? AND EXISTS(SELECT 1 FROM lotto_orders WHERE id=? AND player=?)",1000,1000,"a",order,"a");
 await query("COMMIT");
 assert.equal(Number((await query("SELECT balance FROM players WHERE id=?","a")).rows[0]?.balance),999000);
 await query("INSERT OR IGNORE INTO scratch_pools(type,series,counts,version) VALUES(?,1,?,0)",500,"[1,2,3,4,5]");
 const s=await query("INSERT INTO scratch_orders(id,player,type,qty,prizes,cost,total,created) SELECT ?,?,?,?,?,?,?,? FROM players p,scratch_pools s WHERE p.id=? AND p.balance>=? AND s.type=? AND s.version=?","s1","a",500,1,"[500]",500,500,now,"a",500,500,0);
 assert.equal(s.affectedRows,1);
 await query("UPDATE scratch_pools SET counts=?,series=?,version=version+1 WHERE type=? AND version=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=?)","[1,2,3,4,4]",1,500,0,"s1");
 await query("UPDATE players SET balance=balance-?,spent=spent+? WHERE id=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=? AND player=?)",500,500,"a","s1","a");
 await query("UPDATE players SET balance=balance+?,earned=earned+?,best=MAX(best,balance+?) WHERE id=? AND EXISTS(SELECT 1 FROM scratch_orders WHERE id=? AND player=? AND claimed=0)",500,500,500,"a","s1","a");
 await query("UPDATE scratch_orders SET claimed=1 WHERE id=? AND player=? AND claimed=0","s1","a");
 assert.equal(Number((await query("SELECT balance FROM players WHERE id=?","a")).rows[0]?.balance),999000);
 const rows=await query("SELECT COALESCE(SUM(cost),0) AS n, COALESCE(SUM(qty),0) AS q FROM lotto_orders WHERE round=?",r);
 assert.equal(Number(rows.rows[0]?.n),1000);assert.equal(Number(rows.rows[0]?.q),1);
 await query("INSERT OR IGNORE INTO rounds(id,numbers,bonus,sales,prizes,winners,rollover,drawn) VALUES(?,?,?,?,?,?,?,?)",r-1,"[1,2,3,4,5,6]",7,0,"[]","[]",2000000000,now);
 assert.equal(Number((await query("SELECT rollover FROM rounds WHERE id<? ORDER BY id DESC LIMIT 1",r)).rows[0]?.rollover),2000000000);
 await query("INSERT INTO auth_oauth_flows(state_hash,verifier,nonce,expires) VALUES(?,?,?,?)","state","v","n",Date.now()+10000);
 assert.equal((await query("DELETE FROM auth_oauth_flows WHERE state_hash=? AND expires>? RETURNING verifier,nonce","state",Date.now())).rows[0]?.nonce,"n");
 assert.equal((await query("DELETE FROM auth_oauth_flows WHERE state_hash=? AND expires>? RETURNING verifier,nonce","state",Date.now())).rows.length,0)
});

test("three-minute historical rounds and ten-minute future rounds share continuous IDs",()=>{
 assert.equal(ROUND_MS,600000);
 assert.equal(CUTOVER_AT,closeAt(LEGACY_LAST_ROUND));
 assert.equal(roundAt(CUTOVER_AT-1),LEGACY_LAST_ROUND);
 assert.equal(roundAt(CUTOVER_AT),LEGACY_LAST_ROUND+1);
 assert.equal(roundAt(CUTOVER_AT+ROUND_MS-1),LEGACY_LAST_ROUND+1);
 assert.equal(roundAt(CUTOVER_AT+ROUND_MS),LEGACY_LAST_ROUND+2);
 assert.equal(closeAt(LEGACY_LAST_ROUND-1),CUTOVER_AT-LEGACY_ROUND_MS);
 assert.equal(closeAt(LEGACY_LAST_ROUND+1),CUTOVER_AT+ROUND_MS);
 for(const at of [CUTOVER_AT-1000,CUTOVER_AT,CUTOVER_AT+ROUND_MS]){
  const {epoch,interval}=roundSchedule(at);
  assert.equal(Math.floor((at-epoch)/interval)+1,roundAt(at));
 }
});
