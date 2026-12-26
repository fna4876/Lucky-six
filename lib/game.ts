export const LEGACY_ROUND_MS=180000;
export const ROUND_MS=600000;
export const EPOCH=Date.UTC(2026,11,26)-9*3600000;
// Roll over on an existing 3-minute boundary, preserving stored round IDs,
// their original draw times and any purchased tickets.
export const CUTOVER_AT=Date.UTC(2026,11,26,13,54);
export const LEGACY_LAST_ROUND=(CUTOVER_AT-EPOCH)/LEGACY_ROUND_MS;
const NEW_EPOCH=CUTOVER_AT-LEGACY_LAST_ROUND*ROUND_MS;
export function roundSchedule(t=Date.now()){
 return t<CUTOVER_AT?{epoch:EPOCH,interval:LEGACY_ROUND_MS}:{epoch:NEW_EPOCH,interval:ROUND_MS};
}
export const START=1000000;
export const SEED_JACKPOT=2000000000;
export const SCRATCH = [
  {id:500,name:"클로버 500",price:500,top:200000000,total:4000000,odds:"1/4,000,000",overall:"1/3.2",rtp:"56.0%",colors:["#104c41","#4bdda0"],prizes:[200000000,1000000,5000,500,0],counts:[1,20,60000,1200000,2739979]},
  {id:1000,name:"골드 1000",price:1000,top:500000000,total:5000000,odds:"1/5,000,000",overall:"1/3",rtp:"60.0%",colors:["#5c3b12","#ffcd64"],prizes:[500000000,20000000,10000,5000,1000,0],counts:[1,5,27500,125000,1500000,3347494]},
  {id:2000,name:"다이아 2000",price:2000,top:1000000000,total:5000000,odds:"1/5,000,000",overall:"1/2.8",rtp:"60.3%",colors:["#302c6c","#b2a7ff"],prizes:[1000000000,100000000,10000000,20000,4000,2000,0],counts:[1,3,25,13750,350000,1400000,3236221]}
];
export const fmt=(v:number)=>Math.round(v).toLocaleString("ko-KR");
export const roundAt=(t=Date.now())=>{const {epoch,interval}=roundSchedule(t);return Math.max(1,Math.floor((t-epoch)/interval)+1);};
export const closeAt=(r:number)=>r<=LEGACY_LAST_ROUND?EPOCH+r*LEGACY_ROUND_MS:CUTOVER_AT+(r-LEGACY_LAST_ROUND)*ROUND_MS;
export function ballColor(n:number){return n<=10?"gold":n<=20?"blue":n<=30?"coral":n<=40?"gray":"green";}
export function rankTicket(nums:number[],winning:number[],bonus:number){
 const n=nums.filter(x=>winning.includes(x)).length;
 return n===6?1:n===5?(nums.includes(bonus)?2:3):n===4?4:n===3?5:0;
}
