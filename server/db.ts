import {DatabaseSync} from "node:sqlite";
import {mkdirSync,readFileSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {AsyncLocalStorage} from "node:async_hooks";
type Arg=string|number|null|bigint;
type QueryResult={rows:Record<string,unknown>[],rowCount:number|null};
type Client={query:(sql:string,params?:Arg[])=>Promise<QueryResult>,release:()=>void};
type Pool={connect:()=>Promise<Client>,query:(sql:string,params?:Arg[])=>Promise<QueryResult>,end:()=>Promise<void>};
const dbUrl=process.env.DATABASE_URL?.trim();
const postgres=!!dbUrl;
if(process.env.NODE_ENV==="production"&&!postgres)throw Error("Production DATABASE_URL is required for persistent game records");
const authSchema=`
CREATE TABLE IF NOT EXISTS auth_sessions(hash TEXT PRIMARY KEY, player_id TEXT NOT NULL, provider TEXT NOT NULL CHECK(provider IN ('google','guest')), expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS auth_session_expiry ON auth_sessions(expires);
CREATE TABLE IF NOT EXISTS auth_oauth_flows(state_hash TEXT PRIMARY KEY, verifier TEXT NOT NULL, nonce TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS auth_flow_expiry ON auth_oauth_flows(expires);
`;
const schema=readFileSync(new URL("./schema.sql",import.meta.url),"utf8")+authSchema;
export const postgresSchema=schema.replace(/`/g,'"').replace(/\binteger\b/gi,"bigint");
let local:DatabaseSync|undefined,pool:Pool|undefined;
const context=new AsyncLocalStorage<Client|null>();
export const databaseKind=postgres?"postgres":"sqlite";
export function postgresSql(sql:string){
 let q=sql.replace(/MAX\(best,/gi,"GREATEST(best,").replace(/CAST\(\(unixepoch\(\)\*1000-\?\)\/\? AS INTEGER\)/gi,"FLOOR((EXTRACT(EPOCH FROM clock_timestamp())*1000-?)/?)");
 if(/^INSERT OR IGNORE INTO /i.test(q))q=q.replace(/^INSERT OR IGNORE INTO /i,"INSERT INTO ")+" ON CONFLICT DO NOTHING";
 let n=0;return q.replace(/\?/g,()=>"$"+(++n));
}
function numeric(v:string){const n=Number(v);if(!Number.isSafeInteger(n))throw Error("Database numeric value is outside the safe integer range");return n}
async function initialize(){
 if(postgres){
  const pg=await import("pg");
  // Amounts and timestamps are integer-valued; SUM(bigint) returns NUMERIC.
  pg.types.setTypeParser(20,numeric);pg.types.setTypeParser(1700,numeric);
  const configUrl=new URL(dbUrl!);
  if(configUrl.protocol!=="postgresql:"&&configUrl.protocol!=="postgres:")throw Error("DATABASE_URL must be a PostgreSQL URL");
  // Explicit verification: do not let a URL's sslmode replace the TLS object.
  configUrl.searchParams.delete("sslmode");configUrl.searchParams.delete("sslrootcert");configUrl.searchParams.delete("sslcert");configUrl.searchParams.delete("sslkey");
  pool=new pg.Pool({connectionString:configUrl.toString(),ssl:{rejectUnauthorized:true},max:4,idleTimeoutMillis:10000,connectionTimeoutMillis:20000}) as Pool;
  const client=await pool.connect();
  try{
   await client.query("BEGIN");await client.query("SELECT pg_advisory_xact_lock(620241226)");
   await client.query(postgresSchema);
   await client.query("COMMIT")
  }catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
 }else{
  const file=process.env.DB_PATH||resolve("data/lucky-six.sqlite");
  if(file!==":memory:")mkdirSync(dirname(file),{recursive:true,mode:0o700});
  local=new DatabaseSync(file);
  local.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  local.exec(schema)
 }
}
export const ready=initialize();
class Prepared {
 sql:string;args:Arg[];
 constructor(sql:string,args:Arg[]=[]){this.sql=sql;this.args=args}
 bind(...args:Arg[]){return new Prepared(this.sql,args)}
 async first<T>(){await ready;if(postgres){const r=await (context.getStore()||pool!).query(postgresSql(this.sql),this.args);return (r.rows[0]??null) as T|null}return(local!.prepare(this.sql).get(...this.args)??null) as T|null}
 async all<T>(){await ready;if(postgres){const r=await (context.getStore()||pool!).query(postgresSql(this.sql),this.args);return {results:r.rows as T[]}}return {results:local!.prepare(this.sql).all(...this.args) as T[]}}
 async run(){await ready;if(postgres){const r=await(context.getStore()||pool!).query(postgresSql(this.sql),this.args);return {meta:{changes:r.rowCount??0}}}
 return {meta:{changes:Number(local!.prepare(this.sql).run(...this.args).changes)}}}
}
// One transaction and a database-wide advisory lock protect shared rounds,
// scratch pool, balances, and settlement across overlapping service deployments.
let localQueue=Promise.resolve();
export async function transaction<T>(fn:()=>Promise<T>):Promise<T>{
 await ready;
 if(context.getStore()!==undefined)return fn();
 if(postgres){
  const client=await pool!.connect();
  try{await client.query("BEGIN");await client.query("SELECT pg_advisory_xact_lock(620241226)");const out=await context.run(client,fn);await client.query("COMMIT");return out}
  catch(e){await client.query("ROLLBACK").catch(()=>{});throw e}finally{client.release()}
 }
 const job=localQueue.then(async()=>{local!.exec("BEGIN IMMEDIATE");try{const out=await context.run(null,fn);local!.exec("COMMIT");return out}catch(e){local!.exec("ROLLBACK");throw e}});
 localQueue=job.then(()=>{},()=>{});return job
}
const adapter={
 prepare(sql:string){return new Prepared(sql)},
 async batch(items:Prepared[]){return transaction(async()=>{const result=[];for(const item of items)result.push(await item.run());return result})}
};
export const db=()=>adapter;
