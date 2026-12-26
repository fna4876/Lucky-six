// The same deterministic game simulation runs on the client and trusted server.
export const SHIFT_MS=45000, SHIFT_GRACE=120000, TAP_INTERVAL=90, ORDER_COUNT=8, MAX_EVENTS=180;
export const supplies={
 cafe:[{name:"컵",icon:"🥤"},{name:"커피",icon:"☕"},{name:"우유",icon:"🥛"},{name:"얼음",icon:"🧊"},{name:"시럽",icon:"🍯"},{name:"쿠키",icon:"🍪"}],
 store:[{name:"우유",icon:"🥛"},{name:"빵",icon:"🥐"},{name:"샌드위치",icon:"🥪"},{name:"음료",icon:"🧃"},{name:"과자",icon:"🍪"},{name:"과일",icon:"🍎"}]
} as const;
export type Industry=keyof typeof supplies;
export type Order={id:number;name:string;items:number[];at:number;until:number};
export type ShiftPlan={version:"shift-1";industry:Industry;orders:Order[]};
export type Move={t:number;op:"add"|"clear"|"serve";item?:number};
const cafe=[{name:"아이스 아메리카노",items:[0,1,3]},{name:"카페라테",items:[0,1,2]},{name:"바닐라라테",items:[0,1,2,4]},{name:"아이스라테",items:[0,1,2,3]},{name:"커피 & 쿠키",items:[0,1,5]},{name:"달콤한 우유",items:[0,2,4]},{name:"쿠키 세트",items:[0,2,5]}];
const store=[{name:"아침 세트",items:[0,1]},{name:"점심 세트",items:[2,3]},{name:"간식 세트",items:[3,4,5]},{name:"피크닉 세트",items:[2,3,5]},{name:"브런치",items:[0,1,5]},{name:"친구 간식",items:[3,4,4]},{name:"든든한 한 끼",items:[0,1,2,3]}];
export function makePlan(industry:Industry,random:(n:number)=>number):ShiftPlan{
 const pool=industry==="cafe"?cafe:store;
 let last=-1;
 return {version:"shift-1",industry,orders:Array.from({length:ORDER_COUNT},(_,id)=>{
  let n=random(pool.length);if(n===last)n=(n+1)%pool.length;last=n;
  const r=pool[n],at=id*5000;
  return {id,name:r.name,items:[...r.items],at,until:at+9000}
 })};
}
export function isPlan(value:unknown):value is ShiftPlan{return !!value&&typeof value==="object"&&(value as ShiftPlan).version==="shift-1";}
export function validMoves(value:unknown):value is Move[]{
 if(!Array.isArray(value)||value.length>MAX_EVENTS)return false;
 let prev=-TAP_INTERVAL;
 return value.every((m:Move)=>{if(!m||typeof m!=="object"||!Number.isSafeInteger(m.t)||m.t<0||m.t>=SHIFT_MS||m.t-prev<TAP_INTERVAL)return false;prev=m.t;return m.op==="add"?Number.isInteger(m.item)&&m.item!>=0&&m.item!<6:m.op==="clear"||m.op==="serve"});
}
export type ShiftResult={served:number;mistakes:number;missed:number;combo:number;bestCombo:number;revenue:number;score:number;satisfaction:number;tray:number[];active:Order|null;waiting:number;nextAt:number|null;feedback:string;feedbackAt:number;finished:boolean};
export function replay(plan:ShiftPlan,moves:Move[],time=SHIFT_MS):ShiftResult{
 let index=0,tray:number[]=[],served=0,mistakes=0,missed=0,combo=0,bestCombo=0,revenue=0,feedback="",feedbackAt=-10000;
 const horizon=Math.min(SHIFT_MS,Math.max(0,time));
 function advance(t:number){while(index<plan.orders.length&&plan.orders[index].until<=t){feedback="손님이 떠났어요";feedbackAt=plan.orders[index].until;index++;missed++;combo=0;tray=[]}}
 for(const m of moves){if(m.t>horizon)break;advance(m.t);const o=plan.orders[index];if(!o||o.at>m.t)continue;
  if(m.op==="add"){if(tray.length<6)tray.push(m.item!);continue}
  if(m.op==="clear"){tray=[];continue}
  if(!tray.length)continue;
  const match=tray.length===o.items.length&&[...tray].sort().join(",")===[...o.items].sort().join(",");
  feedbackAt=m.t;tray=[];
  if(match){served++;combo++;bestCombo=Math.max(combo,bestCombo);const amount=100+Math.min(combo-1,5)*15+Math.max(0,Math.floor((o.until-m.t)/1000))*5;revenue+=amount;feedback="정확한 주문! +"+amount;index++}
  else{mistakes++;combo=0;feedback="주문이 달라요 · 다시 준비"}
 }
 advance(horizon);const o=plan.orders[index],active=o&&o.at<=horizon&&horizon<SHIFT_MS?o:null;
 return {served,mistakes,missed,combo,bestCombo,revenue,score:Math.max(0,Math.min(100,Math.round(served/ORDER_COUNT*100)-mistakes*5)),satisfaction:Math.max(0,100-mistakes*8-missed*12),tray,active,waiting:plan.orders.slice(index+1).filter(x=>x.at<=horizon&&x.until>horizon).length,nextAt:o&&!active?o.at:null,feedback,feedbackAt,finished:horizon>=SHIFT_MS};
}
